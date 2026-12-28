'use strict';
// Only the Supabase publishable key is used; access to data is controlled by RLS.
(() => {
const URL_BASE='https://kmfelgvamngdgrpzculd.supabase.co';
const PUBLIC_KEY='sb_publishable_OzfrmwFHCN7TFzoUfLniJg_i2AKy7Wl';
const SESSION_KEY='ledger-cloud-session-v1', META_KEY='ledger-cloud-meta-v1';
const q=id=>document.getElementById(id);
const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}};
const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const canon=v=>v===undefined?undefined:JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const same=(a,b)=>canon(a)===canon(b);
const clean=d=>validateLedgerData(d,CATS,standardLabels);
const current=()=>clean(state);
const blank=d=>same(d,clean(emptyLedger()));
const meta=()=>{const m=read(META_KEY),s=read(SESSION_KEY);return m?.user===s?.user?.id?m:null};
let running=false,timer=null,conflict=null,applying=false;
function status(message,error=false){
 q('cloudState').textContent=message;q('cloudMessage').textContent=message;
 q('cloudMessage').classList.toggle('warning',error);q('cloudState').classList.toggle('warning',error);
 renderQuick();
}
function renderQuick(){
 const s=read(SESSION_KEY),b=q('cloudQuick');
 b.textContent=running?'处理中…':!s?'登录云端':conflict?'处理冲突':'云端同步';
 b.disabled=running;
}
function renderAuth(){
 const s=read(SESSION_KEY),m=meta();
 q('cloudLogin').hidden=!!s;q('cloudControls').hidden=!s;
 q('cloudEnable').hidden=!!m?.enabled;q('cloudSyncNow').hidden=!m?.enabled;
 if(s){const f=q('cloudLogin');f.email.value='';f.password.value='';}
 renderQuick();
 q('cloudConflict').hidden=!conflict;
}
function setSession(s){
 if(!s?.user?.id||!s.access_token||!s.refresh_token)throw Error('登录未建立，请重试。');
 save(SESSION_KEY,{user:{id:s.user.id,email:s.user.email},access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)});
}
async function request(path,{method='GET',body,session=null,prefer}={}){
 const ctrl=new AbortController(),time=setTimeout(()=>ctrl.abort(),15000);
 try {
  const headers={'apikey':PUBLIC_KEY,'Content-Type':'application/json'};
  if(session)headers.Authorization='Bearer '+session.access_token;
  if(prefer)headers.Prefer=prefer;
  const res=await fetch(URL_BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:ctrl.signal,cache:'no-store'});
  if(!res.ok){const error=Error(res.status===401||res.status===403?'账号或访问权限无效，请重新登录。':res.status===409?'云端版本已变化，稍后重试。':'云端请求失败（'+res.status+'）。');error.code=res.status;throw error}
  return res.status===204?null:await res.json();
 } finally{clearTimeout(time)}
}
async function activeSession(){
 const renew=async()=>{
  let s=read(SESSION_KEY);if(!s?.user?.id)throw Error('请先登录。');
  if(Number(s.expires_at)>Date.now()/1000+90)return s;
  const old=s.refresh_token;
  try{const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:old}});
   if(read(SESSION_KEY)?.user?.id!==s.user.id)throw Error('登录状态已更改。');
   if(next.user?.id!==s.user.id)throw Error('登录身份发生变化。');
   setSession(next);return read(SESSION_KEY);}
  catch(e){const latest=read(SESSION_KEY);
   if(latest?.user?.id===s.user.id&&latest.refresh_token!==old)return latest;
   if(e.code===400||e.code===401){localStorage.removeItem(SESSION_KEY);renderAuth();throw Error('登录已过期，请重新登录；本机账本不受影响。')}
   throw e;
  }
 };
 return navigator.locks?.request?await navigator.locks.request('personal-ledger-auth',renew):await renew();
}
const endpoint='/rest/v1/ledger_snapshots';
const filter=s=>'user_id=eq.'+encodeURIComponent(s.user.id);
async function fetchRemote(s){
 const r=await request(endpoint+'?'+filter(s)+'&select=revision,data,updated_at',{session:s});
 if(!Array.isArray(r)||r.length>1)throw Error('云端数据格式异常。');
 if(!r.length)return null;
 if(typeof r[0].revision!=='string')throw Error('云端版本异常。');
 return {...r[0],data:clean(r[0].data)};
}
async function pushRemote(s,data,expected){
 const revision=crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),(v,i)=>((i===6?(v&15)|64:i===8?(v&63)|128:v).toString(16).padStart(2,'0'))).join('').replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5'),row={revision,data,updated_at:new Date().toISOString()},path=expected?endpoint+'?'+filter(s)+'&revision=eq.'+encodeURIComponent(expected):endpoint;
 const result=await request(path,{method:expected?'PATCH':'POST',body:expected?row:{...row,user_id:s.user.id},session:s,prefer:'return=representation'});
 if(!Array.isArray(result)||result.length!==1||result[0].revision!==revision)throw Error('云端版本已变化，未覆盖任何记录，请稍后重新同步。');
 return {revision,data:clean(result[0].data),updated_at:result[0].updated_at};
}
function choose(b,l,r){
 if(same(l,r))return l;if(same(l,b))return r;if(same(r,b))return l;throw Error('本机与云端修改了同一项');
}
function mapMerge(b,l,r,merge=choose){
 const out={};for(const k of new Set([...Object.keys(b||{}),...Object.keys(l||{}),...Object.keys(r||{})])){
  const v=merge(b?.[k],l?.[k],r?.[k]);if(v!==undefined)Object.defineProperty(out,k,{value:v,enumerable:true,writable:true,configurable:true});
 }return out;
}
function listMerge(b,l,r){
 const map=a=>Object.fromEntries(a.map(x=>[x.id,x]));
 const result=mapMerge(map(b),map(l),map(r));return Object.values(result);
}
function setMerge(b,l,r){
 const map=a=>Object.fromEntries(a.map(x=>[x,true]));
 return Object.keys(mapMerge(map(b),map(l),map(r)));
}
function mergeLedger(b,l,r){
 if(same(l,r))return l;if(same(l,b))return r;if(same(r,b))return l;
 return clean({
  rows:listMerge(b.rows,l.rows,r.rows),plans:listMerge(b.plans,l.plans,r.plans),
  budgets:mapMerge(b.budgets,l.budgets,r.budgets,(x,y,z)=>{
   if(y&&z)return mapMerge(x||{},y,z);return choose(x,y,z);
  }),
  categoryNames:mapMerge(b.categoryNames,l.categoryNames,r.categoryNames),
  customCategories:setMerge(b.customCategories,l.customCategories,r.customCategories),
  savings:choose(b.savings,l.savings,r.savings)
 });
}
function verifyLocal(){
 if(storageReadFailed||invalidRaw!==null)throw Error('本机账本异常，请先从数据管理备份或恢复。');
 if(localStorage.getItem(KEY)!==lastRaw)throw Error('其他页面修改了本机账本，请刷新后同步。');
}
function applyLocal(d){
 verifyLocal();applying=true;
 try{state=clean(d);if(!persist())throw Error('本机保存失败，云端数据仍保留。');pending=[];q('bulkPreview').innerHTML='';setCats();refreshBudgetCats();render();if(view==='categorySettings')renderCategoryManager();if(view==='savings')fillSavings();}
 finally{applying=false;}
}
function remember(s,r){
 save(META_KEY,{user:s.user.id,enabled:true,revision:r.revision,base:r.data});
}
function showConflict(l,r,s){
 conflict={local:l,remote:r,user:s.user.id};q('conflictDetail').textContent='本机 '+l.rows.length+' 笔流水，云端 '+r.data.rows.length+' 笔流水。两边原数据均保留。先分别下载备份，再选择需要保留的版本。';
 renderAuth();status('有同步冲突，已暂停自动覆盖。',true);
}
function clearConflict(){conflict=null;renderAuth()}
async function sync({manual=false,resolve=null}={}){
 if(running||(!manual&&!meta()?.enabled)||!read(SESSION_KEY))return;
 if(!navigator.onLine){status('离线 · 已保存在本机，联网后同步');return}
 running=true;
 try{
  verifyLocal();status('同步中…');
  const s=await activeSession(),r=await fetchRemote(s);
  if(read(SESSION_KEY)?.user?.id!==s.user.id)throw Error('登录身份已改变。');
  verifyLocal();let l=current(),m=meta(),result;
  if(resolve){
   if(!conflict||conflict.user!==s.user.id||!r||r.revision!==conflict.remote.revision||!same(l,conflict.local))throw Error('账本内容已变化，请重新同步后再选择。');
   if(resolve==='cloud'){applyLocal(r.data);remember(s,r);clearConflict();status('已同步 · '+new Date().toLocaleTimeString('zh-CN'));return;}
   result=await pushRemote(s,l,r.revision);remember(s,result);clearConflict();status('已同步 · '+new Date().toLocaleTimeString('zh-CN'));return;
  }
  if(!r){
   if(m?.revision)throw Error('之前的云端账本未找到。为防止数据被覆盖，已暂停同步。');
   result=await pushRemote(s,l,null);remember(s,result);
  }else if(same(l,r.data)){remember(s,r);}
  else{
   let merged;
   if(!m?.base){
    if(blank(l))merged=r.data;
    else if(blank(r.data))merged=l;
    else{showConflict(l,r,s);return}
   }else{
    try{merged=mergeLedger(clean(m.base),l,r.data)}catch{showConflict(l,r,s);return}
   }
   if(same(merged,r.data)){applyLocal(merged);remember(s,r);}
   else{
    result=await pushRemote(s,merged,r.revision);
    verifyLocal();
    // If a new entry arrives while the request is in flight, preserve it and
    // use the just-written cloud revision as the base of the next sync.
    const fresh=current();
    if(same(fresh,l)){if(!same(fresh,result.data))applyLocal(result.data);remember(s,result);}
    else{
     let next;try{next=mergeLedger(l,fresh,result.data)}catch{showConflict(fresh,result,s);return}
     if(!same(next,fresh))applyLocal(next);remember(s,result);
    }
   }
  }
  clearConflict();status('已同步 · '+new Date().toLocaleTimeString('zh-CN'));
  if(!same(current(),meta()?.base))schedule();
 }catch(e){status(e.name==='AbortError'||e instanceof TypeError?'网络未连接，已保存在本机，稍后重试。':(e.message||'同步失败，已保存在本机。'),true)}
 finally{running=false;renderAuth()}
}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>{if(!conflict)sync()},800);}
window.ledgerSync={changed(){if(!applying&&meta()?.enabled){status('已保存本机，等待同步');schedule()}}};
q('cloudLogin').onsubmit=async e=>{
 e.preventDefault();if(running)return;const f=e.target;if(!f.reportValidity())return;running=true;status('登录中…');
 try{const s=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:f.email.value.trim(),password:f.password.value}});setSession(s);f.password.value='';status(meta()?.enabled?'登录成功，准备同步':'登录成功，请启用同步');renderAuth();}
 catch(e){status('登录失败：请检查邮箱、登录密码或网络。',true)}finally{running=false;renderAuth();if(read(SESSION_KEY)){setView('home');if(meta()?.enabled)schedule()}}
};
function enableSync(){if(running)return;if(!confirm('首次同步会将本机的流水、预算、存款及分期同步至你的私有云数据库，同账号设备可读取。确认启用？'))return;return sync({manual:true})}
q('cloudQuick').onclick=()=>{if(running)return;if(!read(SESSION_KEY)||conflict){setView('cloud');return}return meta()?.enabled?sync({manual:true}):enableSync()};
q('cloudEnable').onclick=enableSync;
q('cloudSyncNow').onclick=()=>sync({manual:true});
q('cloudLogout').onclick=async()=>{if(running)return;if(!confirm('退出云端登录？本机账本继续保留。仅在自己的设备上使用。'))return;const s=read(SESSION_KEY);localStorage.removeItem(SESSION_KEY);clearConflict();renderAuth();status('本机模式 · 云端已退出');if(s&&navigator.onLine)try{await request('/auth/v1/logout?scope=local',{method:'POST',session:s})}catch{}};
q('backupBoth').onclick=()=>{if(!conflict)return;downloadFile(JSON.stringify(buildBackup(current()),null,2),'application/json','冲突-本机账本-'+localDate()+'.json');downloadFile(JSON.stringify(buildBackup(conflict.remote.data),null,2),'application/json','冲突-云端账本-'+localDate()+'.json');};
q('takeCloud').onclick=()=>{if(conflict&&confirm('确认已备份两个版本？此操作将用云端账本替换本机账本。'))sync({manual:true,resolve:'cloud'})};
q('takeLocal').onclick=()=>{if(conflict&&confirm('确认已备份两个版本？此操作将用本机账本替换云端账本。'))sync({manual:true,resolve:'local'})};
window.addEventListener('online',()=>{if(!conflict)schedule()});window.addEventListener('offline',()=>{if(meta()?.enabled)status('离线 · 已保存在本机')});
window.addEventListener('focus',()=>{if(!conflict)schedule()});
window.addEventListener('storage',e=>{if(e.key===SESSION_KEY||e.key===META_KEY){renderAuth();if(!read(SESSION_KEY))status('本机模式 · 云端已退出');}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!conflict)schedule()});
setInterval(()=>{if(!document.hidden&&!conflict)sync()},45000);
renderAuth();status(read(SESSION_KEY)?(meta()?.enabled?'准备同步':'已登录 · 待启用同步'):'本机模式 · 未登录云端');if(meta()?.enabled)schedule();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
