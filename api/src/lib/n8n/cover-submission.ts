import { n8nClient } from './client';

async function n8nJson(path: string) {
  const response = await fetch(n8nClient.baseUrl + '/api/v1/' + path, {
    headers: n8nClient.getHeaders(), cache:'no-store', signal:AbortSignal.timeout(5000),
  });
  return response.ok ? response.json() : null;
}

let coverWorkflowId = process.env.N8N_COVER_WORKFLOW_ID || '';
async function imageWorkflowId() {
  if (coverWorkflowId) return coverWorkflowId;
  const name = process.env.N8N_COVER_WORKFLOW_NAME || 'AI自由生图';
  const flows = await n8nJson('workflows?active=true&limit=10&name=' + encodeURIComponent(name));
  const workflow = flows?.data?.find((flow: any) => flow.nodes?.some((node: any) =>
    node.type === 'n8n-nodes-base.webhook' && node.parameters?.path === 'ai-free-image-generation'));
  if (workflow) coverWorkflowId = String(workflow.id);
  return coverWorkflowId;
}

// A webhook timeout can also mean the GPU already accepted the prompt. Only submit
// again when the exact n8n execution confirms it failed before contacting ComfyUI.
export async function coverSubmissionReceipt(requestId: string): Promise<{ id?: string; offline?: boolean }> {
  if (!n8nClient.apiKey) return {};
  try {
    const workflowId = await imageWorkflowId();
    if (!workflowId) return {};
    const recent = await n8nJson('executions?limit=12&workflowId=' + encodeURIComponent(workflowId));
    for (const entry of recent?.data || []) {
      if (!['success','error','crashed'].includes(entry.status)) continue;
      const execution = await n8nJson('executions/' + encodeURIComponent(entry.id) + '?includeData=true');
      const result = execution?.data?.resultData;
      if (!result?.runData) continue;
      const outputs = Object.values(result.runData).flatMap((runs: any) =>
        (Array.isArray(runs) ? runs : []).flatMap(run => (run.data?.main || []).flatMap((branch: any) =>
          (branch || []).map((item: any) => item?.json))));
      if (!outputs.some(item => item?.body?.cover_request_id === requestId)) continue;
      const accepted = outputs.find(item => typeof item?.prompt_id === 'string' && item.prompt_id)?.prompt_id;
      if (accepted) return {id:accepted};
      return {offline:/没有可用的 GPU|ComfyUI 候选实例全部探测失败/i.test(String(result.error?.message || ''))};
    }
  } catch { /* A missing receipt is ambiguous; the teacher can choose to try again. */ }
  return {};
}
