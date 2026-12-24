import { removePublishedCase } from '@/lib/case-management';
import { scheduleActivityCover } from '@/lib/schedule-activity-cover';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { authenticate } from '@/lib/auth';
import { persistComfyImageUrl, persistComfyImagesInValue } from '@/lib/persistRemoteImage';
import { withBookLettering } from '@/lib/picture-book-lettering';

// GET /api/picture-books/[id]
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authResult = await authenticate(request);
    if (!authResult.success) {
      return NextResponse.json({ error: authResult.error || '认证失败' }, { status: 401 });
    }

    const { id } = params;
    const result = await db.query(
      "SELECT * FROM picture_books WHERE id = $1 AND user_id = $2 AND NOT (COALESCE(book_data, '{}'::jsonb) ? '_caseSourceId')",
      [id, authResult.user!.id],
    );

    if (!result.rows.length) {
      return NextResponse.json({ error: 'Picture book not found' }, { status: 404 });
    }

    return NextResponse.json({ data: result.rows[0] });
  } catch (error) {
    console.error('[picture-books] GET by id failed:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/picture-books/[id]
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authResult = await authenticate(request);
    if (!authResult.success) {
      return NextResponse.json({ error: authResult.error || '认证失败' }, { status: 401 });
    }

    const { id } = params;
    const body = await request.json();
    if (body.publishCase === true) {
      const user = authResult.user!;
      if (user.role !== 'super_admin') return NextResponse.json({ error: '仅平台管理员可以发布案例。' }, { status: 403 });
      const published = await withAuthorWorkWrite(async client => {
        const source = (await client.query(
          "SELECT * FROM picture_books WHERE id=$1 AND user_id=$2 AND NOT (COALESCE(book_data, '{}'::jsonb) ? '_caseSourceId') FOR UPDATE",
          [id, user.id],
        )).rows[0];
        if (!source) return { status: 404, error: '作品不存在。' };
        if (!Array.isArray(source.book_data?.pages) || !source.book_data.pages.some((page: Record<string, unknown> | null) =>
          [page?.imageUrl, page?.img, page?.text, page?.subtitle, page?.englishText].some(value => typeof value === 'string' && value.trim()))) {
          return { status: 400, error: '请先完成至少一页绘本，再发布为案例。' };
        }
        const values = [source.title, source.cover_url, { ...source.book_data, _caseSourceId: String(source.id) }, user.id, String(source.id)];
        const updated = await client.query(
          "UPDATE picture_books SET title=$1, cover_url=$2, book_data=$3, status='published', updated_at=NOW() WHERE user_id=$4 AND book_data->>'_caseSourceId'=$5 RETURNING id",
          values,
        );
        if (updated.rowCount) return { data: updated.rows[0] };
        const created = await client.query(
          "INSERT INTO picture_books (title, cover_url, book_data, user_id, organization_id, status) VALUES ($1,$2,$3,$4,$5,'published') RETURNING id",
          [...values.slice(0, 4), source.organization_id],
        );
        return { data: created.rows[0] };
      });
      if (published.data) scheduleActivityCover('picture-books', published.data.id, 'case', user.id);
      return NextResponse.json(published.error ? { error: published.error } : { data: published.data }, { status: published.status || 200 });
    }
    const { title, status, coverUrl, bookData, backgroundMusic } = body;
    if (bookData && typeof bookData === 'object') delete bookData._caseSourceId;

    const updates: string[] = ['updated_at = NOW()'];
    const values: any[] = [];
    let paramIndex = 1;

    if (title !== undefined) {
      updates.push(`title = $${paramIndex++}`);
      values.push(title);
    }
    if (status !== undefined) {
      updates.push(`status = $${paramIndex++}`);
      values.push(status);
    }
    if (coverUrl !== undefined) {
      updates.push(`cover_url = $${paramIndex++}`);
      values.push(coverUrl
        ? await persistComfyImageUrl(coverUrl, 'picture-book-images')
        : coverUrl);
    }
    if (bookData !== undefined) {
      updates.push(`book_data = $${paramIndex++}`);
      const persistedBookData = await persistComfyImagesInValue(
        withBookLettering(bookData),
        'picture-book-images',
      );
      values.push(JSON.stringify(persistedBookData));
    }
    if (backgroundMusic !== undefined) {
      updates.push(`book_data = jsonb_set(COALESCE(book_data, '{}'::jsonb), '{backgroundMusic}', $${paramIndex++}::jsonb, true)`);
      values.push(JSON.stringify(backgroundMusic));
    }

    values.push(id, authResult.user!.id);
    const result = await withAuthorWorkWrite(client => client.query(
      `UPDATE picture_books SET ${updates.join(', ')} WHERE id = $${paramIndex} AND user_id = $${paramIndex + 1} AND NOT (COALESCE(book_data, '{}'::jsonb) ? '_caseSourceId') RETURNING *`,
      values
    ));

    if (!result.rows.length) {
      return NextResponse.json({ error: 'Picture book not found' }, { status: 404 });
    }

    if (title !== undefined || bookData !== undefined || coverUrl !== undefined) {
      scheduleActivityCover('picture-books', id, 'work', authResult.user!.id);
    }
    return NextResponse.json({ data: result.rows[0] });
  } catch (error) {
    console.error('[picture-books] PUT failed:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/picture-books/[id]
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authResult = await authenticate(request);
    if (!authResult.success) {
      return NextResponse.json({ error: authResult.error || '认证失败' }, { status: 401 });
    }

    const { id } = params;
    if (request.nextUrl.searchParams.get('scope') === 'case') {
      return removePublishedCase(request, client => client.query(
        `UPDATE picture_books b SET status='draft', updated_at=NOW() FROM users owner
         WHERE b.id=$1 AND b.status='published' AND owner.id::text=b.user_id::text AND owner.role='super_admin'`, [id],
      ));
    }
    const result = await withAuthorWorkWrite(client => client.query('DELETE FROM picture_books WHERE id = $1 AND user_id = $2 RETURNING id', [id, authResult.user!.id]));
    if (!result.rowCount) return NextResponse.json({ error: 'Picture book not found' }, { status: 404 });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[picture-books] DELETE failed:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
