import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

// GET /api/song-library - List all songs
export async function GET(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { rows: data } = await db.query(
      'SELECT * FROM song_library WHERE user_id = $1 OR is_platform ORDER BY created_at DESC',
      [user.id],
    );
    return NextResponse.json({ data });
  } catch (error) {
    console.error('Error fetching songs:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST /api/song-library - Create a new song
export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    if (!['super_admin', 'org_admin'].includes(user.role)) {
      return NextResponse.json({ error: '需要管理员权限' }, { status: 403 });
    }
    const body = await request.json();
    const { name, melodyType, vocalUrl, instrumentalUrl, lyrics, description } = body;

    const validMelodyTypes = [
      'Edelweiss',
      'You Are My Sunshine',
      'Twinkle, Twinkle, Little Star',
      "If You're Happy and You Know It",
    ];

    if (!name || !melodyType) {
      return NextResponse.json(
        { error: 'name and melodyType are required' },
        { status: 400 }
      );
    }

    if (!validMelodyTypes.includes(melodyType)) {
      return NextResponse.json(
        { error: 'Invalid melodyType' },
        { status: 400 }
      );
    }

    const { data, error } = await db
      .from('song_library')
      .insert({
        user_id: user.id,
        name,
        melody_type: melodyType,
        vocal_url: vocalUrl,
        instrumental_url: instrumentalUrl,
        lyrics,
        description,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 500 });
    }

    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    console.error('Error creating song:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
