/**
 * N8N 统一客户端
 * 
 * 提供统一的接口调用 N8N Workflow，包括：
 * - call(workflowName, payload, options): 调用工作流
 * - pollExecution(executionId, options): 轮询执行状态
 * - getExecutionData(executionId): 获取执行结果
 */

// 使用习惯埋点：n8nClient.call 是所有 AI 工作流调用的统一入口，
// 在此埋点一次即可覆盖全部 AI 生成行为（写入 audit_logs，供 ETL 聚合）
import { longWorkflowResponse } from './long-workflow-response';
import { recordEvent } from '@/lib/usage-tracking';
import { MediaSubmissionError, mediaFailureMessage, mediaTaskId } from './media';

const N8N_API_BASE = process.env.N8N_API_BASE_URL || 'http://117.50.218.161:5678';
const N8N_API_KEY = process.env.N8N_API_KEY;

function trackWorkflowCall(
  workflowName: string,
  method: string,
  payload: Record<string, any>,
  result: 'success' | 'error',
  durationMs: number
) {
  recordEvent({
    userId: payload?.userId || payload?.user_id || null,
    organizationId: payload?.organizationId || payload?.organization_id || null,
    action: `ai.workflow.${result === 'success' ? 'call' : 'error'}`,
    resourceType: 'n8n_workflow',
    details: {
      workflowName,
      method,
      durationMs,
      courseId: payload?.courseId || payload?.course_id || null,
    },
  });
}

interface CallOptions {
  method?: string;
  timeout?: number;
}

interface PollOptions {
  maxAttempts?: number;
  interval?: number;
}

class N8NClient {
  baseUrl: string;
  apiKey: string | undefined;

  constructor() {
    this.baseUrl = N8N_API_BASE;
    this.apiKey = N8N_API_KEY;
  }

  /**
   * 调用 N8N Workflow
   * @param {string} workflowName - 工作流名称（Webhook 路径）
   * @param {object} payload - 传递给 Workflow 的参数
   * @param {object} options - 额外选项
   * @param {string} options.method - HTTP 方法，默认 POST
   * @param {number} options.timeout - 超时时间（毫秒），默认 60000
   * @returns {Promise<object>} Workflow 执行结果
   */
  async call(workflowName: string, payload: Record<string, any> = {}, options: CallOptions = {}): Promise<any> {
    const timeout = options.timeout || 60000;
    const method = options.method || 'POST';

    let webhookUrl = `${this.baseUrl}/webhook/${workflowName}`;
    const startedAt = Date.now();

    // GET 请求将 payload 转为 query string
    if (method === 'GET' && payload) {
      const params = new URLSearchParams(payload as Record<string, string>).toString();
      if (params) webhookUrl += `?${params}`;
    }

    console.log(`[n8n.call] ${method} ${webhookUrl}`);
    console.log(`[n8n.call] API Key: ${this.apiKey ? '已设置' : '未设置'}`);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    try {

      const fetchOptions: RequestInit = {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey && { 'X-N8N-API-KEY': this.apiKey })
        },
        signal: controller.signal
      };

      // POST 请求才带 body
      if (method === 'POST' && payload) {
        console.log(`[n8n.call] Payload:`, JSON.stringify(payload, null, 2));
        fetchOptions.body = JSON.stringify(payload);
      }

      const response = timeout > 300_000
        ? await longWorkflowResponse(new URL(webhookUrl), fetchOptions, controller.signal)
        : await fetch(webhookUrl, fetchOptions);

      console.log(`[n8n.call] 响应状态: ${response.status}`);

      if (!response.ok) {
        const errorText = await response.text();
        console.log(`[n8n.call] 错误响应: ${errorText}`);
        const errorPreview = errorText.trim().slice(0, 1200);
        throw new Error(`N8N call failed: ${response.status}${errorPreview ? ` - ${errorPreview}` : ''}`);
      }

      const resultText = await response.text();
      console.log(`[n8n.call] 响应结果: ${resultText || '(空响应)'}`);
      trackWorkflowCall(workflowName, method, payload, 'success', Date.now() - startedAt);
      if (!resultText.trim()) {
        return null;
      }
      const result = JSON.parse(resultText);
      return result;

    } catch (error: any) {
      trackWorkflowCall(workflowName, method, payload, 'error', Date.now() - startedAt);
      if (error.name === 'AbortError') {
        throw new Error(`N8N调用超时: ${timeout}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async submitMedia(workflow: string, payload: Record<string, unknown>) {
    let result;
    try {
      result = await this.call(workflow, payload);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : '';
      throw new MediaSubmissionError(mediaFailureMessage(reason, '生成服务暂时无法受理，请稍后重试。'), { cause });
    }
    return { ...result, executionId: mediaTaskId(result) };
  }

  /** 获取 API 请求头 */
  getHeaders(): Record<string, string> {
    // N8N REST API 使用 X-N8N-API-KEY header
    const headers: Record<string, string> = {};
    if (this.apiKey) {
      headers['X-N8N-API-KEY'] = this.apiKey;
    }
    return headers;
  }

  /**
   * 轮询 N8N 执行状态
   * @param {string} executionId - 执行ID
   * @param {object} options - 轮询选项
   * @returns {Promise<object>} 执行结果
   */
  async pollExecution(executionId: string, options: PollOptions = {}): Promise<any> {
    const maxAttempts = options.maxAttempts ?? 60;
    const interval = options.interval ?? 3000;

    const statusUrl = `${this.baseUrl}/api/v1/executions/${executionId}?includeData=true`;
    console.log(`[pollExecution] GET ${statusUrl}`);

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      console.log(`[pollExecution] 第 ${attempt + 1} 次尝试...`);

      const response = await fetch(statusUrl, {
        headers: this.getHeaders()
      });

      console.log(`[pollExecution] 响应状态: ${response.status}`);

      if (response.ok) {
        const data = await response.json();
        const status = data.status;
        const finished = data.finished;

        console.log(`[pollExecution] 状态: ${status}, finished: ${finished}`);

        // N8N 可能的状态: success, error, running, waiting, stopped
        if (['error', 'failed', 'stopped', 'canceled', 'cancelled', 'crashed'].includes(status)) {
          const reason = String(data.data?.resultData?.error?.message || '');
          const error = mediaFailureMessage(reason, '生成任务失败，请重试。');
          return { status: 'error', error, data };
        }
        if (status === 'success' || (!status && finished === true)) {
          return { status: 'completed', data };
        }
        if (status === 'running' || status === 'waiting') {
          // 继续轮询
          console.log(`[pollExecution] 执行中, 等待 ${interval}ms...`);
        }
      } else {
        console.log(`[pollExecution] API 响应失败: ${response.status}`);
      }

      if (attempt + 1 < maxAttempts) await new Promise(resolve => setTimeout(resolve, interval));
    }

    return { status: 'timeout' };
  }

  /**
   * 获取执行结果数据
   * @param {string} executionId - 执行ID
   * @returns {Promise<object>} 结果数据
   */
  async getExecutionData(executionId: string): Promise<any> {
    const response = await fetch(
      `${this.baseUrl}/api/v1/executions/${executionId}?includeData=true`,
      {
        headers: this.getHeaders()
      }
    );

    if (!response.ok) {
      throw new Error(`获取执行数据失败: ${response.status}`);
    }

    const data = await response.json();
    return data.data?.executionData?.resultData?.runData || {};
  }
}

export const n8nClient = new N8NClient();
export default n8nClient;
