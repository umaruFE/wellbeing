import { recordMediaJob } from '@/lib/media-job-owner';
import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { n8nClient } from '@/lib/n8n/client';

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

export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const body = await request.json();
    const {
      prompt,
      width = 1024,
      height = 1024,
      negative_prompt,
    } = body;

    if (!prompt) {
      return NextResponse.json(
        { error: '缺少必要参数: prompt' },
        { status: 400, headers: corsHeaders() }
      );
    }

    const n8nPayload = {
      prompt,
      width,
      height,
      negative_prompt,
      user_id: user.id,
      organization_id: user.organizationId,
      timestamp: Date.now()
    };

    console.log('[free-image-generation] 调用 N8N:', { prompt: prompt.substring(0, 50) });

    const n8nResult = await n8nClient.call('ai-free-image-generation', n8nPayload, { timeout: 120000 });

    const resultData = n8nResult as { executionId?: string; id?: string; comfyuiUrl?: string };
    const executionId = resultData.executionId || resultData.id;
    const comfyuiUrl = resultData.comfyuiUrl || process.env.COMFYUI_PUBLIC_URL || 'https://vcbj5meqyp1y7ifw-8188.container.x-gpu.com';
    await recordMediaJob(user.id, 'image', executionId, comfyuiUrl);
    const historyUrl = `${comfyuiUrl}/history/${executionId}`;

    return NextResponse.json({
      success: true,
      tasks: [{
        type: 'scene',
        promptId: executionId,
        apiUrl: historyUrl
      }],
      workflowType: 'image'
    }, { headers: corsHeaders() });

  } catch (error) {
    console.error('[free-image-generation] 失败:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '图片生成失败' },
      { status: 500, headers: corsHeaders() }
    );
  }
}
