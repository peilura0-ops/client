/**
 * VK4ME Nokia QR login bridge using VK's desktop-style QR flow.
 *
 * Required Cloudflare bindings/vars:
 *   FLOW_STORE      KV namespace
 *   VK_CLIENT_ID    your own VK application ID
 *   VK_CLIENT_SECRET  Worker Secret (never commit this value)
 *   VK_APP_SCOPE    numeric scope configured for your VK app
 * Optional:
 *   VK_API_VERSION  defaults to 5.238
 *
 * This flow uses VK API auth.getAnonymToken, auth.getAuthCode and
 * auth.checkAuthCode. It is an undocumented/desktop-style flow and may
 * be restricted by VK app type or policy. It does not use VK Messenger's
 * private app credentials.
 */
const FLOW_TTL = 300;
const RESULT_TTL = 120;
const DEFAULT_API_VERSION = "5.238";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function b64url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function randomText(size) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return b64url(bytes);
}

async function vkMethod(env, method, params, origin) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) body.set(key, String(value));
  }
  body.set("v", env.VK_API_VERSION || DEFAULT_API_VERSION);
  const headers = { "content-type": "application/x-www-form-urlencoded" };
  if (origin) headers["X-Origin"] = origin;
  const response = await fetch("https://api.vk.com/method/" + method, {
    method: "POST",
    headers,
    body: body.toString()
  });
  const data = await response.json();
  if (!response.ok || data.error) {
    const error = data.error || { error_msg: "VK API HTTP " + response.status };
    throw new Error(method + ": " + (error.error_msg || "VK API error") + " (" + (error.error_code || response.status) + ")");
  }
  if (!data.response) throw new Error(method + ": VK returned an empty response");
  return data.response;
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
    if (!env.FLOW_STORE || !env.VK_CLIENT_ID || !env.VK_CLIENT_SECRET || env.VK_APP_SCOPE === undefined) {
      return json({ error: "Worker configuration is incomplete" }, 500);
    }

    if (url.pathname === "/health") {
      return json({ ok: true, service: "vk4me-desktop-qr-bridge" });
    }

    if (url.pathname === "/api/create" && request.method === "POST") {
      try {
        const anonymous = await vkMethod(env, "auth.getAnonymToken", {
          client_id: env.VK_CLIENT_ID,
          client_secret: env.VK_CLIENT_SECRET
        });
        if (!anonymous.token) throw new Error("VK did not return anonymous token");

        const auth = await vkMethod(env, "auth.getAuthCode", {
          client_id: env.VK_CLIENT_ID,
          scope: env.VK_APP_SCOPE,
          anonymous_token: anonymous.token,
          device_name: "VK4ME Nokia 5730"
        }, "https://vk.com");

        if (!auth.auth_url || !auth.auth_hash) throw new Error("VK did not return QR authorization data");

        const id = randomText(24);
        const pollKey = randomText(32);
        const expires = Math.max(60, Math.min(Number(auth.expires_in) || FLOW_TTL, FLOW_TTL));
        await env.FLOW_STORE.put("flow:" + id, JSON.stringify({
          status: "pending",
          pollKey,
          anonymousToken: anonymous.token,
          authHash: auth.auth_hash
        }), { expirationTtl: expires });

        return json({
          id,
          poll_key: pollKey,
          auth_url: auth.auth_url,
          expires_in: expires
        });
      } catch (error) {
        return json({ error: String(error && error.message || error) }, 502);
      }
    }

    if (url.pathname === "/api/poll" && request.method === "GET") {
      const id = url.searchParams.get("id");
      const flow = await getFlow(env, id);
      if (!flow) return json({ status: "expired" }, 410);
      const suppliedKey = request.headers.get("x-poll-key") || "";
      if (!suppliedKey || suppliedKey !== flow.pollKey) return json({ error: "Unauthorized" }, 401);

      if (flow.status === "complete") {
        const token = flow.token;
        flow.status = "delivered";
        delete flow.token;
        delete flow.pollKey;
        delete flow.anonymousToken;
        delete flow.authHash;
        await env.FLOW_STORE.put("flow:" + id, JSON.stringify(flow), { expirationTtl: 30 });
        return json({ status: "complete", access_token: token });
      }
      if (flow.status === "delivered") return json({ status: "delivered" });

      try {
        const result = await vkMethod(env, "auth.checkAuthCode", {
          anonymous_token: flow.anonymousToken,
          auth_hash: flow.authHash
        });
        switch (Number(result.status)) {
          case 0:
          case 1:
            return json({ status: "pending", vk_status: Number(result.status) });
          case 2:
            if (!result.access_token || result.is_partial) {
              return json({ status: "error", error: "VK returned a partial or empty access token" }, 502);
            }
            flow.status = "complete";
            flow.token = result.access_token;
            delete flow.anonymousToken;
            delete flow.authHash;
            await env.FLOW_STORE.put("flow:" + id, JSON.stringify(flow), { expirationTtl: RESULT_TTL });
            return json({ status: "approved" });
          case 3:
            return json({ status: "declined" });
          case 4:
            return json({ status: "expired" }, 410);
          default:
            return json({ status: "error", error: "Unknown VK QR status" }, 502);
        }
      } catch (error) {
        return json({ status: "error", error: String(error && error.message || error) }, 502);
      }
    }

    return new Response("Not found", { status: 404 });
  }
};
