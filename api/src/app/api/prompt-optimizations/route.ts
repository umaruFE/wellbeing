import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

async function insert(table: string, data: Record<string, unknown>) {
  const { data: result, error } = await db.from(table).insert(data).select('id').single();
  return { data: result, error };
}

async function select(table: string, params: { filters?: Record<string, unknown>; orderBy?: string; ascending?: boolean; limit?: number } = {}) {
  let query = db.from(table).select('*');
  if (params.filters) {
    Object.entries(params.filters).forEach(([key, value]) => {
      query = query.eq(key, value);
    });
  }
  if (params.orderBy) {
    query = query.order(params.orderBy, { ascending: params.ascending ?? false });
  }
  if (params.limit) {
    query = query.range(0, params.limit - 1);
  }
  const { data, error } = await query;
  return { data, error };
}

export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { element_type, original_prompt, optimized_prompt, improvement_score } = await request.json();

    const { data, error } = await insert('prompt_optimizations', {
      user_id: user.id,
      element_type,
      original_prompt,
      optimized_prompt,
      improvement_score,
      usage_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    if (error) {
      console.error('Error saving prompt optimization:', error);
      return new Response(JSON.stringify({ error: (error as Error).message }), { status: 500 });
    }

    return new Response(JSON.stringify({ id: data.id }), { status: 201 });
  } catch (error) {
    console.error('Error in prompt optimization API:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const element_type = searchParams.get('element_type');

    const filters: any = { user_id: user.id };
    if (element_type) {
      filters.element_type = element_type;
    }

    const { data, error } = await select('prompt_optimizations', {
      filters,
      orderBy: 'usage_count',
      ascending: false
    });

    if (error) {
      console.error('Error fetching prompt optimizations:', error);
      return new Response(JSON.stringify({ error: (error as Error).message }), { status: 500 });
    }

    return new Response(JSON.stringify(data), { status: 200 });
  } catch (error) {
    console.error('Error in prompt optimization GET:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { id, improvement_score } = await request.json();
    if (!id) {
      return new Response(JSON.stringify({ error: 'id is required' }), { status: 400 });
    }
    const { rows } = await db.query(
      'UPDATE prompt_optimizations SET improvement_score=$1, updated_at=now() WHERE id=$2 AND user_id=$3 RETURNING *',
      [improvement_score, id, user.id],
    );
    const data = rows[0];
    if (!data) return NextResponse.json({ error: 'Record not found' }, { status: 404 });
    return new Response(JSON.stringify(data), { status: 200 });
  } catch (error) {
    console.error('Error in prompt optimization PUT:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500 });
  }
}
