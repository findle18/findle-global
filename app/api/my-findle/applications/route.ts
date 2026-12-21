// Rental applications (My Findle rentals).
// POST requires service consent (server-enforced); marketing consent is
// separate and optional. Only the allowlisted applicant fields are stored.
// Application questions are a PREVIEW DRAFT pending Ontario legal review
// (tenancy + human-rights + privacy) — no SIN, no card details, ever.
import { authedUser, json, err } from '../_helpers';

const ALLOWED_FIELDS = [
  'name',
  'email',
  'phone',
  'employment',
  'incomeBand',
  'moveInDate',
  'occupants',
  'pets',
  'message',
];

export async function GET(req: Request) {
  const { client, user } = await authedUser(req);
  if (!client || !user) return err('Sign in to see your applications', 401);
  const { data, error } = await client
    .from('my_findle_rental_applications')
    .select('id, rental_id, rental_title, status, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) return err('Could not load applications', 500);
  return json({ applications: data ?? [] });
}

export async function POST(req: Request) {
  try {
    const { client, user } = await authedUser(req);
    if (!client || !user) return err('Sign in to apply', 401);
    const body = await req.json();
    const rentalId = typeof body?.rentalId === 'string' ? body.rentalId : '';
    const rentalTitle = typeof body?.rentalTitle === 'string' ? body.rentalTitle : '';
    if (!rentalId || !rentalTitle) return err('Rental required', 400);
    if (body?.serviceConsent !== true) {
      // No-consent submission creates no application (release-checks rule).
      return err('Service consent is required to apply', 400);
    }
    const raw = body?.applicant && typeof body.applicant === 'object' ? body.applicant : {};
    const applicant: Record<string, unknown> = { marketingConsent: body?.marketingConsent === true };
    for (const key of ALLOWED_FIELDS) {
      if (typeof raw[key] === 'string' && raw[key].length <= 300) applicant[key] = raw[key];
    }
    if (typeof applicant.name !== 'string' || !applicant.name.trim()) {
      return err('Your name is required', 400);
    }
    if (typeof applicant.email !== 'string' || !applicant.email.includes('@')) {
      return err('A valid email is required', 400);
    }
    const { data, error } = await client
      .from('my_findle_rental_applications')
      .insert({ user_id: user.id, rental_id: rentalId, rental_title: rentalTitle, status: 'received', applicant })
      .select('id, rental_id, rental_title, status, created_at')
      .single();
    if (error || !data) return err('Could not save the application', 500);
    return json({ ok: true, application: data });
  } catch {
    return err('Bad request', 400);
  }
}
