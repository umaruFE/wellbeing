import { recordMediaJob } from '@/lib/media-job-owner';
import { NextRequest, NextResponse } from 'next/server';
import { n8nClient } from '@/lib/n8n/client';
import { mediaSubmissionFailure } from '@/lib/n8n/media';
import { getOssDownloadUrl } from '@/lib/oss';
import { authenticate } from '@/lib/auth';
import { createGenerationTask } from '@/lib/background-tasks';

/**
 * N8N 视频生成路由
 * 
 * 改造说明：
 * - 已通过 N8N 调用（/webhook/gene-video）
 * - 现改为使用统一的 n8nClient 调用
 */

// CORS 响应头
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
 * POST /api/ai/generate-video
 * 
 * 生成视频，通过 N8N Workflow 调用
 * 
 * @param request.body
 * @param storyboard_images_filepath - 分镜图片路径数组
 * @param storyboard_prompts - 分镜提示词数组
 * @param video_width - 视频宽度
 * @param video_height - 视频高度
 * @param voice - 配音参数
 * @param storyboard_image_prompts - 分镜图片提示词数组
 * 
 * @returns
 * @success - 是否成功
 * @executionId - 执行ID
 * @status - 状态
 */
export async function POST(request: NextRequest) {
  try {
    const authResult = await authenticate(request);
    if (!authResult.success) {
      return NextResponse.json(
        { error: authResult.error || '认证失败' },
        { status: 401, headers: corsHeaders() }
      );
    }

    const body = await request.json();
    const {
      storyboard_images_filepath,
      storyboard_prompts,
      video_width,
      video_height,
      voice,
      storyboard_image_prompts,
      course_id,
      course_title,
      title,
    } = body;

    console.log('[generate-video] 收到生成视频请求:', {
      imageCount: storyboard_images_filepath?.length,
      promptCount: storyboard_prompts?.length,
      videoWidth: video_width,
      videoHeight: video_height,
      hasVoice: !!voice
    });

    // 参数验证
    if (!Array.isArray(storyboard_images_filepath) || !storyboard_images_filepath.length ||
        !storyboard_images_filepath.every((path: unknown) => typeof path === 'string' && path.trim()) ||
        !storyboard_prompts) {
      return NextResponse.json(
        { error: '缺少必要参数: storyboard_images_filepath 或 storyboard_prompts' },
        { status: 400, headers: corsHeaders() }
      );
    }

    const cleanStoryboardImages = storyboard_images_filepath.map((path: string) => path.trim());
    // The video worker runs outside this app. Keep stable paths in the task and sign only its input.
    const workflowImages = cleanStoryboardImages.map(path => path.startsWith('/api/media/oss?')
      ? getOssDownloadUrl(new URL(path, request.url))
      : path);
    if (workflowImages.includes(null)) {
      return NextResponse.json({ error: '分镜图片的存储路径无效' }, { status: 400, headers: corsHeaders() });
    }

    // 准备 N8N 调用参数
    const n8nPayload = {
      storyboard_images_filepath: workflowImages,
      storyboard_prompts,
      video_width: video_width || 856,
      video_height: video_height || 480,
      voice,
      storyboard_image_prompts,
      timestamp: Date.now()
    };

    console.log('[generate-video] 调用 N8N Workflow:', {
      workflow: 'ai-video-generation',
      imageCount: cleanStoryboardImages.length
    });

    // 调用 N8N Workflow
    const submitted = await n8nClient.submitMedia('gene-video', n8nPayload);
    const { executionId } = submitted;
    await recordMediaJob(authResult.user!.id, 'video', executionId);
    let backgroundTask = null;

    try {
      backgroundTask = await createGenerationTask({
        userId: authResult.user?.id,
        organizationId: authResult.user?.organizationId || null,
        courseId: course_id || null,
        type: 'video',
        title: title || '视频生成',
        count: 1,
        related: course_title || '',
        provider: 'n8n',
        externalTaskId: executionId,
        statusUrl: `/api/ai/video-status?executionId=${encodeURIComponent(executionId)}`,
        input: {
          storyboard_images_filepath: cleanStoryboardImages,
          storyboard_prompts,
          video_width: video_width || 856,
          video_height: video_height || 480,
          voice,
          storyboard_image_prompts,
        },
      });
    } catch (taskError) {
      console.error('[generate-video] 创建后台任务失败:', taskError);
    }

    return NextResponse.json({
      success: true,
      data: {
        executionId,
        backgroundTaskId: backgroundTask?.id || null,
        backgroundTask,
        status: submitted.status || 'submitted',
        message: submitted.message || '视频生成任务已提交'
      }
    }, { headers: corsHeaders() });

  } catch (error) {
    console.error('[generate-video] 生成失败:', error);

    return mediaSubmissionFailure(error, '视频生成失败，请重试。', corsHeaders());
  }
}
