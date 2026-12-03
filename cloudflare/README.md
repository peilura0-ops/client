# VK4ME QR bridge — Cloudflare Worker

This Worker connects the Nokia Java ME QR screen to the official VK ID OAuth 2.1 Authorization Code flow with PKCE.

## Cloudflare setup

1. Open the existing Worker and replace its source with `worker.js`.
2. Create a KV namespace and bind it to this Worker with the binding name `FLOW_STORE`.
3. Add a plain-text Worker variable `VK_CLIENT_ID` with the VK ID application ID.
4. The callback address is `https://YOUR-WORKER.workers.dev/callback`.
5. In the VK ID application cabinet, configure the Web platform and register that exact callback address as the Redirect URL.
6. If the VK ID cabinet requires a custom redirect, add Worker variable `VK_REDIRECT_URI` with the exact same URL.
7. Deploy, then open `/health`. It should return `ok: true`, `kv_configured: true`, and `app_configured: true`.

No VK client secret is required by this PKCE flow. Never put passwords, access tokens, client secrets, or poll keys in the Git repository.

## Endpoints

- `POST /api/create` creates a short-lived PKCE session and returns `id`, `poll_key`, `auth_url`, and `expires_in`.
- The QR code opens the official VK ID authorization page.
- VK ID redirects to `/callback`; the Worker checks `state` and exchanges `code` using the stored PKCE verifier.
- `GET /api/poll?id=...` with the `X-Poll-Key` header lets Nokia retrieve the result once.

The Nokia client already calls these create/poll endpoints and displays the returned `auth_url` as a QR code.

## Important compatibility note

This is official VK ID OAuth, not the undocumented private QR mechanism used by some desktop clients. The VK ID access token may not provide every permission expected by the legacy VK API client. After the first successful login, the app must validate the token against its API calls. Keep the existing manual-token login until that test succeeds.

The callback URI must exactly match the Redirect URL registered in VK ID. Do not use `https://google.com` as the callback.
