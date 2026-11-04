# Orkin API (Cloudflare Worker)

What the Worker adds to the static app:

- **A cached feed.** It polls Acartia every 5 minutes, then normalizes and stores the reports in D1. The app reads `/api/sightings` instead of calling Acartia directly, so the API key stays on the server.
- **Push alerts.** When a subscriber's beach could see a group, it sends a Web Push notice. The app is not open on their phone at the time.

The Worker runs the same pure modules as the app (`src/data/providers/acartia.ts`, `src/lib/projection.ts`, `src/lib/beachScore.ts`, `src/lib/alerts.ts`). Its alerts therefore match the app's "Where to go".

Without the Worker, the app still works. It reads Acartia's public `/sightings/current` endpoint directly, and alerts only fire while the app is open.

## Deploy

Run these steps on your machine. Each needs a Cloudflare account.

```bash
cd worker
npm install
npx wrangler login

# 1. Database
npx wrangler d1 create orkin            # copy the database_id into wrangler.toml
npm run db:init

# 2. Push keys
npm run keys                            # prints VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY
#   put the public key in wrangler.toml [vars] VAPID_PUBLIC_KEY, then:
npx wrangler secret put VAPID_PRIVATE_KEY
#   set VAPID_SUBJECT in wrangler.toml to a contact address you own (mailto:…)

# 3. Optional: your Acartia token (acartia.io → Dashboard → Your Active Tokens → Create Token)
npx wrangler secret put ACARTIA_TOKEN

# 4. Point at the static site and allowed origins (wrangler.toml [vars] SITE_URL, ALLOWED_ORIGINS), then
npm run deploy
```

Then build the app against the Worker:

```bash
VITE_ORKIN_API=https://orkin-api.<you>.workers.dev \
VITE_VAPID_PUBLIC_KEY=<public key> \
npm run build      # in the repo root; publish dist/ to Cloudflare Pages
```

## Local

```bash
npm run db:init:local
npm run dev                          # http://localhost:8787
curl "http://localhost:8787/__scheduled?cron=*/5+*+*+*+*"   # run one poll
curl http://localhost:8787/api/health
```

## Routes

| Route | |
|---|---|
| `GET /api/sightings?since=ISO` | normalized orca reports, cached for 60 s |
| `GET /api/health` | when the feed was last polled, and how many reports it returned |
| `POST /api/subscribe` | `{ subscription, rules }`: stores a push subscription and its beach alert rules |
| `DELETE /api/subscribe` | `{ endpoint }`: deletes a subscription |

## What is stored

- Normalized reports, and the source record each came from (for provenance). Reports older than 14 days are deleted.
- Push subscriptions (endpoint and keys) with their rules. No names, emails or locations.
- For each subscriber, a key per group per beach, so the same notice is not sent twice within 2 hours.

Web Push uses WebCrypto (`src/webpush.ts`: VAPID and aes128gcm). It has no dependencies and is tested in `tests/worker.test.ts`.
