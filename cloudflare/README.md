# VK4ME QR bridge (Cloudflare Worker)

This is the temporary OAuth 2.1 + PKCE bridge for the Nokia Java ME client.

## Cloudflare setup

1. Create a Cloudflare Worker and paste `worker.js`.
2. Create a KV namespace and bind it to the Worker as `FLOW_STORE`.
3. Add a Worker variable `VK_CLIENT_ID` with the VK ID app ID.
4. Deploy the Worker. Open `https://YOUR-WORKER.workers.dev/health`; it should return `{"ok":true,...}`.
5. In the VK ID app settings, set the exact Redirect URL to:
   `https://YOUR-WORKER.workers.dev/callback`
   Use the actual deployed hostname, not the example hostname.
6. Keep the Worker URL private only insofar as convenient; the poll key is a per-login secret and must never be committed.

## Flow

- Nokia will POST to `/api/create`; it receives a one-time flow ID, poll key, and QR URL.
- The iPhone scans the QR URL, which redirects to the official VK ID authorization page.
- VK ID returns to `/callback`; the Worker validates state and exchanges the code using PKCE.
- Nokia polls `/api/poll?id=...` with the `X-Poll-Key` header and receives the temporary token result.

The Worker stores the pending verifier and the completed token response in KV with short expirations. The completed response is delivered to the Nokia client and then marked delivered. Do not log request headers or token responses.

## Important

- This Worker source is a backend component, not yet connected to the Java ME client.
- Do not use `https://google.com` as the callback. Replace it with the deployed Worker callback URL in VK ID settings.
- VK ID app platform/redirect settings must permit the chosen web redirect. If VK rejects it, follow the exact platform requirements shown in the VK ID cabinet.
- Keep the existing manual token login until the Nokia-side polling and token validation are built and tested.
- Never put a VK service key, client secret, access token, or poll key in the Git repository.
