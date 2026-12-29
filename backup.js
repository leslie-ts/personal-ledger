'use strict';
/* The backup file is parsed and validated entirely in the browser. */
const LEDGER_SCHEMA='one-page-ledger-backup';
const MAX_CENTS=9999999900;
function validMonth(m){return typeof m==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m)&&Number(m.slice(0,4))>=1900&&Number(m.slice(0,4))<=2199}
function validDate(d){if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!validMonth(d.slice(0,7)))return false;let day=Number(d.slice(8));return day>=1&&day<=new Date(Number(d.slice(0,4)),Number(d.slice(5,7)),0).getDate()}
function validMoney(n,zero=false){return Number.isSafeInteger(n)&&n>=(zero?0:1)&&n<=MAX_CENTS}
function validText(v,max){return typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=max}
function plainObject(o){return !!o&&typeof o==='object'&&!Array.isArray(o)}
function buildBackup(data){return {schema:LEDGER_SCHEMA,version:1,exportedAt:new Date().toISOString(),data}}
function validateLedgerData(d,defaults,labels){
 const bad=msg=>{throw Error(msg)};
 if(!plainObject(d)||!Array.isArray(d.rows)||!Array.isArray(d.plans)||!plainObject(d.budgets)||!plainObject(d.categoryNames)||!Array.isArray(d.customCategories))bad('备份缺少完整的账本数据。');
 const custom=new Set(),allowed=new Set(defaults),names={};
 for(const c of d.customCategories){if(typeof c!=='string'||!/^custom-[a-zA-Z0-9-]{1,95}$/.test(c)||allowed.has(c)||custom.has(c))bad('自定义分类编号不正确或重复。');custom.add(c);allowed.add(c)}
 for(const [k,v] of Object.entries(d.categoryNames)){if(!allowed.has(k)||!validText(v,12))bad('分类名称无效。');names[k]=v}
 const canonical=n=>n.normalize('NFKC').toLowerCase(),usedNames=new Set(['工资']);
 for(const c of allowed){if(custom.has(c)&&!Object.hasOwn(names,c))bad('自定义分类缺少名称。');const n=canonical(names[c]||labels[c]||c);if(usedNames.has(n))bad('存在重复的分类名称。');usedNames.add(n)}
 const plans=[],planById=new Map();
 for(const p of d.plans){if(!plainObject(p)||!validText(p.id,128)||planById.has(p.id)||!validText(p.name,80)||!validMoney(p.amount)||!Number.isInteger(p.terms)||p.terms<1||p.terms>120||!validMonth(p.start))bad('存在无效或重复的分期计划。');const q={id:p.id,name:p.name,amount:p.amount,terms:p.terms,start:p.start};plans.push(q);planById.set(q.id,q)}
 const rows=[],rowIds=new Set(),paid=new Set();
 for(const r of d.rows){if(!plainObject(r)||!validText(r.id,128)||rowIds.has(r.id)||!validDate(r.date)||!validText(r.name,160)||!validMoney(r.amount)||!['expense','income'].includes(r.type))bad('存在无效或重复的流水。');
  if(r.type==='income'?r.category!=='工资':!allowed.has(r.category))bad('流水使用了不存在的分类。');
  const row={id:r.id,date:r.date,name:r.name,type:r.type,category:r.category,amount:r.amount};rowIds.add(row.id);
  if(Object.hasOwn(r,'note')){if(typeof r.note!=='string'||r.note.length>200)bad('流水备注无效。');const note=r.note.trim();if(note)row.note=note;}
  if(r.category==='分期还款'||Object.hasOwn(r,'planId')||Object.hasOwn(r,'period')){const p=planById.get(r.planId),key=JSON.stringify([r.planId,r.period]);if(r.type!=='expense'||r.category!=='分期还款'||!p||!Number.isInteger(r.period)||r.period<0||r.period>=p.terms||r.amount!==p.amount||paid.has(key))bad('分期还款与计划不匹配或重复。');paid.add(key);row.planId=r.planId;row.period=r.period}
  rows.push(row)
 }
 const budgets={};for(const [m,values] of Object.entries(d.budgets)){if(!validMonth(m)||!plainObject(values))bad('预算月份无效。');const b={};for(const [k,v] of Object.entries(values)){if(!allowed.has(k)||k==='分期还款'||!validMoney(v,true))bad('预算分类或金额无效。');b[k]=v}budgets[m]=b}
 let savings=null;
 if(Object.hasOwn(d,'savings')&&d.savings!==null){
  const v=d.savings;
  if(!plainObject(v)||!validDate(v.start)||!validMoney(v.amount,true))bad('起始存款日期或金额无效。');
  savings={start:v.start,amount:v.amount};
 }
 return {rows,plans,budgets,categoryNames:names,customCategories:[...custom],savings}
}
function parseLedgerBackup(text,defaults,labels){let data;try{data=JSON.parse(text)}catch{throw Error('不是有效的 JSON 备份文件。')}if(!plainObject(data)||data.schema!==LEDGER_SCHEMA||data.version!==1)throw Error('不支持此备份格式，请选择本账本导出的完整 JSON 备份。');return validateLedgerData(data.data,defaults,labels)}
