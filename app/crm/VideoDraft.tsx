'use client';
// Video message drafts (Phase 4): MediaRecorder record or file upload →
// private storage via the team-gated API → draft attached to the lead.
// Preview uses a short-lived signed URL; play/progress log watch events
// (team preview, honestly labelled). Nothing is sent to the lead.
import React, { useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { cardCls, headingStyle, labelCls, labelStyle } from './useCrmData';

async function authedFetch(body: BodyInit, isForm = false) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again.');
  const res = await fetch('/api/crm/phase4', {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, ...(isForm ? {} : { 'Content-Type': 'application/json' }) },
    body,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Request failed.');
  return j;
}

export default function VideoDraft({ contactId, contactName, onSaved }: {
  contactId: string; contactName: string; onSaved?: () => void;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [videoPath, setVideoPath] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const lastProgressRef = useRef(0);

  async function upload(blob: Blob, type: string) {
    const form = new FormData();
    form.set('contact_id', contactId);
    form.set('title', `Video for ${contactName}`);
    form.set('video', new File([blob], `video.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type }));
    const j = await authedFetch(form, true);
    setVideoPath(j.video_path);
    setMsg('Video draft attached to this lead (private storage, not sent).');
    onSaved?.();
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : 'video/mp4';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = async () => {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        setRecording(false);
        try { await upload(new Blob(chunksRef.current, { type: mime }), mime); }
        catch (err) { setMsg(err instanceof Error ? err.message : 'Upload failed.'); }
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setMsg('Recording… tap Stop to save the draft.');
    } catch {
      setMsg('Camera/microphone unavailable or permission denied — upload a video file instead.');
    }
  }

  async function preview() {
    if (!videoPath) return;
    try {
      const j = await authedFetch(JSON.stringify({ action: 'video_signed_url', video_path: videoPath }));
      setPreviewUrl(j.signed_url);
    } catch (err) { setMsg(err instanceof Error ? err.message : 'Could not preview.'); }
  }

  function logWatch(event: 'video_play' | 'video_progress', percent: number) {
    if (!videoPath) return;
    authedFetch(JSON.stringify({ action: 'video_watch', contact_id: contactId, video_path: videoPath, event, percent }))
      .catch(() => { /* watch logging is best-effort in preview */ });
  }

  const btn = 'rounded-full border border-[rgba(6,13,54,0.2)] bg-white px-4 py-2 text-sm font-semibold';
  return (
    <section className={cardCls} aria-label="Video message draft">
      <p className={labelCls} style={labelStyle}>Video message · draft only</p>
      <h2 className="mt-1 text-[18px] font-semibold text-[#060d36]" style={headingStyle}>Record a video for {contactName}</h2>
      <p className="mt-1 text-sm text-[#5B6B8C]">
        Saved to private storage and attached as a draft. Nothing is sent to the lead in Phase 4.
        Preview plays log watch events (team preview) on the lead timeline.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {recording
          ? <button className="rounded-full bg-red-700 text-white px-4 py-2 text-sm font-semibold" onClick={() => recorderRef.current?.stop()}>Stop + save draft</button>
          : <button className={btn} onClick={startRecording}>Record video</button>}
        <label className={btn + ' cursor-pointer'}>
          Upload video
          <input type="file" accept="video/webm,video/mp4,video/quicktime" className="hidden"
            aria-label="Upload video file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try { await upload(f, f.type || 'video/mp4'); }
              catch (err) { setMsg(err instanceof Error ? err.message : 'Upload failed.'); }
            }} />
        </label>
        {videoPath && <button className={btn} onClick={preview}>Preview (signed link)</button>}
      </div>
      {previewUrl && (
        <video src={previewUrl} controls className="mt-3 w-full max-w-md rounded-2xl bg-black"
          onPlay={() => logWatch('video_play', 0)}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (!v.duration) return;
            const pct = Math.floor((v.currentTime / v.duration) * 100);
            if (pct >= lastProgressRef.current + 25) { lastProgressRef.current = pct; logWatch('video_progress', pct); }
          }} />
      )}
      {msg && <p className="mt-3 text-sm text-[#0e7490]" role="status">{msg}</p>}
    </section>
  );
}
