# VK4ME desktop-style QR login bridge

This Worker implements the QR sequence used by a desktop VK client:
1. `auth.getAnonymToken`
2. `auth.getAuthCode` (returns the URL to encode as QR)
3. `auth.checkAuthCode` polling until approved/declined/expired

It deliberately does **not** embed VK Messenger's private app credentials. Configure your own VK application's credentials as Cloudflare settings.

## Cloudflare configuration

1. Create a Cloudflare Worker and paste `worker.js`.
2. Create a KV namespace and bind it as `FLOW_STORE`.
3. Add Worker variables:
   - `VK_CLIENT_ID`: your VK application ID
   - `VK_APP_SCOPE`: the numeric scope permitted for that application
4. Add a Worker Secret:
   - `VK_CLIENT_SECRET`: the secret for your own VK application
   - Never put this value in GitHub, the JAR/JAD, chat messages, or a QR code.
5. Deploy and open `https://YOUR-WORKER.workers.dev/health`. It should return `ok: true`.

## API used by the Nokia client

- POST `/api/create` returns `id`, `poll_key`, `auth_url`, `expires_in`.
- Nokia renders `auth_url` as a QR code.
- GET `/api/poll?id=...` with header `X-Poll-Key: ...` returns `pending`, `approved`, `declined`, `expired`, or (after approval) `complete` with `access_token`.
- Poll every 4–5 seconds. The client must stop polling on any terminal status.

## Important compatibility note

This is the desktop-style VK API flow, not VK ID's public OAuth 2.1 PKCE flow. The relevant `auth.*` methods are not documented as a stable public login API and VK may reject an app ID, app type, secret, or scope. The Worker does not claim compatibility until tested with the user's own VK application. Do not deploy or enter credentials if the VK developer cabinet does not explicitly provide the needed application secret and scope.

The Java ME app is not yet connected to these endpoints. Keep the existing manual token login until the Nokia-side network calls and token validation are implemented and tested.
