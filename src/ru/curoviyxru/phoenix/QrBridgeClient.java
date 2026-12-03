package ru.curoviyxru.phoenix;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import javax.microedition.io.Connector;
import javax.microedition.io.HttpConnection;
import org.json.me.JSONObject;
import ru.curoviyxru.j2vk.platform.Charset;

/**
 * HTTP client for the Cloudflare VK QR bridge.
 * No VK secret or user token is stored in this class.
 */
public final class QrBridgeClient {

    public static final class Session {
        public String id;
        public String pollKey;
        public String authUrl;
        public int expiresIn;
    }

    public static final class PollResult {
        public String status;
        public String accessToken;
        public String error;
    }

    private QrBridgeClient() {
    }

    private static String base(String value) throws Exception {
        if (value == null) throw new Exception("Не указан адрес Cloudflare Worker");
        String result = value.trim();
        while (result.endsWith("/")) result = result.substring(0, result.length() - 1);
        if (!result.startsWith("https://") || result.length() < 12) {
            throw new Exception("Адрес Worker должен начинаться с https://");
        }
        return result;
    }

    private static String read(InputStream input) throws Exception {
        if (input == null) return "";
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[512];
        int count;
        try {
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return new String(output.toByteArray(), Charset.current);
        } finally {
            try { input.close(); } catch (Exception ignored) { }
            try { output.close(); } catch (Exception ignored) { }
        }
    }

    private static String request(String url, String method, String pollKey) throws Exception {
        HttpConnection connection = null;
        OutputStream output = null;
        InputStream input = null;
        try {
            connection = (HttpConnection) Connector.open(url, Connector.READ_WRITE, true);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Cache-Control", "no-store");
            if ("POST".equals(method)) {
                connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                output = connection.openOutputStream();
                output.write(new byte[0]);
                output.flush();
                output.close();
                output = null;
            }
            if (pollKey != null) connection.setRequestProperty("X-Poll-Key", pollKey);
            int code = connection.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new Exception("Worker ответил HTTP " + code);
            }
            input = connection.openInputStream();
            return read(input);
        } finally {
            if (input != null) try { input.close(); } catch (Exception ignored) { }
            if (output != null) try { output.close(); } catch (Exception ignored) { }
            if (connection != null) try { connection.close(); } catch (Exception ignored) { }
        }
    }

    public static Session create(String workerUrl) throws Exception {
        String response = request(base(workerUrl) + "/api/create", HttpConnection.POST, null);
        JSONObject object = new JSONObject(response);
        Session session = new Session();
        session.id = object.optString("id", "");
        session.pollKey = object.optString("poll_key", "");
        session.authUrl = object.optString("auth_url", "");
        session.expiresIn = object.optInt("expires_in", 300);
        if (session.id.length() == 0 || session.pollKey.length() == 0 || session.authUrl.length() == 0) {
            throw new Exception("Worker не вернул данные QR-входа");
        }
        return session;
    }

    public static PollResult poll(String workerUrl, Session session) throws Exception {
        String response = request(base(workerUrl) + "/api/poll?id=" + session.id,
                HttpConnection.GET, session.pollKey);
        JSONObject object = new JSONObject(response);
        PollResult result = new PollResult();
        result.status = object.optString("status", "error");
        result.accessToken = object.optString("access_token", "");
        result.error = object.optString("error", "");
        return result;
    }
}
