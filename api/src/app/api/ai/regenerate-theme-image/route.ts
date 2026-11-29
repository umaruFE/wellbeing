import { NextRequest, NextResponse } from 'next/server';
import { n8nClient } from '@/lib/n8n/client';
import { getUploadProvider, uploadFile } from '@/lib/fileUpload';
import { db } from '@/lib/db';
import { authenticate } from '@/lib/auth';
import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { comfyuiAuthHeaders } from '@/lib/comfyuiAuth';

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

function sanitizeThemeImagePrompt(prompt?: string) {
  return String(prompt || '')
    .replace(/Do not include[^.\n]*(speech bubbles|dialogue balloons|thought bubbles|comic bubbles|text boxes|blank white panels|whiteboards|posters|visual container)[^.\n]*\.?/gi, '')
    .replace(/Absolutely no visible text[^.\n]*\.?/gi, '')
    .replace(/No text,\s*no speech bubbles,\s*no posters,\s*no writing of any kind\.?/gi, 'Textless visual illustration.')
    .replace(/no written whiteboard,\s*no poster text,\s*no speech bubbles\.?/gi, '')
    .replace(/speech bubbles|dialogue balloons|thought bubbles|comic bubbles|callout bubbles|text boxes|empty caption boxes|blank white panels|white rounded rectangles|empty rounded rectangles|blank whiteboards|blank posters|blank signs|whiteboards|posters|display boards|presentation boards|UI panels|comic panels|frames reserved for text|visual containers? designed to hold text/gi, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function enforceTextlessCoverPrompt(prompt: string) {
  const base = sanitizeThemeImagePrompt(prompt);
  return [
    base || 'Child-friendly classroom course cover illustration.',
    'Textless full-canvas visual illustration only.',
    'Use one continuous scene filled with theme-specific scenery, props, icons, paths, colors, and non-text symbols.',
  ].join('\n');
}

async function transferThemeImage(imageUrl: string): Promise<string | null> {
  try {
    let downloadUrl = imageUrl;
    if (imageUrl.startsWith('/')) {
      const COMFYUI_PUBLIC_URL = process.env.COMFYUI_PUBLIC_URL || 'https://vcbj5meqyp1y7ifw-8188.container.x-gpu.com';
      downloadUrl = `${COMFYUI_PUBLIC_URL}${imageUrl}`;
    }

    console.log('[regenerate-theme-image] 下载主题图片:', downloadUrl);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    const response = await fetch(downloadUrl, { signal: controller.signal, headers: comfyuiAuthHeaders(downloadUrl) });
    clearTimeout(timeoutId);

    if (!response.ok) return null;

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const urlObj = new URL(downloadUrl);
    const filenameParam = urlObj.searchParams.get('filename') || '';
    const ext = filenameParam.split('.').pop() || 'png';
    const savedFilename = `theme-${Date.now()}.${ext}`;

    if (getUploadProvider() !== 'local') {
      return await uploadFile(buffer, 'course-themes', savedFilename);
    }

    const fs = await import('fs/promises');
    const path = await import('path');
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${ext}`;
    const baseDir = path.join(process.cwd(), 'public', 'uploads', 'course-themes', String(year), month, day);
    await fs.mkdir(baseDir, { recursive: true });
    await fs.writeFile(path.join(baseDir, uniqueName), buffer);
    return `/uploads/course-themes/${year}/${month}/${day}/${uniqueName}`;
  } catch (err) {
    console.error('[regenerate-theme-image] 转存图片失败:', err);
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = authenticate(request).user;
    if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 });
    const { courseId, themeImagePrompt } = await request.json();
    if (courseId) {
      const owned = await db.query('SELECT id FROM courses WHERE id::text = $1 AND user_id = $2', [courseId, user.id]);
      if (!owned.rowCount) return NextResponse.json({ error: '未找到当前账号的这份课程。' }, { status: 404 });
    }

    if (!themeImagePrompt) {
      return NextResponse.json(
        { success: false, error: '缺少 themeImagePrompt 参数' },
        { status: 400, headers: corsHeaders() }
      );
    }

    console.log('[regenerate-theme-image] 调用 N8N 工作流: course-theme-image-generator');

    const result = await n8nClient.call(
      'course-theme-image-generator',
      { themeImagePrompt: enforceTextlessCoverPrompt(themeImagePrompt) },
      { timeout: 300000 }
    );

    console.log('[regenerate-theme-image] N8N 响应:', JSON.stringify(result, null, 2).substring(0, 500));

    const firstItem = Array.isArray(result) ? result[0] : result;
    const rawThemeImageUrl = firstItem?.data?.themeImageUrl || firstItem?.themeImageUrl || null;

    if (!rawThemeImageUrl) {
      return NextResponse.json(
        { success: false, error: '封面生成服务暂未返回图片，请稍后重试。' },
        { status: 503, headers: corsHeaders() }
      );
    }

    const themeImageUrl = await transferThemeImage(rawThemeImageUrl);
    if (!themeImageUrl) {
      return NextResponse.json(
        { success: false, error: '主题图片生成成功，但持久化到文件存储失败' },
        { status: 502, headers: corsHeaders() },
      );
    }

    console.log('[regenerate-theme-image] 图片已保存:', themeImageUrl);

    if (courseId) {
      const updated = await withAuthorWorkWrite(client => client.query(
        `UPDATE courses SET course_data = jsonb_set(
          CASE jsonb_typeof(course_data) WHEN 'object' THEN course_data
          WHEN 'string' THEN (course_data #>> '{}')::jsonb ELSE '{}'::jsonb END,
          '{themeImageUrl}', to_jsonb($1::text)), updated_at = NOW()
         WHERE id::text = $2 AND user_id = $3 RETURNING id`,
        [themeImageUrl, courseId, user.id],
      ));
      if (!updated.rowCount) return NextResponse.json({ error: '未找到当前账号的这份课程。' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      themeImageUrl
    }, { headers: corsHeaders() });

  } catch (error) {
    console.error('[regenerate-theme-image] 失败:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : '图片生成失败' },
      { status: 500, headers: corsHeaders() }
    );
  }
}
