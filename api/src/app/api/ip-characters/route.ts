import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { persistComfyImageUrl } from '@/lib/persistRemoteImage';

// GET /api/ip-characters - Get IP characters
export async function GET(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { rows: data } = await db.query(
      'SELECT * FROM ip_characters WHERE user_id = $1 OR is_platform ORDER BY created_at DESC',
      [user.id],
    );
    return NextResponse.json({ data });
  } catch (error) {
    console.error('Error fetching IP characters:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST /api/ip-characters - Create IP character
export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const body = await request.json();
    const { name, gender, style, description, imageUrl } = body;
    if (!name || !imageUrl) {
      return NextResponse.json(
        { error: 'name and imageUrl are required' },
        { status: 400 },
      );
    }
    const persistedImageUrl = await persistComfyImageUrl(imageUrl, 'ip-character-images');

    const { data, error } = await db
      .from('ip_characters')
      .insert({
        user_id: user.id,
        name,
        gender,
        style,
        description,
        image_url: persistedImageUrl
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 500 });
    }

    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    console.error('Error creating IP character:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
