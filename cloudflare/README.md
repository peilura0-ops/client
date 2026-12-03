# VK4ME QR bridge — Cloudflare Worker

## Cloudflare setup

1. Open Worker `dry-poetry-fa7a`.
2. Create a KV namespace and bind it to this Worker as `FLOW_STORE`.
3. Add a plain-text Worker variable `VK_CLIENT_ID` with the VK ID application ID.
4. Register this exact callback URL in VK ID Web platform settings:
   `https://dry-poetry-fa7a.peilura0.workers.dev/callback`
5. Add Worker variable `VK_REDIRECT_URI` with that exact same URL.
6. Replace the Worker editor source with `cloudflare/worker.js` from this repository and deploy.
7. Test `https://dry-poetry-fa7a.peilura0.workers.dev/health`. It should return `ok: true`, `kv_configured: true`, and `app_configured: true`.

For this project, the public VK ID application ID supplied by the user is `54923750`. Do not add a client secret, account password, access token, or poll key to GitHub.

## Flow

- `POST /api/create` creates a short-lived PKCE session and returns `id`, `poll_key`, `auth_url`, and `expires_in`.
- Nokia shows `auth_url` as a QR code.
- VK ID redirects to `/callback`; the Worker validates `state` and exchanges the authorization code using the stored PKCE verifier.
- Nokia polls `GET /api/poll?id=...` with the `X-Poll-Key` header and receives the token once.

The Nokia client on branch `fix-token-login` has the QR bridge client and reads the Worker URL from the QR login screen.

## Compatibility note

This is VK ID OAuth Authorization Code + PKCE, not the undocumented private QR mechanism used by some desktop clients. The returned VK ID access token may not support every legacy VK API method used by the app. Keep manual-token login as fallback until the end-to-end Nokia test succeeds.

The callback URI must exactly match the Redirect URL registered in VK ID.
