// Generates a VAPID key pair for Web Push (P-256).
// Public key → wrangler.toml VAPID_PUBLIC_KEY and the app's VITE_VAPID_PUBLIC_KEY.
// Private key → `wrangler secret put VAPID_PRIVATE_KEY` (never commit it).
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
const jwk = await crypto.subtle.exportKey('jwk', privateKey);
const b64u = (b) => Buffer.from(b).toString('base64url');
console.log('VAPID_PUBLIC_KEY =', b64u(raw));
console.log('VAPID_PRIVATE_KEY =', jwk.d);
