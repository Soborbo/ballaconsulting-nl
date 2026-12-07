import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { Resend } from 'resend';
import { trackServerError, buildErrorConfig } from '@/lib/errors/tracker-server';
import { WEBINAR, INVESTOR_TYPES, INTERESTS, TICKET_SIZES, TIMELINES } from '@/lib/webinar';
import { verifyTurnstile } from '@/lib/turnstile';

// Minimal D1 surface we use; avoids pulling in @cloudflare/workers-types.
interface D1Like {
  prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown> } };
}
type Env = { DB?: D1Like; RESEND_API_KEY?: string } & Record<string, unknown>;

const ALLOWED_ORIGINS = new Set([
  'https://ballaconsulting.com',
  'https://www.ballaconsulting.com',
]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORM_ID = 'webinar';
const FUNCTION_PATH = '/api/webinar';
const NOTIFY_TO = 'maria.balla@ballaconsulting.com';

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ').trim().slice(0, max) : '';
const isKey = <T extends object>(map: T, v: unknown): v is keyof T =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(map, v);

export const POST: APIRoute = async ({ request }) => {
  const e = env as unknown as Env;
  const errorConfig = buildErrorConfig(e as unknown as Record<string, string>);

  const origin = request.headers.get('origin');
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    await trackServerError('SRV-CORS-002', null, { origin }, errorConfig);
    return json(403, { error: 'Forbidden origin' });
  }
  if (!WEBINAR.open) return json(410, { error: 'Registration is closed' });

  let data: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
    data = parsed as Record<string, unknown>;
  } catch (err) {
    await trackServerError('SRV-PARSE-001', err, { contentType: request.headers.get('content-type') || 'unknown' }, errorConfig);
    return json(400, { error: 'Invalid request' });
  }

  // Honeypot: pretend success so bots learn nothing.
  if (clean(data.website, 200)) {
    await trackServerError('FORM-HONEY-001', null, { fieldValue: clean(data.website, 50) }, errorConfig);
    return json(200, { success: true, registrationUrl: null });
  }

  const turnstileSecret = (env as unknown as { TURNSTILE_SECRET_KEY?: string }).TURNSTILE_SECRET_KEY;
  if (turnstileSecret) {
    const ok = await verifyTurnstile(data.turnstileToken, turnstileSecret, request.headers.get('cf-connecting-ip'));
    if (!ok) {
      await trackServerError('TURN-VERIFY-001', null, { formId: FORM_ID, errorCodes: 'siteverify_rejected' }, errorConfig);
      return json(403, { error: 'Security check failed, please try again' });
    }
  }

  const name = clean(data.name, 200);
  const email = clean(data.email, 320).toLowerCase();
  const organisation = clean(data.organisation, 200);
  const country = clean(data.country, 100);
  const topics = clean(data.topics, 3000);
  const source = clean(data.source, 200);
  const interests = Array.isArray(data.interests)
    ? [...new Set(data.interests.filter((i): i is keyof typeof INTERESTS => isKey(INTERESTS, i)))]
    : [];

  const invalid =
    !name ? 'name'
    : !EMAIL_RE.test(email) ? 'email'
    : !isKey(INVESTOR_TYPES, data.investorType) ? 'investorType'
    : interests.length === 0 ? 'interests'
    : !isKey(TICKET_SIZES, data.ticketSize) ? 'ticketSize'
    : !isKey(TIMELINES, data.timeline) ? 'timeline'
    : null;
  if (invalid) {
    await trackServerError('FORM-ZOD-002', null, { fieldName: invalid, formId: FORM_ID }, errorConfig);
    return json(400, { error: 'Please complete all required fields', field: invalid });
  }
  if (data.privacy !== true) {
    await trackServerError('FORM-GDPR-001', null, { formId: FORM_ID }, errorConfig);
    return json(400, { error: 'Please accept the privacy policy', field: 'privacy' });
  }

  const investorType = data.investorType as keyof typeof INVESTOR_TYPES;
  const ticketSize = data.ticketSize as keyof typeof TICKET_SIZES;
  const timeline = data.timeline as keyof typeof TIMELINES;
  const marketing = data.marketing === true ? 1 : 0;

  // 1) Store first: the application must not be lost if email fails.
  if (!e.DB) {
    await trackServerError('SRV-ENV-001', new Error('D1 binding DB missing'), { varName: 'DB', functionPath: FUNCTION_PATH }, errorConfig);
    return json(500, { error: 'Registration is temporarily unavailable' });
  }
  try {
    await e.DB.prepare(
      `INSERT INTO webinar_applications
         (webinar_id, name, email, organisation, country, investor_type, interests, ticket_size, timeline, topics, marketing_consent, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (webinar_id, email) DO UPDATE SET
         name = excluded.name, organisation = excluded.organisation, country = excluded.country,
         investor_type = excluded.investor_type, interests = excluded.interests,
         ticket_size = excluded.ticket_size, timeline = excluded.timeline, topics = excluded.topics,
         marketing_consent = excluded.marketing_consent, source = excluded.source,
         updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
    )
      .bind(WEBINAR.id, name, email, organisation || null, country || null, investorType,
        interests.join(','), ticketSize, timeline, topics || null, marketing, source || null)
      .run();
  } catch (err) {
    await trackServerError('FORM-SUBMIT-001', err, { formId: FORM_ID, errorMessage: String(err).slice(0, 200) }, errorConfig);
    return json(500, { error: 'Registration failed, please try again' });
  }

  // 2) Notify Maria. A failure here is logged but does not fail the request (the row is saved).
  if (e.RESEND_API_KEY) {
    const lines = [
      `Webinar: ${WEBINAR.title} (${WEBINAR.dateLabel})`,
      '',
      `Name: ${name}`,
      `Email: ${email}`,
      `Organisation: ${organisation || '-'}`,
      `Country: ${country || '-'}`,
      `Investor type: ${INVESTOR_TYPES[investorType]}`,
      `Interests: ${interests.map((i) => INTERESTS[i]).join(', ')}`,
      `Ticket size: ${TICKET_SIZES[ticketSize]}`,
      `Timeline: ${TIMELINES[timeline]}`,
      `Future briefings by email: ${marketing ? 'yes' : 'no'}`,
      `Source: ${source || '-'}`,
      '',
      'Topics / questions:',
      topics || '-',
      '',
      WEBINAR.registrationUrl
        ? 'The applicant was shown the WebinarGeek registration link.'
        : 'Closed-door mode: reply to this email with the WebinarGeek link to approve.',
    ];
    try {
      const { error } = await new Resend(e.RESEND_API_KEY).emails.send({
        from: 'Balla Consulting <noreply@ballaconsulting.com>',
        to: NOTIFY_TO,
        replyTo: email,
        subject: `Webinar request: ${name} (${INVESTOR_TYPES[investorType]})`,
        text: lines.join('\n'),
      });
      if (error) {
        await trackServerError('RESEND-PAY-001', new Error(error.message || 'Resend error'), { statusCode: 0, errorBody: (error.message || '').slice(0, 200) }, errorConfig);
      }
    } catch (err) {
      await trackServerError('RESEND-NET-001', err, { errorMessage: String(err).slice(0, 200) }, errorConfig);
    }
  } else {
    await trackServerError('SRV-ENV-001', new Error('RESEND_API_KEY missing'), { varName: 'RESEND_API_KEY', functionPath: FUNCTION_PATH }, errorConfig);
  }

  return json(200, { success: true, registrationUrl: WEBINAR.registrationUrl || null });
};
