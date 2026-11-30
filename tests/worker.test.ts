import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runOnce } from '../worker/src/pipeline.ts';
import { memoryStore } from '../worker/src/store.ts';
import { b64uDecode, b64uEncode, encryptPayload, vapidAuthorization, type PushSubscriptionJSON } from '../worker/src/webpush.ts';
import { createWaterMask } from '../src/lib/waterMask.ts';
import type { BeachAlertRule } from '../src/state/prefs.ts';

const root = new URL('../', import.meta.url);
const feed = JSON.parse(readFileSync(new URL('tests/fixtures/acartia-current.json', root), 'utf8'));
const mask = createWaterMask(
  JSON.parse(readFileSync(new URL('public/geo/water-mask.json', root), 'utf8')),
  new Uint8Array(readFileSync(new URL('public/geo/water-mask.bin', root))),
);
const beaches = JSON.parse(readFileSync(new URL('public/beaches/index.json', root), 'utf8')).beaches;
const rule = (beachIds: string[], extra: Partial<BeachAlertRule> = {}): BeachAlertRule => ({
  id: 'r1', beachIds, population: 'any', minChance: 'likely', quietHours: [21, 7], createdAt: 0, enabled: true, ...extra,
});
const sub: PushSubscriptionJSON = { endpoint: 'https://push.example/abc', keys: { p256dh: 'x', auth: 'y' } };

test('cron run stores the feed and pushes one calm notice per group per beach', async () => {
  const store = memoryStore();
  await store.saveSubscriber({ subscription: sub, rules: [rule(['bush-point'])] }, '');
  const pushed: { title: string; body: string }[] = [];
  const deps = {
    store,
    fetchFeed: async () => feed,
    geo: async () => ({ mask, beaches }),
    push: async (_s: PushSubscriptionJSON, data: unknown) => { pushed.push(data as { title: string; body: string }); return 'sent' as const; },
    now: Date.parse('2026-11-02T22:00:00Z'),
  };
  const r1 = await runOnce(deps);
  assert.ok(r1.reports > 30);
  assert.equal(pushed.length, 1);
  assert.match(pushed[0].title, /could pass Bush Point/);
  assert.match(pushed[0].body, /estimate/i);
  assert.doesNotMatch(pushed[0].body, /hurry|rush|now!/i);
  // ten minutes later: no repeat
  await runOnce({ ...deps, now: deps.now + 10 * 60_000 });
  assert.equal(pushed.length, 1);
  assert.ok((await store.listSightings('2026-11-01T00:00:00Z')).length > 30);
});

test('quiet hours, other beaches and unsubscribed endpoints get nothing', async () => {
  const store = memoryStore();
  await store.saveSubscriber({ subscription: sub, rules: [rule(['owen-beach'])] }, '');
  await store.saveSubscriber({ subscription: { ...sub, endpoint: 'https://push.example/quiet' }, rules: [rule(['bush-point'], { quietHours: [0, 24] })] }, '');
  let n = 0;
  await runOnce({ store, fetchFeed: async () => feed, geo: async () => ({ mask, beaches }), push: async () => { n++; return 'sent'; }, now: Date.parse('2026-11-02T22:00:00Z') });
  assert.equal(n, 0);
});

test('a gone subscription is deleted', async () => {
  const store = memoryStore();
  await store.saveSubscriber({ subscription: sub, rules: [rule(['bush-point'])] }, '');
  await runOnce({ store, fetchFeed: async () => feed, geo: async () => ({ mask, beaches }), push: async () => 'gone', now: Date.parse('2026-11-02T22:00:00Z') });
  assert.equal((await store.listSubscribers()).length, 0);
});

// ---- Web Push crypto ------------------------------------------------------

test('VAPID JWT is ES256-signed by the VAPID key', async () => {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const pub = b64uEncode(await crypto.subtle.exportKey('raw', kp.publicKey));
  const d = (await crypto.subtle.exportKey('jwk', kp.privateKey)).d!;
  const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', { publicKey: pub, privateKey: d, subject: 'mailto:a@b.c' });
  const m = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
  assert.ok(m, header);
  const claims = JSON.parse(new TextDecoder().decode(b64uDecode(m[2])));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, b64uDecode(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`));
  assert.ok(ok);
  assert.equal(m[4], pub);
});

test('aes128gcm payload decrypts on the receiving side (RFC 8291)', async () => {
  // the browser's side: a subscription key pair and auth secret
  const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const uaPub = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const s: PushSubscriptionJSON = { endpoint: 'https://push.example/x', keys: { p256dh: b64uEncode(uaPub), auth: b64uEncode(auth) } };
  const msg = JSON.stringify({ title: 'Orcas could pass Bush Point', body: 'An estimate.' });
  const { body } = await encryptPayload(s, new TextEncoder().encode(msg));

  // parse the RFC 8188 header and decrypt as a browser would
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0);
  const idlen = body[20];
  const asPub = body.slice(21, 21 + idlen);
  const ct = body.slice(21 + idlen);
  assert.equal(rs, 4096);
  assert.equal(idlen, 65);
  const hkdf = async (saltB: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) => {
    const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: saltB, info }, k, n * 8));
  };
  const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
  const te = new TextEncoder();
  const info = new Uint8Array([...te.encode('WebPush: info\0'), ...uaPub, ...asPub]);
  const ikm = await hkdf(auth, ecdh, info, 32);
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  assert.equal(plain[plain.length - 1], 2, 'last-record delimiter');
  assert.equal(new TextDecoder().decode(plain.slice(0, -1)), msg);
});

test('history is rebuilt at most every 6 hours', async () => {
  const { refreshHistory } = await import('../worker/src/pipeline.ts');
  const store = memoryStore();
  const archive = JSON.parse(readFileSync(new URL('tests/fixtures/acartia-history-sample.json', root), 'utf8'));
  let fetches = 0;
  const fetchArchive = async () => { fetches++; return archive; };
  const t0 = Date.parse('2026-11-04T12:00:00Z');
  assert.equal(await refreshHistory(store, fetchArchive, t0), true);
  assert.equal(await refreshHistory(store, fetchArchive, t0 + 3_600_000), false);
  assert.equal(await refreshHistory(store, fetchArchive, t0 + 7 * 3_600_000), true);
  assert.equal(fetches, 2);
  assert.ok(JSON.parse((await store.getMeta('history'))!).length > 0);
});
