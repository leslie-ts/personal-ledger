'use strict';
const $=id=>document.getElementById(id), CATS=['一日三餐','衣服','鞋包','日用洗化','化妆相关','房租','宠物','杂物','分期还款'], KEY='ledger-local-v1';
const standardLabels={'一日三餐':'餐饮','日用洗化':'日用','化妆相关':'美妆','分期还款':'分期'};
const categoryLabel=c=>(state?.categoryNames&&Object.hasOwn(state.categoryNames,c)?state.categoryNames[c]:(standardLabels[c]||c));
const localDate=()=>{let d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const shift=(m,n)=>{let [y,mo]=m.split('-').map(Number),d=new Date(y,mo-1+n,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')};
const today=localDate(), nowMonth=today.slice(0,7);
let month=nowMonth, view='home', pending=[];
const cents=n=>Math.round(Number(n)*100);
const fmt=n=>(n<0?'-':'')+'¥'+(Math.abs(n)/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const id=()=>crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const emptyLedger=()=>({rows:[],plans:[],budgets:{},categoryNames:{},customCategories:[],savings:null});
let state=emptyLedger(),lastRaw=null,invalidRaw=null,storageReadFailed=false,lastSaved=JSON.stringify(state);
try{lastRaw=localStorage.getItem(KEY);if(lastRaw!==null){try{state=validateLedgerData(JSON.parse(lastRaw),CATS,standardLabels)}catch{invalidRaw=lastRaw}}lastSaved=JSON.stringify(state)}catch{storageReadFailed=true}
function storageStatus(){const note=$('storageNote');if(invalidRaw!==null){note.textContent='本机数据无法读取，已保护原始数据。请进入数据管理恢复备份。';note.classList.add('warning')}else if(storageReadFailed){note.textContent='当前浏览器存储不可用，暂时不要记账。';note.classList.add('warning')}else{note.textContent='本机优先保存 · 请定期备份。';note.classList.remove('warning')} $('rawRecovery').hidden=invalidRaw===null}
storageStatus();
function expenseCats(){return [...CATS.filter(c=>c!=='分期还款'),...state.customCategories,'分期还款']}
function budgetCats(){return expenseCats().filter(c=>c!=='分期还款')}
function optionHTML(c){return '<option value="'+esc(c)+'">'+esc(categoryLabel(c))+'</option>'}
function persist(restore=false){try{
 if(storageReadFailed)throw Error('存储不可用，请检查浏览器设置。');
 if(invalidRaw!==null&&!restore)throw Error('原始数据需要先恢复，请进入数据管理。');
 const current=localStorage.getItem(KEY);if(current!==lastRaw)throw Error('另一个页面已修改账本，请刷新后重试。');
 const clean=validateLedgerData(state,CATS,standardLabels),serialized=JSON.stringify(clean);
 localStorage.setItem(KEY,serialized);lastRaw=serialized;lastSaved=serialized;state=clean;invalidRaw=null;storageStatus();window.ledgerSync?.changed();return true
 }catch(e){state=JSON.parse(lastSaved);alert('未保存：'+(e.message||'浏览器存储失败')+'。请检查后重试。');return false}}
function planPaid(p,i){return state.rows.some(r=>r.planId===p.id&&r.period===i)}
function dueFor(p,m){let n=0;for(let i=0;i<p.terms;i++)if(shift(p.start,i)===m&&!planPaid(p,i))n+=p.amount;return n}
function remaining(p){return p.amount*(p.terms-state.rows.filter(r=>r.planId===p.id).length)}
const palette={'一日三餐':['食','#e0edc8','#486b38'],'衣服':['衣','#e5e6f9','#65638b'],'鞋包':['包','#f2e8cf','#8b713d'],'日用洗化':['日','#dceee8','#42776b'],'化妆相关':['妆','#f8e4e7','#9c6474'],'房租':['住','#e0edf7','#467895'],'宠物':['宠','#f3e6d8','#91684a'],'杂物':['杂','#e9ece9','#69766d'],'分期还款':['期','#e1ebef','#546f82'],'工资':['薪','#e2efcd','#4b733d']};
function transactionHTML(r){return '<div class="transaction"><div class="transaction-info"><h3>'+esc(r.name)+'</h3><p>'+esc(categoryLabel(r.category))+(r.note?' · '+esc(r.note):'')+'</p></div><span class="amount '+(r.type==='income'?'income':'')+'">'+(r.type==='income'?'+':'−')+fmt(r.amount)+'</span><button class="remove" data-remove="'+esc(r.id)+'" aria-label="删除 '+esc(r.name)+'">删除</button></div>'}
function groupedRows(rows){let groups=new Map();for(let r of rows){if(!groups.has(r.date))groups.set(r.date,[]);groups.get(r.date).push(r)}return [...groups].map(([date,items])=>'<div class="day-group"><div class="day-head"><span>'+esc(date.slice(5).replace('-',' 月 ')+' 日')+'</span><span class="muted">'+items.length+' 笔</span></div>'+items.map(transactionHTML).join('')+'</div>').join('')||'<div class="card empty">当月暂无记录，点击「记一笔」添加。</div>'}

function budgetFor(category,target){
 const months=Object.keys(state.budgets).filter(m=>m<=target&&Object.hasOwn(state.budgets[m],category)).sort();
 if(!months.length)return null;
 let base=0,carry=0,used=0,m=months[0];
 for(let i=0;i<1200&&m<=target;i++,m=shift(m,1)){
  if(state.budgets[m]&&Object.hasOwn(state.budgets[m],category))base=state.budgets[m][category];
  used=state.rows.filter(r=>r.type==='expense'&&r.category===category&&r.date.startsWith(m)).reduce((a,r)=>a+r.amount,0);
  const available=base+carry,remain=available-used;
  if(m===target)return {category,base,carry,available,used,remain};
  carry=Math.max(0,remain);
 }
 return null;
}
function budgetRow(b,detail=false){
 let ratio=b.available?Math.min(100,100*b.used/b.available):b.used?100:0,over=b.remain<0;
 return '<div class="budget-row"><div class="top"><span>'+esc(categoryLabel(b.category))+'</span><span class="'+(over?'over':'fine')+'">'+(over?'超支 '+fmt(-b.remain):'剩余 '+fmt(b.remain))+'</span></div><div class="bar"><span class="'+(over?'over':'')+'" style="width:'+ratio+'%"></span></div><div class="meta"><span>已花 '+fmt(b.used)+'</span><span>可用 '+fmt(b.available)+'</span></div>'+(detail?'<div class="meta"><span>基础 '+fmt(b.base)+'</span><span>上月结余 '+fmt(b.carry)+'</span></div>':'')+'</div>';
}
function renderBudget(){
 let bs=budgetCats().map(c=>budgetFor(c,month)).filter(Boolean);
 $('budgetAvailable').textContent=fmt(bs.reduce((a,b)=>a+b.available,0));
 $('budgetUsed').textContent=fmt(bs.reduce((a,b)=>a+b.used,0));
 $('budgetMonth').textContent=month.replace('-',' 年 ')+' 月';
 $('budgetOverview').innerHTML=bs.map(b=>budgetRow(b)).join('')||'<p class="empty">暂未设置分类预算</p>';
 $('budgetDetails').innerHTML=bs.map(b=>budgetRow(b,true)).join('')||'<p class="empty">暂未设置分类预算</p>';
 const bf=$('budgetForm'),current=budgetFor(bf.category.value,month);
 if(document.activeElement!==bf.amount)bf.amount.value=current?(current.base/100).toFixed(2):'';
}
function getRows(){return state.rows.filter(r=>r.date.startsWith(month)).sort((a,b)=>b.date.localeCompare(a.date))}
function rowHTML(r,remove=false){return '<div class="row"><div><h3>'+esc(r.name)+'</h3><p class="muted">'+esc(r.date)+' · '+esc(categoryLabel(r.category))+'</p>'+(r.note?'<p class="muted ledger-note">'+esc(r.note)+'</p>':'')+'</div><div class="amount '+(r.type==='income'?'income':'')+'">'+(r.type==='income'?'+':'−')+fmt(r.amount)+'</div>'+(remove?'<button class="small ghost" data-remove="'+esc(r.id)+'">删除</button>':'')+'</div>'}
function savingsSummary(asOf=localDate()){
 if(!state.savings)return null;
 const {start,amount}=state.savings;
 const rows=state.rows.filter(r=>r.date>=start&&r.date<=asOf);
 const inc=rows.filter(r=>r.type==='income').reduce((sum,r)=>sum+r.amount,0);
 const out=rows.filter(r=>r.type==='expense').reduce((sum,r)=>sum+r.amount,0);
 return {inc,out,total:amount+inc-out};
}
function renderSavings(){const s=savingsSummary(),label=s?fmt(s.total):'未设置';
 for(const key of ['homeSavings','overviewSavings','savingsTotal'])$(key).textContent=label;
 $('savingsIn').textContent=s?fmt(s.inc):'—';$('savingsOut').textContent=s?fmt(s.out):'—';
 $('savingsBasis').textContent=state.savings?'自 '+state.savings.start:'尚未设置';
}
const sf=$('savingsForm');
function fillSavings(){sf.start.max=localDate();sf.start.value=state.savings?.start||localDate();sf.amount.value=state.savings?(state.savings.amount/100).toFixed(2):'';}
sf.onsubmit=e=>{e.preventDefault();if(!sf.reportValidity())return;
 const start=sf.start.value,amount=cents(sf.amount.value);
 if(!validDate(start)||start>localDate()||!validMoney(amount,true)){alert('请选择有效日期并填写起始存款。');return}
 state.savings={start,amount};if(!persist())return;render();fillSavings();$('savingsMsg').innerHTML='<p class="success">已保存起始存款。</p>';
};
function render(){renderBudget();renderSavings();const rows=getRows(), inc=rows.filter(x=>x.type==='income').reduce((a,r)=>a+r.amount,0),out=rows.filter(x=>x.type==='expense').reduce((a,r)=>a+r.amount,0);
$('monthName').textContent=month.replace('-',' 年 ')+' 月';$('overviewMonth').textContent=$('monthName').textContent;$('recordMonth').textContent='';$('flowCount').textContent=rows.length+' 笔记录';$('balance').textContent=fmt(inc-out);$('inc').textContent=fmt(inc);$('out').textContent=fmt(out);$('count').textContent=rows.filter(r=>r.type==='expense').length+' 笔';
$('categories').innerHTML=expenseCats().map(c=>{let s=rows.filter(r=>r.type==='expense'&&r.category===c).reduce((a,r)=>a+r.amount,0);let [,bg,tone]=palette[c]||palette[['宠物','鞋包','房租','衣服','日用洗化'][state.customCategories.indexOf(c)%5]]||palette['杂物'];return '<div class="category-tile" style="--tile:'+bg+';--tone:'+tone+'"><span class="tile-label">'+esc(categoryLabel(c))+'</span><strong>'+fmt(s)+'</strong><div class="bar"><span style="width:'+(out?100*s/out:0)+'%"></span></div></div>'}).join('');
$('remaining').textContent=fmt(state.plans.reduce((a,p)=>a+remaining(p),0));$('nextDue').textContent=fmt(state.plans.reduce((a,p)=>a+dueFor(p,shift(month,1)),0));
$('recordList').innerHTML=groupedRows(rows);$('dataInfo').textContent=state.rows.length+' 笔流水 · '+Object.keys(state.budgets).length+' 个月独立预算 · '+state.plans.length+' 个分期计划 · '+(state.savings?'含存款设置':'未设置存款');
$('planList').innerHTML=state.plans.map(p=>{const paid=state.rows.filter(r=>r.planId===p.id).length,unpaid=Array.from({length:p.terms},(_,i)=>i).find(i=>!planPaid(p,i));return '<div class="row"><div style="flex:1"><h3>'+esc(p.name)+'</h3><p class="muted">已还 '+paid+'/'+p.terms+' 期 · 每期 '+fmt(p.amount)+'</p><div class="bar"><span style="width:'+100*paid/p.terms+'%"></span></div><p class="muted" style="margin-top:7px">剩余 '+fmt(remaining(p))+(unpaid===undefined?' · 已结清':' · 下一期 '+shift(p.start,unpaid))+'</p></div>'+(unpaid===undefined?'':'<button class="small" data-pay="'+esc(p.id)+'" data-period="'+unpaid+'">记录实际还款</button>')+'</div>'}).join('')||'<p class="empty">没有分期计划</p>';
}
function setView(v){view=v;document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!==v);document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('active',b.dataset.view===v));window.scrollTo(0,0);if(v==='entry')f.date.value=localDate();if(v==='savings'){fillSavings();$('savingsMsg').innerHTML='';}render();if(v==='categorySettings'){$('categoryMsg').innerHTML='';renderCategoryManager()}}
function classify(n){let matches=expenseCats().filter(c=>c!=='分期还款'&&categoryLabel(c).length>=2&&n.includes(categoryLabel(c))).sort((a,b)=>categoryLabel(b).length-categoryLabel(a).length);if(matches.length)return matches[0];return /宠物|猫粮|猫砂|逗猫|狗粮|小猫/.test(n)?'宠物':/饭|早餐|午餐|晚餐|奶茶|咖啡|面|水果|外卖|菜|餐/.test(n)?'一日三餐':/房租/.test(n)?'房租':/鞋|包/.test(n)?'鞋包':/衣服|外套|裤|裙/.test(n)?'衣服':/洗衣|洗发|洗面|纸巾|牙膏|沐浴/.test(n)?'日用洗化':/口红|粉底|化妆|眼影|面霜/.test(n)?'化妆相关':'杂物'}
const f=$('entryForm'); f.date.value=today;
function setCats(){const prev=f.category.value,choices=f.type.value==='income'?['工资']:budgetCats();f.category.innerHTML=choices.map(optionHTML).join('');if(choices.includes(prev))f.category.value=prev}
f.type.addEventListener('change',setCats);f.name.addEventListener('change',()=>{if(f.type.value==='expense')f.category.value=classify(f.name.value)});setCats();
$('planForm').start.value=nowMonth;
const bf=$('budgetForm');function refreshBudgetCats(){const prev=bf.category.value,choices=budgetCats();bf.category.innerHTML=choices.map(optionHTML).join('');if(choices.includes(prev))bf.category.value=prev}refreshBudgetCats();
function showCategoryMessage(message,error=false){$('categoryMsg').innerHTML='<p class="'+(error?'warning':'success')+'">'+esc(message)+'</p>'}
function validateCategoryName(raw,key=null){const name=String(raw).trim();if(!name||name.length>12)return {error:'请输入 1–12 个字符的分类名称。'};const canonical=v=>String(v).normalize('NFKC').toLowerCase();if(['工资',...expenseCats()].some(c=>c!==key&&canonical(categoryLabel(c))===canonical(name)))return {error:'分类名称已存在，请换一个名称。'};return {name}}
function renderCategoryManager(){$('categoryManager').innerHTML=expenseCats().map(c=>'<form class="category-edit-form" data-category-edit="'+esc(c)+'"><label class="category-manager-label"><span hidden>编辑 '+esc(categoryLabel(c))+'</span><input name="categoryName" required maxlength="12" aria-label="编辑 '+esc(categoryLabel(c))+'" value="'+esc(categoryLabel(c))+'"></label><button class="small ghost" type="submit">保存</button></form>').join('')}
function categoriesChanged(){if(!persist())return false;setCats();refreshBudgetCats();render();renderCategoryManager();return true}
$('categoryAddForm').onsubmit=e=>{e.preventDefault();const input=e.target.categoryName,check=validateCategoryName(input.value);if(check.error){showCategoryMessage(check.error,true);return}const key='custom-'+id();state.customCategories.push(key);state.categoryNames[key]=check.name;if(!categoriesChanged())return;input.value='';showCategoryMessage('已添加 '+check.name)};
$('categoryManager').addEventListener('submit',e=>{e.preventDefault();const key=e.target.dataset.categoryEdit;if(!expenseCats().includes(key))return;const check=validateCategoryName(e.target.categoryName.value,key);if(check.error){showCategoryMessage(check.error,true);return}state.categoryNames[key]=check.name;if(!categoriesChanged())return;showCategoryMessage('分类已更新为 '+check.name)});
bf.category.onchange=()=>{const b=budgetFor(bf.category.value,month);bf.amount.value=b?(b.base/100).toFixed(2):''};
bf.onsubmit=e=>{e.preventDefault();if(!bf.reportValidity())return;state.budgets[month]??={};state.budgets[month][bf.category.value]=cents(bf.amount.value);if(!persist())return;$('budgetMsg').innerHTML='<p class="success">已保存分类基础预算。</p>';render()};
$('prevBudget').onclick=()=>{month=shift(month,-1);render()};$('nextBudget').onclick=()=>{month=shift(month,1);render()};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.view)setView(b.dataset.view);if(b.dataset.remove){let r=state.rows.find(r=>r.id===b.dataset.remove);if(r&&confirm('删除这条记录？'+(r.planId?'对应分期将重新标为未还。':''))){state.rows=state.rows.filter(x=>x.id!==r.id);if(persist())render()}}if(b.dataset.pay){let p=state.plans.find(p=>p.id===b.dataset.pay),i=Number(b.dataset.period);if(!p||planPaid(p,i))return;let when=prompt('实际还款日期（YYYY-MM-DD）',localDate());if(!when)return;if(!/^\d{4}-\d{2}-\d{2}$/.test(when)||Number(when.slice(5,7))<1||Number(when.slice(5,7))>12||Number(when.slice(8))<1||Number(when.slice(8))>31||Number(when.slice(8))>new Date(Number(when.slice(0,4)),Number(when.slice(5,7)),0).getDate()||when>localDate()){alert('请选择有效、已发生的还款日期。');return}state.rows.push({id:id(),date:when,name:p.name+' · 第'+(i+1)+'期',type:'expense',category:'分期还款',amount:p.amount,planId:p.id,period:i});if(persist())render()}})
$('prevMonth').onclick=$('prevOverview').onclick=()=>{month=shift(month,-1);render()};$('nextMonth').onclick=$('nextOverview').onclick=()=>{month=shift(month,1);render()};
f.onsubmit=e=>{e.preventDefault();if(!f.reportValidity())return;state.rows.push({id:id(),date:f.date.value,name:f.name.value.trim(),amount:cents(f.amount.value),type:f.type.value,category:f.category.value,...(f.note.value.trim()?{note:f.note.value.trim()}: {})});if(!persist())return;month=f.date.value.slice(0,7);f.name.value='';f.amount.value='';f.note.value='';$('entryMsg').innerHTML='<p class="success">已保存记录。</p>';setView('home')};
$('planForm').onsubmit=e=>{e.preventDefault();let f=e.target;if(!f.reportValidity())return;state.plans.push({id:id(),name:f.name.value.trim(),amount:cents(f.amount.value),terms:Number(f.terms.value),start:f.start.value});if(!persist())return;f.reset();f.start.value=nowMonth;render()};
$('parse').onclick=()=>{pending=[];let failures=[];$('bulk').value.split(/\n/).map(x=>x.trim()).filter(Boolean).forEach(line=>{const separator=line.search(/[|｜]/),record=(separator<0?line:line.slice(0,separator)).trim(),note=separator<0?'':line.slice(separator+1).trim();let m=record.match(/^(.*?)\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)\s*元?$/);if(!m||!validText(m[1].trim(),160)||!validMoney(cents(m[2]))||note.length>200){failures.push(line);return}pending.push({id:id(),date:f.date.value||today,name:m[1].trim(),amount:cents(m[2]),type:'expense',category:classify(m[1]),...(note?{note}: {})})});$('bulkPreview').innerHTML=pending.map(r=>rowHTML(r)).join('')+(pending.length?'<button class="primary" id="commitBulk" style="margin-top:12px">确认导入 '+pending.length+' 笔</button>':'');$('bulkMsg').innerHTML=failures.length?'<p class="warning">以下记录无法识别，未导入：'+esc(failures.join('；'))+'</p>':'';let b=$('commitBulk');if(b)b.onclick=()=>{state.rows.push(...pending);let n=pending.length;if(!persist())return;pending=[];$('bulkPreview').innerHTML='';$('bulk').value='';$('bulkMsg').innerHTML='<p class="success">已导入 '+n+' 笔记录。</p>';render()}};
function downloadFile(content,type,name){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function dataMessage(message,error=false){$('dataMsg').innerHTML='<p class="'+(error?'warning':'success')+'">'+esc(message)+'</p>'}
function makeCSV(){const quote=s=>'"'+String(s).replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';return '\uFEFF日期,类型,项目,分类,金额,备注\r\n'+[...state.rows].sort((a,b)=>a.date.localeCompare(b.date)).map(r=>[r.date,r.type==='income'?'收入':'支出',r.name,categoryLabel(r.category),(r.amount/100).toFixed(2),r.note||''].map(quote).join(',')).join('\r\n')}
$('export').onclick=()=>{if(invalidRaw!==null){dataMessage('原始数据无法读取，请先恢复。',true);return}downloadFile(makeCSV(),'text/csv;charset=utf-8','账本流水-'+localDate()+'.csv');dataMessage('已发起 CSV 下载。')};
$('backup').onclick=()=>{if(invalidRaw!==null){dataMessage('请先下载原始数据或恢复备份。',true);return}downloadFile(JSON.stringify(buildBackup(state),null,2),'application/json','账本完整备份-'+localDate()+'.json');dataMessage('已发起完整备份下载，请确认文件已保存。')};
$('rawRecovery').onclick=()=>{if(invalidRaw!==null)downloadFile(invalidRaw,'application/json','账本原始数据-'+localDate()+'.json')};
let restorePending=null,restoreRead=0;
$('restorePick').onclick=()=>{$('restoreFile').click()};
$('restoreFile').onchange=async e=>{const file=e.target.files?.[0],seq=++restoreRead;e.target.value='';restorePending=null;$('restorePreview').innerHTML='';if(!file)return;
 try{if(file.size>20*1024*1024)throw Error('文件超过 20 MB。');const parsed=parseLedgerBackup(await file.text(),CATS,standardLabels);if(seq!==restoreRead)return;restorePending=parsed;
 $('restorePreview').innerHTML='<div class="metric"><p>即将恢复：'+parsed.rows.length+' 笔流水、'+Object.keys(parsed.budgets).length+' 个月独立预算、'+parsed.customCategories.length+' 个自定义分类、'+parsed.plans.length+' 个分期计划，'+(parsed.savings?'含存款设置':'未设置存款')+'。</p><p class="warning">恢复会替换本机当前账本，不会合并。请先下载当前备份。</p><div class="actions" style="margin-top:12px"><button class="primary" id="confirmRestore">确认恢复</button><button class="ghost" id="cancelRestore">取消</button></div></div>';
 $('confirmRestore').onclick=()=>{if(!restorePending||!confirm('确定用此备份替换本机当前账本？建议先下载当前完整备份。'))return;state=restorePending;if(!persist(true)){dataMessage('恢复失败，当前账本未改变。',true);return}restorePending=null;$('restorePreview').innerHTML='';pending=[];$('bulkPreview').innerHTML='';month=localDate().slice(0,7);setCats();refreshBudgetCats();render();dataMessage('已恢复完整账本。')};
 $('cancelRestore').onclick=()=>{restorePending=null;$('restorePreview').innerHTML='';dataMessage('已取消恢复。')};dataMessage('已核验备份内容，请确认后恢复。')
 }catch(err){if(seq===restoreRead)dataMessage(err.message||'无法读取备份文件。',true)}};
render();
