import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { persistComfyImageUrl } from '@/lib/persistRemoteImage';

// GET /api/ppt-images - Get PPT images
export async function GET(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const categoryId = searchParams.get('categoryId');
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');

    const params = categoryId ? [user.id, categoryId] : [user.id];
    const where = 'i.user_id = $1' + (categoryId ? ' AND i.category_id = $2' : '');
    const [items, totals] = await Promise.all([
      db.query(`SELECT i.*, row_to_json(c) AS category FROM ppt_images i
                LEFT JOIN ppt_categories c ON c.id = i.category_id WHERE ${where}
                ORDER BY i.created_at DESC, i.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, (page - 1) * limit]),
      db.query(`SELECT count(*)::int AS count FROM ppt_images i WHERE ${where}`, params),
    ]);
    const data = items.rows;
    const count = totals.rows[0].count;
    return NextResponse.json({
      data,
      pagination: {
        page,
        limit,
        total: count,
        totalPages: Math.ceil((count || 0) / limit)
      }
    });
  } catch (error) {
    console.error('Error fetching PPT images:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST /api/ppt-images - Create PPT image
export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const body = await request.json();
    const { name, categoryId, imageUrl, tags } = body;

    if (!name || !imageUrl) {
      return NextResponse.json({ error: 'Name and imageUrl are required' }, { status: 400 });
    }
    const persistedImageUrl = await persistComfyImageUrl(imageUrl, 'ppt-images');

    const saved = await withAuthorWorkWrite(async client => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [user.id + ':' + persistedImageUrl]);
      const existing = await client.query('SELECT * FROM ppt_images WHERE user_id=$1 AND image_url=$2 LIMIT 1', [user.id, persistedImageUrl]);
      if (existing.rowCount) return { data: existing.rows[0], existing: true };
      const created = await client.query(
        'INSERT INTO ppt_images (user_id, name, category_id, image_url, tags) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [user.id, name, categoryId, persistedImageUrl, tags],
      );
      return { data: created.rows[0], existing: false };
    });
    return NextResponse.json({ ...saved }, { status: saved.existing ? 200 : 201 });
  } catch (error) {
    console.error('Error creating PPT image:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
