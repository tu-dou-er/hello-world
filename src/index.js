const enc = new TextEncoder();
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const sha256 = async value => b64url(await crypto.subtle.digest("SHA-256", enc.encode(value)));
function cookieValue(request,name){const raw=request.headers.get("Cookie")||"";const item=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));return item?item.slice(name.length+1):"";}
async function isAdmin(request,env){const token=cookieValue(request,"youku_session");if(!token)return false;const row=await env.DB.prepare("SELECT expires_at FROM admin_sessions WHERE token_hash=?1").bind(await sha256(token)).first();return !!row&&row.expires_at>Math.floor(Date.now()/1000);}
const deny=()=>json({error:"请先登录管理页面。"},401);
function validState(input){if(!input||typeof input!=="object"||Array.isArray(input))return {};const out={};for(const [k,v] of Object.entries(input)){if(!/^[a-zA-Z0-9_-]{1,80}$/.test(k))continue;if(typeof v==="string"){if(v.length<=1500000)out[k]=v;}else if(v===null||typeof v==="boolean"||typeof v==="number")out[k]=v;else if(Array.isArray(v)||typeof v==="object"){const s=JSON.stringify(v);if(s.length<=1500000)out[k]=s;}}return out;}
async function legacyState(env){try{const row=await env.DB.prepare("SELECT config_json FROM app_config WHERE id=1").first();if(!row?.config_json)return {};const c=JSON.parse(row.config_json),out={};const put=(key,value)=>{if(value!==undefined&&value!==null)out[key]=typeof value==="string"?value:JSON.stringify(value)};put("userName",c.userName);put("colorScheme",c.theme);put("theme",c.mode);put("weatherLocation",c.weatherCity);put("tempUnit",c.temperatureUnit==="fahrenheit"?"F":"C");put("preferredEngine",c.searchEngine);put("enabledEngines",c.searchEngines);put("showSeconds",String(!!c.showSeconds));put("showQuotes",String(c.showQuotes!==false));if(Array.isArray(c.categories)){const cats=c.categories.map(x=>({id:String(x.id||"category"),name:String(x.name||"Category"),icon:/^[\p{L}\p{N} _-]+$/u.test(String(x.icon||""))?String(x.icon):"fa-solid fa-folder",}));const links={};c.categories.forEach((x,i)=>{links[cats[i].id]=(Array.isArray(x.links)?x.links:[]).map(l=>({id:String(l.id||"link"),name:String(l.name||"Link"),url:String(l.url||"https://example.com"),icon:"fa-solid fa-link"}))});put("categories",cats);put("links",links)}return out}catch{return {}}}
async function readState(env,column){const row=await env.DB.prepare(`SELECT ${column} AS payload FROM app_state WHERE id=1`).first();try{const state=JSON.parse(row?.payload||"{}");return Object.keys(state).length?state:await legacyState(env)}catch{return await legacyState(env)}}
async function api(request,env){const u=new URL(request.url);if(request.method!=="GET"&&request.headers.get("Origin")!==u.origin)return json({error:"Origin 校验失败"},403);if(request.method==="GET"&&u.pathname==="/api/state")return json(await readState(env,"published_json"));
if(request.method==="POST"&&u.pathname==="/api/admin/login"){
 if(!env.ADMIN_PASSWORD)return json({error:"请先在 Cloudflare 设置 ADMIN_PASSWORD Secret。"},503);
 let b={};try{b=await request.json()}catch{}
 const supplied=String(b.password||"");
 if(supplied.length>256)return json({error:"密码不正确"},401);
 const now=Math.floor(Date.now()/1000);
 const ip=request.headers.get("CF-Connecting-IP")||"unknown";
 const ipHash=await sha256(ip);
 await env.DB.prepare("DELETE FROM admin_login_attempts WHERE attempted_at < ?1").bind(now-900).run();
 const attempts=await env.DB.prepare("SELECT COUNT(*) AS n FROM admin_login_attempts WHERE ip_hash=?1 AND attempted_at>?2").bind(ipHash,now-900).first();
 if(Number(attempts?.n||0)>=8)return json({error:"登录尝试次数过多，请 15 分钟后再试。"},429,{"retry-after":"900"});
 if(supplied!==env.ADMIN_PASSWORD){
  await env.DB.prepare("INSERT INTO admin_login_attempts(ip_hash,attempted_at) VALUES(?1,?2)").bind(ipHash,now).run();
  return json({error:"密码不正确"},401);
 }
 await env.DB.prepare("DELETE FROM admin_login_attempts WHERE ip_hash=?1").bind(ipHash).run();
 await env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?1").bind(now).run();
 const token=b64url(crypto.getRandomValues(new Uint8Array(32)));const hash=await sha256(token);const expires=now+1209600;
 await env.DB.prepare("INSERT INTO admin_sessions(token_hash,expires_at,created_at) VALUES(?1,?2,?3)").bind(hash,expires,now).run();
 return json({ok:true},200,{"set-cookie":`youku_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1209600`});
 }
if(u.pathname.startsWith("/api/admin/")){if(!await isAdmin(request,env))return deny();if(request.method==="POST"&&u.pathname==="/api/admin/logout"){const token=cookieValue(request,"youku_session");if(token)await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?1").bind(await sha256(token)).run();return json({ok:true},200,{"set-cookie":"youku_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});}
if(request.method==="GET"&&u.pathname==="/api/admin/state")return json(await readState(env,"draft_json"));
if(request.method==="PUT"&&u.pathname==="/api/admin/state"){let body;try{body=await request.json()}catch{return json({error:"无效 JSON"},400)}const state=validState(body);const text=JSON.stringify(state);if(text.length>1800000)return json({error:"配置过大，请移除过大的背景图片后再保存。"},413);await env.DB.prepare("UPDATE app_state SET draft_json=?1,updated_at=CURRENT_TIMESTAMP WHERE id=1").bind(text).run();return json({ok:true,bytes:text.length});}
if(request.method==="POST"&&u.pathname==="/api/admin/publish"){await env.DB.prepare("UPDATE app_state SET published_json=draft_json,published_at=CURRENT_TIMESTAMP WHERE id=1").run();return json({ok:true});}}
return json({error:"Not found"},404);}
export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return api(request, env);
  if (/^\/youku(?:\/.*)?$/.test(url.pathname)) {
   const assetUrl = new URL("/index.html", url.origin);
   const assetRequest = new Request(assetUrl.toString(), {
    method: request.method === "HEAD" ? "HEAD" : "GET",
    headers: request.headers
   });
   const response = await env.ASSETS.fetch(assetRequest);
   if (response.status === 404) {
    return new Response("管理页面资源未找到，请检查 Static Assets 部署。", {
     status: 503,
     headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
   }
   return response;
  }
  return env.ASSETS.fetch(request);
 }
};
