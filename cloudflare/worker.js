/**
 * VK4ME QR bridge — official VK ID Authorization Code + PKCE.
 *
 * Cloudflare bindings:
 *   FLOW_STORE   KV namespace binding
 *   VK_CLIENT_ID Worker variable (public application ID)
 * Optional:
 *   VK_REDIRECT_URI exact callback URI registered in VK ID
 *
 * No client secret is used or stored by this Worker.
 */

const FLOW_TTL = 600;
const RESULT_TTL = 120;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, no-cache, must-revalidate"
    }
  });
}

function base64url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, "").split("+").join("-").split("/").join("_");
}

function randomText(size) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

async function sha256Base64url(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64url(new Uint8Array(digest));
}

async function readFlow(env, id) {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(id || "")) return null;
  const raw = await env.FLOW_STORE.get("flow:" + id);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (_) { return null; }
}

async function writeFlow(env, id, flow, ttl) {
  await env.FLOW_STORE.put("flow:" + id, JSON.stringify(flow), {
    expirationTtl: ttl || FLOW_TTL
  });
}

function page(title, message) {
  return new Response(
    "<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    "<title>" + title + "</title><body style=\"font:17px system-ui;max-width:560px;margin:12vh auto;padding:24px;line-height:1.5\">" +
    "<h2>" + title + "</h2><p>" + message + "</p></body></html>",
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        ok: true,
        service: "vk4me-vkid-qr-bridge",
        kv_configured: !!env.FLOW_STORE,
        app_configured: !!env.VK_CLIENT_ID
      });
    }

    if (!env.FLOW_STORE || !env.VK_CLIENT_ID) {
      return json({ error: "Worker configuration incomplete: bind FLOW_STORE and set VK_CLIENT_ID" }, 500);
    }

    const redirectUri = (env.VK_REDIRECT_URI || (url.origin + "/callback")).trim();

    if (url.pathname === "/api/create" && request.method === "POST") {
      try {
        const id = randomText(24);
        const state = randomText(32);
        const pollKey = randomText(32);
        const verifier = randomText(48);
        const challenge = await sha256Base64url(verifier);

        const flow = {
          status: "pending",
          state,
          pollKey,
          verifier,
          createdAt: Date.now()
        };

        await writeFlow(env, id, flow, FLOW_TTL);
        await env.FLOW_STORE.put("state:" + state, id, { expirationTtl: FLOW_TTL });

        const authorize = new URL("https://id.vk.ru/authorize");
        authorize.searchParams.set("client_id", String(env.VK_CLIENT_ID));
        authorize.searchParams.set("redirect_uri", redirectUri);
        authorize.searchParams.set("response_type", "code");
        authorize.searchParams.set("code_challenge", challenge);
        authorize.searchParams.set("code_challenge_method", "S256");
        if (env.VK_SCOPE) authorize.searchParams.set("scope", String(env.VK_SCOPE));
        authorize.searchParams.set("state", state);

        return json({
          id,
          poll_key: pollKey,
          auth_url: authorize.toString(),
          expires_in: FLOW_TTL
        });
      } catch (error) {
        return json({ error: "Could not create VK ID session: " + String(error && error.message || error) }, 500);
      }
    }

    if (url.pathname === "/callback" && request.method === "GET") {
      const code = url.searchParams.get("code") || "";
      const state = url.searchParams.get("state") || "";
      const deviceId = url.searchParams.get("device_id") || "";
      const oauthError = url.searchParams.get("error");

      if (oauthError) {
        return page("Вход не завершён", "VK ID вернул отказ или вход был отменён. Вернись к Nokia и запусти QR-вход заново.");
      }
      if (!code || !state || !deviceId) {
        return page("Не удалось завершить вход", "В callback не хватает параметров VK ID. Закрой страницу и запусти QR-вход заново.");
      }

      const id = await env.FLOW_STORE.get("state:" + state);
      if (!id) {
        return page("Сеанс истёк", "Срок действия QR-кода закончился. Вернись к Nokia и создай новый QR-код.");
      }

      const flow = await readFlow(env, id);
      if (!flow || flow.status !== "pending" || flow.state !== state || !flow.verifier) {
        return page("Сеанс недействителен", "Запусти QR-вход на Nokia заново.");
      }

      try {
        const tokenUrl = new URL("https://id.vk.ru/oauth2/auth");
        tokenUrl.searchParams.set("grant_type", "authorization_code");
        tokenUrl.searchParams.set("redirect_uri", redirectUri);
        tokenUrl.searchParams.set("client_id", String(env.VK_CLIENT_ID));
        tokenUrl.searchParams.set("code_verifier", flow.verifier);
        tokenUrl.searchParams.set("state", state);
        tokenUrl.searchParams.set("device_id", deviceId);

        const body = new URLSearchParams();
        body.set("code", code);

        const response = await fetch(tokenUrl.toString(), {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: body.toString()
        });
        const result = await response.json();

        if (!response.ok || result.error) {
          flow.status = "error";
          flow.error = "VK ID token exchange failed";
          delete flow.verifier;
          await writeFlow(env, id, flow, RESULT_TTL);
          return page("Не удалось получить доступ", "VK ID не завершил обмен кода. Проверь настройки приложения и Redirect URL, затем повтори вход.");
        }

        if (!result.access_token || result.state !== state) {
          flow.status = "error";
          flow.error = "VK ID response validation failed";
          delete flow.verifier;
          await writeFlow(env, id, flow, RESULT_TTL);
          return page("Не удалось проверить вход", "Ответ VK ID не прошёл проверку состояния. Запусти новый QR-вход.");
        }

        flow.status = "complete";
        flow.accessToken = result.access_token;
        flow.expiresIn = Number(result.expires_in) || 0;
        delete flow.verifier;
        await writeFlow(env, id, flow, RESULT_TTL);
        await env.FLOW_STORE.delete("state:" + state);

        return page("Вход подтверждён", "Авторизация завершена. Вернись к Nokia 5730 — приложение должно получить результат автоматически.");
      } catch (error) {
        flow.status = "error";
        flow.error = "Network error during VK ID token exchange";
        delete flow.verifier;
        await writeFlow(env, id, flow, RESULT_TTL);
        return page("Ошибка соединения", "Не удалось связаться с VK ID. Проверь интернет и повтори вход.");
      }
    }

    if (url.pathname === "/api/poll" && request.method === "GET") {
      const id = url.searchParams.get("id") || "";
      const flow = await readFlow(env, id);
      if (!flow) return json({ status: "expired" }, 410);

      const suppliedKey = request.headers.get("x-poll-key") || "";
      if (!suppliedKey || suppliedKey !== flow.pollKey) {
        return json({ error: "Unauthorized" }, 401);
      }

      if (flow.status === "complete" && flow.accessToken) {
        const accessToken = flow.accessToken;
        flow.status = "delivered";
        delete flow.accessToken;
        delete flow.pollKey;
        delete flow.state;
        await writeFlow(env, id, flow, 30);
        return json({ status: "complete", access_token: accessToken });
      }

      if (flow.status === "delivered") return json({ status: "delivered" });
      if (flow.status === "error") return json({ status: "error", error: flow.error || "VK ID authorization failed" });
      return json({ status: "pending" });
    }

    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  }
};
