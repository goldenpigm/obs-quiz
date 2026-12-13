export const COOKIE = 'oq_admin';
export const SESSION_MS = 60 * 60 * 1000;

const enc = new TextEncoder();
async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export async function checkPin(input: string, pin: string, secret: string): Promise<boolean> {
  if (!pin || !secret) return false;
  return sameBytes(await hmac(secret, 'pin:' + input), await hmac(secret, 'pin:' + pin));
}

export async function makeSession(secret: string, now = Date.now()): Promise<string> {
  const exp = String(now + SESSION_MS);
  return `${exp}.${hex(await hmac(secret, 'session:' + exp))}`;
}
export async function verifySession(value: string | null | undefined, secret: string, now = Date.now()): Promise<boolean> {
  if (!value || !secret) return false;
  const [exp, sig] = value.split('.');
  if (!exp || !sig || !/^\d{10,16}$/.test(exp) || Number(exp) <= now) return false;
  return sameBytes(enc.encode(sig), enc.encode(hex(await hmac(secret, 'session:' + exp))));
}

export function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
export const sessionCookie = (value: string, secure: boolean) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${SESSION_MS / 1000}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
export const clearCookie = (secure: boolean) => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;

export async function isAdmin(req: Request, secret: string): Promise<boolean> {
  return verifySession(readCookie(req.headers.get('Cookie'), COOKIE), secret);
}
