import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// GET /api/voices - Get voice configurations
export async function GET(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { searchParams } = new URL(request.url);

    let query = db
      .from('voice_configs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    const limit = Number(searchParams.get('limit'));
    if (Number.isSafeInteger(limit) && limit > 0) {
      query = query.limit(limit);
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 500 });
    }

    return NextResponse.json({ data });
  } catch (error) {
    console.error('Error fetching voice configs:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST /api/voices - Create voice configuration
export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const body = await request.json();
    const { name, voiceType, speed, pitch, volume, isDefault } = body;

    const data = await withAuthorWorkWrite(async client => {
      if (isDefault) {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [user.id]);
        await client.query('UPDATE voice_configs SET is_default=false WHERE user_id=$1 AND is_default', [user.id]);
      }
      const saved = await client.query(
        `INSERT INTO voice_configs (user_id,name,voice_type,speed,pitch,volume,is_default)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [user.id, name, voiceType, speed ?? 1, pitch ?? 1, volume ?? 1, Boolean(isDefault)],
      );
      return saved.rows[0];
    });
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    console.error('Error creating voice config:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

