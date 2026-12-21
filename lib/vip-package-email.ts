// VIP package email (Repair R2) — premium Findle voice: short, punchy,
// data-backed, luxury without arrogance. Signature is the Sales Team,
// never a personal name (public-copy rule, Dec 17). Legal brokerage footer
// on every send. Only VERIFIED figures render: a field that is not
// verified is omitted, never invented; every figure carries
// "confirm with the builder". Pure builder — sending stays with the
// existing supervised path (lead-notify.py mirrors this template).
export interface VipPackageFacts {
  projectName: string;
  city?: string;
  projectUrl: string; // findle.global project page
  priceText?: string; // verified only, e.g. "$889,990"
  depositText?: string; // verified only, e.g. "$100,000 total deposit"
  closingText?: string; // verified only, e.g. "Nov–Dec 2027"
  incentivesText?: string; // verified only, e.g. "$10,000 in upgrades"
  floorplanUrl?: string;
  packageUrl?: string; // Drive/package link where available
}
export interface VipPackageEmail {
  subject: string;
  preheader: string;
  text: string;
  html: string;
}

const SALES_PHONE = '905-805-4955';
const LEGAL_FOOTER =
  'Findle Global · Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage. ' +
  'Prices, deposits, incentives and closing dates are builder-published, subject to change, ' +
  'and must be confirmed with the builder. Not intended to solicit buyers or sellers under written agreement.';

function bullets(f: VipPackageFacts): string[] {
  const b: string[] = [];
  if (f.priceText) b.push(`Price — ${f.priceText}`);
  if (f.depositText) b.push(`Deposit — ${f.depositText}`);
  if (f.closingText) b.push(`Closing — ${f.closingText}`);
  if (f.incentivesText) b.push(`Incentive — ${f.incentivesText}`);
  return b;
}

export function buildVipPackageEmail(
  name: string,
  f: VipPackageFacts,
): VipPackageEmail {
  const first = (name || 'there').trim().split(/\s+/)[0] || 'there';
  const where = f.city ? `, ${f.city}` : '';
  const subject = `Your VIP package: ${f.projectName}${where}`;
  const preheader = f.priceText
    ? `${f.priceText}${f.depositText ? ` · ${f.depositText}` : ''}${f.closingText ? ` · Closing ${f.closingText}` : ''}. Early access inside.`
    : 'Early access, floor plans and next steps inside.';
  const bl = bullets(f);
  const talkUrl = `https://www.findle.global/talk-to-sam?project=${encodeURIComponent(f.projectName)}`;

  const text = [
    `Hi ${first},`,
    '',
    `You're in. VIP access: ${f.projectName}${where}.`,
    'Early access. Maximum value. No noise.',
    '',
    ...(bl.length ? ['The numbers that matter:', ...bl.map((x) => `• ${x}`), ''] : []),
    `View your package: ${f.packageUrl ?? f.projectUrl}`,
    ...(f.floorplanUrl ? [`Floor plans: ${f.floorplanUrl}`] : []),
    `Project page: ${f.projectUrl}`,
    '',
    'Next step is simple: reply to this email, or talk to the Sales Team',
    `and we will confirm current availability, pricing and incentives`,
    `directly with the builder before you commit to anything.`,
    '',
    `Talk to Sales Team: ${talkUrl}`,
    `Call Sales: ${SALES_PHONE} · WhatsApp: https://wa.me/19058054955`,
    '',
    'Explore Findle:',
    'Pre-construction: https://www.findle.global/directory',
    'Resale MLS®: https://www.findle.global/mls',
    'Finance: https://www.findle.global/finance',
    'Saved homes: https://www.findle.global/my',
    'Email preferences / unsubscribe: reply UNSUBSCRIBE or manage at https://www.findle.global/my',
    'Instagram: https://www.instagram.com/findle.global/ · Facebook: https://www.facebook.com/profile.php?id=61579885229639',
    '',
    '— Sales Team, Findle',
    '',
    LEGAL_FOOTER,
    'You received this because you requested VIP access on findle.global.',
  ].join('\n');

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!doctype html><html><body style="margin:0;background:#F4F7F9;font-family:Arial,Helvetica,sans-serif;color:#0B1533">
<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>
<div style="max-width:600px;margin:0 auto;padding:28px 20px">
  <div style="background:#0B1533;border-radius:20px;padding:32px 28px;color:#fff;border-bottom:4px solid #42E5F7">
    <img src="https://www.findle.global/assets/findle-logo.jpg" alt="Findle" width="150" style="display:block;background:#fff;border-radius:10px;padding:6px 10px;margin-bottom:18px">
    <div style="font-size:12px;letter-spacing:2px;font-weight:800;color:#42E5F7">FINDLE VIP ACCESS</div>
    <h1 style="margin:10px 0 6px;font-size:30px;line-height:1.15">${esc(f.projectName)}${esc(where)}</h1>
    <p style="margin:0;font-size:16px;color:#D7E3EE">Early access. Maximum value. No noise.</p>
  </div>
  <div style="background:#fff;border-radius:20px;padding:28px;margin-top:16px">
    <p style="margin:0 0 14px;font-size:16px">Hi ${esc(first)} — you're in.</p>
    ${bl.length ? `<p style="margin:0 0 8px;font-weight:800">The numbers that matter</p><ul style="margin:0 0 18px;padding-left:18px;line-height:1.7;font-size:15px">${bl.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p style="margin:0 0 20px">
      <a href="${esc(f.packageUrl ?? f.projectUrl)}" style="display:inline-block;background:#0A8EA3;color:#fff;font-weight:800;text-decoration:none;padding:13px 22px;border-radius:999px">View package</a>
      <a href="${esc(talkUrl)}" style="display:inline-block;margin-left:8px;border:2px solid #0B1533;color:#0B1533;font-weight:800;text-decoration:none;padding:11px 20px;border-radius:999px">Talk to Sales Team</a>
    </p>
    ${f.floorplanUrl ? `<p style="margin:0 0 10px;font-size:15px">Floor plans: <a href="${esc(f.floorplanUrl)}">${esc(f.floorplanUrl)}</a></p>` : ''}
    <p style="margin:0 0 10px;font-size:15px">Project page: <a href="${esc(f.projectUrl)}">${esc(f.projectUrl)}</a></p>
    <p style="margin:0;font-size:15px;line-height:1.6">Reply to this email or call Sales at ${SALES_PHONE} — we confirm current availability, pricing and incentives directly with the builder before you commit to anything.</p>
    <p style="margin:20px 0 0;font-size:15px">— Sales Team, Findle</p>
    <p style="margin:18px 0 0;font-size:14px;line-height:1.9">
      <a href="${esc(f.projectUrl)}">Project</a> ·
      <a href="${esc(f.floorplanUrl ?? f.projectUrl)}">Floor plans</a> ·
      <a href="${esc(f.projectUrl)}">Pricing &amp; deposit</a> ·
      <a href="${esc(talkUrl)}">Book a consultation</a><br>
      <a href="https://wa.me/19058054955">WhatsApp Sales</a> ·
      <a href="tel:+19058054955">Call Sales ${SALES_PHONE}</a><br>
      <a href="https://www.findle.global/directory">Pre-construction</a> ·
      <a href="https://www.findle.global/mls">Resale MLS®</a> ·
      <a href="https://www.findle.global/finance">Finance</a> ·
      <a href="https://www.findle.global/my">Saved homes</a><br>
      <a href="https://www.instagram.com/findle.global/">Instagram</a> ·
      <a href="https://www.facebook.com/profile.php?id=61579885229639">Facebook</a> ·
      <a href="https://www.findle.global/my">Email preferences / unsubscribe</a>
    </p>
  </div>
  <p style="font-size:12px;line-height:1.6;color:#63758D;margin:18px 4px 0">${esc(LEGAL_FOOTER)}<br>You received this because you requested VIP access on findle.global.</p>
</div></body></html>`;

  return { subject, preheader, text, html };
}

/** Dry-run fixture (Sam, Dec 18): verified Enclave figures. No send. */
export const ENCLAVE_DRY_RUN: VipPackageFacts = {
  projectName: 'The Enclave',
  city: 'Milton',
  projectUrl: 'https://www.findle.global/projects/the-enclave-milton',
  priceText: '$889,990',
  depositText: '$100,000 total deposit',
  closingText: 'Nov–Dec 2027',
  incentivesText: '$10,000 in upgrades',
};
