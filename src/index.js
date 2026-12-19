const DEFAULT_CONFIG = {
  version: 1,
  userName: "",
  greeting: "Welcome back",
  theme: "catppuccin",
  mode: "dark",
  weatherCity: "Amsterdam",
  temperatureUnit: "celsius",
  searchEngine: "google",
  searchEngines: ["google", "duckduckgo", "bing", "youtube", "github"],
  showSeconds: false,
  showWeather: true,
  showQuotes: true,
  quote: "Small steps every day add up to big changes.",
  categories: [
    { id: "development", name: "Development", icon: "⌘", links: [
      { id: "github", name: "GitHub", url: "https://github.com", icon: "GH" },
      { id: "cloudflare", name: "Cloudflare", url: "https://dash.cloudflare.com", icon: "CF" },
      { id: "stackoverflow", name: "Stack Overflow", url: "https://stackoverflow.com", icon: "S" }
    ]},
    { id: "daily", name: "Daily", icon: "✦", links: [
      { id: "gmail", name: "Gmail", url: "https://mail.google.com", icon: "G" },
      { id: "calendar", name: "Calendar", url: "https://calendar.google.com", icon: "▦" },
      { id: "drive", name: "Drive", url: "https://drive.google.com", icon: "D" }
    ]},
    { id: "media", name: "Media", icon: "♫", links: [
      { id: "youtube", name: "YouTube", url: "https://youtube.com", icon: "▶" },
      { id: "reddit", name: "Reddit", url: "https://reddit.com", icon: "R" },
      { id: "spotify", name: "Spotify", url: "https://open.spotify.com", icon: "♫" }
    ]}
  ]
};

const enc = new TextEncoder();
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
});
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const sha256 = async (value) => b64url(await crypto.subtle.digest("SHA-256", enc.encode(value)));
const safeConfig = (input) => {
  const c = structuredClone(DEFAULT_CONFIG);
  if (!input || typeof input !== "object") return c;
  for (const k of ["userName", "greeting", "theme", "mode", "weatherCity", "temperatureUnit", "searchEngine", "quote"]) {
    if (typeof input[k] === "string") c[k] = input[k].slice(0, 160);
  }
  for (const k of ["showSeconds", "showWeather", "showQuotes"]) if (typeof input[k] === "boolean") c[k] = input[k];
  if (Array.isArray(input.searchEngines)) c.searchEngines = input.searchEngines.filter(x => ["google", "duckduckgo", "bing", "youtube", "github", "wikipedia", "kagi"].includes(x)).slice(0, 7);
  if (Array.isArray(input.categories)) {
    c.categories = input.categories.slice(0, 12).map((cat, i) => ({
      id: String(cat.id || `category-${i}`).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || `category-${i}`,
      name: String(cat.name || "New category").slice(0, 48),
      icon: String(cat.icon || "✦").slice(0, 8),
      links: Array.isArray(cat.links) ? cat.links.slice(0, 30).map((link, j) => ({
        id: String(link.id || `link-${i}-${j}`).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || `link-${i}-${j}`,
        name: String(link.name || "New link").slice(0, 64),
        url: validUrl(link.url) || "https://example.com",
        icon: String(link.icon || "↗").slice(0, 12)
      })) : []
    }));
  }
  c.version = 1;
  return c;
};
function validUrl(value) {
  try { const u = new URL(String(value)); return ["http:", "https:"].includes(u.protocol) ? u.href : null; }
  catch { return null; }
}
async function readConfig(env) {
  const row = await env.DB.prepare("SELECT config_json FROM app_config WHERE id=1").first();
  if (!row) return DEFAULT_CONFIG;
  try { return safeConfig(JSON.parse(row.config_json)); } catch { return DEFAULT_CONFIG; }
}
function cookieValue(request, name) {
  const raw = request.headers.get("Cookie") || "";
  const item = raw.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return item ? item.slice(name.length + 1) : "";
}
async function isAdmin(request, env) {
  const token = cookieValue(request, "youku_session");
  if (!token) return false;
  const hash = await sha256(token);
  const row = await env.DB.prepare("SELECT expires_at FROM admin_sessions WHERE token_hash=?1").bind(hash).first();
  return !!row && row.expires_at > Math.floor(Date.now() / 1000);
}
async function requireAdmin(request, env) {
  return await isAdmin(request, env) ? null : json({ error: "Unauthorized" }, 401);
}
async function handleApi(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/api/config" && request.method === "GET") return json(await readConfig(env));

  if (["POST", "PUT", "DELETE"].includes(request.method)) {
    const origin = request.headers.get("Origin");
    if (!origin || origin !== url.origin) return json({ error: "Origin 校验失败" }, 403);
  }

  if (url.pathname === "/api/admin/login" && request.method === "POST") {
    if (!env.ADMIN_PASSWORD) return json({ error: "请先在 Cloudflare 设置 ADMIN_PASSWORD Secret。" }, 503);
    let body; try { body = await request.json(); } catch { return json({ error: "无效请求" }, 400); }
    const supplied = String(body.password || "");
    if (supplied.length > 256 || supplied !== env.ADMIN_PASSWORD) return json({ error: "密码不正确" }, 401);
    const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await sha256(token);
    const now = Math.floor(Date.now() / 1000), expires = now + 60 * 60 * 24 * 14;
    await env.DB.prepare("INSERT INTO admin_sessions(token_hash, expires_at, created_at) VALUES(?1, ?2, ?3)").bind(hash, expires, now).run();
    return json({ ok: true }, 200, { "set-cookie": `youku_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 14}` });
  }
  if (url.pathname === "/api/admin/logout" && request.method === "POST") {
    const token = cookieValue(request, "youku_session");
    if (token) await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?1").bind(await sha256(token)).run();
    return json({ ok: true }, 200, { "set-cookie": "youku_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
  }
  if (url.pathname.startsWith("/api/admin/")) {
    const denied = await requireAdmin(request, env); if (denied) return denied;
    if (url.pathname === "/api/admin/config" && request.method === "GET") return json(await readConfig(env));
    if (url.pathname === "/api/admin/config" && request.method === "PUT") {
      let body; try { body = await request.json(); } catch { return json({ error: "无效 JSON" }, 400); }
      const config = safeConfig(body);
      await env.DB.prepare("UPDATE app_config SET config_json=?1, updated_at=CURRENT_TIMESTAMP WHERE id=1").bind(JSON.stringify(config)).run();
      return json({ ok: true, config });
    }
  }
  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env);
    if (url.pathname === "/youku" || url.pathname === "/youku/") {
      const assetUrl = new URL("/admin.html", url.origin);
      return env.ASSETS.fetch(new Request(assetUrl.toString(), { method: "GET", headers: request.headers }));
    }
    return env.ASSETS.fetch(request);
  }
};
