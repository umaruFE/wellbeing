import { recordMediaJob, readMediaJob } from '@/lib/media-job-owner';
import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { n8nClient } from '@/lib/n8n/client';
import { mediaSubmissionFailure } from '@/lib/n8n/media';
import { persistComfyImagesInValue } from '@/lib/persistRemoteImage';

/**
 * N8N 分镜图生成路由
 *
 * 改造说明：
 * - 通过 N8N 调用（/webhook/gene-images）
 * - 入参中不再传递图片 base64
 * - 提示词优化由 N8N Workflow 内部处理
 */

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders() });
}

/**
 * POST /api/ai/generate-storyboard
 * 
 * 生成分镜图，通过 N8N Workflow 调用
 * 
 * @param request.body
 * @param role - IP角色ID (poppy|edi|rolly|milo|ace)
 * @param videoRatio - 视频比例 (默认 16:9)
 * @param story - 故事内容
 * @param videoWidth - 视频宽度
 * @param videoHeight - 视频高度
 * 
 * @returns
 * @success - 是否成功
 * @executionId - 执行ID
 * @status - 状态
 */
export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const body = await request.json();
    const { role, videoRatio, story, videoWidth, videoHeight } = body;

    console.log('[generate-storyboard] 收到生成分镜请求:', {
      role,
      videoRatio,
      story: story?.substring(0, 50) + '...',
      videoWidth,
      videoHeight
    });

    // 参数验证
    if (!role || !story) {
      return NextResponse.json(
        { error: '缺少必要参数: role 或 story' },
        { status: 400, headers: corsHeaders() }
      );
    }

    // 构建 N8N 调用参数
    const n8nPayload = {
      role,
      video_ratio: videoRatio || '16:9',
      story,
      video_width: videoWidth || 1920,
      video_height: videoHeight || 1080,
      timestamp: Date.now()
    };

    console.log('[generate-storyboard] 调用 N8N Workflow:', {
      workflow: 'gene-images',
      role,
      videoRatio: videoRatio || '16:9',
      storyLength: story.length
    });

    // 调用 N8N Workflow
    const { executionId } = await n8nClient.submitMedia('gene-images', n8nPayload);
    await recordMediaJob(user.id, 'storyboard', executionId);
    return NextResponse.json({
      success: true,
      data: { executionId, status: 'processing' },
    }, { headers: corsHeaders() });
  } catch (error) {
    console.error('[generate-storyboard] 分镜生成失败:', error);

    return mediaSubmissionFailure(error, '分镜生成失败，请重试。', corsHeaders());
  }
}

/**
 * GET /api/ai/generate-storyboard
 * 
 * 查询分镜生成状态
 * 
 * @param query.executionId - 执行ID
 * 
 * @returns
 * @success - 是否成功
 * @executionId - 执行ID
 * @status - completed|processing|failed
 * @storyboardData - 分镜数据（完成时）
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const executionId = searchParams.get('executionId');

    if (!executionId) {
      return NextResponse.json(
        { error: '缺少 executionId 参数' },
        { status: 400, headers: corsHeaders() }
      );
    }
    const job = await readMediaJob(request, executionId, ['storyboard']);
    if (job instanceof NextResponse) return job;

    console.log('[generate-storyboard] 查询执行状态:', executionId);

    // 调用 N8N API 查询执行状态（不轮询，只查一次）
    const executionStatus = await n8nClient.pollExecution(executionId, {
      maxAttempts: 1,
      interval: 0
    });

    console.log('[generate-storyboard] 执行状态:', executionStatus.status);

    const statusData = executionStatus as { error?: string; status?: string };
    if (statusData.status === 'completed') {
      console.log('[generate-storyboard] 执行完成，获取分镜图片数据...');

      try {
        // 调用 get-images webhook 获取图片 (GET 请求)
        const storyboardData = await n8nClient.call('get-images', { execution_id: executionId }, { method: 'GET' });
        const persistedStoryboardData = await persistComfyImagesInValue(
          storyboardData,
          'ai-generated-images/storyboards',
        );
        console.log('[generate-storyboard] 分镜图片数据:', storyboardData);

        return NextResponse.json({
          success: true,
          data: {
            executionId: executionId,
            status: 'completed',
            storyboardData: persistedStoryboardData
          }
        }, { headers: corsHeaders() });

      } catch (error) {
        console.error('[generate-storyboard] 获取分镜数据失败:', error);
        return NextResponse.json({
          success: false,
          error: '获取分镜图片数据失败',
          data: {
            executionId: executionId,
            status: 'failed'
          }
        }, { headers: corsHeaders() });
      }

    } else if (statusData.status === 'error') {
      return NextResponse.json({
        success: false,
        error: statusData.error || '执行失败',
        data: {
          executionId: executionId,
          status: 'failed'
        }
      }, { headers: corsHeaders() });

    } else {
      return NextResponse.json({
        success: true,
        data: {
          executionId: executionId,
          status: 'processing'
        }
      }, { headers: corsHeaders() });
    }

  } catch (error) {
    console.error('[generate-storyboard] 查询执行状态失败:', error);

    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : '查询执行状态失败',
        details: error instanceof Error ? error.stack : null
      },
      { status: 500, headers: corsHeaders() }
    );
  }
}
