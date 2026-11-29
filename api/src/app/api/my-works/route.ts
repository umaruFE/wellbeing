import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { db } from '@/lib/db';
import { courseTeachingPages } from '@/lib/course/course-teaching.mjs';

export const dynamic = 'force-dynamic';
const sources = {
  'picture-books': `SELECT id, title, created_at, status, book_data #>> '{basicInfo,theme}' AS excerpt,
    EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(book_data->'pages') = 'array'
      THEN book_data->'pages' ELSE '[]'::jsonb END) page
      WHERE concat_ws('', page->>'imageUrl', page->>'img', page->>'subtitle', page->>'text', page->>'englishText') ~ '[^[:space:]]') AS can_teach
    FROM picture_books WHERE user_id = $1 AND NOT (COALESCE(book_data, '{}'::jsonb) ? '_caseSourceId')`,
  'song-writing': `SELECT id, title, created_at,
    work_data #>> '{workbench,draft,settings,theme}' AS excerpt,
    work_data #>> '{workbench,_publication,version}' AS version,
    jsonb_path_exists(work_data, '$.workbench._publication.draft.lines[0]') AS can_teach
    FROM song_writing_works WHERE user_id = $1`,
  courses: `SELECT id, title, created_at, status, theme AS excerpt, description, keywords, course_data, canvas_data
    FROM courses WHERE user_id = $1`,
};

export async function GET(request: NextRequest) {
  const user = authenticate(request).user;
  if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 });
  const source = request.nextUrl.searchParams.get('source');
  if (!source || !Object.prototype.hasOwnProperty.call(sources, source)) {
    return NextResponse.json({ error: '作品类型无效。' }, { status: 400 });
  }
  try {
    const detailId = request.nextUrl.searchParams.get('work');
    if (source === 'courses' && detailId) {
      const { rows } = await db.query('SELECT * FROM courses WHERE user_id=$1 AND id::text=$2', [user.id, detailId]);
      return rows.length ? NextResponse.json({ data: rows[0] }) : NextResponse.json({ error: '未找到当前账号的这份课程。' }, { status: 404 });
    }
    const { rows } = await db.query(sources[source as keyof typeof sources], [user.id]);
    const data = source === 'courses' ? rows.map(row => ({
      id: row.id, title: row.title, created_at: row.created_at, status: row.status, excerpt: row.excerpt,
      can_teach: courseTeachingPages(row).length > 0,
    })) : rows;
    return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: '作品列表暂时无法读取，请重试。' }, { status: 503 });
  }
}
