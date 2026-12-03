/**
 * VK ID QR bridge for the VK4ME Java ME client.
 *
 * Bind a Cloudflare KV namespace as FLOW_STORE and set VK_CLIENT_ID.
 * This worker keeps PKCE verifiers and OAuth results only temporarily.
 */
const FLOW_TTL = 600;

function b64url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function randomText(size) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return b64url(bytes);
}

async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return b64url(new Uint8Array(digest));
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

async function getFlow(env, id) {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(id || "")) return null;
  const raw = await env.FLOW_STORE.get("flow:" + id);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (_) { return null; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.FLOW_STORE || !env.VK_CLIENT_ID) return json({ error: "Worker is not configured" }, 500);

    if (url.pathname === "/health") {
      return json({ ok: true, service: "vk4me-qr-bridge" });
    }

    if (url.pathname === "/api/create" && request.method === "POST") {
      const id = await randomText(24);
      const pollKey = await randomText(32);
      const verifier = await randomText(48);
      const state = await randomText(24);
      const challenge = await sha256Base64Url(verifier);
      const flow = {
        status: "pending",
        pollKey: pollKey,
        verifier: verifier,
        state: state,
        created: Date.now()
      };
      await env.FLOW_STORE.put("flow:" + id, JSON.stringify(flow), { expirationTtl: FLOW_TTL });
      return json({
        id: id,
        poll_key: pollKey,
        qr_url: url.origin + "/open?id=" + encodeURIComponent(id),
        expires_in: FLOW_TTL
      });
    }

    if (url.pathname === "/open" && request.method === "GET") {
      const id = url.searchParams.get("id");
      const flow = await getFlow(env, id);
      if (!flow || flow.status !== "pending") return new Response("Сеанс входа истёк. Создайте новый QR-код.", { status: 410 });
      const redirectUri = url.origin + "/callback";
      await env.FLOW_STORE.put("state:" + flow.state, id, { expirationTtl: FLOW_TTL });
      const auth = new URL("https://id.vk.ru/authorize");
      auth.searchParams.set("response_type", "code");
      auth.searchParams.set("client_id", env.VK_CLIENT_ID);
      auth.searchParams.set("redirect_uri", redirectUri);
      auth.searchParams.set("state", flow.state);
      auth.searchParams.set("code_challenge", await sha256Base64Url(flow.verifier));
      auth.searchParams.set("code_challenge_method", "S256");
      return Response.redirect(auth.toString(), 302);
    }

    if (url.pathname === "/callback" && request.method === "GET") {
      const id = url.searchParams.get("state") ? null : url.searchParams.get("id");
      // State is used to locate the pending flow without exposing its poll key.
      const returnedState = url.searchParams.get("state");
      const code = url.searchParams.get("code");
      const deviceId = url.searchParams.get("device_id");
      if (!returnedState || !code || !deviceId) {
        return new Response("VK ID не вернул все параметры авторизации. Закройте страницу и создайте новый QR-код.", { status: 400 });
      }
      // KV does not support indexed lookup, so the flow id is carried in a short-lived
      // state-to-id record created during /open.
      const mappedId = await env.FLOW_STORE.get("state:" + returnedState);
      const flowId = mappedId || id;
      const flow = await getFlow(env, flowId);
      if (!flow || flow.status !== "pending" || flow.state !== returnedState) {
        return new Response("Сеанс входа не найден или истёк. Создайте новый QR-код.", { status: 410 });
      }

      const tokenUrl = new URL("https://id.vk.ru/oauth2/auth");
      tokenUrl.searchParams.set("grant_type", "authorization_code");
      tokenUrl.searchParams.set("code_verifier", flow.verifier);
      tokenUrl.searchParams.set("redirect_uri", url.origin + "/callback");
      tokenUrl.searchParams.set("client_id", env.VK_CLIENT_ID);
      tokenUrl.searchParams.set("device_id", deviceId);
      tokenUrl.searchParams.set("state", flow.state);
      const body = new URLSearchParams();
      body.set("code", code);
      const tokenResponse = await fetch(tokenUrl.toString(), {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: body.toString()
      });
      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok || !tokenData.access_token) {
        return new Response("VK ID не выдал токен. Проверьте Redirect URL и настройки приложения.", { status: 502 });
      }
      flow.status = "complete";
      flow.token = tokenData;
      delete flow.verifier;
      await env.FLOW_STORE.put("flow:" + flowId, JSON.stringify(flow), { expirationTtl: 180 });
      return new Response("Вход подтверждён. Вернитесь к Nokia 5730 — приложение завершит вход автоматически.", {
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (url.pathname === "/api/poll" && request.method === "GET") {
      const id = url.searchParams.get("id");
      const flow = await getFlow(env, id);
      if (!flow) return json({ status: "expired" }, 410);
      const suppliedKey = request.headers.get("x-poll-key") || "";
      if (!suppliedKey || suppliedKey !== flow.pollKey) return json({ error: "Unauthorized" }, 401);
      if (flow.status !== "complete") return json({ status: "pending" });
      const result = flow.token;
      flow.status = "delivered";
      delete flow.token;
      delete flow.pollKey;
      await env.FLOW_STORE.put("flow:" + id, JSON.stringify(flow), { expirationTtl: 60 });
      return json({ status: "complete", token: result });
    }

    return new Response("Not found", { status: 404 });
  }
};
