// AI Search Visibility API — team-gated, Supabase persistence (Dec 14, 2026).
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { SEED_QUESTIONS } from '../../../../lib/ai-visibility';
async function member(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return null;
  const svc = serviceRoleClient(); if (!svc) return null;
  const { data: m } = await svc.from('crm_team_members').select('user_id').eq('user_id', data.user.id).maybeSingle();
  return m ? { user: data.user, svc } : null;
}
async function seed(svc: any) {
  let { data: camp } = await svc.from('ai_vis_campaigns').select('*').eq('name', 'Ontario pre-construction buyer questions').maybeSingle();
  if (!camp) { const r = await svc.from('ai_vis_campaigns').insert({ name: 'Ontario pre-construction buyer questions' }).select().single(); camp = r.data; }
  if (!camp) return null;
  const { data: existing } = await svc.from('ai_vis_questions').select('text').eq('campaign_id', camp.id);
  const have = new Set((existing || []).map((x: any) => x.text));
  const missing = SEED_QUESTIONS.filter(q => !have.has(q.text)).map(q => ({ campaign_id: camp.id, text: q.text, city: q.city, intent: q.intent, tags: q.tags }));
  if (missing.length) await svc.from('ai_vis_questions').insert(missing);
  return camp;
}
export async function GET(req: Request) {
  const ctx = await member(req);
  if (!ctx) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const camp = await seed(ctx.svc);
  if (!camp) return NextResponse.json({ error: 'Storage unavailable — migration pending.' }, { status: 503 });
  const [q, o, t] = await Promise.all([
    ctx.svc.from('ai_vis_questions').select('*').eq('campaign_id', camp.id).order('created_at'),
    ctx.svc.from('ai_vis_observations').select('*').eq('is_test', false).order('created_at', { ascending: false }).limit(500),
    ctx.svc.from('ai_vis_tasks').select('*').order('created_at', { ascending: false }).limit(200),
  ]);
  return NextResponse.json({
    questions: (q.data || []).map((r: any) => ({ id: r.id, text: r.text, city: r.city, intent: r.intent, tags: r.tags || [], paused: !!r.paused })),
    observations: (o.data || []).map((r: any) => ({ id: r.id, questionId: r.question_id, questionText: r.question_text, engine: r.engine, date: r.observed_on, outcome: r.outcome, answer: r.answer || '', citations: r.citations || [], language: r.language, market: r.market, mode: r.search_mode, capture: r.capture || 'manual', test: !!r.is_test })),
    tasks: (t.data || []).map((r: any) => ({ id: r.id, reason: r.reason, edit: r.suggested_edit, owner: r.owner || 'Sam', status: r.status, recheck: r.recheck_date || '', url: r.url || '' })),
  });
}
export async function POST(req: Request) {
  const ctx = await member(req);
  if (!ctx) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const svc = ctx.svc;
  try {
    if (b.action === 'observation') {
      const o = b.observation;
      if (!o?.questionText || !o?.engine || !o?.date) return NextResponse.json({ error: 'Missing fields.' }, { status: 400 });
      if (o.outcome === 'answer' && !String(o.answer || '').trim()) return NextResponse.json({ error: 'Paste the complete answer or choose no-answer.' }, { status: 400 });
      const { data, error } = await svc.from('ai_vis_observations').insert({
        question_id: /^[0-9a-f-]{36}$/.test(o.questionId || '') ? o.questionId : null,
        question_text: o.questionText, engine: o.engine, observed_on: o.date,
        outcome: o.outcome === 'no_answer' ? 'no_answer' : 'answer',
        answer: o.outcome === 'answer' ? o.answer : '', citations: o.citations || [],
        language: o.language || 'en', market: o.market || 'Ontario, Canada', search_mode: o.mode || null,
        capture: 'manual', is_test: false, created_by: ctx.user.id,
      }).select().single();
      if (error) throw error;
      return NextResponse.json({ ok: true, id: data.id });
    }
    if (b.action === 'question-update') {
      const { error } = await svc.from('ai_vis_questions').update({ text: b.text, paused: !!b.paused }).eq('id', b.id);
      if (error) throw error; return NextResponse.json({ ok: true });
    }
    if (b.action === 'question-duplicate') {
      const camp = await seed(svc);
      const { data: src } = await svc.from('ai_vis_questions').select('*').eq('id', b.id).single();
      if (!src || !camp) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
      const { error } = await svc.from('ai_vis_questions').insert({ campaign_id: camp.id, text: src.text, city: src.city, intent: src.intent, tags: src.tags });
      if (error) throw error; return NextResponse.json({ ok: true });
    }
    if (b.action === 'task-create') {
      const t = b.task;
      const { error } = await svc.from('ai_vis_tasks').insert({ reason: t.reason, suggested_edit: t.edit, owner: t.owner || 'Sam', status: 'open', url: t.url || null });
      if (error) throw error; return NextResponse.json({ ok: true });
    }
    if (b.action === 'task-status') {
      const { error } = await svc.from('ai_vis_tasks').update({ status: b.status }).eq('id', b.id);
      if (error) throw error; return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e: any) { return NextResponse.json({ error: e.message || 'Save failed.' }, { status: 500 }); }
}
