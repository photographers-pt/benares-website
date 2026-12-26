/* Passwords for /conta/. Optional: the code by email always works, so whoever forgets one logs in with a code and picks another.
   Stored as `rounds$salt$hash`: PBKDF2-SHA256, chained, because Cloudflare allows at most 100,000 iterations per call */
const EACH = 100000, ROUNDS = 6;
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const clean = text => text.normalize('NFKC');         // the same letters typed on another phone or computer

async function stretch(password, salt, rounds) {
  let secret = new TextEncoder().encode(clean(password));
  for (let i = 0; i < rounds; i++) {
    const key = await crypto.subtle.importKey('raw', secret, 'PBKDF2', false, ['deriveBits']);
    secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: EACH }, key, 256));
  }
  return hex(secret);
}

export async function hashPassword(password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return `${ROUNDS}$${salt}$${await stretch(password, salt, ROUNDS)}`;
}

// Without a stored one it does the same work and says no, so the time it takes doesn't tell who has an account
export async function rightPassword(password, stored) {
  const [rounds, salt, hash] = (stored || `${ROUNDS}$none$${'0'.repeat(64)}`).split('$');
  const got = await stretch(password, salt, Number(rounds));
  let d = got.length ^ hash.length;
  for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return d === 0 && !!stored;
}

export const MAX_PASSWORD = 200;
const COMMON = ['password', 'passw0rd', 'palavrapasse', 'palavra-passe', 'contraseña', 'qwertyui', 'qwertyuiop', 'qwerty123', 'iloveyou', '1q2w3e4r', '1qaz2wsx', 'abcd1234', 'abc12345', 'benares1', 'benares123', 'clubbenares', 'thebenaresclub', 'benaresclub', 'sunshine', 'princess', 'football', 'superman', 'portugal', 'lisboa123', 'benfica1', 'sporting', 'password1', 'password123'];
export function weakPassword(password, email) {
  const p = clean(password), low = p.toLowerCase();
  if ([...p].length < 8) return 'short_password';
  return p.length > MAX_PASSWORD || COMMON.includes(low) || new Set(low).size < 3 || '01234567890123456789'.includes(low) || '98765432109876543210'.includes(low)
    || low === email || low === email.split('@')[0] ? 'weak_password' : '';
}
