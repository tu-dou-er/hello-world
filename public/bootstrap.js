(async()=>{
 const admin=/^\/youku(?:\/.*)?$/.test(location.pathname);
 const api=async(path,opts={})=>{const r=await fetch(path,{credentials:'same-origin',...opts,headers:{'content-type':'application/json',...(opts.headers||{})}});let d={};try{d=await r.json()}catch{}if(!r.ok)throw Error(d.error||`请求失败 (${r.status})`);return d};
 const readStore=()=>{const out={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);out[k]=localStorage.getItem(k)}return out};
 const writeStore=o=>{localStorage.clear();for(const [k,v] of Object.entries(o||{}))localStorage.setItem(k,typeof v==='string'?v:JSON.stringify(v));};
 const loadScript=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;document.body.appendChild(s)});
 if(admin){
  document.body.classList.add('youku-admin');
  let state;try{state=await api('/api/admin/state')}catch(initialError){
   const panel=document.createElement('div');panel.className='youku-login';panel.innerHTML='<form><div class="youku-login-card"><div class="youku-login-mark">s.</div><h2>管理模式</h2><p>请输入管理员密码以继续</p><input type="password" autocomplete="current-password" placeholder="管理密码" required><button type="submit">登录管理</button><small></small></div></form>';document.body.appendChild(panel);
   if(initialError.message&&!/请先登录|Unauthorized|401/i.test(initialError.message))panel.querySelector('small').textContent=`管理接口暂不可用：${initialError.message}`;
   panel.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const input=panel.querySelector('input'),msg=panel.querySelector('small'),btn=panel.querySelector('button');btn.disabled=true;msg.textContent='正在验证…';try{await api('/api/admin/login',{method:'POST',body:JSON.stringify({password:input.value})});location.reload()}catch(err){msg.textContent=err.message;btn.disabled=false}});return;
  }
  writeStore(state);await loadScript('/script.js');await loadScript('/editor.js');
 }else{
  document.body.classList.add('youku-public');
  try{const state=await api('/api/state');writeStore(state)}catch(e){console.warn('Unable to load published settings',e)}
  await loadScript('/script.js');await loadScript('/modules.js');
 }
})();
