import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function POST(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { prompt_type, original_prompt, generated_result, execution_time, success, error_message } = await request.json();

    const { data, error } = await db.from('prompt_history').insert({
      user_id: user.id,
      organization_id: user.organizationId,
      prompt_type,
      original_prompt,
      generated_result,
      execution_time,
      success,
      error_message
    }).select().single();

    if (error) {
      console.error('Error saving prompt history:', error);
      return new Response(JSON.stringify({ error: (error as Error).message }), { status: 500 });
    }

    return new Response(JSON.stringify({ id: data.id }), { status: 201 });
  } catch (error) {
    console.error('Error in prompt history API:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { user } = authenticate(request);
    if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const prompt_type = searchParams.get('prompt_type');
    const limit = searchParams.get('limit') || '10';

    const query = db
      .from('prompt_history')
      .select('*', { count: 'exact' })
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(parseInt(limit));

    if (prompt_type) query.eq('prompt_type', prompt_type);
    const { data, error } = await query;

    if (error) {
      console.error('Error fetching prompt history:', error);
      return new Response(JSON.stringify({ error: (error as Error).message }), { status: 500 });
    }

    return new Response(JSON.stringify(data), { status: 200 });
  } catch (error) {
    console.error('Error in prompt history GET:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500 });
  }
}
