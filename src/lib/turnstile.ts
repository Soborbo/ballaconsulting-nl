/**
 * Cloudflare Turnstile. Public site key here; the secret is the Worker secret
 * TURNSTILE_SECRET_KEY. Both empty = no widget and no check (forms keep the
 * honeypot + origin check). Once the secret is set, every form submission
 * must carry a valid token.
 */
export const TURNSTILE_SITE_KEY = '0x4AAAAAAGUHr4eZyJVcHozz';

export async function verifyTurnstile(
  token: unknown,
  secret: string,
  ip: string | null,
): Promise<boolean> {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const data = (await res.json()) as { success?: boolean; hostname?: string };
    return data.success === true;
  } catch {
    return false;
  }
}
