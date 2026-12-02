import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');
    const search = searchParams.get('search') || '';

    const params = search ? [user.id, `%${search}%`] : [user.id];
    const where = 'user_id = $1' + (search ? ' AND (name ILIKE $2 OR description ILIKE $2)' : '');
    const [items, totals] = await Promise.all([
      db.query(`SELECT * FROM videos WHERE ${where} ORDER BY created_at DESC, id LIMIT $${params.length+1} OFFSET $${params.length+2}`,
        [...params, limit, (page-1)*limit]),
      db.query(`SELECT count(*)::int AS count FROM videos WHERE ${where}`, params),
    ]);
    const videos = items.rows;
    const count = totals.rows[0].count;
    return NextResponse.json({
      success: true,
      data: videos || [],
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limit)
      }
    });
  } catch (error) {
    console.error('Error in GET /api/videos:', error);
    return NextResponse.json(
      { success: false, error: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const body = await request.json();
    const { name, description, video_url, thumbnail_url, duration, tags } = body;

    if (!name || !video_url) {
      return NextResponse.json(
        { success: false, error: 'Name and video_url are required' },
        { status: 400 }
      );
    }

    const saved = await withAuthorWorkWrite(async client => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [user.id + ':' + video_url]);
      const existing = await client.query('SELECT * FROM videos WHERE user_id=$1 AND video_url=$2 LIMIT 1', [user.id, video_url]);
      if (existing.rowCount) return { data: existing.rows[0], existing: true };
      const created = await client.query(
        'INSERT INTO videos (user_id, name, description, video_url, thumbnail_url, duration, tags) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
        [user.id, name, description, video_url, thumbnail_url, duration, tags],
      );
      return { data: created.rows[0], existing: false };
    });
    return NextResponse.json({ success: true, ...saved }, { status: saved.existing ? 200 : 200 });
  } catch (error) {
    console.error('Error in POST /api/videos:', error);
    return NextResponse.json(
      { success: false, error: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const body = await request.json();
    const { id, ...updateData } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'ID is required' },
        { status: 400 }
      );
    }

    const fields = ['name', 'description', 'video_url', 'thumbnail_url', 'duration', 'tags', 'view_count']
      .filter(field => updateData[field] !== undefined);
    const updates = [...fields.map((field, i) => `${field} = $${i + 3}`), 'updated_at = NOW()'];
    const result = await db.query(
      `UPDATE videos SET ${updates.join(', ')} WHERE id=$1 AND user_id=$2 RETURNING *`,
      [id, user.id, ...fields.map(field => updateData[field])],
    );
    const data = result.rows[0];
    if (!data) return NextResponse.json({ success: false, error: 'Video not found' }, { status: 404 });
    return NextResponse.json({
      success: true,
      data,
      message: 'Video updated successfully'
    });
  } catch (error) {
    console.error('Error in PUT /api/videos:', error);
    return NextResponse.json(
      { success: false, error: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'ID is required' },
        { status: 400 }
      );
    }

    const result = await db.query('DELETE FROM videos WHERE id=$1 AND user_id=$2', [id, user.id]);
    if (!result.rowCount) return NextResponse.json({ success: false, error: 'Video not found' }, { status: 404 });
    return NextResponse.json({
      success: true,
      message: 'Video deleted successfully'
    });
  } catch (error) {
    console.error('Error in DELETE /api/videos:', error);
    return NextResponse.json(
      { success: false, error: (error as Error).message },
      { status: 500 }
    );
  }
}
