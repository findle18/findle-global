'use client';
// Settings: team management (owner-only, server-checked) + shared
// scoring points saved server-side (crm_mkt_settings row, no migration)
// so phone/desktop/agents score the same. localStorage is only a cache.
import React, { useCallback, useEffect, useState } from 'react';
import { useCrmData, cardCls, headingStyle, labelCls, labelStyle, loadScorePoints } from '../useCrmData';
import { DEFAULT_SCORE_POINTS, type ScorePoints } from '../../../lib/crm-phase2';
import ChannelStatus from '../ChannelStatus';
import { Chip, SectionTitle, ViewMore, useViewMore } from '../ui';
import { workspaceApi } from '../WorkspaceWidgets';

const FIELDS: { key: keyof ScorePoints; label: string }[] = [
  { key: 'vipOrCallback', label: 'VIP registration / callback' },
  { key: 'timeframe0to3', label: 'Timeframe 0–3 months' },
  { key: 'timeframe3to6', label: 'Timeframe 3–6 months' },
  { key: 'budgetMatchesProject', label: 'Budget matches a listed project' },
  { key: 'preApproved', label: 'Mortgage pre-approved' },
  { key: 'downloadEach', label: 'Download (each)' },
  { key: 'downloadMax', label: 'Downloads cap' },
  { key: 'depositViewsDay', label: 'Deposit views 3+ in a day' },
  { key: 'calculatorRun', label: 'Calculator run' },
  { key: 'backThreeDays', label: 'Back 3 days in a row' },
  { key: 'replied', label: 'Replied to message' },
  { key: 'video75', label: 'Watched 75%+ video' },
  { key: 'inactive14', label: 'Inactive 14 days' },
  { key: 'inactiveWeek', label: 'Each further inactive week' },
];

export default function SettingsPage() {
  const d = useCrmData();
  const [points, setPoints] = useState<ScorePoints>(() => loadScorePoints());
  const [msg, setMsg] = useState<string | null>(null);
  const [role, setRole] = useState('');
  const [team, setTeam] = useState<any[]>([]);
  const [invite, setInvite] = useState({ email: '', role: 'agent', vertical: 'realty' });
  const membersView = useViewMore(team.length || d.members.length);
  const fieldsView = useViewMore(FIELDS.length);
  const isOwner = role === 'owner';

  const loadWorkspace = useCallback(async () => {
    try {
      const j = await workspaceApi('GET', undefined, 'shell');
      setRole(j.role || ''); setTeam(j.team || []);
      if (j.scoring?.points) setPoints({ ...DEFAULT_SCORE_POINTS, ...j.scoring.points });
    } catch (e: any) { setMsg(e.message); }
  }, []);
  useEffect(() => { loadWorkspace(); }, [loadWorkspace]);

  async function save(next: ScorePoints) {
    if (!isOwner) { setMsg('Scoring points are owner-only — ask Sam to change them.'); return; }
    try {
      const j = await workspaceApi('POST', { action: 'scoring_save', points: next });
      setPoints(j.points);
      try { window.localStorage.setItem('findle-crm-score-points', JSON.stringify(j.points)); } catch { /* cache */ }
      setMsg(j.note || 'Scoring points saved server-side.');
    } catch (e: any) { setMsg(e.message); }
  }

  const members = team.length ? team : d.members;
  return (
    <div className="space-y-5">
      <div>
        <p className={labelCls} style={labelStyle}>Settings</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Settings</h1>
        <p className="mt-2 rounded-2xl bg-[#EEF7FA] border border-[#BFE3EE] px-4 py-3 text-sm">Lead-scoring points are saved <b>server-side</b> — phone, desktop and every team member score leads the same.</p>
      </div>

      <ChannelStatus />

      <section className={cardCls} aria-label="Team">
        <SectionTitle index={1}>Team</SectionTitle>
        {members.length === 0
          ? <p className="mt-2 text-sm text-[#5B6B8C]">No team members visible.</p>
          : <ul className="mt-2 space-y-2 text-sm">{members.slice(0, membersView.shown).map((m: any) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{m.email || 'Member'}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <Chip label={`${m.role} · ${m.vertical}`} tintKey={m.role} />
                  {isOwner && m.role !== 'deactivated' && (
                    <>
                      <select defaultValue={m.role} aria-label={`Role for ${m.email}`}
                        className="rounded-full border border-[rgba(6,13,54,0.15)] px-2.5 py-1.5 text-[13px]"
                        onChange={async (e) => { try {
                          const j = await workspaceApi('POST', { action: 'team_update', memberId: m.id, role: e.target.value });
                          setMsg(j.note); loadWorkspace(); d.reload();
                        } catch (err: any) { setMsg(err.message); } }}>
                        <option value="owner">owner</option><option value="agent">agent</option><option value="broker">broker</option>
                      </select>
                      <select defaultValue={m.vertical} aria-label={`Vertical for ${m.email}`}
                        className="rounded-full border border-[rgba(6,13,54,0.15)] px-2.5 py-1.5 text-[13px]"
                        onChange={async (e) => { try {
                          const j = await workspaceApi('POST', { action: 'team_update', memberId: m.id, vertical: e.target.value });
                          setMsg(j.note); loadWorkspace();
                        } catch (err: any) { setMsg(err.message); } }}>
                        <option value="realty">realty</option><option value="finance">finance</option><option value="both">both</option>
                      </select>
                      <button className="rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] font-semibold text-red-800"
                        onClick={async () => { if (!confirm(`Deactivate ${m.email}? CRM access is removed. Reversible here; no data is deleted.`)) return;
                          try { const j = await workspaceApi('POST', { action: 'team_update', memberId: m.id, deactivate: true });
                            setMsg(j.note); loadWorkspace(); d.reload();
                          } catch (err: any) { setMsg(err.message); } }}>Deactivate</button>
                    </>)}
                  {isOwner && m.role === 'deactivated' && (
                    <button className="rounded-full bg-[#060d36] text-white px-3 py-1.5 text-[13px] font-semibold"
                      onClick={async () => { try {
                        const j = await workspaceApi('POST', { action: 'team_update', memberId: m.id, role: 'agent' });
                        setMsg(j.note); loadWorkspace(); d.reload();
                      } catch (err: any) { setMsg(err.message); } }}>Reactivate as agent</button>)}
                </span>
              </li>))}</ul>}
        <ViewMore state={membersView} total={members.length} noun="team members" />
        <p className="mt-3 text-[13px] text-[#5B6B8C]">
          Owner sees all contacts. Agents see own realty. Broker sees finance only. Enforced server-side + row-level security.
        </p>
        {isOwner && (
          <form className="mt-4 flex flex-wrap gap-2" aria-label="Add team member"
            onSubmit={async (e) => { e.preventDefault();
              try { const j = await workspaceApi('POST', { action: 'team_invite', ...invite });
                setMsg(j.note); setInvite({ email: '', role: 'agent', vertical: 'realty' }); loadWorkspace(); d.reload();
              } catch (err: any) { setMsg(err.message); } }}>
            <input value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })}
              placeholder="New member email" aria-label="New member email" type="email" required
              className="flex-1 min-w-[200px] rounded-full border border-[rgba(6,13,54,0.15)] px-4 py-2.5 text-sm outline-none focus:border-[#0e7490]" />
            <select value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })} aria-label="New member role"
              className="rounded-full border border-[rgba(6,13,54,0.15)] px-3 py-2.5 text-sm">
              <option value="agent">agent</option><option value="broker">broker</option><option value="owner">owner</option>
            </select>
            <select value={invite.vertical} onChange={(e) => setInvite({ ...invite, vertical: e.target.value })} aria-label="New member vertical"
              className="rounded-full border border-[rgba(6,13,54,0.15)] px-3 py-2.5 text-sm">
              <option value="realty">realty</option><option value="finance">finance</option><option value="both">both</option>
            </select>
            <button type="submit" className="rounded-full bg-[#060d36] text-white px-5 py-2.5 text-sm font-semibold">Add member</button>
            <p className="w-full text-[13px] text-[#5B6B8C]">If they already have a Findle account with this email, access activates now. If not, the invite is recorded as pending — no email is sent from here; they sign up first, then you add them again to activate.</p>
          </form>)}
        {!isOwner && role && <p className="mt-3 text-[13px] text-[#5B6B8C]">Team changes are owner-only.</p>}
      </section>

      <section className={cardCls} aria-label="Scoring points">
        <SectionTitle index={2}>Lead scoring points</SectionTitle>
        <p className="mt-1 text-[13px] text-[#5B6B8C]">Hot 80+, Warm 60–79, Cool under 60. Shared server-side{isOwner ? '' : ' — owner edits'}.</p>
        <div className="mt-4 grid sm:grid-cols-2 gap-3">
          {FIELDS.slice(0, fieldsView.shown).map((f) => (
            <label key={f.key} className="flex items-center justify-between gap-3 text-sm">
              <span>{f.label}</span>
              <input type="number" value={points[f.key]} aria-label={f.label} disabled={!isOwner}
                onChange={(e) => setPoints((p) => ({ ...p, [f.key]: Number(e.target.value) || 0 }))}
                className="w-24 rounded-xl border border-[rgba(6,13,54,0.15)] px-3 py-2 text-right outline-none focus:border-[#0e7490] disabled:opacity-60" />
            </label>
          ))}
        </div>
        <ViewMore state={fieldsView} total={FIELDS.length} noun="scoring fields" />
        {isOwner && (
          <div className="mt-4 flex gap-2">
            <button onClick={() => save(points)} className="rounded-full bg-[#060d36] text-white px-5 py-2.5 text-sm font-semibold">Save points (shared)</button>
            <button onClick={() => { setPoints(DEFAULT_SCORE_POINTS); save(DEFAULT_SCORE_POINTS); }}
              className="rounded-full border border-[rgba(6,13,54,0.2)] bg-white px-5 py-2.5 text-sm font-semibold">Reset to brief defaults</button>
          </div>)}
        {msg && <p className="mt-3 text-sm text-[#0e7490]" role="status">{msg}</p>}
      </section>
    </div>
  );
}
