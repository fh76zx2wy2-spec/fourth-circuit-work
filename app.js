import {addPasskeySettings,addPasskeyUnlock} from './diwan/passkeys.js?v=2';
import {canShowDiwan, loadDiwanAccess, mountDiwan} from './diwan-panel.js?v=5.0.42';
/* تنظيم أعمال الدائرة الرابعة: GitHub Pages frontend + restricted Supabase backend */
const CONFIG = window.APP_CONFIG || {};
const DEMO = !CONFIG.supabaseUrl || !CONFIG.supabasePublishableKey;
const APP_NAME = 'المُــنـظِّـم';
const KSA = 'Asia/Riyadh';
const clockFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: KSA, hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
});
function riyadhClock(now = new Date()) {
  const {hour, minute, second, dayPeriod} = Object.fromEntries(clockFormatter.formatToParts(now).map(part => [part.type, part.value]));
  return `${hour}:${minute}:${second} ${dayPeriod === 'AM' ? 'ص' : 'م'}`;
}
function updateClock(){
  const now=new Date();
  const clock=document.querySelector('[data-riyadh-clock]');
  if(clock)clock.textContent=riyadhClock(now);
  updateCurrentSessionHighlight(now);
}
const $ = (s) => document.querySelector(s);
const latinDigits=(value='')=>String(value??'').replace(/[٠-٩۰-۹]/g,digit=>
 String(digit.charCodeAt(0)-(digit<='٩'?0x660:0x6f0)));
function normalizeNumberInput(input){
 if(input.closest('#diwan-slot'))return;
 if(!input.matches('input[type="text"],input[type="search"],input:not([type]),input#account-password,textarea'))return;
 const value=latinDigits(input.value);
 if(value===input.value)return;
 const {selectionStart,selectionEnd,selectionDirection}=input;
 input.value=value;
 if(selectionStart!==null)input.setSelectionRange(selectionStart,selectionEnd,selectionDirection);
}
// رقم القضية وحده (أرقام فقط)، ولو جاء مع نص مثل «بيانات القضية 4671363640».
function caseDigits(value){const v=latinDigits(String(value??''));const m=v.match(/\d{9,10}/);return m?m[0]:v.replace(/\D/g,'')||v.trim();}
// رقم قضية قابل للفتح: الضغط على السطر كله ينقل إلى القضية، ويبقى زر النسخ داخل نافذة القضية نفسها.
function openCaseAttrs(n){return `class="case-open" data-open-case="${esc(caseDigits(n))}" role="button" tabindex="0" title="فتح القضية"`;}
function caseLink(n,own=false){const d=caseDigits(n);return own?`<span class="case-link" data-open-case="${esc(d)}" role="button" tabindex="0"><bdi>${esc(d)}</bdi></span>`:`<span class="case-link"><bdi>${esc(d)}</bdi></span>`;}
function caseNumberButton(value){
 const n=caseDigits(value);
 return `<button type="button" class="copy-case-number" data-copy-case-number="${esc(n)}" title="نسخ رقم القضية" aria-label="نسخ رقم القضية ${esc(n)}"><bdi>${esc(n)}</bdi></button>`;
}
const copyCaseFieldButton='<button type="button" class="copy-case-number" data-copy-case-field aria-label="نسخ رقم القضية" title="نسخ رقم القضية">نسخ</button>';
async function copyCaseNumber(button){
 const raw=button.dataset.copyCaseNumber??button.parentElement.querySelector('input')?.value;
 const value=caseDigits(raw);
 if(!value)return;
 try{
  await navigator.clipboard.writeText(value);
  notify('تم نسخ رقم القضية','success');
 }catch{
  notify('تعذّر نسخ رقم القضية.','error');
 }
}
function savedText(value,original){
 const text=String(value??'');
 return typeof original==='string'&&text===original?original:latinDigits(text).trim();
}
const esc = (v = '') => latinDigits(v).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const riyadhDateFormatter = new Intl.DateTimeFormat('en-US',{timeZone:KSA,year:'numeric',month:'2-digit',day:'2-digit'});
const todayRiyadh = (now=new Date()) => {
  const parts = riyadhDateFormatter.formatToParts(now);
  return `${parts.find(x=>x.type==='year').value}-${parts.find(x=>x.type==='month').value}-${parts.find(x=>x.type==='day').value}`;
};
const addDays = (iso, days) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); };
const tomorrow = () => addDays(todayRiyadh(), 1);
const nextWorkday = () => {let d=todayRiyadh();do{d=addDays(d,1);}while([5,6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()));return d;};
const hijri = (d) => {try{return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{numberingSystem:'latn',day:'numeric',month:'long',year:'numeric',timeZone:KSA}).format(new Date(`${d}T12:00:00Z`));}catch{return d;}};
const gregorian = (d) => {try{return new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{numberingSystem:'latn',weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:KSA}).format(new Date(`${d}T12:00:00Z`));}catch{return d;}};
// جميع التواريخ المعروضة هجرية بأم القرى، وتُحفظ بصيغة ISO داخل القاعدة للفرز فقط.
const hijriLong=(iso)=>{try{return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{numberingSystem:'latn',weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${iso}T12:00:00Z`));}catch{return iso||'—';}};
// أيام العمل خلال الأربعة عشر يومًا القادمة (كانت خمسة أيام عمل).
const UPCOMING_DAYS=14;
const fiveWorkdays=()=>{const out=[];for(let i=1;i<=UPCOMING_DAYS;i++){const day=addDays(todayRiyadh(),i);if(![5,6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()))out.push(day);}return out;};
function displayWorkday(now=new Date()){
 // Saudi Arabia is UTC+3. Subtracting five local hours moves the civil boundary to 05:00.
 let day=new Date(now.getTime()-2*3600000).toISOString().slice(0,10);
 // الجمعة والسبت: يبدأ عرض يوم الأحد، واليوم المنتهي ينتقل إلى «الجلسات السابقة».
 while([5,6].includes(new Date(day+'T12:00:00Z').getUTCDay()))day=addDays(day,1);
 return day;
}
let displayedWorkday=displayWorkday();
function refreshDisplayWorkday(){
 const day=displayWorkday();
 if(day===displayedWorkday)return;
 displayedWorkday=day;
 if(!state.historyDate)state.filterDate=day;
 if(!state.form&&!bulkEntry&&!state.taskForm&&['dashboard','cases','poster'].includes(state.screen))render();
}
const displayDays=()=>[...new Set([displayedWorkday,todayRiyadh(),...fiveWorkdays()])].filter(day=>![5,6].includes(new Date(day+'T12:00:00Z').getUTCDay()));
function previousSessionsPicker(){
 if(!isJudge())return '';
 const days=[...new Set(state.cases.map(c=>c.session_date).filter(date=>date<displayedWorkday))].sort().reverse();
 if(!days.length&&!isJudge())return '';
 return `<select class="field workday-select" data-previous-sessions aria-label="عرض الجلسات السابقة"><option value="">عرض الجلسات السابقة</option>${days.map(date=>`<option value="${esc(date)}" ${state.historyDate===date?'selected':''}>${esc(hijriLong(date))}</option>`).join('')}</select>`;
}
const dayWithinWindow=(day)=>fiveWorkdays().includes(day);
function workdaySelect(value,attr,label='اختر يوم الجلسات'){
  const days=(attr==='data-filter-date'?displayDays():fiveWorkdays()).filter(d=>attr!=='data-filter-date'||dayOpenToViewer(d)),opts=days.map((day)=>`<option value="${day}" ${day===value?'selected':''}>${esc(hijriLong(day))}</option>`).join('');
  const outside=value&&!days.includes(value)?`<option selected disabled value="${esc(value)}">${attr==='data-filter-date'?esc(hijriLong(value)):'تاريخ قديم خارج الأيام الخمسة — اختر يومًا جديدًا'}</option>`:'';
  return `<select class="field workday-select" ${attr} aria-label="${esc(label)}">${outside}${opts}</select>`;
}
function dayTabs(){return `<div class="workday-tabs" role="group" aria-label="اختيار يوم العمل">${displayDays().map(day=>{const weekday=new Intl.DateTimeFormat('ar-SA',{numberingSystem:'latn',weekday:'long',timeZone:'UTC'}).format(new Date(`${day}T12:00:00Z`));const parts=hijriParts(day);const label=HIJRI_MONTHS[parts.month-1];const open=dayOpenToViewer(day),count=open?state.cases.filter(c=>c.session_date===day).length:0;if(!open)return `<button type="button" class="workday-tab locked" disabled aria-disabled="true" title="تُعرض جلسات اليوم والغد فقط"><b>${weekday}</b><span>${parts.day} ${label}</span><small class="none">—</small></button>`;return `<button type="button" data-day-tab="${day}" aria-pressed="${day===state.filterDate}" class="workday-tab ${day===state.filterDate?'active':''}"><b>${weekday}</b><span>${parts.day} ${label}</span><small class="${count?'':'none'}">${count?casesWord(count):'لا توجد جلسات'}</small></button>`;}).join('')}</div>`;}
const HIJRI_MONTHS=['محرم','صفر','ربيع الأول','ربيع الآخر','جمادى الأولى','جمادى الآخرة','رجب','شعبان','رمضان','شوال','ذو القعدة','ذو الحجة'];
const hPartsFormatter=new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura',{year:'numeric',month:'numeric',day:'numeric',timeZone:'UTC'});
function hijriParts(iso){if(!iso)return null;const x=Object.fromEntries(hPartsFormatter.formatToParts(new Date(`${iso}T12:00:00Z`)).map(p=>[p.type,p.value]));return {year:Number(x.year),month:Number(x.month),day:Number(x.day)};}
function fromHijri(year,month,day){
  if(!year||!month||!day||month>12||day>30)return null;
  // قلب التاريخ الهجري إلى قيمة ميلادية داخلية للحفظ، من غير عرضه للمستخدم.
  const cur=todayRiyadh(),cp=hijriParts(cur),monthDelta=(year-cp.year)*12+(month-cp.month);
  const estimate=Date.parse(`${cur}T12:00:00Z`)+Math.round(monthDelta*29.53059+day-cp.day)*86400000;
  for(let diff=0;diff<=24;diff++)for(const sign of diff===0?[0]:[-1,1]){
    const iso=new Date(estimate+sign*diff*86400000).toISOString().slice(0,10),p=hijriParts(iso);
    if(p.year===year&&p.month===month&&p.day===day)return iso;
  }
  return null;
}
function hijriPicker(field,iso,label,{past=10,future=3,minYear,numberedMonths=false,mandatory=false,parts:chosenParts}={}){
  const parts=chosenParts||hijriParts(iso),year=hijriParts(todayRiyadh()).year;
  const attrs=`data-hijri-field="${field}"`;
  const picker=(part,items,placeholder)=>`<select class="input hijri-date-part" ${attrs} data-hijri-part="${part}" aria-label="${label} - ${placeholder}" ${mandatory?'required':''}><option value="">${placeholder}</option>${items.map(([v,l])=>`<option value="${v}" ${parts?.[part]===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
  const days=Array.from({length:30},(_,i)=>[i+1,String(i+1)]),months=HIJRI_MONTHS.map((v,i)=>[i+1,numberedMonths?`${i+1} - ${v}`:v]);
  const yearValues=minYear===undefined
    ?Array.from({length:past+future+1},(_,i)=>year+future-i)
    :Array.from({length:year+future-minYear+1},(_,i)=>year+future-i);
  const years=yearValues.map(v=>[v,String(v)+' هـ']);
  return `<div class="form-group hijri-field ${mandatory?'mandatory':''}"><label class="form-label">${label}${mandatory?CASE_STAR:''}</label><div class="hijri-parts" role="group" aria-label="${label}">${picker('day',days,'اليوم')}${picker('month',months,'الشهر')}${picker('year',years,'السنة')}</div><small class="hijri-help">التاريخ الهجري وفق تقويم أم القرى${!mandatory?' — اتركه فارغًا إذا لم يوجد':''}</small></div>`;
}
function readHijriPicker(field,required=false){
 const arr=[...document.querySelectorAll(`[data-hijri-field="${field}"]`)];if(!arr.length)return {ok:true,value:''};
 const vals=Object.fromEntries(arr.map(el=>[el.dataset.hijriPart,Number(el.value)||0]));
 const any=Object.values(vals).some(Boolean),all=Object.values(vals).every(Boolean);
 if(!any&&!required)return {ok:true,value:''};
 if(!all)return {ok:false,message:'أكمل اليوم والشهر والسنة بالتاريخ الهجري.'};
 const iso=fromHijri(vals.year,vals.month,vals.day);
 return iso?{ok:true,value:iso}:{ok:false,message:'التاريخ الهجري غير صحيح؛ قد يكون الشهر 29 يومًا فقط.'};
}
function minutesExtract(caseItem){
  if(caseItem.stage==='first')return {overview:caseItem.struck_before?'سبق شطب الدعوى، وأُعيد السير فيها؛ تُعامل جلسة أولى.':'جلسة تحضيرية أولى، لا يوجد ضبط جلسة سابقة.',evidence:''};
  const original=String(caseItem.previous_minutes||'').trim();
  if(!original)return {overview:'لم يُدخل ضبط الجلسة السابقة بعد.',evidence:''};
  const segments=original.replace(/\r/g,'').split(/(?<=[.؛؟\n])\s*|(?=وقررت\s+الدائرة)|(?=ثم\s+قررت\s+الدائرة)/).map(x=>x.trim()).filter(Boolean);
  const highlights=segments.filter(t=>/حضر|قدم|قرر|أفاد|طلب|جواب|مذكرة|جلسة|بينه|بينة|خبير|محضر|حكم|اليمين|الرد/.test(t));
  const overview=short((highlights.length?highlights.slice(0,3):segments.slice(0,2)).join(' '),500);
  const evidence=segments.find(x=>/رفعت\s+الجلسة|أجلت\s+الجلسة|تأجيل\s+الجلسة|لذلك\s+رفعت/.test(x))||'';
  return {overview:pii(overview),evidence:pii(short(evidence,450))};
}
const stamp = (v) => v ? new Intl.DateTimeFormat('ar-SA',{numberingSystem:'latn',timeZone:KSA,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(v)) : '—';
const tm = (value) => {if(!value)return 'غير محدد';const [h,m]=value.split(':').map(Number);return `${h>12?h-12:h||12}:${String(m).padStart(2,'0')} ${h>=12?'م':'ص'}`;};
const short = (v,len=90) => String(v||'').length>len?String(v).slice(0,len)+'…':String(v||'');
const uid = () => crypto.randomUUID?.() || String(Date.now());
const STAFF = [
  {id:'judge-ziyad',display_name:'زياد محمد البابطين',role:'judge'},
  {id:'secretary-yahya',display_name:'يحيى محمد إبراهيم بكري',role:'secretary'},
  {id:'secretary-abdulrahman',display_name:'عبد الرحمن يحيى علي الشريف',role:'secretary'},
];
// لا توجد قضايا أو مهام افتراضية في النسخة الجديدة.
const DEMO_TASKS = [];
const DEMO_CASES = [];
const DEMO_STORE = 'fourth-circuit-demo-v3-clean';
const app = $('#app');
const state = {client:null,user:null,profile:null,cases:DEMO?[...DEMO_CASES]:[],tasks:DEMO?[...DEMO_TASKS]:[],reportApprovals:[],notifications:[],profiles:DEMO?STAFF:[],taskEditorId:null,taskForm:null,taskFilter:'mine',taskSearch:'',selectedPerson:null,loginSent:false,authEmail:'',screen:'dashboard',filterDate:displayedWorkday,historyDate:null,search:'',stageFilter:'all',detailId:null,editorId:null,form:null,showSource:false,showNotifs:false,authMode:'login',authBusy:false,loading:false,posterApprovedOnly:false,exporting:false,sub:null,initialNotifLoad:true,followups:new Map()};
// أيقونات الأقسام: الرئيسية بيت، الجلسات مطرقة، المهام لوح مهام، التوزيع تقويم بساعة، الديوان صندوق أرشيف.
const TILE_SHORT={dashboard:'الرئيسية',cases:'الجلسات',tasks:'المهام',hearings:'التوزيع',diwan:'الديوان',stats:'الإحصائيات',review:'المراجعة'};
const navIcons = {"bell": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 8a6 6 0 0 1 12 0c0 7 3 8.5 3 8.5H3S6 15 6 8\"/><path d=\"M10.3 20a1.9 1.9 0 0 0 3.4 0\"/></svg>", "eye": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></svg>", "stats": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 20h16\"/><rect x=\"5.5\" y=\"11\" width=\"3\" height=\"6.5\" rx=\"1\"/><rect x=\"10.5\" y=\"7\" width=\"3\" height=\"10.5\" rx=\"1\"/><rect x=\"15.5\" y=\"3.5\" width=\"3\" height=\"14\" rx=\"1\"/></svg>", "settings": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/></svg>", "home": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3.5 10.5 12 3.8l8.5 6.7\"/><path d=\"M5.5 9v10.2h13V9\"/><path d=\"M10 19.2v-5.4h4v5.4\"/></svg>", "gavel": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"9.2\" y=\"2.8\" width=\"6\" height=\"9\" rx=\"1.3\" transform=\"rotate(45 12.2 7.3)\"/><path d=\"m11 10.8-6.6 6.6\"/><path d=\"M13 20.5h8\"/><rect x=\"14\" y=\"16.8\" width=\"6\" height=\"3.7\" rx=\".9\"/></svg>", "tasks": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"5\" y=\"4.5\" width=\"14\" height=\"16\" rx=\"2.2\"/><path d=\"M9 3.5h6v2.4H9z\"/><path d=\"m8.3 11.2 1.4 1.4 2.6-2.6\"/><path d=\"M13.6 11.4h2.6\"/><path d=\"m8.3 16 1.4 1.4 2.6-2.6\"/><path d=\"M13.6 16.2h2.6\"/></svg>", "schedule": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3.5\" y=\"5\" width=\"13\" height=\"13\" rx=\"2\"/><path d=\"M3.5 9h13M7.5 3.2v3.4M12.5 3.2v3.4\"/><circle cx=\"17\" cy=\"16.5\" r=\"4\"/><path d=\"M17 14.6v2l1.3.9\"/></svg>", "archive": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"4.3\" rx=\"1.2\"/><path d=\"M5 8.8v10.7h14V8.8\"/><path d=\"M10 12.5h4\"/></svg>", "review": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 6h9M5 10h6M5 14h4\"/><circle cx=\"15.5\" cy=\"14.5\" r=\"3.5\"/><path d=\"m18 17 2.5 2.5\"/></svg>"};
const icons = {dashboard:'⌂',cases:'▤',tasks:'☷',poster:'▧',bell:'◌',plus:'＋',refresh:'↻',check:'✓',edit:'✎',eye:'◉',close:'✕',download:'↓',logout:'↪',shield:'◇',calendar:'▦'};
const actorId=()=>state.user?.id||state.profile?.id||'';
const realJudge=()=>state.profile?.role==='judge';
// «عرض بعين الموظف»: القاضي يرى المنظم كما يراه الموظف، دون تعديل. الصلاحيات الحقيقية لا تتغير.
const isJudge=()=>realJudge()&&!state.viewAs;
// إخفاء أرقام الهوية والإقامة والجوال عن الموظفين عند العرض فقط (البيانات المحفوظة لا تتغير، وتظهر كاملة للقاضي).
const PII_RE=/(^|[^0-9٠-٩])((?:[12١٢][0-9٠-٩]{9})|(?:(?:\+?966|٩٦٦|0|٠)?[5٥][0-9٠-٩]{8}))(?![0-9٠-٩])/g;
const maskDigits=n=>{if(/^(14[45]|١٤[٤٥])/.test(n)&&n.length===10)return n;const k=n.length;return n.slice(0,2)+'•'.repeat(Math.max(3,k-5))+n.slice(-3);};
const pii=v=>isJudge()||v==null?v:String(v).replace(PII_RE,(m,pre,num)=>pre+maskDigits(num));
const viewerId=()=>state.viewAs?.id||actorId();
const roleTitle=(role)=>({judge:'القاضي',writer:'كاتب الضبط',secretary:'أمين السر'}[role]||'مستخدم');
const safeStored=(k)=>{try{return JSON.parse(localStorage.getItem(k)||'null');}catch{return null;}};
function persistDemo(){if(!DEMO)return;localStorage.setItem(DEMO_STORE,JSON.stringify({cases:state.cases,tasks:state.tasks,notifications:state.notifications,reportApprovals:state.reportApprovals}));}
function demoEvent(message){state.notifications.unshift({id:uid(),message,created_at:new Date().toISOString(),read_at:null,recipient_id:'all',actor_id:actorId()});persistDemo();}
const taskCategories={case:'قضية',email:'بريد',ticket:'تذكرة',followup:'متابعة',general:'أخرى'};
const priorityNames={urgent:'عاجلة',normal:'عادية',low:'منخفضة'};
function notify(message,type=''){const el=document.createElement('div');el.className=`toast ${type}`;el.textContent=latinDigits(message);$('#toast-root').append(el);setTimeout(()=>el.remove(),4700);}
function initialForm(date=dayWithinWindow(state.filterDate)?state.filterDate:nextWorkday()){return {case_number:'',session_date:date,session_time:'08:00',plaintiffs:'',defendants:'',case_type:'',claim_summary:'',stage:'first',previous_date:'',previous_minutes:'',status:'draft'};}
const statusTitle = (v)=>({draft:'مسودة',ready:'بانتظار الاعتماد',approved:'معتمدة'}[v]||'مسودة');
const sessionOrdinals=['','الأولى','الثانية','الثالثة','الرابعة','الخامسة','السادسة','السابعة','الثامنة','التاسعة','العاشرة'];
function caseStageTitle(c){
 if(c.stage==='first')return c.struck_before?'جلسة تحضيرية (أولى) · سبق شطبها':'جلسة تحضيرية (أولى)';
 const n=Number(c.session_number);
 if(!Number.isInteger(n)||n<2||n>100)return 'جلسة لاحقة · رقم الجلسة غير مسجل';
 return sessionOrdinals[n]?`الجلسة ${sessionOrdinals[n]} (${n})`:`الجلسة رقم ${n}`;
}

// الموظفون يرون جلسات اليوم ويوم العمل التالي فقط؛ ما بعدهما يظهر «—» بلا عدد.
function staffDays(){const t=todayRiyadh();return displayDays().filter(d=>d>=t).sort().slice(0,2);}
const dayOpenToViewer=day=>isJudge()||staffDays().includes(day);
const listForDate=()=>!dayOpenToViewer(state.filterDate)?[]:state.cases.filter(c=>c.session_date===state.filterDate).sort((a,b)=>String(a.session_time).localeCompare(String(b.session_time)));
const filteredCases=()=>listForDate().filter(c=>(state.stageFilter==='all'||c.status===state.stageFilter)&&[c.case_number,c.plaintiffs,c.defendants,c.case_type,c.claim_summary].some(v=>latinDigits(v).includes(state.search)));
const profileName=(id)=>state.profiles.find(p=>p.id===id)?.display_name||'الاسم غير متاح';
function navigate(screen,taskId=null){if(screen==='diwan'&&(!canShowDiwan(state)||state.viewAs))return;if(screen==='review'&&isJudge())screen='dashboard';if(screen==='stats'&&!isJudge())screen='dashboard';if(screen==='stats')void loadStats(true);if(screen==='review')loadReview();state.screen=screen;state.focusedTaskId=taskId;if(screen!=='submission')state.submission=null;state.showNotifs=false;render();window.scrollTo({top:0,behavior:'smooth'});}
const organizerPasskeyButton='<button type="button" class="icon-button" aria-label="مفتاح مرور المنظّم" title="مفتاح مرور المنظّم" data-action="organizer-passkey-settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:18px;height:18px"><circle cx="8" cy="15" r="4"/><path d="M10.8 12.2 20 3M16 7l3 3M14 9l2 2"/></svg></button>';
let shellEntered=false,dataRevealed=false;
function bootSkeleton(){return `<div class="boot-skeleton" aria-busy="true" aria-label="جارٍ تحميل البيانات">${'<div class="sk-card"><span></span><span></span><span></span></div>'.repeat(4)}</div>`;}
function shell(){
 const n=state.unreadCount??0;
 // «مراجعة جلسات اليوم» للموظفين فقط؛ لا تظهر للقاضي.
 const nav=[['dashboard','الرئيسية',navIcons.home],['cases','الجلسات',navIcons.gavel],...(isJudge()?[]:[['review','مراجعة جلسات اليوم',navIcons.review]]),['tasks','المهام والمتابعة',navIcons.tasks],['hearings','توزيع الجلسات',navIcons.schedule],...(isJudge()?[['stats','الإحصائيات',navIcons.stats]]:[])];
 // ديوان القضايا للقاضي وحده؛ ولا يظهر حتى في «عرض بعين الموظف».
 const diwanAccess=canShowDiwan(state)&&!state.viewAs;
 if(diwanAccess)nav.push(['diwan','ديوان القضايا',navIcons.archive]);
 const inDiwan=state.screen==='diwan'&&diwanAccess;
 const currentSection=state.screen==='poster'?'cases':state.screen;
 const navCurrent=key=>currentSection===key?' aria-current="page"':'';
 const taskCount=state.tasks.filter(t=>myAssignment(t)&&!myAssignment(t).executed_at).length;
 const enter=!shellEntered;shellEntered=true;const reveal=!state.booting&&!dataRevealed;if(reveal)dataRevealed=true;
 return `<div class="app circuit-app${enter?' app-enter':''}${reveal?' data-reveal':''}"><aside class="sidebar">
   <div class="brand"><div class="brand-symbol" aria-hidden="true">▦</div><div><b>${APP_NAME}</b></div></div>
   <div class="sidebar-caption">القائمة الرئيسية</div><nav class="nav" aria-label="القائمة الرئيسية">${nav.map(([key,label,icon])=>`<button data-nav="${key}"${navCurrent(key)} class="${currentSection===key?'active':''}"><span class="nav-icon" aria-hidden="true">${icon}</span><span class="tile-full">${label}</span><span class="tile-short">${TILE_SHORT[key]||label}</span>${key==='tasks'&&taskCount?`<span class="nav-count" aria-hidden="true">${taskCount}</span>`:''}</button>`).join('')}</nav>
   <div class="sidebar-bottom"><div class="profile-mini"><span class="avatar">${esc(((state.viewAs||state.profile)?.display_name||'ت')[0])}</span><div><b>${esc((state.viewAs||state.profile)?.display_name||'النسخة التجريبية')}</b><small>${roleTitle((state.viewAs||state.profile)?.role)}</small></div></div><button class="side-switch" data-action="logout">↩ ${DEMO?'تبديل المستخدم':'تسجيل الخروج'}</button></div>
  </aside><main class="main"><header class="topbar ministry-top"><div class="topbar-heading"><div class="topbar-title"><span class="title-full">${APP_NAME}</span><span class="title-short">${APP_NAME}</span></div><div class="topbar-date">${hijri(todayRiyadh())} <span class="date-greg"><span>·</span> ${gregorian(todayRiyadh())}</span> <span>·</span> <time class="topbar-clock" data-riyadh-clock dir="ltr" title="توقيت الرياض">${riyadhClock()}</time></div></div><div class="toolbar">${realJudge()&&!state.viewAs?`<button class="icon-button" data-action="view-as-menu" title="عرض بعين الموظف" aria-label="عرض بعين الموظف">${navIcons.eye}</button>`:''}${state.organizerPasskeyOwnerUid===state.user?.id&&state.user?.id?organizerPasskeyButton:''}<span class="header-profile">${esc((state.viewAs||state.profile)?.display_name||'')}</span><button class="icon-button mobile-logout" data-action="logout" title="${DEMO?'تبديل الاسم':'تسجيل خروج'}">⇄</button>${state.viewAs?'':`<button class="icon-button" data-action="open-settings" title="الإعدادات" aria-label="الإعدادات">${navIcons.settings}</button>`}<button class="icon-button" data-action="refresh" title="تحديث البيانات">↻</button><button class="icon-button notification-bell" data-action="toggle-notifs" title="الإشعارات" aria-label="الإشعارات">${navIcons.bell} ${n?`<span class="notif-count">${n}</span>`:''}</button></div>${state.showNotifs?renderNotifPopup():''}${state.viewAsMenu?viewAsMenu():''}</header>${viewAsBar()}
  <div class="content">${inDiwan?'':`<nav class="service-tiles" aria-label="أقسام الدائرة">
   ${nav.map(([key,label,icon])=>`<button class="service-tile ${currentSection===key?'active':''}" data-nav="${key}"${navCurrent(key)}><span class="tile-symbol" aria-hidden="true">${icon}</span><span class="tile-full">${label}</span><span class="tile-short">${TILE_SHORT[key]||label}</span></button>`).join('')}
  </nav>`}${DEMO?`<div class="banner"><strong>واجهة تجريبية فارغة — الحفظ محلي حاليًا</strong>لا يوجد اتصال بقاعدة بيانات مشتركة بعد؛ ما يُحفظ هنا يبقى على هذا الجهاز فقط. يرجى عدم إدخال محاضر أو بيانات قضايا حقيقية حتى اكتمال الربط الآمن.</div>`:''}
  ${state.booting?bootSkeleton():state.screen==='submission'?submissionPage():state.screen==='dashboard'?dashboard():state.screen==='tasks'?tasksPage():state.screen==='review'?reviewPage():state.screen==='stats'&&isJudge()?statsPage():state.screen==='hearings'?'<div id="hearings-slot"></div>':inDiwan?'<section id="diwan-slot" aria-label="ديوان القضايا"></section>':sessionsPage()}</div></main></div>${state.editorId!==null?editorModal():''}${state.detailId!==null?detailModal():archiveCase?archiveModal():''}${state.taskEditorId!==null?taskEditor():''}${bulkEntry?bulkEditor():''}${state.settingsOpen&&!state.viewAs?settingsModal():''}${state.attachOpen&&isJudge()&&!state.viewAs?attachmentsModal():''}${replyPrompt?replyModal():''}${watermarkLayer()}`;
}
const senderNames=new Set(['يحيى محمد إبراهيم بكري','عبد الرحمن يحيى علي الشريف']);
const isSubmissionSender=()=>!DEMO&&state.profile?.role==='secretary'&&senderNames.has(state.profile.display_name);
const isSubmissionRecipient=()=>!DEMO&&isJudge()&&state.profile?.display_name==='زياد محمد البابطين';
function notificationItem(n){
 return `<button type="button" class="notice-item ${n.read_at?'':'unread'}" data-notice-id="${esc(n.id)}">${esc(n.message)}<small>${stamp(n.created_at)}</small></button>`;
}
async function openNotice(id){
 const item=state.notifications.find(row=>row.id===id);
 if(!item)return;
 if(!item.read_at&&!await markRead({p_id:id}))return;
 if(item.task_id)await openTaskNotification(item.task_id,false);
 else if(item.submission_id)await openSubmission(item.submission_id,false);
 else if(item.case_id){state.showNotifs=false;await openCaseDetail(item.case_id);}
}
async function openSubmission(id,read=true){
 if(!isSubmissionRecipient()||!/^[0-9a-f-]{36}$/i.test(id))return;
 const actor=actorId();
 try{
  const {data,error}=await state.client.from('case_submissions').select('*').eq('id',id).single();
  if(error)throw error;
  if(actorId()!==actor)return;
  if(read)await markRead({p_submission:id},false);
  if(actorId()!==actor)return;
  state.submission=data;
  navigate('submission');
  void loadAll({background:true});
 }catch{notify('تعذّر فتح القضايا المرسلة.','error');}
}
function submissionPage(){
 const batch=state.submission;
 if(!batch||!isSubmissionRecipient())return '';
 const cases=state.cases.filter(c=>batch.case_ids.includes(c.id))
  .sort((a,b)=>a.session_time.localeCompare(b.session_time));
 return `<h1 class="heading">القضايا المتعلقة بالإرسال</h1>
  <p class="subheading">${esc(batch.actor_name)} · ${hijriLong(batch.session_date)} · ${stamp(batch.sent_at)}</p>
  <div class="cases-list">${cases.map(caseRow).join('')||'<p class="hint">لا توجد قضايا نشطة من هذا الإرسال.</p>'}</div>`;
}
async function openTaskNotification(id,read=true){
 if(!state.profile?.is_active||!/^[0-9a-f-]{36}$/i.test(id))return;
 const actor=actorId();
 try{
  const {data,error}=await state.client.from('tasks').select('*,sent_by_me,task_assignments(*)').eq('id',id).is('deleted_at',null).maybeSingle();
  if(error)throw error;
  if(actorId()!==actor)return;
  if(!data){notify('هذه المهمة غير متاحة.');return;}
  if(read)await markRead({p_task:id},false);
  if(actorId()!==actor)return;
  state.tasks=[...state.tasks.filter(task=>task.id!==id),data];
  closeModal(false);
  state.taskEditorId=null;
  state.taskForm=null;
  navigate('tasks',id);
  void loadAll({background:true});
 }catch{notify('تعذّر فتح المهمة.','error');}
}
function openNotificationLink(){
 const digest=location.hash.slice(1);
 if((digest==='brief'||digest==='review')&&!isJudge()&&state.profile){history.replaceState(null,'',location.pathname+location.search);state.screen='review';void loadReview();render();return;}
 if((digest==='brief'||digest==='weekly')&&isJudge()){
  history.replaceState(null,'',location.pathname+location.search);
  state.screen='cases';state.casesView=digest==='brief'?'sheet':'weekly';state.detailId=null;
  if(digest==='brief'&&displayDays().includes(todayRiyadh()))state.filterDate=todayRiyadh();
  if(digest==='weekly'){weeklyEnd='';void loadWeekly(true);}
  render();return;
 }
 const params=new URLSearchParams(location.hash.slice(1));
 const task=params.get('task'),submission=params.get('submission');
 if((task&&state.profile?.is_active)||(submission&&isSubmissionRecipient())){
  history.replaceState(null,'',location.pathname+location.search);
  if(task)void openTaskNotification(task);
  else void openSubmission(submission);
 }
}
// Keep this application server key and the worker URL/scope stable across releases.
const casePushKey='BND6akMpzQ92HuUYHN47pGm2rhVJrbEqv1Yv0YM3g7doSzBjVcHl43zcVnKK1C11SPjxPz0IRzhipXFLSbH25-c';
const pushOwnerKey='fourth-circuit-push-owner';
let pushOperation=Promise.resolve();
function queuePushOperation(operation){
 const result=pushOperation.then(operation);
 pushOperation=result.catch(()=>{});
 return result;
}
function rememberedPushOwner(){
 try{return localStorage.getItem(pushOwnerKey);}catch{return null;}
}
function rememberPushOwner(actor){
 try{localStorage.setItem(pushOwnerKey,actor);}catch{}
}
function supportsPush(){
 return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
}
async function stablePushRegistration(){
 const registration=await navigator.serviceWorker.register('./case-push-sw.js');
 return registration.active?registration:navigator.serviceWorker.ready;
}
function subscribePush(registration){
 return registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:casePushKey});
}
async function syncPushSubscription(actor){
 if(actor!==actorId()||!state.profile?.is_active)return;
 const registration=await stablePushRegistration();
 if(Notification.permission!=='granted'||actor!==actorId())return;
 let subscription=await registration.pushManager.getSubscription();
 if(rememberedPushOwner()!==actor){
  if(!subscription)return;
  const {data,error}=await state.client.rpc('check_judge_push_subscription',{browser_subscription:subscription.toJSON()});
  if(error||!data||actor!==actorId())return;
  rememberPushOwner(actor);
  return;
 }
 subscription??=await subscribePush(registration);
 if(actor!==actorId())return;
 const {error}=await state.client.rpc('register_judge_push',{subscription:subscription.toJSON()});
 if(error)throw error;
}
function registerPushWorker(){
 if(state.profile?.is_active&&supportsPush()){
  const actor=actorId();
  void queuePushOperation(()=>syncPushSubscription(actor)).catch(()=>{});
 }
}
async function enableCasePush(renew=false){
 if(!state.profile?.is_active)return;
 if(!supportsPush()){
  notify('لتفعيل الإشعارات على الآيفون، أضف الموقع إلى الشاشة الرئيسية وافتحه من أيقونته.','error');
  return;
 }
 const actor=actorId();
 try{
  if(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted'){
   notify('يلزم السماح بالإشعارات في إعدادات الجهاز.','error');
   return;
  }
  await queuePushOperation(async()=>{
   if(actorId()!==actor)return;
   const registration=await stablePushRegistration();
   const existing=await registration.pushManager.getSubscription();
   if(renew&&existing&&!(await existing.unsubscribe()))throw new Error('unsubscribe_failed');
   const subscription=(!renew&&existing)||await subscribePush(registration);
   if(actorId()!==actor)return;
   const {error}=await state.client.rpc('register_judge_push',{subscription:subscription.toJSON()});
   if(error)throw error;
   rememberPushOwner(actor);
   if(renew&&existing&&existing.endpoint!==subscription.endpoint){
    await state.client.rpc('unregister_judge_push',{destination:existing.endpoint});
   }
   notify('فُعّلت الإشعارات على هذا الجهاز.','success');
  });
  if(renew&&actorId()===actor)void inspectPushDevice();
 }catch{
  notify('تعذّر تفعيل الإشعارات على هذا الجهاز.','error');
 }
}
// خروج تلقائي بعد ساعتين دون استخدام (مشترك بين تبويبات الجهاز نفسه). تشغيل إضافة تقاضي يُعد استخدامًا.
const IDLE_KEY='fourth-circuit-last-activity';
function idleHours(){try{const h=Number(localStorage.getItem('fourth-circuit-idle-hours'));return [1,2,4].includes(h)?h:2;}catch{return 2;}}
let idleNotice=false,lastTouch=0;
function touchActivity(){lastTouch=Date.now();try{localStorage.setItem(IDLE_KEY,String(lastTouch));}catch{}}
function idleExpired(){try{const t=Number(localStorage.getItem(IDLE_KEY));return t>0&&Date.now()-t>idleHours()*36e5;}catch{return false;}}
for(const ev of ['pointerdown','keydown','touchstart','wheel','input'])addEventListener(ev,()=>{if(Date.now()-lastTouch>15000)touchActivity();},{passive:true,capture:true});
setInterval(async()=>{
 if(DEMO||!state.client||!state.user||!idleExpired())return;
 try{await state.client.auth.signOut({scope:'local'});}catch{}
 notify(`تم تسجيل الخروج تلقائيًا بعد ${({1:'ساعة',2:'ساعتين',4:'4 ساعات'})[idleHours()]} دون استخدام.`);
},60000);
async function signOutAccount(){
 await queuePushOperation(async()=>{
  if(state.profile?.is_active&&supportsPush()){
   try{
    const registration=await navigator.serviceWorker.getRegistration();
    const subscription=await registration?.pushManager?.getSubscription();
    if(subscription){
     const {data}=await state.client.rpc('check_judge_push_subscription',{browser_subscription:subscription.toJSON()});
     if(data)rememberPushOwner(actorId());
     await state.client.rpc('unregister_judge_push',{destination:subscription.endpoint});
    }
   }catch{}
  }
  await state.client?.auth.signOut({scope:'local'});
 });
}
let pushDiagnostics=null;

function workerRevision(worker){
 if(!worker)return Promise.resolve(null);
 return new Promise(resolve=>{
  const channel=new MessageChannel();
  const finish=value=>{clearTimeout(timer);channel.port1.close();resolve(value);};
  const timer=setTimeout(()=>finish(null),1500);
  channel.port1.onmessage=event=>finish(event.data?.revision||null);
  worker.postMessage('push-diagnostics',[channel.port2]);
 });
}

async function inspectPushDevice(){
 if(!isSubmissionRecipient())return;
 const actor=actorId();
 const lines=[];
 try{
  const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  lines.push(standalone?'التشغيل: من أيقونة التطبيق.':'التشغيل: داخل المتصفح.');
  lines.push('إذن الإشعارات: '+({granted:'مسموح',denied:'مرفوض',default:'بانتظار السماح'}[window.Notification?.permission]||'غير متاح'));
  const registration=await navigator.serviceWorker?.getRegistration();
  await registration?.update().catch(()=>{});
  const revision=await workerRevision(registration?.active);
  lines.push(revision?`Service Worker نشط — الإصدار ${revision}.`:registration?.active?'Service Worker نشط — لم يرد على فحص الإصدار.':'لا يوجد Service Worker نشط.');
  const subscription=await registration?.pushManager?.getSubscription();
  if(subscription){
   const {data,error}=await state.client.rpc('check_judge_push_subscription',{browser_subscription:subscription.toJSON()});
   lines.push(error?'اشتراك الجهاز موجود، وتعذّر التحقق منه على الخادم.':data?'اشتراك الجهاز مطابق للسجل على الخادم.':'اشتراك الجهاز غير مطابق للسجل على الخادم. اضغط تفعيل الإشعارات لمزامنته.');
  }else lines.push('لا يوجد اشتراك Web Push لهذا الجهاز.');
  const cache=await caches.open('fourth-circuit-push-diagnostics');
  const lastTest=pushTestResult?.actor===actorId()?pushTestResult:null;
  const match=lastTest?.workerOnly&&lastTest.testId
   ?await cache.match(new URL('test-'+lastTest.testId+'.json',location.href))
   :await cache.match(new URL('last-receipt.json',location.href));
  if(!match)lines.push(lastTest?.workerOnly?'لم يسجّل Service Worker استلام هذا الاختبار بعد.':'لم يسجّل Service Worker أي استلام بعد.');
  else {
   const receipt=await match.json();
   lines.push(`آخر استلام سجّله Service Worker: ${stamp(receipt.at)}${receipt.testId?' · اختبار '+receipt.testId.slice(0,8):''}.`);
   lines.push(receipt.status==='shown'?'قبِل نظام الجهاز طلب عرض الإشعار.':`فشل طلب العرض (${receipt.error}).`);
   if(receipt.payloadError)lines.push('تعذّرت قراءة بيانات الإشعار، فاستُخدمت رسالة عامة.');
  }
 }catch{
  lines.push('لا توجد قراءة تشخيصية إضافية متاحة على هذا الجهاز.');
 }
 if(actorId()===actor){pushDiagnostics={actor,lines};render();}
}

async function testLocalPushDisplay(){
 if(!isSubmissionRecipient())return;
 try{
  const registration=await navigator.serviceWorker?.getRegistration();
  if(!registration?.active)throw new Error('Service Worker');
  await registration.showNotification(APP_NAME,{body:'اختبار العرض على هذا الجهاز'});
  notify('قبِل النظام طلب العرض المحلي. تحقق من مركز الإشعارات.');
 }catch(error){
  notify('تعذّر العرض المحلي ('+error.name+').','error');
 }
}

let pushTestRunning=false;
let pushTestResult=null;

function renderPushTest(){
 const result=pushTestResult?.actor===actorId()?pushTestResult:null;
 const rows=result?.devices?.map(row=>`<li>${esc(row.device)}${result.devices.filter(device=>device.device===row.device).length>1?` (${row.number})`:''} — ${row.ok?'قبلت خدمة الدفع الطلب، والاستلام غير مؤكد':`فشل الإرسال — ${esc(row.reason)}`}</li>`).join('');
 return `<button type="button" class="btn btn-soft" data-action="test-case-push" ${pushTestRunning?'disabled':''}>إرسال إشعار تجريبي</button>
<div role="status" class="hint">${pushTestRunning?'جارٍ إرسال الإشعار…':rows?`<ul>${rows}</ul>${result.testId?`رمز الاختبار: ${esc(result.testId.slice(0,8))}`:''}`:esc(result?.message||'')}</div>
<button type="button" class="btn btn-small" data-action="inspect-push">فحص إشعارات هذا الجهاز</button>
${pushDiagnostics?.actor===actorId()?`<ul class="hint">${pushDiagnostics.lines.map(line=>`<li>${esc(line)}</li>`).join('')}</ul>
 <button type="button" class="btn btn-small" data-action="local-push-display">اختبار العرض على هذا الجهاز</button>
 <button type="button" class="btn btn-small" data-action="test-push-worker" ${pushTestRunning?'disabled':''}>اختبار الاستلام عبر Service Worker</button>
 <button type="button" class="btn btn-small" data-action="renew-case-push">تجديد اشتراك هذا الجهاز</button>`:''}`;
}

async function testCasePush(workerOnly=false){
 if(!isSubmissionRecipient()||pushTestRunning)return;
 const actor=actorId();
 pushTestRunning=true;
 pushTestResult=null;
 render();
 try{
  const registration=await navigator.serviceWorker?.getRegistration();
  await registration?.update().catch(()=>{});
  const {data,error}=await state.client.functions.invoke('case-submission-push',{body:{test:true,workerOnly}});
  if(error)throw error;
  if(actorId()===actor)pushTestResult={actor,devices:data.results,testId:data.testId,workerOnly,message:'لا توجد أجهزة مسجلة لإشعارات Web Push.'};
 }catch(error){
  if(actorId()===actor)pushTestResult={actor,message:error.context?.status===429?'انتظر 15 ثانية بين كل اختبار وآخر.':'تعذّر إجراء اختبار الإشعارات.'};
 }finally{
  pushTestRunning=false;
  render();
 }
}

function renderNotifPopup(){
 const unread=state.notifications.filter(n=>!n.read_at);
 const rows=state.showReadNotices?state.notifications.filter(n=>n.read_at):unread;
 return `<div class="notif-pop"><div class="status-line"><h3>${state.showReadNotices?'سجل الإشعارات':'التنبيهات الجديدة'}</h3><button class="btn btn-small" data-action="mark-read" ${state.unreadCount?'':'disabled'}>تحديد الكل كمقروء</button></div>
 <div class="notice-list">${rows.map(notificationItem).join('')||'<p class="hint">لا توجد إشعارات في هذا العرض.</p>'}</div>
 ${state.showReadNotices&&state.hasMoreNoticeHistory?'<button class="text-button" data-action="more-notice-history">عرض الأقدم</button>':''}
 <button class="text-button" data-action="notice-history">${state.showReadNotices?'عرض التنبيهات الجديدة':'سجل الإشعارات'}</button>
 <button class="btn btn-soft" data-action="enable-case-push">تفعيل الإشعارات على هذا الجهاز</button>
 ${isSubmissionRecipient()?renderPushTest():''}</div>`;
}
function stat(label,value,note,icon){return `<div class="stat"><span class="stat-icon">${icon}</span><div class="stat-label">${label}</div><div class="stat-number">${value}</div><div class="stat-note">${note}</div></div>`;}
function staffFollowupBanner(){
 if(isJudge()||!reviewState.loaded)return '';
 const n=reviewState.checks.filter(x=>(!x.status||x.status==='waiting')&&!dayApproval(x.session_date)).length;
 return n?`<button type="button" class="fu-banner" data-nav="review"><b>${casesWord(n)} بانتظار تحديد ورود الإفادة أو تقرير الخبير</b><span>راجعها في «مراجعة جلسات اليوم» قبل تأكيد الجلسات ←</span></button>`:'';
}
function dashboard(){
 const all=listForDate(),approved=all.filter(c=>c.status==='approved').length;
 const pending=state.tasks.filter(t=>myAssignment(t)&&!myAssignment(t).executed_at);
 const urgent=pending.filter(t=>t.priority==='urgent');
 return `<div class="welcome-banner"><div><span class="hero-kicker">لوحة تنظيم العمل</span><h1>كل أعمال الدائرة في مكان واحد</h1><p>قضايا الجلسات، ومحاضرها، والمهام الواردة من الكتّاب وأمناء السر؛ تُراجع وتُنجز من لوحة واحدة.</p><div class="hero-date">◷ ${hijriLong(state.filterDate)}</div></div><div class="hero-deco" aria-hidden="true"><span></span><span></span><span></span><span></span></div></div>
 <div class="stats">${stat('قضايا اليوم المحدد',all.length,'بحسب جدول الجلسات','▤')}${(()=>{const rc=dayApproval(state.filterDate);const who=rc?shortName(rc.confirmed_by_name||''):'';return stat('قضايا معتمدة',rc?all.length:0,rc?`اعتمدها ${who}`:'بانتظار اعتماد الموظف','✓');})()}${stat('مهام قيد الإنجاز',pending.length,urgent.length+' منها عاجلة','☷')}</div>
 <div class="dashboard-columns"><section class="dashboard-main"><div class="section-head"><div><span class="section-eyebrow">جلسات الدائرة</span><h2>قضايا اليوم المختار</h2></div><div class="section-actions"><span class="date-heading">اليوم الهجري:</span>${workdaySelect(state.filterDate,'data-filter-date','تصفية القضايا حسب يوم العمل')}<div class="case-entry-actions"><button class="btn btn-primary" data-action="new-case">＋ إضافة قضية</button></div></div></div>
 ${staffFollowupBanner()}${memorySearchBox()}${previousSessionsPicker()}${dayTabs()}${isJudge()?(void loadLeavePlan(),onLeave(state.filterDate)?'<div class="leave-banner">🏝 هذا اليوم ضمن إجازتك</div>':''):''}<div class="cases-list">${dayCasesList(all,emptyState())}</div><div class="compact-actions"><button class="btn btn-soft" data-nav="cases">عرض جميع القضايا ←</button><button class="btn btn-soft" data-nav="poster">حفظ تقرير الجلسات كصورة ↓</button></div></section>
 <aside class="dashboard-side"><div class="card aside-card"><div class="side-card-title"><div><span class="section-eyebrow">مهام ومتابعة</span><h3>المطلوب إنجازه</h3></div><button class="btn btn-primary add-task-button" type="button" data-action="new-task">＋ إضافة مهمة</button></div>${pending.length?pending.slice(0,5).map(taskCardMini).join(''):'<div class="mini-empty">لا توجد مهام معلّقة حاليًا.</div>'}<button class="text-button side-more" data-nav="tasks">فتح قائمة المتابعة ←</button></div>
 </aside></div><p class="footer-note">التقرير يستند إلى ما أدخله أمناء السر من تقاضي؛ والمقتطف آلي أولي، ولا يغني عن الضبط الأصلي.</p>`;
}
const hearingsGateway='https://pwaauqaigjbzlksmpqyr.supabase.co/functions/v1/hearings-gateway';
const assignmentDays=new Map();
let assignmentActor=null;
let assignmentRefreshRunning=false;

const struckTag=c=>{if(!c?.struck_before)return '';if(c.stage==='first')return '<span class="struck-tag" title="شُطبت الدعوى في جلستها الأولى ثم أُعيد السير فيها">سبق شطبها</span>';const n=Number(c.session_number)-1;return `<span class="struck-tag" title="شُطبت الدعوى في الجلسة الماضية ثم أُعيد السير فيها">${Number.isInteger(n)&&n>0?`شُطبت في الجلسة ${n}`:'شُطبت في الجلسة الماضية'}</span>`;};
function sessionNumberBadge(item){
 const number=item.stage==='first'?1:Number(item.session_number);
 if(!Number.isInteger(number)||number<1||number>100)return esc(caseStageTitle(item));
 const color=number<=3?'early':number<=6?'middle':number<=10?'late':'extended';
 return `<span class="session-number session-number-${color}"><i aria-hidden="true"></i>الجلسة ${number}</span>${struckTag(item)}`;
}
function sessionTimeKey(value){
 const match=/^(\d{2}:\d{2})(?::(\d{2})(\.\d+)?)?$/.exec(value||'');
 if(!match)return null;
 return match[1]+':'+(match[2]||'00')+(match[3]&&Number(match[3])?match[3].replace(/0+$/,''):'');
}
function savedAssignee(item,rows,cases){
 const time=sessionTimeKey(item.session_time);
 if(!time||cases.filter(other=>!other.deleted_at&&other.session_date===item.session_date&&sessionTimeKey(other.session_time)===time).length!==1)return null;
 const matches=rows.filter(row=>sessionTimeKey(row.starts_at)===time);
 if(matches.length!==1||matches[0].status!=='scheduled')return null;
 return matches[0].actual?.name||null;
}
// البديل: مجموعات أسبوعية (تبدأ الأحد) بنفس قاعدة صفحة التوزيع، والبديل زميل المجموعة الأقرب جلساتٍ إلى الأصيل.
const SUB_CLERKS=['موسى احمد قاري بصلي','خالد فيصل محمد حكمي','محمد جرادي بداحي عياشي','ماطر يحيى محمد ابوالراس','يحيى علي محمد شعيبي'];
function weeklyGroups(date,names){
 const rank=n=>{const i=SUB_CLERKS.indexOf(n);return i<0?99:i;};
 const list=[...new Set(names)].sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b));
 if(list.length<2)return[];
 let parts=[];
 const build=(rest,acc,trio)=>{if(!rest.length){parts.push(acc);return;}const[f,...o]=rest;for(let i=0;i<o.length;i++){build(o.filter((_,k)=>k!==i),[...acc,[f,o[i]]],trio);if(!trio&&list.length%2)for(let j=i+1;j<o.length;j++)build(o.filter((_,k)=>k!==i&&k!==j),[...acc,[f,o[i],o[j]]],true);}};
 build(list,[],false);
 parts=parts.filter(p=>(list.length%2===0||p.some(g=>g.length===3))&&!p.some(g=>g.includes(SUB_CLERKS[3])&&g.includes(SUB_CLERKS[4])));
 if(!parts.length)return[list];
 let seed=20261218;
 parts=parts.map(p=>[p,(seed=(seed*1103515245+12345)%2147483648)]).sort((a,b)=>a[1]-b[1]).map(x=>x[0]);
 const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-d.getUTCDay());
 const w=Math.floor(d.getTime()/(7*864e5));
 return parts[((w%parts.length)+parts.length)%parts.length];
}
function substitutesFor(date,seq){
 const groups=weeklyGroups(date,seq.filter(Boolean)),pos=new Map();
 seq.forEach((n,i)=>{if(n)pos.set(n,[...(pos.get(n)||[]),i]);});
 const sub=new Map();
 for(const g of groups)for(const n of g){let best=null,bd=Infinity;for(const m of g){if(m===n||!pos.has(m)||!pos.has(n))continue;const dd=Math.min(...pos.get(n).flatMap(a=>pos.get(m).map(b=>Math.abs(a-b))));if(dd<bd){bd=dd;best=m;}}if(best)sub.set(n,best);}
 return seq.map(n=>n?sub.get(n)||null:null);
}
function substituteLabel(item){
 const day=assignmentActor===actorId()?assignmentDays.get(item.session_date):null;
 if(!day?.rows?.length||item.session_date<'2026-12-18')return'';
 const time=sessionTimeKey(item.session_time);
 if(!time||state.cases.filter(o=>!o.deleted_at&&o.session_date===item.session_date&&sessionTimeKey(o.session_time)===time).length!==1)return'';
 const rows=[...day.rows].sort((a,b)=>(a.position??0)-(b.position??0));
 const at=rows.findIndex(r=>sessionTimeKey(r.starts_at)===time);
 if(at<0||rows[at].status!=='scheduled'||!rows[at].actual?.name)return'';
 const sub=substitutesFor(item.session_date,rows.map(r=>r.status==='scheduled'?r.actual?.name||null:null))[at];
 return sub?`البديل: ${sub}`:'';
}
function assigneeLabel(item){
 const day=assignmentActor===actorId()?assignmentDays.get(item.session_date):null;
 if(day?.unavailable)return 'تعذّر التحقق من التكليف';
 if(!day&&!DEMO)return 'جارٍ التحقق من التكليف…';
 return savedAssignee(item,day?.rows||[],state.cases)||'لم يُحدد المكلف بعد';
}
async function refreshCaseAssignments(){
 if(DEMO||assignmentRefreshRunning||!state.client||!state.profile?.is_active||document.visibilityState==='hidden')return;
 const actor=actorId();
 if(assignmentActor!==actor){assignmentDays.clear();assignmentActor=actor;}
 const items=new Map(state.cases.map(item=>[item.id,item]));
 const dates=[...new Set([...document.querySelectorAll('[data-case-assignee]')]
  .map(node=>items.get(node.dataset.caseAssignee)?.session_date)
  .filter(date=>/^\d{4}-\d{2}-\d{2}$/.test(date||'')))];
 const due=dates.filter(date=>Date.now()-(assignmentDays.get(date)?.checkedAt||0)>10000);
 if(!due.length)return;
 assignmentRefreshRunning=true;
 try{
  const {data:{session}}=await state.client.auth.getSession();
  if(!session||actorId()!==actor)return;
  const query=new URLSearchParams({
   select:'hearing_date,hearings(position,starts_at,status,actual:employees!hearings_actual_assignee_id_fkey(name))',
   hearing_date:`in.(${due.join(',')})`,
  });
  const response=await fetch(hearingsGateway,{
   method:'POST',
   headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},
   body:JSON.stringify({resource:'hearing_days',method:'GET',query:'?'+query}),
  });
  if(!response.ok)throw new Error('assignments_unavailable');
  const rows=new Map((await response.json()).map(day=>[day.hearing_date,day.hearings]));
  if(actorId()===actor)for(const date of due)assignmentDays.set(date,{rows:rows.get(date)||[],checkedAt:Date.now()});
 }catch{
  if(actorId()===actor)for(const date of due)assignmentDays.set(date,{unavailable:true,checkedAt:Date.now()});
 }finally{
  assignmentRefreshRunning=false;
  if(actorId()===actor){
   const latest=new Map(state.cases.map(item=>[item.id,item]));
   for(const node of document.querySelectorAll('[data-case-assignee]')){
    const item=latest.get(node.dataset.caseAssignee);
    if(item)node.textContent=latinDigits(assigneeLabel(item));
   }
   for(const node of document.querySelectorAll('[data-case-substitute]')){
    const item=latest.get(node.dataset.caseSubstitute);
    if(item)node.textContent=substituteLabel(item);
   }
   // فرز «الموظف» يعتمد على التكليف، فيُعاد رسمه حين يصل التكليف أو يتغير.
   if(isJudge()&&daySortMode()==='staff'){const sig=listForDate().map(c=>assigneeLabel(c)).join('|');if(sig!==staffSortSig){staffSortSig=sig;render();}}
  }
 }
}
let sessionOutcomes=new Map();
function outcomeKey(caseNumber,date){return JSON.stringify([latinDigits(String(caseNumber??'').trim()),date]);}
function priorOutcome(c){
 if(c.stage!=='followup'||!c.previous_date||c.previous_date>=c.session_date)return null;
 return sessionOutcomes.get(outcomeKey(c.case_number,c.previous_date))??null;
}
function outcomeLabel(item){return item.is_result?'نتيجة الجلسة السابقة':'سبب رفع الجلسة السابقة';}
// سبب الرفع يُستخرج آليًا من الضبط فقط، ويُعرض للاطلاع دون إدخال يدوي.
function outcomeEditor(c){
 const item=priorOutcome(c);
 if(!item?.outcome)return '';
 return `<div class="detail-field detail-wide"><small>${outcomeLabel(item)}</small><p>${esc(pii(item.outcome))}</p></div>`;
}
async function saveSessionOutcome(form){
 const id=state.detailId;
 const submit=form.querySelector('button[type=submit]');
 if(!id||submit.disabled)return;
 submit.disabled=true;
 try{
  const {error}=await state.client.rpc('set_session_outcome',{p_case_id:id,p_outcome:latinDigits(form.elements.outcome.value),p_is_result:form.elements.isResult.checked});
  if(error)throw error;
  await loadAll();
  notify('حُفظت نتيجة الجلسة السابقة.','success');
 }catch{notify('تعذّر حفظ نتيجة الجلسة السابقة.','error');}
 finally{submit.disabled=false;}
}
function sessionStartMinute(time){
 const match=/^(\d{2}):(\d{2})(?::\d{2})?$/.exec(time??'');
 if(!match||Number(match[1])>23||Number(match[2])>59)return null;
 return Number(match[1])*60+Number(match[2]);
}
function currentSessionStart(cases,minute){
 const starts=cases.map(c=>sessionStartMinute(c.session_time)).filter(start=>start!==null);
 let current=null,next=null;
 for(const start of starts){
  if(start<=minute&&(current===null||start>current))current=start;
  if(start>minute&&(next===null||start<next))next=start;
 }
 return current!==null&&(next!==null||minute<current+30)?current:null;
}
function updateCurrentSessionHighlight(now=new Date()){
 if(!['dashboard','cases'].includes(state.screen))return;
 const rows=document.querySelectorAll('[data-case-session-time]');
 if(!rows.length)return;
 let current=null;
 if(state.filterDate===todayRiyadh(now)){
  const parts=Object.fromEntries(clockFormatter.formatToParts(now).map(part=>[part.type,part.value]));
  const minute=(Number(parts.hour)%12+(parts.dayPeriod==='PM'?12:0))*60+Number(parts.minute);
  current=currentSessionStart(listForDate(),minute);
 }
 for(const row of rows){
  const active=current!==null&&sessionStartMinute(row.dataset.caseSessionTime)===current;
  if(row.classList.contains('case-session-current')===active)continue;
  row.classList.toggle('case-session-current',active);
  row.querySelector('.current-session-label').hidden=!active;
  if(active)row.setAttribute('aria-current','time');
  else row.removeAttribute('aria-current');
 }
}
// ===== متابعة الإفادات والخطابات وتقارير الخبراء =====
const FOLLOWUP_KINDS=[['info','إفادة جهة'],['letter','خطاب'],['expert','تقرير خبير'],['other','أخرى']];
const FOLLOWUP_STATUS=[['waiting','بانتظار الورود','ready'],['arrived','ورد','approved'],['not_issued','لم يصدر لوجود خلل','danger'],['no_reply','لم يرد','danger'],['other','أخرى (انظر الملاحظة)','draft']];
// صياغة الحالة بحسب النوع: «إفادة جهة: وردت» / «تقرير خبير: لم يرد» / «أخرى»: نص الملاحظة.
function followupStatusText(kind,status,note){if(status==='other')return note||'أخرى';const fem=kind==='info';if(status==='arrived')return fem?'وردت':'ورد';if(status==='no_reply')return fem?'لم ترد':'لم يرد';return followupLabel(FOLLOWUP_STATUS,status);}
const followupLabel=(list,key)=>(list.find(x=>x[0]===key)||[])[1]||'';
function followupSuggestion(c){
 const text=latinDigits(`${priorOutcome(c)?.outcome||''} ${c.previous_minutes?.slice(-600)||''}`);
 if(/خبير|الخبرة|مقدر|هيئة النظر|تقرير/.test(text))return 'expert';
 if(/إفادة|افادة|ورود/.test(text))return 'info';
 if(/خطاب|الكتابة إلى|الكتابة الى|مخاطبة|يكتب/.test(text))return 'letter';
 return null;
}
function followupBadge(c){
 const f=state.followups?.get(c.id);if(!f)return '';
 const st=FOLLOWUP_STATUS.find(x=>x[0]===f.status)||FOLLOWUP_STATUS[0];
 return `<span class="badge followup-${esc(st[2])}" title="${esc(f.note||'')}">${esc(followupLabel(FOLLOWUP_KINDS,f.kind))}: ${esc(followupStatusText(f.kind,f.status,f.note))}</span>`;
}
function followupPanel(c){
 if(DEMO)return '';
 const f=state.followups?.get(c.id);const suggest=f?null:followupSuggestion(c);
 const kind=f?.kind||suggest||'info',status=f?.status||'waiting';
 const opts=(list,val)=>list.map(([k,l])=>`<option value="${k}" ${k===val?'selected':''}>${l}</option>`).join('');
 return `<form id="followup-form" class="detail-field detail-wide soft-box followup-card" data-case-id="${esc(c.id)}">
  <small>متابعة الإفادة أو الخطاب أو تقرير الخبير</small>
  ${f?'':`<p class="hint">${suggest?'يبدو من الجلسة السابقة أن القضية رُفعت بانتظار '+esc(followupLabel(FOLLOWUP_KINDS,suggest))+'. ':''}فعّل المتابعة إذا كانت القضية بانتظار ورود شيء.</p>`}
  <div class="followup-grid"><label>النوع<select class="input" name="kind">${opts(FOLLOWUP_KINDS,kind)}</select></label>
  <label>الحالة<select class="input" name="status">${opts(FOLLOWUP_STATUS,status)}</select></label></div>
  <label>ملاحظة<input class="input" name="note" maxlength="500" value="${esc(f?.note||'')}" placeholder="مثال: الخطاب لم يُصدَّر لخطأ في رقم الهوية"></label>
  <div class="case-entry-actions" style="margin-top:10px"><button type="submit" class="btn btn-soft" value="save">${f?'حفظ الحالة':'تفعيل المتابعة'}</button>${f?'<button type="submit" class="btn" value="remove">إلغاء المتابعة</button>':''}</div>
  ${f?`<p class="hint">آخر تحديث: ${esc(f.updated_by_name||'')} · ${stamp(f.updated_at)}${isJudge()?'':' · يصل القاضي إشعار عند أي حالة غير «بانتظار الورود».'}</p>`:''}
 </form>`;
}
async function saveFollowup(form,submitter){
 const caseId=form.dataset.caseId,remove=submitter?.value==='remove';
 const fd=new FormData(form);
 if(!remove&&needsReply(fd.get('kind'),fd.get('status'))){openReplyPrompt(caseId,fd.get('kind'),latinDigits(String(fd.get('note')||'')),()=>{replyCache.delete(caseId);void loadAll();});return;}
 const btns=form.querySelectorAll('button');btns.forEach(b=>b.disabled=true);
 const {error}=await state.client.rpc('set_case_followup',{p_case_id:caseId,p_kind:remove?null:fd.get('kind'),p_status:fd.get('status'),p_note:latinDigits(String(fd.get('note')||''))});
 btns.forEach(b=>b.disabled=false);
 if(error){notify('تعذّر حفظ المتابعة: '+error.message,'error');return;}
 notify(remove?'أُلغيت المتابعة.':'تم حفظ حالة المتابعة.','success');
 await loadAll();
}
// ===== للقاضي وحده: زر «دخول الجلسة» (رابط تيمز من تقاضي) و«حكم مشابه» من أحكامه السابقة =====
let judgeLinks=null,judgeLinksAt=0,similarIdx=null,similarAt=null;const similarMemo=new Map();
async function loadJudgeExtras(force=false){
 if(!isJudge()||!state.client)return;
 if(force||!judgeLinks||Date.now()-judgeLinksAt>5*60e3){
  judgeLinksAt=Date.now();
  const since=new Date(Date.now()-864e5).toISOString().slice(0,10);
  const {data,error}=await state.client.from('judge_session_links').select('case_number,session_date,url').gte('session_date',since);
  if(!error){judgeLinks=new Map((data||[]).map(r=>[r.case_number+'|'+r.session_date,r.url]));render();}
 }
 if(force||similarIdx===null){
  similarIdx=[];
  const {data,error}=await state.client.from('judge_similar_index').select('n,c,k,t,updated_at').limit(5000);
  if(!error){similarIdx=(data||[]).map(r=>({...r,w:simTokens(r.c+' '+r.k)}));similarAt=data?.[0]?.updated_at||null;similarMemo.clear();render();}
 }
}
const SIM_STOP=new Set('الدعوى المدعي المدعى عليه عليها المدعية بموجب الهوية الوطنية رقم تاريخ قدره مبلغ ريال وذلك التي الذي على إلى من في عن مع بأن بان وقد لدى هذه هذا تلك ذلك كما حيث وحيث ولما فإن وان أن إن أو أنه بعد قبل بين عند غير جميع كل تم قام أقام دعواه ضد يطلب طالبا طالبًا إلزام بإلزام الحكم حكمت الدائرة القضية تتلخص وقائع سعودي الجنسية السجل التجاري شركة الشركة مؤسسة'.split(' '));
function simTokens(text){
 const t=String(text||'').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[^\u0621-\u064A\s]/g,' ');
 const out=new Set();for(let w of t.split(/\s+/)){w=w.replace(/^(وال|بال|فال|كال|لل|ال|و)/,'');if(w.length>=3&&!SIM_STOP.has(w))out.add(w);}return out;
}
function similarFor(c){
 if(!similarIdx?.length)return null;
 const key=c.id+'|'+(c.claim_summary||'').length+'|'+(c.case_type||'');if(similarMemo.has(key))return similarMemo.get(key);
 const q=simTokens((c.case_type||'')+' '+(c.claim_summary||''));let best=null;
 if(q.size>=3)for(const r of similarIdx){if(r.n===c.case_number)continue;let hit=0;for(const w of q)if(r.w.has(w))hit++;const score=hit/Math.sqrt(q.size*Math.max(8,r.w.size));if(hit>=4&&score>(best?.score||0.18))best={...r,score};}
 similarMemo.set(key,best);return best;
}
// ===== قابلة للتقديم (للقاضي وحده): هل لا تزال الجلسة قابلة للتعديل في تقاضي، وهل نوعها بسيط يُنهى بجلسة =====
// تقاضي يقفل تعديل/تقديم الجلسة إذا بقي عليها ثلاثة أيام عمل أو أقل. عدّل الرقم إن اختلف السلوك فعليًا.
const TAQADI_LOCK_WORKDAYS=3;
const isWorkday=iso=>![5,6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());
// عدد أيام العمل بعد from وحتى to (شاملة to).
function workdaysAfter(fromIso,toIso){let n=0,d=fromIso,g=0;while(d<toIso&&g++<120){d=addDays(d,1);if(isWorkday(d))n++;}return n;}
// آخر يوم (ISO) تبقى فيه الجلسة قابلة للتعديل: أكبر يوم يبقى بعده أكثر من مدة القفل من أيام العمل.
function lastEditableDate(sessionIso){const need=TAQADI_LOCK_WORKDAYS+1;let d=addDays(sessionIso,-1),g=0;while(workdaysAfter(d,sessionIso)<need&&g++<120)d=addDays(d,-1);return d;}
// تصنيف القاضي للقضايا البسيطة (تُنهى غالبًا بجلسة واحدة). دقيق عمدًا: يعتمد على نوع القضية الرسمي
// وعبارات محددة، فلا يَعُدّ شراء مركبة أو إيجار عقار تأجيرَ سيارات. عدّل العبارات متى شئت.
function simpleTag(c){
 const ct=c.case_type||'',cl=c.claim_summary||'',hay=`${ct} ${cl}`;
 if(ct.includes('إيجار منقول'))return 'تأجير سيارات';            // عقد إيجار منقول (مركبة) — لا الشراء ولا إيجار العقار
 if(/مخالفات مرورية|مخالفات (وزارة )?النقل|نقل (ال)?مخالفات|إلزام بالمخالفات|إلزام بسداد المخالفات|سداد المخالفات|تحمّل المخالفات|تحمل المخالفات|تسجيل مخالفات مرورية|ساهر/.test(hay))return 'نقل مخالفات';
 if(/حادث مروري|تصادم|تقرير نجم|شركة نجم/.test(hay))return 'حادث مروري';
 if(ct.includes('عقد قرض')||/(^|\s)قرض|تمويل شخصي|تقسيط|مرابحة/.test(cl))return 'قرض/تمويل';
 if(/شركة الاتصالات|الاتصالات السعودية|موبايلي|زين للاتصالات/.test(hay)||/\bstc\b/i.test(hay))return 'اتصالات';
 if(/الشركة السعودية للكهرباء|شركة الكهرباء/.test(hay))return 'كهرباء';
 if(/شركة المياه|المياه الوطنية/.test(hay))return 'مياه';
 if(/تحويل خاطئ|تحويل بالخطأ|حوالة خاطئة|حُوّل بالخطأ|محوّل بالخطأ/.test(hay))return 'تحويل خاطئ';
 return '';
}
// لا تُقترح للتقديم: أكثر من ٣ جلسات، أو فيها خبير، أو رُفعت للدراسة.
function blockBringForward(c){
 if((Number(c.session_number)||0)>3)return true;
 const txt=`${c.claim_summary||''} ${c.last_session_summary||''} ${c.adjournment_reason||''} ${c.next_action||''} ${c.previous_minutes||''}`;
 if(/خبير|الخبرة|خبرة|الخبير/.test(txt))return true;
 if(/للدراسة|رُفعت للدراسة|رفعت للدراسة|رفعها للدراسة|رفع للدراسة/.test(txt))return true;
 return false;
}
function bringForwardFlags(c){
 if(!c.session_date||c.session_date<todayRiyadh())return '';
 const last=lastEditableDate(c.session_date),editable=todayRiyadh()<=last,lp=hijriParts(last);
 const edit=editable
  ?`<span class="edit-flag open" title="آخر يوم تقدر تقدّمها أو تعدّلها في تقاضي">↔ تُعدَّل حتى ${lp.day} ${HIJRI_MONTHS[lp.month-1]}</span>`
  :`<span class="edit-flag locked" title="أقفلها تقاضي (٣ أيام عمل أو أقل)">⊘ مقفلة للتعديل</span>`;
 const tag=simpleTag(c),suggest=tag&&editable&&!blockBringForward(c);
 return `${edit}${suggest?`<span class="simple-flag" title="نوع يُنهى غالبًا بجلسة واحدة ومستوفٍ للشروط (لا خبير، لا أكثر من ٣ جلسات، غير مرفوعة للدراسة) — مرشّحة للتقديم">◇ مقترحة للتقديم · ${esc(tag)}</span>`:''}`;
}
function judgeSessionLine(c){
 if(!isJudge())return '';
 if(judgeLinks===null||similarIdx===null)void loadJudgeExtras();
 const url=judgeLinks?.get(c.case_number+'|'+c.session_date),sim=similarFor(c),flags=bringForwardFlags(c);
 if(!url&&!sim&&!flags)return '';
 return `<div class="judge-extra">${url?`<a class="btn btn-small btn-primary join-btn" href="${esc(url)}" target="_blank" rel="noopener" data-stop>دخول الجلسة</a>`:''}${sim?`<span class="sim-hint" title="${esc(sim.c)}">حكم مشابه: ${caseNumberButton(sim.n)}<small>${esc(sim.c)}${sim.t?' · '+esc(sim.t):''}</small></span>`:''}${flags}</div>`;
}
async function uploadSimilarIndex(file){
 try{
  const d=JSON.parse(await file.text());const rows=Array.isArray(d?.rows)?d.rows:null;
  if(!rows?.length)throw new Error('الملف ليس «بيانات الباحث.json».');
  const items=rows.filter(r=>/^\d{6,12}$/.test(String(r.n||''))).map(r=>({n:String(r.n),c:String(r.c||''),t:String(r.t||''),k:String(r.s||'').slice(0,900)}));
  const {data,error}=await state.client.rpc('replace_similar_index',{p_items:items});
  if(error)throw new Error(error.message);
  notify(`حُدّث فهرس الأحكام المشابهة: ${data} حكمًا.`,'success');similarIdx=null;void loadJudgeExtras(true);
 }catch(e){notify('تعذّر التحديث: '+e.message,'error');}
}
document.addEventListener('change',e=>{if(e.target.matches?.('[data-similar-file]')&&e.target.files[0]){void uploadSimilarIndex(e.target.files[0]);e.target.value='';}});
document.addEventListener('click',e=>{if(e.target.closest?.('.join-btn'))e.stopPropagation();},true);
// ===== تسجيلات القاضي الصوتية في القضية: تُسجَّل في المتصفح وتُحفظ في المنظم وحده، ولا يراها غيره =====
const VOICE_BUCKET='judge-voice',VOICE_MAX_MS=10*60e3;
const voice={caseId:null,list:null,rec:null,stream:null,chunks:[],start:0,timer:null,busy:false,error:''};
const voiceMime=()=>{for(const m of ['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg'])try{if(window.MediaRecorder?.isTypeSupported?.(m))return m;}catch{}return '';};
const mmss=sec=>`${Math.floor(sec/60)}:${String(Math.floor(sec%60)).padStart(2,'0')}`;
function voicePanel(caseId){
 if(!isJudge()||!caseId)return '';
 if(voice.caseId!==caseId){voice.caseId=caseId;voice.list=null;voice.error='';}
 if(voice.list===null&&!voice.busy)void loadVoice(caseId);
 const recording=!!voice.rec;
 const items=(voice.list||[]).map(v=>`<li class="voice-item" data-voice-id="${esc(v.id)}"><button type="button" class="btn btn-small btn-soft" data-voice-play="${esc(v.id)}" aria-label="تشغيل التسجيل">▶︎ ${mmss(v.seconds)}</button><span class="voice-when">${stamp(v.created_at)}</span><button type="button" class="icon-button voice-del" data-voice-del="${esc(v.id)}" aria-label="حذف التسجيل" title="حذف">✕</button></li>`).join('');
 return `<div class="voice-box" id="voice-box"><div class="voice-head"><span class="form-label" style="margin:0">التسجيلات الصوتية</span>
  ${recording?`<button type="button" class="btn btn-small btn-danger" data-voice="stop">■ إيقاف وحفظ <span data-voice-clock>0:00</span></button>`:`<button type="button" class="btn btn-small btn-soft" data-voice="start" ${voice.busy||!window.MediaRecorder?'disabled':''}>${voice.busy?'جارٍ الحفظ…':'🎙 تسجيل'}</button>`}</div>
  ${voice.error?`<p class="case-error" role="alert">${esc(voice.error)}</p>`:''}
  ${items?`<ul class="voice-list">${items}</ul>`:''}</div>`;
}
function voiceRefresh(){const b=document.getElementById('voice-box');if(b)b.outerHTML=voicePanel(voice.caseId);}
async function loadVoice(caseId){
 const {data,error}=await state.client.from('judge_voice_notes').select('id,path,mime,seconds,created_at').eq('case_id',caseId).order('created_at',{ascending:false});
 if(voice.caseId!==caseId)return;
 voice.list=error?[]:data||[];if(error)voice.error='تعذّر تحميل التسجيلات: '+error.message;voiceRefresh();
}
async function voiceStart(){
 voice.error='';
 try{
  voice.stream=await navigator.mediaDevices.getUserMedia({audio:true});
  const mime=voiceMime();voice.chunks=[];
  voice.rec=new MediaRecorder(voice.stream,mime?{mimeType:mime}:undefined);
  voice.rec.ondataavailable=e=>{if(e.data?.size)voice.chunks.push(e.data);};
  voice.rec.onstop=()=>void voiceSave();
  voice.rec.start();voice.start=Date.now();
  voice.timer=setInterval(()=>{const el=document.querySelector('[data-voice-clock]');const ms=Date.now()-voice.start;if(el)el.textContent=mmss(ms/1000);if(ms>=VOICE_MAX_MS)voiceStop();},500);
 }catch(e){voice.rec=null;voice.stream?.getTracks().forEach(t=>t.stop());voice.error='تعذّر تشغيل الميكروفون. اسمح للمنظم باستخدامه من إعدادات المتصفح.';}
 voiceRefresh();
}
function voiceStop(){clearInterval(voice.timer);if(voice.rec&&voice.rec.state!=='inactive')voice.rec.stop();}
async function voiceSave(){
 const rec=voice.rec,caseId=voice.caseId,seconds=Math.max(1,Math.round((Date.now()-voice.start)/1000));
 voice.stream?.getTracks().forEach(t=>t.stop());voice.rec=null;voice.stream=null;voice.busy=true;voiceRefresh();
 try{
  const mime=(rec?.mimeType||'audio/webm').split(';')[0];
  const blob=new Blob(voice.chunks,{type:mime});voice.chunks=[];
  if(!blob.size)throw new Error('لم يُسجَّل صوت.');
  const ext=mime==='audio/mp4'?'m4a':mime==='audio/ogg'?'ogg':'webm';
  const path=`${caseId}/${crypto.randomUUID()}.${ext}`;
  const up=await state.client.storage.from(VOICE_BUCKET).upload(path,blob,{contentType:mime,upsert:false});
  if(up.error)throw new Error(up.error.message);
  const {error}=await state.client.from('judge_voice_notes').insert({case_id:caseId,path,mime,size:blob.size,seconds});
  if(error){await state.client.storage.from(VOICE_BUCKET).remove([path]);throw new Error(error.message);}
  voice.busy=false;voice.list=null;notify('حُفظ التسجيل.','success');
  if(voice.caseId===caseId)await loadVoice(caseId);
 }catch(e){voice.busy=false;voice.error='تعذّر حفظ التسجيل: '+e.message;voiceRefresh();}
}
async function voicePlay(id,btn){
 const v=(voice.list||[]).find(x=>x.id===id);if(!v)return;
 btn.disabled=true;btn.textContent='جارٍ التحميل…';
 // يُنزَّل الملف كاملًا ثم يُشغَّل من الجهاز: أضمن في سفاري الآيفون من التشغيل عبر الرابط مباشرة.
 const {data,error}=await state.client.storage.from(VOICE_BUCKET).download(v.path);
 if(error||!data){btn.disabled=false;btn.textContent='▶︎ '+mmss(v.seconds);return notify('تعذّر التشغيل: '+(error?.message||''),'error');}
 const url=URL.createObjectURL(new Blob([data],{type:v.mime||data.type||'audio/mp4'}));
 const a=document.createElement('audio');a.controls=true;a.playsInline=true;a.src=url;a.className='voice-audio';a.preload='auto';
 a.onerror=()=>notify('هذا التسجيل لا يعمل على هذا الجهاز. التسجيلات الجديدة تعمل بعد التحديث.','error');
 btn.replaceWith(a);a.play().catch(()=>{});
}
async function voiceDelete(id){
 const v=(voice.list||[]).find(x=>x.id===id);if(!v||!confirm('حذف هذا التسجيل نهائيًا؟'))return;
 const {error}=await state.client.from('judge_voice_notes').delete().eq('id',id);
 if(error)return notify('تعذّر الحذف: '+error.message,'error');
 await state.client.storage.from(VOICE_BUCKET).remove([v.path]);
 voice.list=voice.list.filter(x=>x.id!==id);voiceRefresh();
}
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-voice],[data-voice-play],[data-voice-del]');if(!b||!isJudge())return;
 e.preventDefault();e.stopPropagation();
 if(b.dataset.voice==='start')void voiceStart();else if(b.dataset.voice==='stop')voiceStop();
 else if(b.dataset.voicePlay)void voicePlay(b.dataset.voicePlay,b);else if(b.dataset.voiceDel)void voiceDelete(b.dataset.voiceDel);
},true);
// ===== الإفادة الواردة: عند «وردت» للإفادة أو «ورد» لتقرير الخبير يُكتب نصها أو يُرفق ملفها، وتظهر للقاضي في القضية =====
const REPLY_BUCKET='followup-replies',REPLY_MAX=10*1024*1024;
let replyPrompt=null;const replyCache=new Map();
const needsReply=(kind,status)=>status==='arrived'&&(kind==='info'||kind==='expert');
function openReplyPrompt(caseId,kind,note='',after=null){replyPrompt={caseId,kind,note,after,busy:false,error:''};render();setTimeout(()=>document.querySelector('#reply-form textarea')?.focus(),60);}
function replyModal(){
 const r=replyPrompt,c=state.cases.find(x=>x.id===r.caseId),fem=r.kind==='info';
 return `<div class="modal-backdrop" data-reply-backdrop><div class="modal reply-modal" role="dialog" aria-modal="true" aria-labelledby="reply-title"><div class="modal-head"><div><h2 id="reply-title">${fem?'الإفادة الواردة':'تقرير الخبير الوارد'}</h2><small>القضية ${esc(latinDigits(c?.case_number||''))} · اكتب نصها أو أرفق ملفها، أو الاثنين</small></div><button class="icon-button" data-action="close-reply" aria-label="إغلاق">✕</button></div>
 <form id="reply-form" class="modal-body"><label class="form-label" for="reply-body">${fem?'نص الإفادة':'نص التقرير'}</label><textarea class="input" id="reply-body" name="body" rows="7" maxlength="20000" placeholder="انسخ النص هنا كما ورد"></textarea>
 <label class="form-label" style="margin-top:12px">الملف (PDF أو صورة، حتى 10 ميجا)</label><input class="input" type="file" name="file" accept="application/pdf,image/*">
 <p class="case-error" role="alert" data-reply-error hidden></p>
 <div class="case-entry-actions" style="margin-top:14px"><button type="submit" class="btn btn-primary" data-label="${'حفظ وتحديد «'+(fem?'وردت':'ورد')+'»'}">${'حفظ وتحديد «'+(fem?'وردت':'ورد')+'»'}</button><button type="button" class="btn" data-action="close-reply">إلغاء</button></div></form></div></div>`;
}
async function submitReply(form){
 const r=replyPrompt;if(!r||r.busy)return;
 const err=form.querySelector('[data-reply-error]'),btn=form.querySelector('[type=submit]');
 const fail=msg=>{r.busy=false;btn.disabled=false;btn.textContent=btn.dataset.label;err.textContent=msg;err.hidden=false;};
 const body=latinDigits(String(form.elements.body.value||'')).trim(),original=form.elements.file.files[0]||null;
 if(!body&&!original)return fail('اكتب النص أو أرفق الملف.');
 if(original&&!/^(application\/pdf|image\/)/.test(original.type||'')&&!/\.pdf$/i.test(original.name))return fail('الملف يجب أن يكون PDF أو صورة.');
 r.busy=true;err.hidden=true;btn.disabled=true;btn.textContent='جارٍ الحفظ…';
 try{
  let path=null,file=null,mime=null;
  if(original){
   file=await shrinkImage(original);
   if(file.size>REPLY_MAX)throw new Error('الملف أكبر من 10 ميجا.');
   mime=file.type||'application/pdf';
   const ext=(file.name.match(/\.(\w+)$/)||[])[1]?.toLowerCase()||(mime==='application/pdf'?'pdf':'jpg');
   path=`${r.caseId}/${crypto.randomUUID()}.${ext}`;
   const up=await state.client.storage.from(REPLY_BUCKET).upload(path,file,{contentType:mime,upsert:false});
   if(up.error)throw new Error('تعذّر رفع الملف: '+up.error.message);
  }
  const add=await state.client.rpc('add_followup_reply',{p_case_id:r.caseId,p_kind:r.kind,p_body:body,p_path:path,p_name:file?file.name:null,p_size:file?file.size:null,p_mime:mime});
  if(add.error){if(path)await state.client.storage.from(REPLY_BUCKET).remove([path]);throw new Error(add.error.message);}
  const set=await state.client.rpc('set_case_followup',{p_case_id:r.caseId,p_kind:r.kind,p_status:'arrived',p_note:r.note||''});
  if(set.error)throw new Error(set.error.message);
  replyCache.delete(r.caseId);const after=r.after;replyPrompt=null;
  notify(r.kind==='info'?'حُفظت الإفادة، وحُددت «وردت».':'حُفظ التقرير، وحُدد «ورد».','success');
  if(after)after();else{render();void loadAll({background:true});}
 }catch(e){fail(e.message);}
}
async function loadReplies(caseId){
 if(!isJudge()||!state.client||replyCache.has(caseId))return;
 replyCache.set(caseId,null);
 const {data,error}=await state.client.from('followup_replies').select('id,kind,body,path,name,size,mime,created_by_name,created_at').eq('case_id',caseId).order('created_at',{ascending:false});
 replyCache.set(caseId,error?[]:data||[]);
 if(state.detailId===caseId)render();
}
function repliesPanel(c){
 if(!isJudge())return '';
 const list=replyCache.get(c.id);if(list===undefined){void loadReplies(c.id);return '';}
 if(!list||!list.length)return '';
 return list.map(x=>`<div class="detail-field detail-wide reply-card"><small>${x.kind==='info'?'الإفادة الواردة':'تقرير الخبير الوارد'} · ${esc(x.created_by_name)} · ${stamp(x.created_at)}</small>${x.body?`<div class="source-box reply-body">${esc(x.body)}</div>`:''}${x.path?`<button type="button" class="btn btn-small btn-soft" data-reply-open="${esc(x.id)}">📄 فتح الملف${x.name?` (${esc(short(x.name,40))})`:''}</button>`:''}</div>`).join('');
}
async function openReplyFile(id){
 const x=[...replyCache.values()].flat().find(r=>r&&r.id===id);if(!x?.path)return;
 const w=window.open('','_blank');
 const {data,error}=await state.client.storage.from(REPLY_BUCKET).createSignedUrl(x.path,600);
 if(error){w?.close();notify('تعذّر فتح الملف: '+error.message,'error');return;}
 if(w)w.location.href=data.signedUrl;else location.href=data.signedUrl;
}
document.addEventListener('click',e=>{
 const o=e.target.closest?.('[data-reply-open]');if(o){e.preventDefault();e.stopPropagation();void openReplyFile(o.dataset.replyOpen);return;}
 if(replyPrompt&&(e.target.closest?.('[data-action="close-reply"]')||e.target.matches?.('[data-reply-backdrop]'))){e.preventDefault();e.stopPropagation();if(!replyPrompt.busy){replyPrompt=null;render();}}
},true);
document.addEventListener('submit',e=>{if(e.target.id==='reply-form'){e.preventDefault();e.stopPropagation();void submitReply(e.target);}},true);
// ===== مؤشر القضايا (للقاضي وحده): القضايا المطوّلة والمرفوعة للدراسة في الجلسات القادمة =====
let caseInsight=null,insightLoading=false;
const REASON_TONE={'دراسة':'study','غياب':'absent','تبليغ':'notice','إمهال':'grace','خبرة':'expert','مخاطبة جهة':'letter','بينة':'proof','صلح':'settle','مذكرات':'memo','أخرى':'other'};
const sessionsWord=n=>n===1?'جلسة واحدة':n===2?'جلستان':n>=3&&n<=10?`${n} جلسات`:`${n} جلسة`;
const daysWord=n=>n===1?'يوم واحد':n===2?'يومان':n>=3&&n<=10?`${n} أيام`:`${n} يومًا`;
async function loadCaseInsight(force=false){
 if(!isJudge()||!state.client||insightLoading)return;
 if(caseInsight&&!force)return;
 insightLoading=true;
 const {data,error}=await state.client.rpc('judge_scan_report');
 insightLoading=false;
 caseInsight=error?{error:error.message}:data;
 if(state.screen==='cases'&&state.casesView==='insight')render();
}
function casesViewTabs(){
 if(!isJudge())return '';
 const v=state.casesView||'list';
 return `<div class="view-switch" role="tablist"><button role="tab" data-cases-view="list" aria-selected="${v==='list'}"><span class="tab-full">جدول الجلسات</span><span class="tab-short">الجدول</span></button><button role="tab" data-cases-view="sheet" aria-selected="${v==='sheet'}"><span class="tab-full">ورقة الجلسات</span><span class="tab-short">الورقة</span></button><button role="tab" data-cases-view="insight" aria-selected="${v==='insight'}"><span class="tab-full">مؤشر القضايا</span><span class="tab-short">المؤشر</span></button><button role="tab" data-cases-view="weekly" aria-selected="${v==='weekly'}"><span class="tab-full">تقرير الأسبوع</span><span class="tab-short">الأسبوع</span></button></div>`;
}
// كم بقي على موعد الجلسة القادمة.
function daysLeftLabel(iso){
 if(!iso)return '';
 const n=Math.round((Date.parse(iso+'T00:00:00Z')-Date.parse(todayRiyadh()+'T00:00:00Z'))/864e5);
 return n<=0?'اليوم':n===1?'غدًا':n===2?'بعد يومين':n<=10?`بعد ${n} أيام`:`بعد ${n} يومًا`;
}
// الضغط على قضية في المؤشر: تُفتح في جدول الجلسات إن كان يومها ظاهرًا فيه، وإلا يُبيَّن متى تصل.
function openInsightCase(caseNumber,iso){
 const c=state.cases.find(x=>x.case_number===caseNumber&&x.session_date===iso&&!x.deleted_at);
 // تُفتح القضية فوق «مؤشر القضايا» نفسه، فإذا أُغلقت عاد القاضي إلى مكانه في المؤشر.
 if(c){void openCaseDetail(c.id);return;}
 notify(`القضية ${latinDigits(caseNumber)} لم تصل إلى جدول الجلسات بعد؛ موعدها ${daysLeftLabel(iso)} (${hijriText(hijriFromIso(iso))}). تُدخل تلقائيًا حين يدخل يومها نافذة الأيام الخمسة.`);
}
function hijriFromIso(iso){const p=hijriParts(iso);return p?`${String(p.day).padStart(2,'0')}/${String(p.month).padStart(2,'0')}/${p.year}`:'';}
function insightCard(c,i){
 const tone=c.sessions>=7?'hot':c.sessions>=5?'warm':'calm';
 const reasons=Object.entries(c.reasons||{}).sort((a,b)=>b[1]-a[1]).slice(0,3)
  .map(([r,n])=>`<span class="reason-chip ${REASON_TONE[r]||'other'}">${esc(r)}${n>1?` ×${n}`:''}</span>`).join('');
 const dots=(c.timeline||[]).map(t=>`<i class="dot ${REASON_TONE[t.reason]||'other'}" title="${esc(hijriText(t.hijri))} · ${esc(t.reason)}"></i>`).join('');
 const inTable=state.cases.some(x=>x.case_number===c.case&&x.session_date===c.next_date&&!x.deleted_at)&&displayDays().includes(c.next_date);
 return `<article class="insight-card ${tone}" style="--i:${i}" data-insight-case="${esc(c.case)}" data-insight-date="${esc(c.next_date||'')}" role="button" tabindex="0" title="${inTable?'عرض القضية':'لم تصل إلى جدول الجلسات بعد'}"><div class="insight-count"><b>${c.sessions}</b><small>جلسة</small></div><div class="insight-body"><div class="insight-title">${caseNumberButton(c.case)} <span>${esc(c.type||'')}</span></div><div class="insight-parties">${esc(short(c.plaintiffs||'',40))} × ${esc(short(c.defendants||'',40))}</div><div class="insight-meta"><span>منذ ${daysWord(c.span||0)}${c.first?` · أول جلسة ${esc(hijriText(c.first))}`:''}</span><span>القادمة ${esc(hijriText(c.next_hijri))}${c.time?' · '+esc(tm(c.time)):''}</span><span class="days-left ${inTable?'in-table':''}">${esc(daysLeftLabel(c.next_date))}${inTable?' · في الجدول':''}</span></div><div class="insight-timeline" aria-label="تسلسل الجلسات">${dots}</div>${reasons?`<div class="insight-reasons">${reasons}</div>`:''}</div></article>`;
}
let allLessons=null;
function insightLessons(){
 if(allLessons===null){allLessons=[];state.client?.rpc('appeal_lessons').then(({data})=>{allLessons=data||[];if(state.screen==='cases'&&state.casesView==='insight')render();});return '';}
 if(!allLessons.length)return '';
 return `<section class="insight-section"><h3>دروس النقض <small>أسباب نقض أحكام الدائرة في الاستئناف · تتحدّث مع كل صك جديد</small></h3><ul class="memory-list lessons-all">${allLessons.map(l=>`${lessonItem(l)}`).join('')}</ul></section>`;
}
function insightPage(){
 if(!caseInsight){void loadCaseInsight();return '<div class="card empty"><span class="empty-icon load-spin">◌</span><b>جارٍ تحميل مؤشر القضايا…</b></div>';}
 if(caseInsight.error)return `<div class="card empty"><b>تعذّر تحميل المؤشر</b><p>${esc(caseInsight.error)}</p></div>`;
 const cases=caseInsight.cases||[],meta=caseInsight.meta;
 if(!meta)return `<div class="card empty insight-empty"><span class="empty-icon">⌁</span><b>لم يُجرَ المسح بعد</b><p>افتح «مساعد تقاضي» ← تبويب «الجلسات» ← «مسح القضايا القادمة». يقرأ جلسات الأيام الثلاثين القادمة وسجل كل قضية، ثم تظهر النتيجة هنا.</p></div>`;
 const long=cases.filter(c=>c.sessions>=5),study=cases.filter(c=>c.last_reason==='دراسة').sort((a,b)=>String(a.next_date).localeCompare(String(b.next_date)));
 const avg=cases.length?(cases.reduce((s,c)=>s+c.sessions,0)/cases.length).toFixed(1):'—';
 const scanned=meta.finished_at||meta.started_at;
 const when=scanned?new Date(scanned).toLocaleString('ar-SA-u-ca-islamic-umalqura-nu-latn',{day:'numeric',month:'long',hour:'numeric',minute:'2-digit'}):'';
 const running=meta.started_at&&!meta.finished_at;
 const studyRows=study.map(c=>`<li data-insight-case="${esc(c.case)}" data-insight-date="${esc(c.next_date||'')}" role="button" tabindex="0"><span class="study-date"><b>${esc(hijriText(c.next_hijri))}</b><small>${esc(daysLeftLabel(c.next_date))}${c.time?' · '+esc(tm(c.time)):''}</small></span><span class="study-case">${caseNumberButton(c.case)} <small>${esc(c.type||'')}</small><small>${esc(short(c.plaintiffs||'',34))} × ${esc(short(c.defendants||'',34))}</small></span><span class="study-since">رُفعت في ${esc(hijriText(c.last))}<small>${sessionsWord(c.sessions)}</small></span></li>`).join('');
 return `<div class="insight">
 <div class="insight-hero"><div><span class="hero-kicker">مسح الجلسات القادمة${meta.horizon?` · ${esc(meta.horizon)} يومًا`:''}</span><h2>${cases.length?`في الجلسات القادمة ${casesWord(cases.length)}، منها <b>${long.length}</b> مطوّلة و<b>${study.length}</b> مرفوعة للدراسة.`:'لا توجد قضايا قادمة في آخر مسح.'}</h2><p>${running?'المسح جارٍ الآن، وتظهر النتائج تباعًا.':`آخر مسح: ${esc(when)}`} · <button class="text-button" data-action="reload-insight">تحديث</button></p></div>
 <div class="insight-kpis"><div><b>${long.length}</b><span>مطوّلة<small>5 جلسات فأكثر</small></span></div><div><b>${study.length}</b><span>مرفوعة للدراسة</span></div><div><b>${avg}</b><span>متوسط الجلسات</span></div></div></div>
 ${study.length?`<section class="insight-section"><h3>المرفوعة للدراسة <small>مرتبة بموعد الجلسة</small></h3><ul class="study-list">${studyRows}</ul></section>`:''}
 ${insightLessons()}
 <section class="insight-section"><h3>القضايا المطوّلة <small>الأكثر جلسات أولًا · الأحمر 7 فأكثر</small></h3>${long.length?`<div class="insight-grid">${long.map(insightCard).join('')}</div>`:'<p class="hint">لا توجد قضية بلغت خمس جلسات.</p>'}
 <div class="insight-legend">${Object.entries(REASON_TONE).filter(([r])=>r!=='أخرى').map(([r,t])=>`<span><i class="dot ${t}"></i>${esc(r)}</span>`).join('')}</div></section>
 </div>`;
}

// ================= الإحصائيات (للقاضي) =================
let statsData=null,statsLoading=false;
async function loadStats(force=false){
 if(statsLoading||(!force&&statsData&&Date.now()-statsData._at<120000))return;
 statsLoading=true;
 const [{data,error},sc,sm]=await Promise.all([state.client.rpc('judge_stats'),
  state.client.from('judge_scan_cases').select('case_number',{count:'exact',head:true}).gte('next_date',todayRiyadh()),
  state.client.from('judge_scan_meta').select('started_at,finished_at').eq('id',1).maybeSingle()]);
 statsLoading=false;statsData=error?{error:error.message,_at:Date.now()}:{...data,pending:{n:sc.error?null:sc.count,at:sm.data?.finished_at||sm.data?.started_at||null,running:!!(sm.data?.started_at&&!sm.data?.finished_at)},_at:Date.now()};
 if(state.screen==='stats')render();
}
const hijriMonthName=m=>HIJRI_MONTHS[(+m||1)-1]||'';
const hijriDayText=h=>{const [y,m,d]=String(h||'').split('/');return y?`${+d} ${hijriMonthName(m)} ${y}هـ`:'';};
const judgWord=n=>n===1?'حكم واحد':n===2?'حكمان':n<=10?`${n} أحكام`:`${n} حكمًا`;
const fmtN=n=>Number(n||0).toLocaleString('en-US');
function statTile(color,label,value,sub,extra=''){
 return `<div class="kpi" style="--acc:${color}"><div class="kpi-label">${label}</div><div class="kpi-value">${value}${extra}</div><div class="kpi-sub">${sub}</div></div>`;
}
function ring(pct,color){
 const r=26,c=2*Math.PI*r,o=c*(1-Math.max(0,Math.min(100,pct))/100);
 return `<svg class="kpi-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-width="7"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${o.toFixed(1)}" transform="rotate(-90 32 32)"/></svg>`;
}
function longCard(L){
 if(!L||!L.total)return '';
 const pct=Math.round((L.ended||0)*100/L.total);
 const dShort=iso=>{try{return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'));}catch{return iso;}};
 const sw=n=>n<=10?`${n} جلسات`:`${n} جلسة`;
 const open=(L.open||[]).map(x=>`<li ${openCaseAttrs(x.case)}>${caseLink(x.case)}<span class="lc-n">${sw(x.n)}</span>${x.next?`<span class="lc-next">القادمة ${esc(dShort(x.next))}</span>`:'<span class="lc-next warn">بلا موعد قادم</span>'}</li>`).join('');
 const done=(L.done||[]).map(x=>`<li ${openCaseAttrs(x.case)}>${caseLink(x.case)}<span class="lc-n">${sw(x.n)}</span><span class="lc-done">${x.how==='انتهت جلساتها'?`✓ آخر جلسة ${esc(dShort(String(x.at).slice(0,10)))} · بانتظار الصك`:`✓ صدر الحكم${x.ref?` · صك ${esc(x.ref)}`:''}`}</span></li>`).join('');
 return `<section class="stats-card wide long-card"><h3>القضايا المطوّلة <small>خمس جلسات فأكثر</small></h3>
 <div class="lc-progress"><div class="lc-bar"><i style="--w:${pct}%"></i></div><b>انتهى ${L.ended} من ${L.total}</b></div>
 <div class="lc-cols"><div><h4>قائمة <span>${(L.open||[]).length}</span></h4><ul>${open||'<li class="muted">لا توجد</li>'}</ul></div><div><h4>انتهت <span>${(L.done||[]).length}</span></h4><ul>${done||'<li class="muted">لم تنته قضية مطوّلة بعد</li>'}</ul></div></div>
 <p class="stats-note">تُعدّ القضية منتهية عند أرشفة حكمها، أو إذا مضت آخر جلسة لها دون موعد قادم في تقاضي؛ وتعود قائمة تلقائيًا إن حُدّد لها موعد.</p></section>`;
}

// ================= تخطيط الإجازة (للقاضي فقط) =================
let leavePlan=null,leaveLoading=false;
async function loadLeavePlan(force=false){
 if(!isJudge()||leaveLoading||(!force&&leavePlan&&Date.now()-leavePlan._at<120000))return;
 if(DEMO){leavePlan={days:[],leaves:[],_at:Date.now()};return;}
 leaveLoading=true;
 const [p,l]=await Promise.all([state.client.rpc('judge_leave_plan'),state.client.from('judge_leaves').select('*').order('start_date')]);
 leaveLoading=false;leavePlan={...(p.data||{}),leaves:l.data||[],error:p.error?.message||l.error?.message,_at:Date.now()};
 if(state.screen==='stats'||state.screen==='cases')render();
}
const leaveDay=iso=>{try{return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{numberingSystem:'latn',weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${iso}T12:00:00Z`));}catch{return iso;}};
const leaveAddDays=(iso,n)=>{const d=new Date(`${iso}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const onLeave=iso=>isJudge()&&(leavePlan?.leaves||[]).some(l=>iso>=l.start_date&&iso<=l.end_date);
function leaveSuggestions(){
 const days=(leavePlan?.days||[]).filter(x=>!x.leave&&!x.hol),out=[];
 const dow=iso=>new Date(`${iso}T12:00:00Z`).getUTCDay();
 const booked=days.filter(x=>x.n>=3),horizon=booked.length?booked.at(-1).d:null;
 // خلال الأيام المحجوزة: أخف خميس أو أحد
 const light=days.filter(x=>horizon&&x.d<=horizon&&[0,4].includes(dow(x.d))&&x.n<=6).sort((a,b)=>a.n-b.n)[0];
 if(light)out.push({s:light.d,e:light.d,t:`${leaveDay(light.d)} فيه ${light.n} ${light.n<=10&&light.n>=3?'جلسات':'جلسة'} فقط؛ ${dow(light.d)===4?'إجازته مع نهاية الأسبوع':'إجازته بعد نهاية الأسبوع'} تمنحك 3 أيام راحة.`});
 // بعد آخر يوم محجوز: الأيام فاضية
 const free=days.filter(x=>(!horizon||x.d>horizon)&&x.n===0);
 const thu=free.find(x=>dow(x.d)===4);
 if(thu)out.push({s:thu.d,e:thu.d,t:`${leaveDay(thu.d)} لا جلسات فيه حتى الآن؛ إجازته مع نهاية الأسبوع تمنحك 3 أيام راحة.`});
 const week=free.find(x=>dow(x.d)===0&&[1,2,3,4].every(k=>free.some(y=>y.d===leaveAddDays(x.d,k))));
 if(week)out.push({s:week.d,e:leaveAddDays(week.d,4),t:`أسبوع ${leaveDay(week.d)} خالٍ بالكامل؛ خمسة أيام إجازة تمنحك 9 أيام راحة.`});
 return {out,horizon};
}
// اختيار تاريخ هجري (يوم/شهر/سنة) لنموذج الإجازة؛ يُحوَّل إلى ميلادي عند الحفظ.
let leaveDraft={};
function leaveHijriPicker(name){
 // يحتفظ باختيارك عند إعادة رسم الصفحة (كانت القوائم ترجع لتاريخ اليوم).
 const t0=hijriParts(todayRiyadh()),d=leaveDraft[name],t=d?{day:d.d,month:d.m,year:d.y}:t0;
 const opt=(v,l,sel)=>`<option value="${v}"${sel?' selected':''}>${l}</option>`;
 const days=Array.from({length:30},(_,i)=>opt(i+1,i+1,i+1===t.day)).join('');
 const months=HIJRI_MONTHS.map((m,i)=>opt(i+1,m,i+1===t.month)).join('');
 const years=[t0.year,t0.year+1].map(y=>opt(y,y+'هـ',y===t.year)).join('');
 return `<select name="${name}d" aria-label="اليوم">${days}</select><select name="${name}m" aria-label="الشهر">${months}</select><select name="${name}y" aria-label="السنة">${years}</select><span class="leave-dow" data-dow="${name}">${leaveWeekday(d?fromHijri(t.year,t.month,t.day):todayRiyadh())}</span>`;
}
const leaveWeekday=iso=>iso?new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'UTC'}).format(new Date(`${iso}T12:00:00Z`)):'تاريخ غير صحيح';
const pickedIso=(f,n)=>fromHijri(+f.elements[n+'y'].value,+f.elements[n+'m'].value,+f.elements[n+'d'].value);
function leaveCard(){
 if(!isJudge())return '';
 if(!leavePlan){void loadLeavePlan();return '<section class="stats-card wide leave-card"><h3>تخطيط الإجازة</h3><p class="stats-note">جارٍ التحليل…</p></section>';}
 if(leavePlan.error)return `<section class="stats-card wide leave-card"><h3>تخطيط الإجازة</h3><p class="stats-note">${esc(leavePlan.error)}</p></section>`;
 const {out,horizon}=leaveSuggestions(),leaves=leavePlan.leaves||[],conf=leavePlan.conflicts||[];
 const range=l=>l.start_date===l.end_date?leaveDay(l.start_date):`${leaveDay(l.start_date)} – ${leaveDay(l.end_date)}`;
 return `<section class="stats-card wide leave-card"><h3>تخطيط الإجازة <small>لك وحدك</small></h3>
  ${out.length?`<ul class="leave-list">${out.map(x=>`<li><span>${esc(x.t)}</span><button class="btn btn-small btn-soft" data-leave-add="${x.s}|${x.e}">تسجيلها</button></li>`).join('')}</ul>`:'<p class="stats-note">لا توجد أيام مناسبة واضحة في الأسابيع القادمة.</p>'}
  ${horizon?`<p class="stats-note">الجلسات محجوزة حتى ${esc(leaveDay(horizon))}، وما بعده ما زال فارغًا في تقاضي؛ الأفضل تحديد الإجازة قبل أن تُحجز فيه مواعيد.</p>`:''}
  ${conf.length?`<p class="leave-alert">⚠ ${conf.length===1?'جلسة محجوزة':`${conf.length} جلسات محجوزة`} في أيام إجازتك: ${conf.slice(0,4).map(c=>esc(c.case)+' ('+esc(leaveDay(c.d))+')').join('، ')}</p>`:''}
  <div class="leave-mine"><b>إجازاتي</b>${leaves.length?leaves.map(l=>`<span class="leave-chip">${esc(range(l))}<button aria-label="حذف" data-leave-del="${esc(l.id)}">✕</button></span>`).join(''):'<small>لا توجد إجازة مسجلة.</small>'}</div>
  <form class="leave-form" data-leave-form><span class="leave-pick"><b>من</b>${leaveHijriPicker('s')}</span><span class="leave-pick"><b>إلى</b>${leaveHijriPicker('e')}</span><button class="btn btn-small btn-primary" type="submit">إضافة إجازة</button></form>
  <p class="stats-note">يصلك تذكير قبل الإجازة بأسبوعين وبثلاثة أيام، وتنبيه فوري إذا حُجزت جلسة في أيامها.</p>
 </section>`;
}
async function addLeave(s1,e1){
 if(!isJudge()||!s1||!e1||e1<s1)return notify('تحقق من التاريخين: لا بد أن يكون تاريخ النهاية بعد البداية، وأن يكون اليوم صحيحًا في الشهر.','error');
 const {error}=await state.client.from('judge_leaves').insert({start_date:s1,end_date:e1});
 if(error)return notify('تعذّر حفظ الإجازة: '+error.message,'error');
 leaveDraft={};notify('سُجلت الإجازة.','success');await loadLeavePlan(true);
}
async function deleteLeave(id){
 if(!isJudge())return;const {error}=await state.client.from('judge_leaves').delete().eq('id',id);
 if(error)return notify('تعذّر الحذف: '+error.message,'error');await loadLeavePlan(true);
}
function statsPage(){
 if(!statsData){void loadStats();return '<div class="eyebrow">إنجازات الدائرة</div><h1 class="heading">الإحصائيات</h1><div class="card empty"><span class="empty-icon load-spin">◌</span><b>جارٍ حساب الإحصائيات…</b></div>';}
 if(statsData.error)return `<div class="eyebrow">إنجازات الدائرة</div><h1 class="heading">الإحصائيات</h1><div class="card empty"><b>تعذّر تحميل الإحصائيات</b><p>${esc(statsData.error)}</p></div>`;
 if(Date.now()-statsData._at>120000)void loadStats();
 const S=statsData,f=S.first||{},hm=S.hijri_month||{},ses=S.sessions||{},ap=S.appeals||{},lc=S.long_cases||{};
 const perWeek=S.weeks?.n?Math.round(S.weeks.judgments/S.weeks.n):0;
 // الشهر الحالي مقابل نفس الفترة من الشهر الماضي
 const diff=(f.this_month||0)-(f.prev_same||0);
 const pace=diff>0?`<span class="kpi-delta up">▲ ${diff}</span>`:diff<0?`<span class="kpi-delta down">▼ ${-diff}</span>`:'';
 const paceSub=`حتى اليوم ${hm.day} · الشهر الماضي في نفس الفترة ${f.prev_same||0}`;
 // الاستئناف
 const aff=ap['تأييد']||0,nq=ap['نقض']||0,pq=ap['جزئي']||0,fm=ap['شكلي']||0,subst=aff+nq+pq,affPct=subst?Math.round(aff*100/subst):0;
 // الأشهر
 const months=S.months||[],mMax=Math.max(1,...months.map(x=>x.n));
 const cur=`${hm.y}/${String(hm.m).padStart(2,'0')}`;
 const monthBars=months.map(x=>{const [y,m]=x.m.split('/');const now=x.m===cur;return `<div class="vbar${now?' now':''}" title="${esc(hijriMonthName(m))} ${y}هـ: ${judgWord(x.n)}${now?' حتى الآن':''}"><b>${x.n}</b><i style="--h:${(x.n*100/mMax).toFixed(1)}%"></i><small>${esc(hijriMonthName(m))}</small>${now?'<em>حتى الآن</em>':''}</div>`;}).join('');
 // التصنيفات
 const cats=S.categories||[],top=cats.slice(0,7),rest=cats.slice(7),restN=rest.reduce((s,x)=>s+x.n,0),cMax=Math.max(1,...top.map(x=>x.n),restN);
 const catRows=[...top,...(rest.length?[{c:`تصنيفات أخرى (${rest.length})`,n:restN,other:true}]:[])].map(x=>`<div class="hbar${x.other?' other':''}" title="${esc(x.c)}: ${judgWord(x.n)}"><span>${esc(x.c)}</span><i><u style="--w:${(x.n*100/cMax).toFixed(1)}%"></u></i><b>${x.n}</b></div>`).join('');
 // أيام الاعتماد
 const DAYS=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
 const wd=Object.fromEntries((S.weekdays||[]).map(x=>[x.d,x.n])),wMax=Math.max(1,...Object.values(wd));
 const wdBars=[6,0,1,2,3,4,5].map(d=>`<div class="vbar small" title="${DAYS[d]}: ${judgWord(wd[d]||0)}"><b>${wd[d]||0}</b><i style="--h:${((wd[d]||0)*100/wMax).toFixed(1)}%"></i><small>${DAYS[d]}</small></div>`).join('');
 const topDay=Object.entries(wd).sort((a,b)=>b[1]-a[1])[0];
 // الاستئناف: شريط مكدّس
 const segs=[['أُيِّد',aff,'#1f9d6b'],['نُقض',nq,'#e34948'],['نُقض جزئيًا',pq,'#eb6834'],['رُدّ شكلًا',fm,'#8a948f']].filter(x=>x[1]>0),aTot=segs.reduce((s,x)=>s+x[1],0)||1;
 const appealBar=`<div class="stack" role="img" aria-label="نتائج الاستئناف">${segs.map(([l,n,c])=>`<span style="--w:${(n*100/aTot).toFixed(2)}%;--c:${c}" title="${l}: ${n}"></span>`).join('')}</div><div class="legend">${segs.map(([l,n,c])=>`<span><i style="--c:${c}"></i>${l} <b>${n}</b></span>`).join('')}</div>`;
 const team=(S.team||[]).map(t=>{const nm=shortName(t.who);return `<div class="team-card"><div class="team-av">${esc(nm[0]||'؟')}</div><div><b>${esc(nm)}</b><small>${t.tasks===1?'مهمة واحدة نُفّذت':t.tasks===2?'مهمتان نُفّذتا':t.tasks<=10?`${t.tasks} مهام نُفّذت`:`${t.tasks} مهمة نُفّذت`} · ${t.reviews===0?'لا اعتمادات جلسات بعد':t.reviews===1?'اعتمد جلسات يوم واحد':t.reviews===2?'اعتمد جلسات يومين':`اعتمد جلسات ${t.reviews} أيام`}</small></div></div>`;}).join('');
 const best=S.best_day;
 return `<div class="eyebrow">إنجازات الدائرة</div><h1 class="heading">الإحصائيات</h1>
 <section class="stats-hero"><div><small>أحكام الدرجة الأولى منذ ${esc(hijriDayText(f.since))}</small><strong>${fmtN(f.total)}</strong><span>بمعدل ${judgWord(perWeek)} في الأسبوع${best?` · أعلى يوم ${judgWord(best.n)} في ${esc(hijriDayText(best.h).replace(/\s\d{4}هـ$/,''))}`:''}</span></div><svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 8l13 27 30 4-22 21 5 30-26-14-26 14 5-30L17 39l30-4z" fill="currentColor" opacity=".9"/></svg></section>
 <div class="kpis">
  ${S.pending?.n!=null?statTile('#0c886d','قيد النظر',fmtN(S.pending.n),`قضايا لها جلسة محددة في تقاضي · آخر تحديث ${S.pending.at?esc(new Date(S.pending.at).toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Riyadh'})):'—'}${S.pending.running?' (المسح جارٍ)':''}`).replace('class="kpi"','class="kpi kpi-pending"'):''}
  ${statTile('#2a78d6',`أحكام ${esc(hijriMonthName(hm.m))}`,fmtN(f.this_month),paceSub,pace)}
  ${statTile('#1baf7a','التأييد في الاستئناف',`${affPct}%`,`${aff} من ${subst} حكمًا (عدا الشكلي)`,ring(affPct,'#1baf7a'))}
  ${statTile('#6250d6','جلسات هذا الأسبوع',fmtN(ses.this_week),`انعقد منها ${ses.week_held??0} · الأسبوع الماضي ${ses.last_week||0}`)}
  ${statTile('#eb6834','قضايا مطوّلة قائمة',fmtN((S.long?.open||[]).length),`انتهى ${S.long?.ended||0} من ${S.long?.total||0} · خمس جلسات فأكثر`)}
 </div>
 <div class="stats-grid">
  ${leaveCard()}
  ${longCard(S.long)}
  <section class="stats-card wide"><h3>الأحكام شهرًا بشهر</h3><div class="vbars">${monthBars}</div></section>
  <section class="stats-card"><h3>نتائج الاستئناف <small>${aTot} حكمًا</small></h3>${appealBar}${nq+pq?`<p class="stats-note">نُقض ${judgWord(nq+pq)} — دروسها في «مؤشر القضايا».</p>`:''}</section>
  <section class="stats-card"><h3>أيام اعتماد الأحكام</h3><div class="vbars short">${wdBars}</div>${topDay?`<p class="stats-note">${DAYS[topDay[0]]} يومك الأكثر اعتمادًا: ${judgWord(topDay[1])}.</p>`:''}</section>
  <section class="stats-card wide"><h3>الأحكام حسب التصنيف</h3><div class="hbars">${catRows}</div></section>
  ${team?`<section class="stats-card wide"><h3>فريق الدائرة</h3><div class="team">${team}</div></section>`:''}
 </div>`;
}

// ================= ورقة الجلسات (للقاضي) =================
// لكل قضية في اليوم: ما جرى في آخر جلسة، والمطلوب في جلسة اليوم، مع تنبيهات مختصرة. تُطبع ورقة واحدة.
const normAr=t=>latinDigits(String(t||'')).replace(/[أإآ]/g,'ا');
const SHEET_REASONS=[['دراسة',/(للدراسه|للدراسة|لدراسة|للتامل|للمداولة|للنطق ?ب?الحكم|قفل باب المرافعة|حجز.{0,10}للحكم)/],['خبرة',/(خبير|الخبرة|خبرة|محاسب قانوني|المهندس)/],['مخاطبة جهة',/(الكتابة|خطاب|مخاطبة|الافادة|افادة|الرفع ل)/],['تبليغ',/(تبليغ|لابلاغ|ابلاغ|التبليغ)/],['غياب',/(لعدم حضور|عدم حضور|تخلف|لم يحضر|غياب)/],['بينة',/(البينة|بينة|بينته|شهود|الشهود|اليمين)/],['صلح',/(صلح|مصالحة|التسوية|تسوية)/],['مذكرات',/(مذكرة|الرد على|للرد|جوابه|الجواب)/],['إمهال',/(امهال|مهلة|امهل|لتمكين|لاحضار|لتقديم)/]];
const SHEET_NEED={'دراسة':'النطق بالحكم أو استكمال الدراسة','خبرة':'ورود تقرير الخبير','مخاطبة جهة':'ورود إفادة الجهة المخاطبة','تبليغ':'التحقق من تبليغ الطرف','غياب':'حضور الطرف الغائب','بينة':'سماع البينة','صلح':'ما انتهى إليه الصلح','مذكرات':'تقديم المذكرات والرد عليها','إمهال':'ما أُمهل الطرف لتقديمه'};
function sheetReason(text){const t=normAr(text).slice(-700);for(const [r,re] of SHEET_REASONS)if(re.test(t))return r;return '';}
function sheetLastLine(c){
 const prior=priorOutcome(c);if(prior?.outcome)return String(prior.outcome);
 if(c.last_session_summary)return c.last_session_summary;
 const m=minutesExtract(c);return m.evidence||m.overview;
}
function sheetRow(c){
 const first=c.stage==='first';
 const n=Number(c.session_number);
 const prior=priorOutcome(c);
 const reason=first?'':sheetReason(`${prior?.outcome||''} ${c.adjournment_reason||''} ${String(c.previous_minutes||'').slice(-700)}`);
 const need=first?'سماع الدعوى والجواب عنها':c.next_action||SHEET_NEED[reason]||'';
 const f=state.followups?.get(c.id);
 const flags=[];
 if(!first&&Number.isInteger(n)&&n>=5)flags.push(`<span class="sheet-flag long">مطوّلة</span>`);
 if(f)flags.push(`<span class="sheet-flag ${f.status==='arrived'?'ok':'wait'}">${esc(followupLabel(FOLLOWUP_KINDS,f.kind))}: ${esc(followupStatusText(f.kind,f.status,f.note))}</span>`);
 if(reason==='دراسة')flags.push('<span class="sheet-flag ruling">للحكم</span>');
 const mem=memoryBadge(c);
 return `<li class="sheet-row" data-detail="${esc(c.id)}" role="button" tabindex="0"><div class="sheet-time">${esc(tm(c.session_time))}</div><div class="sheet-main"><div class="sheet-head">${caseNumberButton(c.case_number)}<span class="sheet-type">${esc(c.case_type||'قضية')}</span><span class="sheet-stage">${first?'جلسة أولى':Number.isInteger(n)&&n>1?`الجلسة ${n}`:'جلسة لاحقة'}</span>${struckTag(c)}${flags.join('')}${mem}</div><div class="sheet-parties">${esc(short(c.plaintiffs||'',60))} × ${esc(short(c.defendants||'',60))}</div><div class="sheet-line"><b>${first?'الدعوى':'آخر جلسة'}</b><span>${esc(short(first?(c.claim_summary||'لم يُدخل موضوع الدعوى'):sheetLastLine(c),220))}</span></div>${need?`<div class="sheet-line need"><b>المطلوب اليوم</b><span>${esc(need)}</span></div>`:''}${prepOutcomeLine(c)}</div></li>`;
}
// «منذ 8 ساعات و19 دقيقة»
function agoWord(iso){
 const m=Math.max(0,Math.round((Date.now()-Date.parse(iso))/6e4)),d=Math.floor(m/1440),h=Math.floor(m%1440/60),mi=m%60;
 const w=(n,one,two,few,many)=>n===1?one:n===2?two:n<=10?`${n} ${few}`:`${n} ${many}`;
 if(m<1)return 'الآن';
 const parts=d?[w(d,'يوم','يومين','أيام','يومًا'),h?w(h,'ساعة','ساعتين','ساعات','ساعة'):'']:[h?w(h,'ساعة','ساعتين','ساعات','ساعة'):'',mi?w(mi,'دقيقة','دقيقتين','دقائق','دقيقة'):''];
 return 'منذ '+parts.filter(Boolean).join(' و');
}
function sheetPage(){
 const day=state.filterDate;
 const list=state.cases.filter(c=>c.session_date===day&&!c.deleted_at).sort((a,b)=>String(a.session_time||'').localeCompare(String(b.session_time||'')));
 const firsts=list.filter(c=>c.stage==='first').length;
 const waits=list.filter(c=>{const f=state.followups?.get(c.id);return f&&f.status!=='arrived';}).length;
 const longc=list.filter(c=>c.stage!=='first'&&Number(c.session_number)>=5).length;
 const kpis=[[list.length,'جلسة'],[firsts,'أولى'],[longc,'مطوّلة'],[waits,'متابعة لم ترد']].map(([v,l])=>`<span><b>${v}</b>${l}</span>`).join('');
 if(!reviewState.loaded)void loadReview();
 const snap=reviewState.snapshots[day],rc=reviewState.recon[day];
 const t=iso=>new Date(iso).toLocaleTimeString('ar-SA-u-nu-latn',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Riyadh'});
 const who=n=>shortName(n||'');
 const recon=!reviewState.loaded||!list.length?'':rc&&snap&&rc.snapshot_fetched_at===snap.fetched_at?`<div class="sheet-recon ok"><span>✓ أكّد ${esc(who(rc.confirmed_by_name))} <span class="tab-full">مطابقة الجلسات مع تقاضي </span>· ${esc(hijriLong(new Date(rc.confirmed_at).toLocaleDateString('en-CA',{timeZone:'Asia/Riyadh'})).replace(/\s*\d{4}\s*هـ$/,''))} · ${esc(t(rc.confirmed_at))}</span><small>${esc(agoWord(rc.confirmed_at))}</small></div>`:!snap?'<div class="sheet-recon">لم تُسحب قائمة هذا اليوم من تقاضي بعد.</div>':'<div class="sheet-recon wait">لم تُؤكَّد مطابقة جلسات هذا اليوم مع تقاضي بعد.</div>';
 return `<div class="sheet">${recon}<div class="sheet-bar">${workdaySelect(day,'data-filter-date','يوم الورقة')}<div class="sheet-kpis">${kpis}</div><button class="btn" data-action="print-sheet">طباعة الورقة</button></div>
 <div class="sheet-print-head"><b>ورقة الجلسات</b><span>${esc(hijriLong(day))}</span></div>
 ${list.length?`<ol class="sheet-list">${list.map(sheetRow).join('')}</ol>`:'<div class="card empty"><b>لا توجد جلسات في هذا اليوم.</b></div>'}</div>`;
}

// ================= تقرير الأسبوع (للقاضي) =================
let weeklyData=null,weeklyEnd='',weeklyLoading=false;
function weekSaturday(iso){const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+((6-d.getUTCDay()+7)%7));return d.toISOString().slice(0,10);}
function shiftIso(iso,days){const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
async function loadWeekly(force=false){
 if(!weeklyEnd)weeklyEnd=weekSaturday(todayRiyadh());
 if(weeklyLoading||(!force&&weeklyData&&weeklyData.to===weeklyEnd))return;
 weeklyLoading=true;
 const {data,error}=await state.client.rpc('weekly_report',{p_end:weeklyEnd});
 weeklyLoading=false;weeklyData=error?{error:error.message,to:weeklyEnd}:data;
 if(state.screen==='cases'&&state.casesView==='weekly')render();
}
const sinceWord=n=>n===0?'اليوم':n===1?'منذ يوم':n===2?'منذ يومين':n<=10?`منذ ${n} أيام`:`منذ ${n} يومًا`;
const RULING_TITLE={'تأييد':'أُيِّد','نقض':'نُقض','جزئي':'نُقض جزئيًا','شكلي':'رُدّ شكلًا'};
function weeklyPage(){
 if(!weeklyData||weeklyData.to!==(weeklyEnd||weekSaturday(todayRiyadh()))){void loadWeekly();return '<div class="card empty"><span class="empty-icon load-spin">◌</span><b>جارٍ إعداد تقرير الأسبوع…</b></div>';}
 if(weeklyData.error)return `<div class="card empty"><b>تعذّر تحميل التقرير</b><p>${esc(weeklyData.error)}</p></div>`;
 const w=weeklyData,days=w.days||[];
 const sessions=days.reduce((s,d)=>s+d.n,0),firsts=days.reduce((s,d)=>s+d.first,0);
 const max=Math.max(1,...days.map(d=>d.n));
 const dayName=iso=>new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'));
 const bars=[0,1,2,3,4].map(i=>{const iso=shiftIso(w.from,i),d=days.find(x=>x.date===iso)||{n:0,first:0};return `<div class="week-bar"><i style="--h:${Math.round(d.n*100/max)}%"></i><b>${d.n}</b><small>${esc(dayName(iso))}</small></div>`;}).join('');
 const appeals=w.appeals||[],fol=w.followups||[];
 const notCurrent=weeklyEnd!==weekSaturday(todayRiyadh());
 const sync=w.last_sync?new Date(w.last_sync).toLocaleString('ar-SA-u-ca-islamic-umalqura-nu-latn',{day:'numeric',month:'long',hour:'numeric',minute:'2-digit'}):'';
 return `<div class="weekly">
 <div class="weekly-nav"><button class="icon-button" data-week-shift="-7" aria-label="الأسبوع السابق">›</button><b>${esc(hijriText(hijriFromIso(w.from)))} – ${esc(hijriText(hijriFromIso(w.to)))}</b><button class="icon-button" data-week-shift="7" aria-label="الأسبوع التالي" ${notCurrent?'':'disabled'}>‹</button></div>
 <div class="weekly-kpis"><div><b>${sessions}</b><span>جلسة انعقدت</span></div><div><b>${firsts}</b><span>جلسة أولى</span></div><div><b>${w.judgments}</b><span>حكمًا أُرشف</span></div><div><b>${appeals.length}</b><span>حكم استئناف ورد</span></div></div>
 <section class="insight-section"><h3>الجلسات خلال الأسبوع</h3><div class="week-bars">${bars}</div></section>
 <section class="insight-section"><h3>الأحكام <small>تُعدّ عند أرشفتها من «مساعد تقاضي» بعد اعتمادها${sync?` · آخر أرشفة ${esc(sync)}`:''}</small></h3>${w.judgments?`<p class="weekly-note">أُرشف هذا الأسبوع ${w.judgments===1?'حكم واحد':w.judgments===2?'حكمان':w.judgments+' حكمًا'}.</p>`:'<p class="hint">لم يُؤرشف حكم في هذا الأسبوع بعد. بعد اعتماد الأحكام يوم السبت شغّل «أرشفة الأحكام» في «مساعد تقاضي» والمنظم مفتوح، فتظهر هنا.</p>'}</section>
 ${appeals.length?`<section class="insight-section"><h3>أحكام الاستئناف الواردة</h3><ul class="weekly-list">${appeals.map(a=>`<li ${openCaseAttrs(a.case)}>${caseLink(a.case)}<span>${esc(a.category||'')}</span><span class="ruling-chip ${esc(a.ruling==='تأييد'?'ok':'bad')}">${esc(RULING_TITLE[a.ruling]||a.ruling||'—')}</span></li>`).join('')}</ul></section>`:''}
 ${fol.length?`<section class="insight-section"><h3>متابعات لم ترد <small>الأقدم أولًا</small></h3><ul class="weekly-list">${fol.map(f=>`<li ${openCaseAttrs(f.case)}>${caseLink(f.case)}<span>${esc(followupLabel(FOLLOWUP_KINDS,f.kind))}</span><span class="muted">${esc(sinceWord(Math.max(0,Math.round((Date.now()-Date.parse(f.since))/864e5))))}</span></li>`).join('')}</ul></section>`:''}
 </div>`;
}

// ================= الإعدادات =================
// آخر إصدار من «مساعد تقاضي» (يُحدَّث مع كل إصدار جديد للإضافة).
const EXTENSION_LATEST='1.30.0';
let systemStatus=null;
async function loadSystemStatus(){
 if(!isJudge()||DEMO||!state.client)return;
 const {data}=await state.client.from('system_status').select('key,value,updated_at');
 systemStatus=Object.fromEntries((data||[]).map(r=>[r.key,r.value]));
 if(state.settingsOpen)render();
}
const versionLess=(a,b)=>{const x=String(a||'0').split('.').map(Number),y=String(b||'0').split('.').map(Number);for(let i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)<(y[i]||0);}return false;};
async function downloadBackup(){
 const r=await window.taqadiBridge.backup();
 if(r.error){notify('تعذّر إنشاء النسخة الاحتياطية: '+r.error,'error');return;}
 const blob=new Blob([JSON.stringify(r.backup)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`نسخة المنظم ${todayRiyadh()}.json`;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 notify('نُزّلت النسخة الاحتياطية.','success');void loadSystemStatus();
}
function protectionSection(){
 if(systemStatus===null){void loadSystemStatus();return '';}
 const b=systemStatus.backup_last;
 const when=at=>at?new Date(at).toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Riyadh'}):'';
 const stale=!b?.at||Date.now()-new Date(b.at)>8*864e5;
 const devices=Object.entries(systemStatus).filter(([k])=>k.startsWith('ext:')).map(([,v])=>v);
 const label=d=>/mac/i.test(d)?'الماك':/win/i.test(d)?'الويندوز':d;
 const rows=devices.map(v=>{const old=versionLess(v.version,EXTENSION_LATEST);return `<div class="settings-row"><span>مساعد تقاضي · ${esc(label(v.device))}<small class="settings-note">${esc(v.version)} · آخر اتصال ${esc(when(v.at))}</small></span><b class="${old?'status-warn':'status-ok'}">${old?'يحتاج تحديث إلى '+EXTENSION_LATEST:'محدّث'}</b></div>`;}).join('');
 return `<section class="settings-group"><h3>الحماية والتحديثات</h3>
  <div class="settings-row"><span>آخر نسخة احتياطية<small class="settings-note">${b?.at?esc(when(b.at)):'لم تُحفظ بعد'} · تُحفظ أسبوعيًا في iCloud عبر «مساعد تقاضي»</small></span><b class="${stale?'status-warn':'status-ok'}">${stale?'متأخرة':'سليمة'}</b></div>
  <button class="settings-link" data-action="download-backup">تنزيل نسخة احتياطية الآن<span>‹</span></button>
  ${rows||'<div class="settings-row"><span>مساعد تقاضي<small class="settings-note">يظهر هنا إصدار كل جهاز بعد أول تشغيل للإضافة</small></span></div>'}
 </section>`;
}
const IDLE_HOURS_KEY='fourth-circuit-idle-hours';
// ===== العلامة المائية على شاشات الموظفين (يتحكم بها القاضي) =====
async function loadCircuitSettings(){
 if(DEMO||!state.client)return;
 const {data,error}=await state.client.from('circuit_settings').select('key,value');
 if(error)return;
 const next=Object.fromEntries((data||[]).map(r=>[r.key,r.value]));
 if(JSON.stringify(next)!==JSON.stringify(state.circuit||{})){state.circuit=next;render();}
}
async function saveCircuitSetting(key,value){
 state.circuit={...(state.circuit||{}),[key]:value};render();
 const {error}=await state.client.from('circuit_settings').upsert({key,value,updated_at:new Date().toISOString()});
 if(error)notify('تعذّر حفظ الإعداد: '+error.message,'error');
}
function watermarkLayer(){
 if(!state.profile)return '';
 const forJudge=isJudge()&&!state.viewAs;
 if(forJudge?state.circuit?.judge_watermark===false:state.circuit?.staff_watermark===false)return '';
 const name=shortName(state.viewAs?state.viewAs.display_name:state.profile.display_name)||'';
 const text=`${name} · ${hijriLong(todayRiyadh())}`;
 const dark=document.documentElement.dataset.theme==='dark';
 const fill=dark?'rgba(255,255,255,0.075)':'rgba(10,70,58,0.085)';
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="460" height="230"><text x="230" y="125" text-anchor="middle" transform="rotate(-24 230 115)" font-family="IBM Plex Sans Arabic,Tahoma,sans-serif" font-size="17" font-weight="600" fill="${fill}" direction="rtl">${text.replace(/[<&>"]/g,'')}</text></svg>`;
 return `<div class="watermark" aria-hidden="true" style="background-image:url('data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}')"></div>`;
}
let judgePrefs=null;
async function loadJudgePrefs(){
 if(!isJudge()||DEMO||!state.client)return;
 const {data}=await state.client.from('judge_prefs').select('morning_brief,weekly_report').eq('id',state.user.id).maybeSingle();
 judgePrefs=data||{morning_brief:true,weekly_report:true};
 if(state.settingsOpen)render();
}
async function saveJudgePref(key,value){
 judgePrefs={...(judgePrefs||{morning_brief:true,weekly_report:true}),[key]:value};render();
 const {error}=await state.client.from('judge_prefs').upsert({id:state.user.id,...judgePrefs,updated_at:new Date().toISOString()});
 if(error)notify('تعذّر حفظ الإعداد: '+error.message,'error');
}
function seg(name,value,options){return `<div class="settings-seg" role="radiogroup">${options.map(([v,l])=>`<button role="radio" aria-checked="${v===value}" data-setting="${name}" data-value="${v}">${l}</button>`).join('')}</div>`;}
// ===== مرفقاتي: مرفقات مؤقتة يرفعها القاضي لنفسه، تظهر له وحده وتُحذف تلقائيًا بعد 5 أيام =====
const ATT_BUCKET='judge-attachments',ATT_MAX=10*1024*1024;
const attachState={list:[],loaded:false,at:0,busy:0};
async function loadAttachments(force=false){
 if(!isJudge()||!state.client||DEMO)return;
 if(!force&&Date.now()-attachState.at<60000)return;
 attachState.at=Date.now();
 const {data,error}=await state.client.from('judge_attachments').select('id,case_number,name,path,size,mime,created_at,expires_at').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false});
 if(error)return;
 const sig=JSON.stringify(data),old=JSON.stringify(attachState.list);
 attachState.list=data||[];attachState.loaded=true;
 if(sig!==old&&!document.activeElement?.matches?.('input,textarea,select'))render();
}
const attachFor=cn=>attachState.list.filter(a=>a.case_number===String(cn||'').trim());
const attSize=n=>n>=1048576?(n/1048576).toFixed(1)+' ميجا':Math.max(1,Math.round(n/1024))+' كيلو';
function attLeft(a){const h=Math.max(0,(Date.parse(a.expires_at)-Date.now())/36e5);return h>=24?`يُحذف بعد ${Math.ceil(h/24)===1?'يوم':Math.ceil(h/24)===2?'يومين':Math.ceil(h/24)+' أيام'}`:`يُحذف بعد ${Math.max(1,Math.ceil(h))===1?'ساعة':Math.ceil(h)+' ساعات'}`;}
function attachBadge(c){if(!isJudge())return '';const n=attachFor(c.case_number).length;return n?`<span class="attach-badge" title="مرفقات مؤقتة">📎 ${n}</span>`:'';}
function attItem(a,withCase=false){return `<li class="att-item"><div class="att-info"><b>${esc(a.name)}</b><small>${withCase?`القضية ${esc(a.case_number)} · `:''}${attSize(a.size)} · ${attLeft(a)}</small></div><div class="att-actions"><button type="button" class="btn btn-small btn-soft" data-att-open="${esc(a.id)}">فتح</button><button type="button" class="btn btn-small btn-soft att-del" data-att-del="${esc(a.id)}" aria-label="حذف ${esc(a.name)}">حذف</button></div></li>`;}
function attachmentsPanel(c){
 if(!isJudge())return '';
 const list=attachFor(c.case_number);
 return `<div class="detail-field detail-wide att-panel"><div class="att-head"><small>المرفقات المؤقتة · تظهر لك وحدك وتُحذف بعد 5 أيام</small><label class="btn btn-small btn-soft att-add">＋ إضافة مرفق<input type="file" multiple accept="application/pdf,image/*" data-att-upload="${esc(c.case_number)}" hidden></label></div>${attachState.busy?'<p class="muted">جارٍ الرفع…</p>':''}${list.length?`<ul class="att-list">${list.map(a=>attItem(a)).join('')}</ul>`:'<p class="muted">لا توجد مرفقات لهذه القضية.</p>'}</div>`;
}
function attachmentsModal(){
 const groups=new Map();for(const a of attachState.list){if(!groups.has(a.case_number))groups.set(a.case_number,[]);groups.get(a.case_number).push(a);}
 const used=attachState.list.reduce((t,a)=>t+a.size,0);
 return `<div class="modal-backdrop" data-att-backdrop><div class="modal" role="dialog" aria-modal="true" aria-label="مرفقاتي"><div class="modal-head"><div><h2>مرفقاتي</h2><small>تظهر لك وحدك · تُحذف تلقائيًا بعد 5 أيام · المستخدم ${attSize(used||1)} من 300 ميجا</small></div><div class="toolbar"><button class="icon-button" data-action="close-attachments" aria-label="إغلاق">✕</button></div></div><div class="modal-body"><div class="detail-field detail-wide att-panel"><div class="att-head"><small>سمِّ كل ملف برقم قضيته (مثل 4870933922.pdf) وارفع عدة ملفات معًا، فيرتبط كل ملف بقضيته.</small><label class="btn btn-small btn-soft att-add">＋ رفع ملفات<input type="file" multiple accept="application/pdf,image/*" data-att-upload="" hidden></label></div>${attachState.busy?'<p class="muted">جارٍ الرفع…</p>':''}</div>${groups.size?[...groups].map(([cn,list])=>`<div class="detail-field detail-wide"><small>القضية ${caseNumberButton(cn)}</small><ul class="att-list">${list.map(a=>attItem(a)).join('')}</ul></div>`).join(''):'<p class="muted" style="margin-top:16px">لا توجد مرفقات حاليًا.</p>'}</div></div></div>`;
}
async function shrinkImage(file){
 if(!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)&&!/\.(heic|heif)$/i.test(file.name))return file;
 try{
  const bmp=await createImageBitmap(file),k=Math.min(1,1800/Math.max(bmp.width,bmp.height));
  const cv=document.createElement('canvas');cv.width=Math.round(bmp.width*k);cv.height=Math.round(bmp.height*k);
  cv.getContext('2d').drawImage(bmp,0,0,cv.width,cv.height);
  const blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',0.8));
  return blob&&blob.size<file.size?new File([blob],file.name.replace(/\.\w+$/,'')+'.jpg',{type:'image/jpeg'}):file;
 }catch{return file;}
}
async function uploadAttachments(files,caseNumber){
 if(!isJudge()||!files?.length)return;
 attachState.busy++;render();
 let ok=0;const fails=[];
 for(const original of files){
  const cn=caseNumber||(original.name.match(/\d{10}/)||[])[0];
  if(!cn){fails.push(`${original.name}: سمِّ الملف برقم القضية`);continue;}
  const file=await shrinkImage(original);
  const mime=file.type||(/\.pdf$/i.test(file.name)?'application/pdf':'');
  if(!/^(application\/pdf|image\/)/.test(mime)){fails.push(`${original.name}: الملف ليس PDF ولا صورة`);continue;}
  if(file.size>ATT_MAX){fails.push(`${original.name}: أكبر من 10 ميجا`);continue;}
  const ext=(file.name.match(/\.(\w+)$/)||[])[1]?.toLowerCase()||(mime==='application/pdf'?'pdf':'jpg');
  const path=`${cn}/${crypto.randomUUID()}.${ext}`;
  const row=await state.client.from('judge_attachments').insert({case_number:cn,name:file.name,path,size:file.size,mime}).select('id').single();
  if(row.error){fails.push(`${original.name}: ${row.error.message}`);continue;}
  const up=await state.client.storage.from(ATT_BUCKET).upload(path,file,{contentType:mime,upsert:false});
  if(up.error){await state.client.from('judge_attachments').delete().eq('id',row.data.id);fails.push(`${original.name}: ${up.error.message}`);continue;}
  ok++;
 }
 attachState.busy--;
 await loadAttachments(true);render();
 if(ok)notify(ok===1?'رُفع المرفق.':`رُفعت ${ok} مرفقات.`,'success');
 if(fails.length)notify('تعذّر رفع: '+fails.join(' · '),'error');
}
async function openAttachment(id){
 const a=attachState.list.find(x=>x.id===id);if(!a)return;
 const w=window.open('','_blank');
 const {data,error}=await state.client.storage.from(ATT_BUCKET).createSignedUrl(a.path,600);
 if(error){w?.close();notify('تعذّر فتح المرفق: '+error.message,'error');return;}
 if(w)w.location.href=data.signedUrl;else location.href=data.signedUrl;
}
async function deleteAttachment(id){
 const a=attachState.list.find(x=>x.id===id);if(!a||!confirm(`حذف «${a.name}»؟`))return;
 const rm=await state.client.storage.from(ATT_BUCKET).remove([a.path]);
 if(rm.error){notify('تعذّر الحذف: '+rm.error.message,'error');return;}
 await state.client.from('judge_attachments').delete().eq('id',id);
 attachState.list=attachState.list.filter(x=>x.id!==id);render();
}
document.addEventListener('click',e=>{
 const o=e.target.closest('[data-att-open]');if(o){e.preventDefault();e.stopPropagation();void openAttachment(o.dataset.attOpen);return;}
 const d=e.target.closest('[data-att-del]');if(d){e.preventDefault();e.stopPropagation();void deleteAttachment(d.dataset.attDel);return;}
 if(e.target.matches?.('[data-att-backdrop]')||e.target.closest('[data-action="close-attachments"]')){e.preventDefault();e.stopPropagation();state.attachOpen=false;render();return;}
 if(e.target.closest('[data-action="settings-attachments"]')){e.preventDefault();e.stopPropagation();state.settingsOpen=false;state.attachOpen=true;void loadAttachments(true);render();}
},true);
document.addEventListener('change',e=>{const inp=e.target.closest?.('[data-att-upload]');if(!inp)return;const files=[...inp.files];inp.value='';void uploadAttachments(files,inp.dataset.attUpload||null);},true);
function settingsModal(){
 const d=window.organizerDisplay?.read()||{theme:'auto',design:'glass',scale:'normal'};
 const idle=String(idleHours());
 const judge=isJudge();
 if(judge&&judgePrefs===null)void loadJudgePrefs();
 const p=judgePrefs||{morning_brief:true,weekly_report:true};
 const toggle=(key,label,hint)=>`<label class="settings-toggle"><span><b>${label}</b><small>${hint}</small></span><input type="checkbox" data-judge-pref="${key}" ${p[key]?'checked':''}/><i aria-hidden="true"></i></label>`;
 return `<div class="modal-backdrop" data-settings-backdrop><div class="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div class="modal-head"><h2 id="settings-title">الإعدادات</h2><button class="icon-button" data-action="close-settings" aria-label="إغلاق">✕</button></div><div class="modal-body">
 <section class="settings-group"><h3>العرض <small>لهذا الجهاز</small></h3>
  <div class="settings-row"><span>المظهر</span>${seg('theme',d.theme,[['auto','حسب الجهاز'],['light','فاتح'],['dark','ليلي']])}</div>
  <div class="settings-row"><span>التصميم</span>${seg('design',d.design,[['glass','زجاجي'],['classic','كلاسيكي']])}</div>
  <div class="settings-row"><span>حجم الخط</span>${seg('scale',d.scale,[['small','صغير'],['normal','عادي'],['large','كبير']])}</div>
 </section>
 <section class="settings-group settings-actions"><h3>الحساب</h3>
  ${judge?'<button class="settings-link" data-action="settings-view-as">عرض بعين الموظف<span>‹</span></button>':''}
  ${judge&&document.querySelector('[data-action="organizer-passkey-settings"]')?'<button class="settings-link" data-action="settings-passkey">مفتاح المرور<span>‹</span></button>':''}
  ${judge?'<button class="settings-link" data-action="settings-attachments">مرفقاتي<span>‹</span></button>':''}
  <button class="settings-link" data-action="settings-refresh">تحديث البيانات<span>‹</span></button>
  <button class="settings-link danger" data-action="settings-logout">${DEMO?'تبديل المستخدم':'تسجيل الخروج'}<span>‹</span></button>
 </section>
 ${judge?`<section class="settings-group"><h3>الإشعارات على الجوال</h3>
  ${toggle('morning_brief','ورقة جلسات اليوم','الساعة 7:30 صباحًا من الأحد إلى الخميس')}
  ${toggle('weekly_report','تقرير الأسبوع','مساء السبت الساعة 9:40')}
 </section>
 <section class="settings-group"><h3>الحكم المشابه <small>يظهر لك وحدك تحت كل جلسة</small></h3>
  <div class="settings-row"><span>${similarIdx?.length?`الفهرس: ${similarIdx.length} حكمًا${similarAt?' · '+stamp(similarAt):''}`:'لم يُرفع الفهرس بعد'}</span><label class="btn btn-small">اختيار «بيانات الباحث.json»<input type="file" accept=".json,application/json" data-similar-file hidden></label></div>
 </section>
 <section class="settings-group"><h3>العلامة المائية <small>الاسم وتاريخ اليوم بخط باهت على الشاشة وما يُطبع</small></h3>
  <label class="settings-toggle"><span><b>على شاشتي</b><small>تظهر باسمك على أجهزتك</small></span><input type="checkbox" data-circuit-setting="judge_watermark" ${state.circuit?.judge_watermark===false?'':'checked'}/><i aria-hidden="true"></i></label>
  <label class="settings-toggle"><span><b>على شاشات الموظفين</b><small>باسم كل موظف، ولا يملكون إزالتها</small></span><input type="checkbox" data-circuit-setting="staff_watermark" ${state.circuit?.staff_watermark===false?'':'checked'}/><i aria-hidden="true"></i></label>
 </section>
 ${protectionSection()}
 <section class="settings-group"><h3>الأمان</h3>
  <div class="settings-row"><span>الخروج التلقائي بعد عدم الاستخدام</span>${seg('idle',idle,[['1','ساعة'],['2','ساعتان'],['4','4 ساعات']])}</div>
  <div class="settings-row"><span>رمز «عرض بعين الموظف»</span><button class="btn btn-small" data-action="reset-view-pin" ${localStorage.getItem(viewAsPinKey())?'':'disabled'}>${localStorage.getItem(viewAsPinKey())?'تغيير الرمز':'لم يُعيَّن بعد'}</button></div>
 </section>`:''}
 </div></div></div>`;
}
function applySetting(name,value){
 if(name==='idle'){try{localStorage.setItem(IDLE_HOURS_KEY,value);}catch{}touchActivity();}
 else window.organizerDisplay?.set({[name]:value});
 render();
}

// اليوم الجاري: الجلسات المنتهية تُطوى فوق القائمة في «الجلسات السابقة لهذا اليوم»، وتظهر بالضغط عليه.
let pastSessionsOpen=false,pastSessionsKey='';
const riyadhMinutes=(now=new Date())=>((now.getUTCHours()+3)%24)*60+now.getUTCMinutes();
const minutesOf=t=>{const [h,m]=String(t||'').split(':').map(Number);return Number.isFinite(h)?h*60+(m||0):null;};
function sessionEnded(c,now=riyadhMinutes()){
 const start=minutesOf(c.session_time);if(start===null)return false;
 const end=minutesOf(c.session_end_time)??start+30;
 return end<=now;
}
// ترتيب الجلسة في اليوم بالمؤنث: الأولى … العاشرة، الحادية عشرة … العشرون.
function dayOrdinal(n){const u=['','الأولى','الثانية','الثالثة','الرابعة','الخامسة','السادسة','السابعة','الثامنة','التاسعة','العاشرة'];if(n<=10)return u[n]||String(n);if(n===11)return 'الحادية عشرة';if(n<20)return u[n-10]+' عشرة';if(n===20)return 'العشرون';const t=n%10?(n%10===1?'الحادية':u[n%10])+' و':'';const tens={2:'العشرون',3:'الثلاثون',4:'الأربعون'}[Math.floor(n/10)];return tens?t+tens:String(n);}
function casesWord(n){return n===1?'قضية واحدة':n===2?'قضيتان':n>=3&&n<=10?`${n} قضايا`:`${n} قضية`;}
function durationWord(m){m=Math.max(0,Math.round(m));const h=Math.floor(m/60),r=m%60;const hs=h===1?'ساعة':h===2?'ساعتين':h?`${h} ساعات`:'';const ms=r===1?'دقيقة':r===2?'دقيقتين':r?`${r} دقيقة`:'';return [hs,ms].filter(Boolean).join(' و')||'أقل من دقيقة';}
// عدّاد تنازلي لجلسات اليوم: المتبقي، الجلسة الحالية، ووقت انتهاء آخر جلسة.
// أذان الظهر لأبي عريش والرياض: الزوال الفلكي لليوم (معادلة الزمن) + دقيقة احتياط، مقرّبًا للدقيقة التالية كتقويم أم القرى.
const DHUHR_CITIES=[['أبو عريش',42.8326],['الرياض',46.6753]];
function dhuhrMinute(lon,date){
 const [y,m,d]=date.split('-').map(Number),jd=Date.UTC(y,m-1,d,12)/864e5+2440587.5,t=(jd-2451545)/36525,r=Math.PI/180;
 const L0=(280.46646+t*(36000.76983+t*0.0003032))%360,M=357.52911+t*(35999.05029-0.0001537*t),e=0.016708634-t*(0.000042037+0.0000001267*t);
 const eps=23+(26+(21.448-t*(46.815+t*(0.00059-t*0.001813)))/60)/60,yv=Math.tan(eps*r/2)**2;
 const eot=4*(yv*Math.sin(2*L0*r)-2*e*Math.sin(M*r)+4*e*yv*Math.sin(M*r)*Math.cos(2*L0*r)-0.5*yv*yv*Math.sin(4*L0*r)-1.25*e*e*Math.sin(2*M*r))/r;
 return Math.ceil(720-4*lon-eot+180+1);
}
function dhuhrText(now=riyadhMinutes()){
 const date=todayRiyadh(),hhmm=m=>tm(String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'));
 const parts=DHUHR_CITIES.map(([city,lon])=>{const at=dhuhrMinute(lon,date);return at>now?`${city} ${hhmm(at)} · بعد ${durationWord(at-now)}`:'';}).filter(Boolean);
 return parts.length?`أذان الظهر: ${parts.join(' — ')}`:'';
}
function sessionsCountdown(list,next,now){
 const total=list.length,remaining=next.length,done=total-remaining;
 const ends=list.map(c=>{const st=minutesOf(c.session_time);return st===null?null:(minutesOf(c.session_end_time)??st+30);}).filter(v=>v!==null);
 const lastEnd=ends.length?Math.max(...ends):null;
 const starts=list.map(c=>minutesOf(c.session_time)).filter(v=>v!==null),firstStart=starts.length?Math.min(...starts):null;
 const ordered=[...list].sort((a,b)=>(minutesOf(a.session_time)??0)-(minutesOf(b.session_time)??0));
 const orderOf=c=>ordered.indexOf(c)+1;
 const current=next.find(c=>{const st=minutesOf(c.session_time);return st!==null&&st<=now;});
 const upcoming=next.find(c=>{const st=minutesOf(c.session_time);return st!==null&&st>now;});
 const pct=total?Math.round(done*100/total):0;
 const notStarted=!done&&firstStart!==null&&now<firstStart;
 const big=notStarted?`عدد جلساتك اليوم <b>${sessionsWord(total)}</b>`:remaining?`باقي <b>${sessionsWord(remaining)}</b> من ${total}`:'<b>انتهت جلسات اليوم</b>';
 const lines=[];
 const hhmm=m=>tm(String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'));
 if(firstStart!==null&&lastEnd!==null)lines.push(`مدة جلسات اليوم ${durationWord(lastEnd-firstStart)} (${esc(hhmm(firstStart))} – ${esc(hhmm(lastEnd))})`);
 if(current)lines.push(staffLocked(current)?`الآن: الجلسة ${dayOrdinal(orderOf(current))} (${esc(tm(current.session_time))})`:`الآن: الجلسة ${dayOrdinal(orderOf(current))} · القضية ${esc(latinDigits(current.case_number))} (${esc(tm(current.session_time))})`);
 if(upcoming)lines.push(`الجلسة ${dayOrdinal(orderOf(upcoming))} ${esc(tm(upcoming.session_time))} · بعد ${durationWord(minutesOf(upcoming.session_time)-now)}`);
 if(remaining&&lastEnd!==null&&lastEnd>now)lines.push(`تنتهي آخر جلسة ${esc(tm(String(Math.floor(lastEnd/60)).padStart(2,'0')+':'+String(lastEnd%60).padStart(2,'0')))} · بعد ${durationWord(lastEnd-now)}`);
 return `<div class="sessions-countdown"><div class="countdown-top"><span class="countdown-big">${big}</span>${notStarted?'':`<span class="countdown-pct">${done} انتهت</span>`}</div><div class="countdown-bar"><i style="width:${pct}%"></i></div>${lines.length?`<div class="countdown-lines">${lines.map(l=>`<span>${l}</span>`).join('')}</div>`:''}${isJudge()?`<div class="countdown-lines countdown-verdicts" data-verdict-tally>${verdictTally()}</div>`:''}<div class="countdown-lines countdown-dhuhr"><svg class="dhuhr-icon" viewBox="0 0 16 20" width="16" height="20" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M9.1.5a1.75 1.75 0 1 0 0 3.3 1.4 1.4 0 1 1 0-3.3z"/><rect x="7.6" y="3.9" width=".8" height="1.7" rx=".4"/><path d="M5.5 8.7C5.5 6.9 8 6.2 8 5.4c0 .8 2.5 1.5 2.5 3.3z"/><rect x="4.7" y="8.7" width="6.6" height="1.1" rx=".4"/><path d="M5.9 9.8h4.2v2.9H5.9zM7.4 11.9v-.8a.6.6 0 0 1 1.2 0v.8z"/><rect x="5.1" y="12.7" width="5.8" height=".9" rx=".3"/><path d="M5.5 13.6h5v5h-5zM7.25 18.6v-1.5a.75.75 0 0 1 1.5 0v1.5z"/><rect x="4.3" y="18.6" width="7.4" height="1.3" rx=".35"/></svg><span data-dhuhr-line>${esc(dhuhrText(now))}</span></div></div>`;
}
// يوم سابق: ملخص بعدد قضايا ذلك اليوم ووقتها وأنواعها، ثم تفاصيل القضايا تحته.
function pastDaySummary(list){
 const date=state.historyDate,times=list.map(c=>minutesOf(c.session_time)).filter(v=>v!==null);
 const ends=list.map(c=>{const st=minutesOf(c.session_time);return st===null?null:(minutesOf(c.session_end_time)??st+30);}).filter(v=>v!==null);
 const hhmm=m=>tm(String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'));
 const kinds=Object.entries(list.reduce((a,c)=>{const k=String(c.case_type||'غير مصنفة').split(' - ')[0].trim();a[k]=(a[k]||0)+1;return a;},{})).sort((a,b)=>b[1]-a[1]).slice(0,4);
 const first=list.filter(c=>c.stage==='first').length;
 return `<div class="day-summary"><div class="day-summary-main"><span class="day-summary-date">${esc(hijriLong(date))}</span><span class="day-summary-count"><b>${casesWord(list.length)}</b> في جلسات ذلك اليوم</span>${times.length?`<span class="day-summary-sub">من ${esc(hhmm(Math.min(...times)))} إلى ${esc(hhmm(Math.max(...ends)))}${first?` · ${first===1?'جلسة أولى واحدة':first+' جلسات أولى'}`:''}</span>`:''}${kinds.length?`<span class="day-summary-kinds">${kinds.map(([k,n])=>`<span>${esc(k)} <b>${n}</b></span>`).join('')}</span>`:''}</div><button class="btn btn-soft" data-action="back-today">العودة إلى جلسات اليوم</button></div>`;
}
// ===== فرز قضايا اليوم (للقاضي): يجمع جلسات اليوم في مجموعات حسب نوع القضية أو عدد الجلسات أو الطول أو سبب الرفع =====
const SORT_KEY='fourth-circuit-day-sort';
const SORT_MODES=[['time','الترتيب الزمني'],['type','نوع القضية'],['count','عدد الجلسات'],['long','المطوّلة'],['reason','سبب الرفع'],['staff','الموظف']];
let longCaseSet=null;
function loadLongCases(){
 if(longCaseSet!==null||!state.client||!isJudge())return;
 longCaseSet=new Set();
 state.client.from('judge_long_cases').select('case_number').is('ended_at',null).then(({data})=>{longCaseSet=new Set((data||[]).map(r=>latinDigits(String(r.case_number))));render();});
}
function daySortMode(){try{const m=localStorage.getItem(SORT_KEY);return SORT_MODES.some(([k])=>k===m)?m:'time';}catch{return 'time';}}
const REASON_GROUPS=[
 ['للدراسة',/دراس/],['لورود إفادة جهة',/إفاد|افاد|خطاب|مخاطب/],['لأعمال الخبرة',/خبر|خبير/],
 ['لسماع الشهود أو اليمين',/شهود|شاهد|يمين|مترجم/],['لاستكمال المرافعة',/مرافع|تحرير|استكمال نظر/],
 ['لتقديم الرد أو البينات',/رد|إجاب|اجاب|بين|مستند|إحضار|احضار|إمهال|امهال/]];
function sortGroupOf(c,mode){
 if(mode==='type')return String(c.case_type||'غير مصنفة').split(' - ')[0].trim()||'غير مصنفة';
 if(mode==='count'){const n=Number(c.session_number)||(c.stage==='first'?1:0);return n<=1?'الجلسة الأولى':n===2?'الجلسة الثانية':n<=4?'الجلسة الثالثة والرابعة':'خمس جلسات فأكثر';}
 if(mode==='long')return longCaseSet?.has(latinDigits(String(c.case_number)))?'قضايا مطوّلة':'غير مطوّلة';
 if(mode==='reason'){
  if(c.stage==='first')return 'جلسات أولى';
  const pm=String(c.previous_minutes||''),cut=pm.lastIndexOf('رفع');
  const o=priorOutcome(c)?.outcome||(cut>=0&&!pm.startsWith('بانتظار محضر')?pm.slice(cut,cut+160):'');
  const hit=REASON_GROUPS.find(([,re])=>re.test(o));
  return hit?'رُفعت '+hit[0]:o?'أسباب أخرى':'لم يُحدد سبب الرفع';
 }
 if(mode==='staff'){const a=assigneeLabel(c);return /^(لم يُحدد|جارٍ|تعذّر)/.test(a)?(a.startsWith('لم')?'لم يُحدد المكلف':'جارٍ التحقق من التكليف'):shortName(latinDigits(a));}
 if(mode==='time'){const m=minutesOf(c.session_time);if(m===null)return 'بلا وقت';const h=Math.floor(m/60);return `الساعة ${h>12?h-12:h||12} ${h>=12?'م':'ص'}`;}
 return '';
}
// اختيار فئة من شرائح الفرز: يعرض قضايا تلك الفئة وحدها، والضغط عليها مرة ثانية أو على «الكل» يرجع الجميع.
let daySortPick=null,staffSortSig='';
function currentPick(mode){const d=state.historyDate||state.filterDate;return daySortPick&&daySortPick.mode===mode&&daySortPick.date===d?daySortPick.key:null;}
function groupsOf(list,mode){
 const groups=new Map();
 for(const c of list){const g=sortGroupOf(c,mode);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(c);}
 const order=SORT_ORDER[mode];
 const firstMin=k=>Math.min(...groups.get(k).map(c=>minutesOf(c.session_time)??9999));
 const keys=[...groups.keys()].sort((a,b)=>mode==='time'?firstMin(a)-firstMin(b):order?order.indexOf(a)-order.indexOf(b):groups.get(b).length-groups.get(a).length||a.localeCompare(b,'ar'));
 return {groups,keys};
}
function sortChips(keys,groups,total,pick){
 const chip=(k,label,n)=>`<button type="button" data-sort-pick="${esc(k)}" aria-pressed="${pick===k||(!pick&&!k)}">${esc(label)} <b>${n}</b></button>`;
 return `<div class="sort-chips">${chip('','الكل',total)}${keys.map(k=>chip(k,k,groups.get(k).length)).join('')}</div>`;
}
const SORT_ORDER={count:['الجلسة الأولى','الجلسة الثانية','الجلسة الثالثة والرابعة','خمس جلسات فأكثر'],long:['قضايا مطوّلة','غير مطوّلة']};
function daySortBar(mode){
 return `<div class="day-sort" role="radiogroup" aria-label="فرز قضايا اليوم"><span>فرز القضايا</span>${SORT_MODES.map(([k,l])=>`<button role="radio" aria-checked="${k===mode}" data-day-sort="${k}">${l}</button>`).join('')}</div>`;
}
function groupedCases(list,mode){
 if(mode==='long')loadLongCases();
 const {groups,keys:all}=groupsOf(list,mode);
 let pick=currentPick(mode);if(pick&&!groups.has(pick))pick=null;
 const keys=pick?[pick]:all;
 return sortChips(all,groups,list.length,pick)+
  keys.map(k=>`<section class="sort-group"><h4>${esc(k)} <span>${casesWord(groups.get(k).length)}</span></h4>${groups.get(k).map(c=>caseRow(c)).join('')}</section>`).join('');
}
function dayCasesList(list,empty){
 if(!list.length)return empty;
 if(isJudge()&&!state.viewAs){
  const mode=daySortMode();
  if(mode!=='time')return daySortBar(mode)+(state.historyDate?pastDaySummary(list):'')+groupedCases(list,mode);
  const {groups,keys}=groupsOf(list,mode);
  const pick=currentPick(mode);
  if(keys.length<2)return daySortBar(mode)+dayCasesListPlain(list);
  if(pick&&groups.has(pick))return daySortBar(mode)+sortChips(keys,groups,list.length,pick)+groups.get(pick).map(c=>caseRow(c)).join('');
  return daySortBar(mode)+sortChips(keys,groups,list.length,null)+dayCasesListPlain(list);
 }
 return dayCasesListPlain(list);
}
function dayCasesListPlain(list){
 if(state.historyDate)return pastDaySummary(list)+list.map(c=>caseRow(c)).join('');
 if(state.filterDate!==todayRiyadh())return list.map(c=>caseRow(c)).join('');
 const now=riyadhMinutes(),past=list.filter(c=>sessionEnded(c,now)),next=list.filter(c=>!sessionEnded(c,now));
 pastSessionsKey=past.map(c=>c.id).join(',');
 const counter=sessionsCountdown(list,next,now);void loadDayOutcomes();
 if(!past.length)return counter+next.map(c=>caseRow(c)).join('');
 return `${counter}<details class="past-sessions" data-past-sessions ${pastSessionsOpen?'open':''}><summary>الجلسات السابقة لهذا اليوم <span>${past.length}</span></summary>${past.map(c=>caseRow(c)).join('')}</details>
 ${next.map(c=>caseRow(c)).join('')||'<p class="hint">انتهت جلسات اليوم.</p>'}`;
}
// اعتماد اليوم = تأكيد موظف (يحيى/الشريف) مطابقة جلسات ذلك اليوم مع تقاضي، وما زالت القائمة لم تتغير بعده.
// «يحيى بكري»، «عبدالرحمن الشريف»
function shortName(n){const w=String(n||'').trim().split(/\s+/).filter(Boolean);if(!w.length)return '';let first=w[0],i=1;if(/^(عبد|أبو|ابو)$/.test(first)&&w[1]){first+=w[1];i=2;}return w.length>i?`${first} ${w[w.length-1]}`:first;}
function dayApproval(date){
 if((!reviewState.loaded||Date.now()-(reviewState.at||0)>120000)&&!reviewState.loading&&!DEMO&&state.client){reviewState.loading=true;void loadReview().finally(()=>{reviewState.loading=false;render();});}
 const sn=reviewState.snapshots[date],rc=reviewState.recon[date];
 return rc&&sn&&rc.snapshot_fetched_at===sn.fetched_at?rc:null;
}
function approvalBadge(date){
 const rc=dayApproval(date);
 if(!rc)return '<span class="badge ready" title="لم يعتمد الموظف مطابقة جلسات هذا اليوم بعد">بانتظار الاعتماد</span>';
 const who=shortName(rc.confirmed_by_name||'');
 return `<span class="badge approved" title="اعتمدها ${esc(who)} · ${esc(stamp(rc.confirmed_at))}">✓ معتمدة</span>`;
}
function approverLine(date){const rc=dayApproval(date);return rc?`<span class="byline">تم اعتمادها من قبل: ${esc(shortName(rc.confirmed_by_name||'')||'الموظف')}</span>`:'';}
// ترتيب الجلسة في يومها حسب وقت تقاضي: «1 من 5».
function sessionOrdinal(c){if(!c.session_date)return '';const day=state.cases.filter(x=>x.session_date===c.session_date&&!x.deleted_at).sort((a,b)=>String(a.session_time||'99').localeCompare(String(b.session_time||'99'))||String(a.case_number).localeCompare(String(b.case_number)));const i=day.findIndex(x=>x.id===c.id);return i<0?'':`<span class="session-ordinal">${i+1} من ${day.length}</span>`;}
// بعد اعتماد جلسات اليوم يرى الموظف ترتيب الجلسة ووقتها فقط، وتُحجب عنه بقية بياناتها.
function staffLocked(c){return !!c&&!isJudge()&&!!dayApproval(c.session_date);}
function lockedRow(c){return `<article class="case-row locked-row" aria-label="جلسة معتمدة"><div class="case-time-slot">${sessionOrdinal(c)}<div class="time-pill">${esc(tm(c.session_time))}</div>${c.session_end_time?`<span class="time-end">تنتهي ${esc(tm(c.session_end_time))}</span>`:''}</div><div class="case-content"><div class="case-title">جلسة ${approvalBadge(c.session_date)}</div></div></article>`;}
// الموظف لا يرى من الجلسة قبل اعتمادها إلا رقم القضية ووقتها للمطابقة، وبعد الاعتماد ترتيبها ووقتها فقط.
function numberRow(c){return `<article class="case-row locked-row" aria-label="جلسة القضية ${esc(c.case_number||'')}"><div class="case-time-slot">${sessionOrdinal(c)}<div class="time-pill">${esc(tm(c.session_time))}</div>${c.session_end_time?`<span class="time-end">تنتهي ${esc(tm(c.session_end_time))}</span>`:''}</div><div class="case-content"><div class="case-title">القضية <bdi>${esc(latinDigits(c.case_number||''))}</bdi> ${approvalBadge(c.session_date)}</div></div></article>`;}
// حصيلة القاضي لليوم (له وحده): حُكم / رُفعت / شُطبت لكل جلسة، وتنتهي ببدء جدول اليوم التالي.
const VERDICTS=[['judged','حُكم','حكمت'],['adjourned','رُفعت','رفعت'],['struck','شُطبت','شطبت']];
const dayOutcomes={date:null,map:new Map(),loading:false};
async function loadDayOutcomes(day=todayRiyadh()){
 if(!isJudge()||!state.client||DEMO||dayOutcomes.loading)return;
 if(dayOutcomes.date===day)return;
 dayOutcomes.loading=true;
 const {data,error}=await state.client.from('judge_day_outcomes').select('case_id,outcome').eq('session_date',day);
 dayOutcomes.loading=false;
 if(error)return;
 dayOutcomes.date=day;dayOutcomes.map=new Map((data||[]).map(r=>[r.case_id,r.outcome]));
 paintVerdicts();
}
function verdictTally(){
 if(dayOutcomes.date!==todayRiyadh())return '';
 const n=k=>[...dayOutcomes.map.values()].filter(v=>v===k).length;
 const parts=VERDICTS.map(([k,,label])=>n(k)?`${label} <b>${n(k)}</b>`:'').filter(Boolean);
 return parts.length?`حصيلة اليوم: ${parts.join(' · ')}`:'';
}
function verdictChips(c){
 if(!isJudge()||c.session_date!==todayRiyadh())return '';
 const cur=dayOutcomes.date===c.session_date?dayOutcomes.map.get(c.id):null;
 return `<div class="verdict-chips" role="group" aria-label="نتيجة الجلسة">${VERDICTS.map(([k,label])=>`<button type="button" class="verdict-chip${cur===k?' on':''}" data-verdict="${k}" data-verdict-case="${esc(c.id)}" aria-pressed="${cur===k}">${label}</button>`).join('')}</div>`;
}
function paintVerdicts(){
 for(const b of document.querySelectorAll('[data-verdict-case]')){const on=dayOutcomes.map.get(b.dataset.verdictCase)===b.dataset.verdict;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));}
 for(const node of document.querySelectorAll('[data-verdict-tally]'))node.innerHTML=verdictTally();
}
async function setVerdict(caseId,outcome){
 const day=todayRiyadh();
 if(dayOutcomes.date!==day){dayOutcomes.date=day;dayOutcomes.map=new Map();}
 const prev=dayOutcomes.map.get(caseId),next=prev===outcome?null:outcome;
 if(next)dayOutcomes.map.set(caseId,next);else dayOutcomes.map.delete(caseId);
 paintVerdicts();
 const q=next?state.client.from('judge_day_outcomes').upsert({session_date:day,case_id:caseId,outcome:next,updated_at:new Date().toISOString()}):state.client.from('judge_day_outcomes').delete().eq('session_date',day).eq('case_id',caseId);
 const {error}=await q;
 if(error){if(prev)dayOutcomes.map.set(caseId,prev);else dayOutcomes.map.delete(caseId);paintVerdicts();notify('تعذر حفظ النتيجة: '+error.message,'error');}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-verdict]');if(!b)return;e.preventDefault();e.stopPropagation();void setVerdict(b.dataset.verdictCase,b.dataset.verdict);},true);
function caseRow(c){if(staffLocked(c))return lockedRow(c);if(!isJudge())return numberRow(c);const item=priorOutcome(c);return `<article class="case-row" data-case-session-time="${esc(c.session_time)}" data-detail="${esc(c.id)}" role="button" tabindex="0" aria-label="فتح القضية ${esc(c.case_number||'')}"><div class="case-time-slot">${sessionOrdinal(c)}<div class="time-pill">${esc(tm(c.session_time))}</div>${c.session_end_time?`<span class="time-end">تنتهي ${esc(tm(c.session_end_time))}</span>`:''}<span class="current-session-label" hidden>موعدها الآن</span></div><div class="case-content"><div class="case-title">${esc(c.case_type||'قضية دون تصنيف')} ${approvalBadge(c.session_date)}</div><div class="case-sub"><span>رقم ${caseNumberButton(c.case_number)}</span><span>${esc(short(c.plaintiffs,34))} × ${esc(short(c.defendants,34))}</span>${sessionNumberBadge(c)}${followupBadge(c)}${memoryBadge(c)}${attachBadge(c)}${approverLine(c.session_date)}</div><div class="case-assignee"><span aria-hidden="true">👤</span> <span data-case-assignee="${esc(c.id)}">${esc(assigneeLabel(c))}</span></div><div class="case-substitute" data-case-substitute="${esc(c.id)}">${esc(substituteLabel(c))}</div>${item?.outcome?`<div class="case-assignee">${outcomeLabel(item)}: ${esc(item.outcome)}</div>`:''}${prepOutcomeLine(c)}${verdictChips(c)}${judgeSessionLine(c)}</div><div class="case-row-actions"><button class="btn btn-small btn-soft" data-edit="${esc(c.id)}">✎ تعديل</button></div></article>`;}
function emptyState(){return `<div class="card empty"><span class="empty-icon">▤</span><b>لا توجد جلسات هذا اليوم</b></div>`;}
function sessionsPage(){
 const report=state.screen==='poster';
 if(!isJudge())return casesPage();
 return `<div class="seg sessions-nav" role="group" aria-label="خيارات الجلسات">
  <button type="button" data-nav="cases" class="${report?'':'active'}" aria-pressed="${!report}">جدول الجلسات</button>
  <button type="button" data-nav="poster" class="${report?'active':''}" aria-pressed="${report}">تصميم التقرير</button>
 </div>${report?posterPage():casesPage()}`;
}
function casesPage(){const judgeView={insight:insightPage,sheet:sheetPage,weekly:weeklyPage}[isJudge()&&state.casesView];if(judgeView)return `<div class="eyebrow">السجل المشترك للقضايا</div><h1 class="heading">جدول القضايا والجلسات</h1>${casesViewTabs()}${judgeView()}`;return `<div class="eyebrow">السجل المشترك للقضايا</div><h1 class="heading">جدول القضايا والجلسات</h1><p class="subheading">إضافة وتعديل وحفظ بيانات الجلسات مع الاحتفاظ بسجل التعديلات.</p>${casesViewTabs()}<div class="filters">${workdaySelect(state.filterDate,'data-filter-date','تصفية القضايا حسب يوم العمل')}<input type="search" class="search" data-search placeholder="ابحث برقم القضية أو بأحد أطرافها..." value="${esc(state.search)}"/><div class="case-entry-actions"><button class="btn btn-primary" data-action="new-case">＋ إضافة قضية</button></div></div>${memorySearchBox()}${previousSessionsPicker()}${dayTabs()}${isJudge()?(void loadLeavePlan(),onLeave(state.filterDate)?'<div class="leave-banner">🏝 هذا اليوم ضمن إجازتك</div>':''):''}<div class="cases-list">${dayCasesList(filteredCases(),emptyState())}</div>`;}
function posterPage(){
 const cases=listForDate().filter(x=>!state.posterApprovedOnly||x.status==='approved');
 // تقرير الجلسات بتفاصيل القضايا للقاضي وحده.
 if(!isJudge())return `<div class="card empty"><span class="empty-icon">▤</span><b>تصميم التقرير متاح للقاضي فقط</b></div>`;
 return `<div class="eyebrow">تقرير جاهز للمشاركة</div><h1 class="heading">تصميم تقرير الجلسات</h1><p class="subheading">اختر أحد أيام العمل القادمة، وصدّر تقرير ذلك اليوم كصورة.</p><div class="poster-controls">${workdaySelect(state.filterDate,'data-filter-date','اختيار يوم التقرير')}<label class="pill"><input type="checkbox" data-approved-only ${state.posterApprovedOnly?'checked':''} /> المعتمدة فقط</label>${isJudge()?`<button class="btn btn-accent" data-action="approve-report" ${!cases.length||listForDate().some(c=>c.status!=='approved')?'disabled':''}>✓ ${isReportApproved()?'التقرير معتمد':'اعتماد التقرير'}</button>`:''}<button class="btn btn-primary" data-action="export-png" ${!cases.length?'disabled':''}>↓ حفظ التصميم كصورة PNG</button><button class="btn" data-action="share-png" ${!cases.length?'disabled':''}>↗ مشاركة الصورة</button></div><div class="report-status">${isReportApproved()?'✓ التقرير معتمد':'◇ التقرير بانتظار الاعتماد'} · ${esc(state.profile?.display_name||'')}</div><div class="poster-page"><div class="poster-head"><div><h2>تنظيم أعمال الدائرة الرابعة</h2><p>تقرير القضايا حسب يوم العمل</p></div><div style="font-size:31px;color:var(--brown)">▦</div></div><div class="poster-banner"><span>${hijriLong(state.filterDate)}</span><span>${casesWord(cases.length)}</span></div>${cases.length?cases.map((c,i)=>{const m=minutesExtract(c);return `<div class="poster-row"><div class="status-line"><h3>${i+1}. ${esc(c.case_type||'قضية')} — ${esc(tm(c.session_time))}</h3><span class="badge ${esc(c.status)}">${statusTitle(c.status)}</span></div><p class="poster-info">رقم القضية ${caseNumberButton(c.case_number)} | ${caseStageTitle(c)} | ${esc(short(c.plaintiffs,45))} × ${esc(short(c.defendants,45))} | أدخلها: ${esc(profileName(c.created_by))}</p><div class="poster-line"><strong>موضوع الدعوى:</strong> ${esc(pii(c.claim_summary)||'غير مدخل')}</div><div class="poster-line"><strong>مقتطف من الضبط السابق:</strong> ${esc(m.overview)}</div>${m.evidence?`<div class="poster-line"><strong>العبارة المتعلقة برفع الجلسة:</strong> ${esc(m.evidence)}</div>`:''}</div>`;}).join(''):'<p class="hint">لا توجد قضايا للعرض في اليوم المختار.</p>'}<div class="poster-footer">المقتطف مستخرج آليًا للمراجعة من النص الأصلي، ولا يغني عنه.</div></div><p class="footer-note">تحتوي الصورة على بيانات القضايا؛ لا تُشارك إلا بالطرق المصرح بها.</p>`;
}
const CASE_FIELDS = [
 ['session_date','تاريخ الجلسة القادمة'],
 ['case_number','رقم القضية'],
 ['session_time','وقت الجلسة'],
 ['plaintiffs','المدعي / المدعون'],
 ['defendants','المدعى عليه / عليهم'],
 ['case_type','نوع الدعوى'],
 ['stage','مرحلة القضية'],
 ['session_number','رقم الجلسة'],
 ['claim_summary','موضوع الدعوى'],
 ['previous_date','تاريخ الجلسة السابقة'],
 ['previous_minutes','ضبط الجلسة السابقة الأصلي'],
];
const CASE_LABELS=Object.fromEntries(CASE_FIELDS);
const CASE_STAR='<span class="case-required" aria-hidden="true"> *</span>';
const caseDrafts=new Map();
let bulkEntry=null;
let caseSaving=false;

function draftKey(editor){
 return 'fourth-circuit-case-entry-v1:'+actorId()+':'+editor;
}
function canStoreCaseDrafts(){
 return DEMO||CONFIG.caseDraftStorageApproved===true;
}
function getCaseDraft(editor){
 const key=draftKey(editor);
 return caseDrafts.get(key)||(canStoreCaseDrafts()?safeStored(key):null);
}
function storeCaseDraft(editor,value){
 const key=draftKey(editor);
 if(value===null)caseDrafts.delete(key);
 else caseDrafts.set(key,value);
 if(!canStoreCaseDrafts())return;
 try{
  if(value===null)localStorage.removeItem(key);
  else localStorage.setItem(key,JSON.stringify(value));
 }catch{
  if(!storeCaseDraft.warned){notify('تعذّر حفظ المسودة في المتصفح؛ ستبقى في الصفحة الحالية.','error');storeCaseDraft.warned=true;}
 }
}
function resetCaseEntry(){
 bulkEntry=null;
 state.editorId=null;
 state.form=null;
}
function rememberCaseEntry(){
 if(bulkEntry)storeCaseDraft('bulk',bulkEntry);
 else if(state.form)storeCaseDraft('single:'+state.editorId,state.form);
}
function draftHint(){
 return canStoreCaseDrafts()
  ?'تُحفظ المسودة على هذا المتصفح لحسابك حتى ينجح الحفظ أو تحذفها.'
  :'تُحفظ المسودة أثناء فتح الصفحة فقط. التخزين بعد التحديث يتطلب اعتماد الجهة المختصة.';
}
function caseField(name,label,control,{wide=false}={}){
 return `<div class="form-group case-field ${wide?'wide':''}" data-case-control="${name}">${label}${control}<small class="case-error" hidden></small></div>`;
}
function caseInput(form,name,id,type='text'){
 return caseField(name,`<label class="form-label" for="${id}">${CASE_LABELS[name]}${CASE_STAR}</label>`,
  `<input id="${id}" class="input" data-form-field="${name}" type="${type}" value="${esc(form[name]||'')}" required ${name==='case_number'?'maxlength="60"':''}>${name==='case_number'?copyCaseFieldButton:''}`);
}
const officeMinutes=Array.from({length:12},(_,i)=>String(i*5).padStart(2,'0'));
function caseTime(form,id){
 const [storedHour,storedMinute]=String(form.session_time||'').split(':');
 const currentTime=/^(0[89]|1[0-3]):[0-5][05](?::00(?:\.0+)?)?$|^14:00(?::00(?:\.0+)?)?$/.test(form.session_time||'');
 const [hour,minute]=form.office_time_parts||(currentTime?[storedHour,storedMinute]:[]);
 const hours=Array.from({length:7},(_,i)=>{
  const h=i+8;
  return [String(h).padStart(2,'0'),h<12?h+' صباحًا':(h===12?12:h-12)+' مساءً'];
 });
 const selects=[['الساعة',hours,hour],['الدقيقة',officeMinutes.map(m=>[m,m]),minute]];
 const controls=selects.map(([label,options,selected],index)=>`<select id="${id}-${index}" class="input" data-case-time-part aria-label="${CASE_LABELS.session_time} — ${label}" required>
  <option value="">${label}</option>${options.map(([value,caption])=>`<option value="${value}"${value===selected?' selected':''}${index===1&&hour==='14'&&value!=='00'?' disabled hidden':''}>${caption}</option>`).join('')}
 </select>`).join('');
 const legacy=form.session_time&&!currentTime?`<small class="hint">الوقت المحفوظ: ${esc(tm(form.session_time))}</small>`:'';
 return caseField('session_time',`<span id="${id}-label" class="form-label">${CASE_LABELS.session_time}${CASE_STAR}</span>`,
  `<div class="case-time" role="group" aria-labelledby="${id}-label">${controls}</div>${legacy}`);
}
function updateCaseTime(target){
 const form=bulkRowFor(target)||state.form;
 if(!form)return;
 const group=target.closest('[data-case-control]');
 const [hourSelect,minuteSelect]=group.querySelectorAll('[data-case-time-part]');
 const hour=hourSelect.value;
 for(const option of minuteSelect.options){
  option.disabled=option.hidden=hour==='14'&&Boolean(option.value)&&option.value!=='00';
 }
 if(hour==='14')minuteSelect.value='00';
 const minute=minuteSelect.value;
 form.session_time=hour&&minute?`${hour}:${minute}`:'';
 form.office_time_parts=[hour,minute];
 group.querySelector('.hint')?.remove();
 rememberCaseEntry();
 if(form.session_time)markCaseError(group,'');
}
function caseArea(form,name,id,rows){
 return caseField(name,`<label class="form-label" for="${id}">${CASE_LABELS[name]}${CASE_STAR}</label>`,
  `<textarea id="${id}" class="input" data-form-field="${name}" rows="${rows}" required>${esc(form[name]||'')}</textarea>`,{wide:true});
}
function caseStage(form,id){
 return caseField('stage',`<label class="form-label" for="${id}">${CASE_LABELS.stage}${CASE_STAR}</label>`,
  `<select id="${id}" class="input" data-form-field="stage" required><option value="first" ${form.stage==='first'?'selected':''}>جلسة تحضيرية (أولى)</option><option value="followup" ${form.stage==='followup'?'selected':''}>جلسة لاحقة</option></select>`);
}
function caseSessionNumber(form,id){
 const options=Array.from({length:99},(_,i)=>i+2).map(n=>
  `<option value="${n}"${Number(form.session_number)===n?' selected':''}>الجلسة ${n}</option>`).join('');
 return caseField('session_number',`<label class="form-label" for="${id}">رقم الجلسة${CASE_STAR}</label>`,
  `<select id="${id}" class="input" data-form-field="session_number" required><option value="">اختر رقم الجلسة</option>${options}</select>`);
}
function caseDate(form,id,options={}){
 const label=options.label||CASE_LABELS.session_date;
const control=workdaySelect(form.session_date,`id="${id}" data-form-field="session_date" required${options.disabled?' disabled':''}`,label);
return caseField('session_date',`<label class="form-label" for="${id}">${label}${CASE_STAR}</label>`,control);
}
const MIN_PREVIOUS_SESSION_YEAR=1430;
function casePreviousDate(form){
 return caseField('previous_date','',hijriPicker('previous_date',form.previous_date,'تاريخ الجلسة السابقة (هجري)',{minYear:MIN_PREVIOUS_SESSION_YEAR,future:0,numberedMonths:true,mandatory:true,parts:form.previous_parts}),{wide:true});
}
function caseDateResult(form){
 if(form.previous_parts){
  const {day,month,year}=form.previous_parts;
  if(!day||!month||!year)return {error:'أكمل اليوم والشهر والسنة بالتاريخ الهجري.'};
  if(year<MIN_PREVIOUS_SESSION_YEAR||year>hijriParts(todayRiyadh()).year)return {error:'اختر سنة من 1430 هـ إلى السنة الهجرية الحالية.'};
  const value=fromHijri(year,month,day);
  return value?{value}:{error:'التاريخ الهجري غير صحيح.'};
 }
 return form.previous_date?{value:form.previous_date}:{error:'أدخل تاريخ الجلسة السابقة.'};
}
function caseErrors(form,id,{defaultDate,checkDuplicate=true,checkWindow=true}={}){
 const errors={};
 for(const name of ['case_number','session_time','plaintiffs','defendants','case_type','claim_summary']){
  if(!String(form[name]??'').trim())errors[name]=`أدخل ${CASE_LABELS[name]}.`;
 }
 const caseNumber=latinDigits(form.case_number).trim();
 if(caseNumber&&(caseNumber.length<2||caseNumber.length>60))errors.case_number='رقم القضية يجب أن يتكون من حرفين إلى 60 حرفًا.';
 const date=defaultDate??form.session_date;
 if(!date||(checkWindow&&!dayWithinWindow(date)))errors.session_date='اختر تاريخًا من أيام العمل خلال الأسبوعين القادمين.';
 if(!['first','followup'].includes(form.stage))errors.stage='اختر مرحلة القضية.';
 if(form.stage==='followup'){
  if(!Number.isInteger(Number(form.session_number))||Number(form.session_number)<2||Number(form.session_number)>100)errors.session_number='اختر رقم الجلسة من 2 إلى 100.';
  const previous=caseDateResult(form);
  if(previous.error)errors.previous_date=previous.error;
  if(!String(form.previous_minutes??'').trim())errors.previous_minutes='أدخل ضبط الجلسة السابقة كاملًا.';
 }
 if(checkDuplicate&&caseNumber&&state.cases.some(c=>c.id!==id&&latinDigits(c.case_number)===caseNumber&&c.session_date===date)){
  errors.case_number='رقم القضية مسجل في هذا التاريخ.';
 }
 return errors;
}
function markCaseError(group,message){
 if(!group)return;
 group.classList.toggle('case-invalid',Boolean(message));
 const error=group.querySelector('.case-error');
 if(error){
  error.id||=(group.querySelector('[id]')?.id||'case-feedback-'+uid())+'-error';
  error.hidden=!message;error.textContent=message||'';
 }
 for(const input of group.querySelectorAll('input,select,textarea')){
  if(message){input.setAttribute('aria-invalid','true');if(error)input.setAttribute('aria-describedby',error.id);}
  else{input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');}
 }
}
function showCaseErrors(container,errors){
 let first=null;
 for(const group of container.querySelectorAll('[data-case-control]')){
  const message=errors[group.dataset.caseControl];
  markCaseError(group,message);
  if(message&&!first)first=group.querySelector('[data-case-time-part]:invalid')||group.querySelector('input,select,textarea');
 }
 return first;
}
function focusCaseField(field){
 if(!field)return;
 field.focus({preventScroll:true});
 field.scrollIntoView({block:'center',inline:'nearest'});
}
function casePayload(form,defaultDate,original){
 const payload=Object.fromEntries(CASE_FIELDS.map(([key])=>[key,typeof form[key]==='string'?savedText(form[key],original?.[key]):form[key]]));
 payload.session_date=defaultDate??form.session_date;
 payload.session_number=form.stage==='followup'?Number(form.session_number):null;
 payload.previous_date=form.stage==='followup'?caseDateResult(form).value:null;
 payload.previous_minutes=form.stage==='followup'?savedText(form.previous_minutes,original?.previous_minutes):'';
 return payload;
}
function updateCaseDatePart(form,target){
 form.previous_parts??=hijriParts(form.previous_date)||{};
 form.previous_parts[target.dataset.hijriPart]=Number(target.value)||0;
 rememberCaseEntry();
 markCaseError(target.closest('[data-case-control]'),'');
}
function applyCaseStage(form,select){
 if(select.value===form.stage)return false;
 const hasPrevious=form.previous_date||form.previous_minutes||Object.values(form.previous_parts||{}).some(Boolean);
 if(select.value==='first'&&hasPrevious&&!confirm('سيُمسح تاريخ الجلسة السابقة وضبطها من المسودة. هل تريد التحويل إلى جلسة أولى؟')){
  select.value=form.stage;
  return false;
 }
 clearPreviousSession(form);
 form.previousSessionDiscarded=true;
 form.stage=select.value;
 rememberCaseEntry();
 return true;
}

function newBulkRow(){
 return {...initialForm(),id:crypto.randomUUID(),session_date:'',session_time:'',expanded:false,saved:false};
}
function openBulkEntry(shouldRender=true){
 if(caseSaving)return;
 closeModal(false);
 const saved=getCaseDraft('bulk');
 const entryDate=dayWithinWindow(state.filterDate)?state.filterDate:nextWorkday();
 bulkEntry=Array.isArray(saved?.rows)&&saved.rows.length&&saved.rows.every(row=>/^[0-9a-f-]{36}$/i.test(row.id))?saved:{date:entryDate,rows:[newBulkRow()]};
 sortBulkRows();
 if(!bulkEntry.rows.some(row=>row.saved||row.attempted)&&!dayWithinWindow(bulkEntry.date))bulkEntry.date=entryDate;
 if(shouldRender)render();
}
function sortBulkRows(){
 bulkEntry.rows.sort((a,b)=>(a.session_time||'99:99').localeCompare(b.session_time||'99:99'));
}
function caseEntryModes(active){
 return `<div class="case-entry-modes" role="group" aria-label="طريقة إضافة القضايا">
  ${[['single','قضية واحدة'],['bulk','عدة قضايا']].map(([mode,label])=>`<button type="button" class="btn ${active===mode?'btn-primary':''}" data-action="case-entry-mode" data-entry-mode="${mode}" aria-pressed="${active===mode}">${label}</button>`).join('')}
 </div>`;
}
function switchCaseEntry(mode){
 const dialog=$('#case-entry-dialog');
 if(caseSaving||!dialog||state.editorId&&state.editorId!=='new'||mode===(bulkEntry?'bulk':'single'))return;
 if(mode==='bulk')openBulkEntry(false);
 else openEditor('new',false);
 const template=document.createElement('template');
 template.innerHTML=bulkEntry?bulkEditor():editorModal();
 const backdrop=template.content.firstElementChild;
 const updatedDialog=backdrop.firstElementChild;
 dialog.parentElement.id=backdrop.id;
 dialog.className=updatedDialog.className;
 dialog.replaceChildren(...updatedDialog.childNodes);
 dialog.querySelector('[data-entry-mode][aria-pressed=true]')?.focus({preventScroll:true});
}
function bulkEditor(){
 const {date,rows}=bulkEntry;
 return `<div class="modal-backdrop" id="bulk-backdrop"><div id="case-entry-dialog" class="modal bulk-modal" role="dialog" aria-modal="true" aria-labelledby="case-entry-title">
  <div class="modal-head"><div><h2 id="case-entry-title">إضافة القضايا</h2><small>${draftHint()}</small></div><button class="icon-button" type="button" data-action="close-bulk" aria-label="إغلاق">✕</button></div>
  ${caseEntryModes('bulk')}
  <form id="bulk-case-form" novalidate><div class="modal-body">
   <div class="bulk-date">${caseDate({session_date:date},'bulk-default-date',{label:'تاريخ الجلسات المشترك (هجري)',disabled:rows.some(row=>row.saved||row.attempted)})}</div>
   <p id="bulk-case-errors" class="case-error" role="alert" hidden></p>
   <div class="bulk-head bulk-grid" aria-hidden="true">${['case_number','session_time','plaintiffs','defendants','case_type','stage'].map(name=>`<span>${CASE_LABELS[name]}${CASE_STAR}</span>`).join('')}<span>خيارات القضية</span></div>
   <div id="bulk-case-rows">${rows.map(bulkRow).join('')}</div>
   <button type="button" class="btn btn-soft" data-action="add-bulk-row">＋ إضافة قضية أخرى</button>
  </div><div class="modal-foot"><button type="button" class="btn btn-danger" data-action="discard-bulk">حذف المسودة</button><button type="button" class="btn" data-action="close-bulk">إغلاق</button><button type="submit" class="btn btn-primary" ${caseSaving?'disabled':''}>${caseSaving?'جارٍ الحفظ…':'حفظ جميع القضايا'}</button></div></form>
 </div></div>`;
}
function bulkRow(row,index){
 const id=name=>`bulk-${row.id}-${name}`;
 const rowLabel=`القضية ${index+1}`;
 return `<article class="bulk-row" data-bulk-row="${row.id}">
  <div class="bulk-row-label" data-bulk-index>${rowLabel}${row.saved?' · حُفظت':row.attempted?' · بانتظار تأكيد الحفظ':''}</div>
  ${row.saved||row.attempted?`<p class="hint">${caseNumberButton(row.case_number)} · ${esc(tm(row.session_time))}</p>`:`<div class="bulk-grid">
   ${caseInput(row,'case_number',id('number'))}${caseTime(row,id('time'))}
   ${caseInput(row,'plaintiffs',id('plaintiffs'))}${caseInput(row,'defendants',id('defendants'))}
   ${caseInput(row,'case_type',id('type'))}${caseStage(row,id('stage'))}
   <div class="bulk-row-actions"><button type="button" class="btn btn-small" data-action="bulk-details" aria-expanded="${row.expanded}">التفاصيل</button><button type="button" class="btn btn-small btn-danger" data-action="remove-bulk-row" aria-label="حذف ${rowLabel}">حذف</button></div>
  </div>${row.expanded?`<div class="form-grid bulk-details">
   ${caseArea(row,'claim_summary',id('summary'),3)}
   ${row.stage==='followup'?caseSessionNumber(row,id('session-number'))+casePreviousDate(row)+caseArea(row,'previous_minutes',id('minutes'),7):''}
  </div>`:''}`}
 </article>`;
}
function bulkRowFor(element){
 const id=element.closest('[data-bulk-row]')?.dataset.bulkRow;
 return bulkEntry?.rows.find(row=>row.id===id);
}
function redrawBulkRows(){
 const root=$('#bulk-case-rows');
 if(root)root.innerHTML=bulkEntry.rows.map(bulkRow).join('');
}
function reorderBulkRows(){
 if(!bulkEntry||caseSaving)return;
 const root=$('#bulk-case-rows');
 if(!root)return;
 const before=bulkEntry.rows.map(row=>row.id).join();
 sortBulkRows();
 if(before===bulkEntry.rows.map(row=>row.id).join())return;
 const focused=document.activeElement?.id;
 redrawBulkRows();
 document.getElementById(focused)?.focus({preventScroll:true});
 rememberCaseEntry();
}
function bulkAction(action,target){
 if(caseSaving)return;
 const row=bulkRowFor(target);
 if(action==='close-bulk'){rememberCaseEntry();bulkEntry=null;render();return;}
 if(action==='discard-bulk'){
  if(!confirm('حذف مسودة الإدخال المتعدد؟'))return;
  storeCaseDraft('bulk',null);bulkEntry=null;render();return;
 }
 if(action==='add-bulk-row'){bulkEntry.rows.push(newBulkRow());}
 if(action==='bulk-details'&&row){row.expanded=!row.expanded;}
 if(action==='remove-bulk-row'&&row){
  bulkEntry.rows=bulkEntry.rows.filter(item=>item!==row);
  if(!bulkEntry.rows.length)bulkEntry.rows.push(newBulkRow());
 }
 rememberCaseEntry();
 redrawBulkRows();
 if(action==='add-bulk-row')focusCaseField($('#bulk-case-rows article:last-child [data-form-field="case_number"]'));
}
async function markSavedRows(entry,rows,author){
 for(let i=0;i<rows.length;i+=50){
  const chunk=rows.slice(i,i+50);
  const {data,error}=await state.client.from('cases').select('id').in('id',chunk.map(row=>row.id)).eq('created_by',author);
  if(error)throw error;
  const saved=new Set(data.map(row=>row.id));
  for(const row of chunk){row.saved=saved.has(row.id);row.attempted=false;}
  if(bulkEntry===entry)rememberCaseEntry();
 }
}
async function saveAndSubmitCases(requestId,records,editExisting=false){
 const {error}=await state.client.rpc('save_and_submit_cases',{request_id:requestId,records,edit_existing:editExisting});
 if(error?.message==='case_submission_already_saved')throw new Error('سبق حفظ هذه المحاولة. حدّث قائمة الجلسات وافتح القضية المحفوظة لتعديلها.');
 if(error)throw error;
}
async function saveBulkEntry(){
 if(caseSaving||!bulkEntry)return;
 const entry=bulkEntry,author=actorId();
 const form=$('#bulk-case-form');
 caseSaving=true;
 const submit=form.querySelector('button[type=submit]');
 submit.disabled=true;
 const summary=$('#bulk-case-errors');
 summary.hidden=true;
 form.inert=true;
 try{
  if(!DEMO&&entry.rows.some(row=>row.attempted&&!row.saved))await markSavedRows(entry,entry.rows.filter(row=>row.attempted&&!row.saved),author);
  if(bulkEntry!==entry||actorId()!==author)return;
  sortBulkRows();
  const rows=entry.rows.filter(row=>!row.saved);
  const errors=new Map();
  const numbers=new Set();
  const defaultError=dayWithinWindow(entry.date)?'':'اختر تاريخًا من أيام العمل خلال الأسبوعين القادمين.';
  for(const row of rows){
   const rowErrors=caseErrors(row,row.id,{defaultDate:entry.date});
   const key=JSON.stringify([latinDigits(row.case_number).trim(),entry.date]);
   if(numbers.has(key))rowErrors.case_number='رقم القضية مكرر في القائمة لهذا التاريخ.';
   numbers.add(key);
   if(Object.keys(rowErrors).length){row.expanded=true;errors.set(row.id,rowErrors);}
  }
  redrawBulkRows();
  const defaultField=$('.bulk-date [data-case-control]');
  markCaseError(defaultField,defaultError);
  for(const [id,rowErrors] of errors)showCaseErrors(form.querySelector(`[data-bulk-row="${id}"]`),rowErrors);
  if(defaultError||errors.size){
   summary.hidden=false;
   summary.textContent=entry.rows.flatMap((row,index)=>errors.has(row.id)?[`الصف ${index+1}: ${Object.keys(errors.get(row.id)).map(key=>CASE_LABELS[key]).join('، ')}`]:[]).join(' | ')||defaultError;
   form.inert=false;
   focusCaseField(form.querySelector('[aria-invalid=true]'));
   rememberCaseEntry();
   return;
  }
  if(isSubmissionSender()){
   entry.submissionRequestId??=crypto.randomUUID();
   rememberCaseEntry();
   await saveAndSubmitCases(entry.submissionRequestId,entry.rows.map(row=>({...casePayload(row,entry.date),id:row.id})));
  }else for(let offset=0;offset<rows.length;offset+=50){
   if(bulkEntry!==entry||actorId()!==author)return;
   const chunk=rows.slice(offset,offset+50);
   const payloads=chunk.map(row=>({...casePayload(row,entry.date),id:row.id,created_by:author,updated_by:author,status:'approved'}));
   for(const row of chunk)row.attempted=true;
   rememberCaseEntry();
   if(DEMO){
    const stamp=new Date().toISOString();
    state.cases.push(...payloads.filter(p=>!state.cases.some(c=>c.id===p.id)).map(p=>({...p,created_at:stamp,updated_at:stamp})));
    for(const row of chunk)row.saved=true;
    persistDemo();
   }else{
    const {error}=await state.client.from('cases').upsert(payloads,{onConflict:'id',ignoreDuplicates:true});
    if(error){
     if(/^(22|23|42)/.test(error.code||''))for(const row of chunk)row.attempted=false;
     rememberCaseEntry();
     throw error;
    }
    await markSavedRows(entry,chunk,author);
    if(chunk.some(row=>!row.saved))throw new Error('لم يتأكد حفظ كل القضايا.');
   }
   if(bulkEntry===entry)rememberCaseEntry();
  }
  if(bulkEntry!==entry||actorId()!==author)return;
  storeCaseDraft('bulk',null);
  bulkEntry=null;
  state.historyDate=null;state.filterDate=entry.date;
  render();
  notify('حُفظت جميع القضايا واعتمدت تلقائيًا.','success');
  await loadAll();
 }catch(error){
  if(bulkEntry!==entry||actorId()!==author)return;
  redrawBulkRows();
  summary.hidden=false;
  summary.textContent=error.message?.startsWith('سبق حفظ')?error.message:'تعذّر إكمال الحفظ. بقيت المسودة ويمكنك إعادة المحاولة دون تكرار القضايا المحفوظة.';
  if(error.code==='23505')summary.textContent+=' يوجد رقم قضية مسجل بالفعل في التاريخ نفسه.';
 }finally{
  caseSaving=false;
  if(form.isConnected){form.inert=false;submit.disabled=false;}
 }
}

function editorModal(){
 const f=state.form,id=state.editorId;
 const sessionSelect=caseDate(f,'f_session_date',{label:'تاريخ الجلسة القادمة (هجري)'});
 return `<div class="modal-backdrop" id="editor-backdrop"><div id="case-entry-dialog" class="modal" role="dialog" aria-modal="true" aria-labelledby="case-entry-title"><div class="modal-head"><div><h2 id="case-entry-title">${id==='new'?'إضافة القضايا':'تعديل بيانات القضية'}</h2><small>${draftHint()}</small></div><button class="icon-button" data-action="close-editor" aria-label="إغلاق">✕</button></div>${id==='new'?caseEntryModes('single'):''}<form id="case-form" novalidate><div class="modal-body"><div class="form-grid">${caseInput(f,'case_number','f_case_number','text')}${sessionSelect}${caseTime(f,'f_session_time')}${caseInput(f,'plaintiffs','f_plaintiffs','text')}${caseInput(f,'defendants','f_defendants','text')}${caseInput(f,'case_type','f_case_type','text')}${caseStage(f,'f_stage')}${f.stage==='followup'?caseSessionNumber(f,'f_session_number')+casePreviousDate(f):''}</div><div class="form-grid">${caseArea(f,'claim_summary','f_claim_summary',4)}</div>${f.stage==='followup'?`<div class="divider-label">الضبط الأصلي للجلسة السابقة</div><p class="hint">الصق ضبط الجلسة السابقة كاملًا كما هو في تقاضي، دون اختصار. يُعرض للقاضي مقتطف تحضيري تلقائيًا مع إمكانية فتح الأصل كاملًا.</p><div class="form-grid">${caseArea(f,'previous_minutes','f_previous_minutes',12)}</div>`:''}</div><div class="modal-foot">${id!=='new'?'<button type="button" class="btn btn-danger" data-action="delete-case">حذف من الجدول</button>':''}<button type="button" class="btn" data-action="close-editor">إلغاء</button><button type="button" class="btn btn-soft" data-save="draft">حفظ مسودة محليًا</button><button type="button" class="btn" data-action="discard-case-draft">حذف المسودة</button><button type="button" class="btn btn-primary" data-save="ready">حفظ القضية</button></div></form></div></div>`;
}
const expectedOutcomes=[
 ['judgment','الحكم في الدعوى'],
 ['reserve_judgment','حجز القضية للحكم'],
 ['close_pleadings','قفل باب المرافعة'],
 ['study','التأجيل للدراسة'],
 ['reply','التأجيل للرد على مذكرة'],
 ['evidence','التأجيل لاستكمال البينة'],
 ['expert','التأجيل لانتظار تقرير خبير'],
 ['authority','التأجيل لانتظار إفادة جهة'],
 ['notification','التأجيل لانتظار التبليغ'],
 ['witnesses','التأجيل لسماع الشهود'],
 ['oath','التأجيل لأداء اليمين'],
 ['settlement','التأجيل لإجراء الصلح'],
 ['stay','وقف السير في الدعوى'],
 ['strike','شطب الدعوى'],
 ['inadmissible','عدم قبول الدعوى'],
 ['other','أخرى'],
];
let casePreparation=null;

function preparationPanel(){
 const preparation=casePreparation;
 if(!preparation||preparation.caseId!==state.detailId||preparation.actor!==actorId())return '';
 if(preparation.loading)return '<div id="judge-preparation" class="detail-wide hint" role="status">جارٍ تحميل تحضير القاضي…</div>';
 if(preparation.loadFailed)return '<div id="judge-preparation" class="detail-wide"><p class="hint" role="alert">تعذّر تحميل تحضير القاضي.</p><button type="button" class="btn btn-soft" data-action="reload-preparation">إعادة المحاولة</button></div>';
 const {expected_outcome,custom_outcome,judge_notes,consult_notes}=preparation.fields;
 return `<form id="judge-preparation" class="detail-wide soft-box">
  <fieldset ${preparation.saving?'disabled':''} style="border:0;padding:0;margin:0;min-width:0">
   <label class="form-label" for="expected-outcome">النتيجة المتوقعة للجلسة</label>
   <select id="expected-outcome" class="input" name="expected_outcome">
    <option value="">بدون نتيجة</option>
    ${expectedOutcomes.map(([value,label])=>`<option value="${value}" ${expected_outcome===value?'selected':''}>${label}</option>`).join('')}
   </select>
   <div id="custom-outcome-field" ${expected_outcome==='other'?'':'hidden'}>
    <label class="form-label" for="custom-outcome">النتيجة المخصصة</label>
    <input id="custom-outcome" class="input" name="custom_outcome" value="${esc(custom_outcome||'')}" ${expected_outcome==='other'?'required':''}>
   </div>
   <label class="form-label" for="judge-notes">ملاحظات القاضي الخاصة</label>
   <textarea id="judge-notes" class="input" name="judge_notes" rows="4">${esc(judge_notes||'')}</textarea>
   ${voicePanel(preparation.caseId)}
   <input type="hidden" name="consult_notes" value="${esc(consult_notes||'')}">
   <div class="case-entry-actions" style="margin-top:10px">
    <button type="submit" class="btn btn-soft">حفظ تحضير الجلسة</button>
   </div>
  </fieldset>
  <p class="hint" role="status">${esc(preparation.message)}</p>
 </form>`;
}
function refreshPreparationPanel(){
 const panel=$('#judge-preparation');
 if(panel&&isJudge())panel.outerHTML=preparationPanel();
}
async function openCaseDetail(caseId){
 if(!isJudge())return;
 state.detailId=caseId;
 state.showSource=false;
 casePreparation=null;
 void loadCaseHistory(state.cases.find(x=>x.id===caseId)?.case_number);
 void loadCaseMemory(state.cases.find(x=>x.id===caseId)?.case_number);
 void loadCaseRequests(state.cases.find(x=>x.id===caseId)?.case_number);
 if(!isJudge()||!state.client){render();return;}
 const preparation={caseId,actor:actorId(),fields:{},loading:true,message:''};
 casePreparation=preparation;
 render();
 try{
  const {data,error}=await state.client.from('judge_case_preparation')
   .select('expected_outcome,custom_outcome,judge_notes,consult_notes').eq('case_id',caseId).maybeSingle();
  if(error)throw error;
  preparation.fields=data||{};
 }catch{
  preparation.loadFailed=true;
 }finally{
  preparation.loading=false;
  if(casePreparation===preparation)refreshPreparationPanel();
 }
}
function updatePreparationField(input){
 const preparation=casePreparation;
 if(!preparation||!isJudge())return;
 preparation.fields[input.name]=input.value;
 if(input.name==='expected_outcome'){
  const custom=$('#custom-outcome');
  const isOther=input.value==='other';
  $('#custom-outcome-field').hidden=!isOther;
  custom.required=isOther;
 }
}
async function saveCasePreparation(){
 const preparation=casePreparation;
 if(!isJudge()||!preparation||preparation.caseId!==state.detailId||preparation.actor!==actorId()||preparation.loading||preparation.loadFailed||preparation.saving)return;
 const {expected_outcome,custom_outcome,judge_notes,consult_notes}=preparation.fields;
 const outcome=expected_outcome||null;
 const consult=consult_notes?.trim()?consult_notes:null;
 const custom=outcome==='other'?custom_outcome?.trim()||null:null;
 const notes=judge_notes?.trim()?judge_notes:null;
 if(outcome==='other'&&!custom){
  preparation.message='اكتب النتيجة المخصصة أو اختر نتيجة أخرى.';
  refreshPreparationPanel();
  $('#custom-outcome')?.focus();
  return;
 }
 preparation.saving=true;
 preparation.message='جارٍ الحفظ…';
 refreshPreparationPanel();
 try{
  const table=state.client.from('judge_case_preparation');
  const {error}=outcome||notes||consult
   ?await table.upsert({case_id:preparation.caseId,expected_outcome:outcome,custom_outcome:custom,judge_notes:notes,consult_notes:consult})
   :await table.delete().eq('case_id',preparation.caseId);
  if(error)throw error;
  preparation.fields={expected_outcome:outcome,custom_outcome:custom,judge_notes:notes,consult_notes:consult};
  preparation.message='تم حفظ تحضير الجلسة.';
  if(outcome)prepOutcomes.set(preparation.caseId,{case_id:preparation.caseId,expected_outcome:outcome,custom_outcome:custom});else prepOutcomes.delete(preparation.caseId);
 }catch{
  preparation.message='تعذّر الحفظ. حاول مرة أخرى.';
 }finally{
  preparation.saving=false;
  if(casePreparation===preparation)refreshPreparationPanel();
 }
}

// ملف القضية الزمني: الجلسات السابقة المسحوبة من تقاضي (جدول case_session_history).
let caseHistory=null;

// ===== عرض بعين الموظف =====
const VIEW_AS_KEY='fourth-circuit-view-as';
const VIEW_ALLOW='[data-nav],[data-day-tab],[data-cases-view],[data-insight-case],[data-detail],[data-open-task],[data-task-filter],[data-task-toggle],.copy-case-number,[data-copy-case-number],[data-view-as-exit],[data-view-as-pick],[data-action="close-detail"],[data-action="toggle-notifs"],[data-action="refresh"],[data-action="back-today"],[data-action="reload-insight"],[data-action="toggle-source"],[data-action="next-day"],[data-action="notice-history"],[data-action="more-notice-history"],[data-action="export-png"],[data-action="share-png"],[data-action="view-as-menu"]';
const viewAsPinKey=()=>'fourth-circuit-view-pin:'+(state.user?.id||'demo');
async function pinHash(pin){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('fc-view:'+(state.user?.id||'demo')+':'+pin));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}
function viewAsMenu(){
 const staff=state.profiles.filter(p=>p.is_active!==false&&p.role!=='judge');
 return `<div class="view-as-menu glass-pop"><b>عرض بعين الموظف</b><p>ترى المنظم كما يراه الموظف تمامًا، ولا يُعدَّل شيء أثناء العرض. يلزم رمزك للرجوع إلى حسابك.</p>${staff.length?staff.map(p=>`<button class="view-as-person" data-view-as-pick="${esc(p.id)}"><span class="staff-avatar">${esc((p.display_name||'؟')[0])}</span><span><b>${esc(p.display_name)}</b><small>${roleTitle(p.role)}</small></span></button>`).join(''):'<p class="hint">لا يوجد موظفون نشطون.</p>'}</div>`;
}
function viewAsBar(){
 if(!state.viewAs)return '';
 return `<div class="view-as-bar"><span>👁 تعرض الآن بعين: <b>${esc(state.viewAs.display_name)}</b> · العرض فقط</span><button class="btn btn-small" data-view-as-exit>الرجوع إلى حسابي</button></div>`;
}
// مثل صلاحيات الموظف في القاعدة: لا قضية قبل يوم العمل (يبدأ 5:00 فجرًا بتوقيت الرياض).
const staffWorkDay=()=>new Date(Date.now()-2*3600000).toISOString().slice(0,10);
function applyViewAsCases(){
 if(state.viewAs){state._allCases??=state.cases;const d=staffWorkDay();state.cases=state._allCases.filter(c=>c.session_date>=d);if(state.historyDate&&state.historyDate<d)state.historyDate=null;}
 else if(state._allCases){state.cases=state._allCases;state._allCases=null;}
}
async function startViewAs(id){
 const p=state.profiles.find(x=>x.id===id);if(!p||!realJudge())return;
 if(!localStorage.getItem(viewAsPinKey())){
  const pin=prompt('اختر رمزًا من 4 أرقام فأكثر. ستحتاجه للرجوع إلى حسابك.');
  if(!pin)return;if(!/^\d{4,8}$/.test(latinDigits(pin)))return notify('الرمز أرقام فقط، من 4 إلى 8 أرقام.','error');
  const again=prompt('أعد كتابة الرمز للتأكيد.');if(latinDigits(again||'')!==latinDigits(pin))return notify('الرمزان غير متطابقين.','error');
  localStorage.setItem(viewAsPinKey(),await pinHash(latinDigits(pin)));
 }
 state.viewAs={id:p.id,display_name:p.display_name,role:p.role};state.viewAsMenu=false;state.detailId=null;state.casesView='list';
 try{localStorage.setItem(VIEW_AS_KEY,JSON.stringify({owner:state.user?.id||'demo',...state.viewAs}));}catch{}
 memoryFlagsKey='';applyViewAsCases();if(state.filterDate<staffWorkDay())state.filterDate=displayedWorkday;render();
}
async function exitViewAs(){
 const pin=prompt('اكتب رمزك للرجوع إلى حسابك.');if(pin===null)return;
 if(await pinHash(latinDigits(pin))!==localStorage.getItem(viewAsPinKey()))return notify('الرمز غير صحيح.','error');
 state.viewAs=null;try{localStorage.removeItem(VIEW_AS_KEY);}catch{}applyViewAsCases();
 notify('رجعت إلى حسابك.','success');render();void loadMemoryFlags();
}
function restoreViewAs(){
 try{const v=JSON.parse(localStorage.getItem(VIEW_AS_KEY)||'null');if(v&&v.owner===(state.user?.id||'demo')&&realJudge()){state.viewAs={id:v.id,display_name:v.display_name,role:v.role};applyViewAsCases();}}catch{}
}
const viewAsBlocked=()=>notify('أنت في وضع «عرض بعين الموظف»، والتعديل متوقف. ارجع إلى حسابك أولًا.','error');
document.addEventListener('click',e=>{
 if(!state.viewAs)return;
 const el=e.target.closest('button,a,[role="button"],[data-action],[data-edit],[data-save],[data-stage],[data-task-ack],[data-case-task],[data-task-template],[data-review-day],[data-task-delete],[data-notice-id],[data-task-transition],[data-task-edit],[data-person]');
 if(!el||el.matches(VIEW_ALLOW)||el.closest('summary'))return;
 e.preventDefault();e.stopImmediatePropagation();viewAsBlocked();
},true);
document.addEventListener('submit',e=>{if(state.viewAs){e.preventDefault();e.stopImmediatePropagation();viewAsBlocked();}},true);
document.addEventListener('change',e=>{
 if(!state.viewAs||e.target.matches('[data-previous-sessions],[data-filter-date],[data-task-person-filter],[data-search],[data-memory-search]'))return;
 e.stopImmediatePropagation();viewAsBlocked();render();
},true);
// ذاكرة القضايا (للقاضي وحده): ارتباط القضية بأحكام سابقة وأطراف مشتركين، من أرشيف الصكوك وضبط الجلسات.
let memoryFlags=new Map(),memoryFlagsKey='',caseMemory=null,memorySearchTimer=null;
const RULING_LABEL={'إلزام':'إلزام','إلزام جزئي':'إلزام جزئي','رد الدعوى':'رد الدعوى','عدم قبول':'عدم قبول','عدم اختصاص':'عدم اختصاص','صرف النظر':'صرف النظر','كأن لم تكن':'كأن لم تكن','حكم موضوعي':'حكم','غير محدد':'حكم'};
const APPEAL_LABEL={'تأييد':'تأيّد','شكلي':'لم يُقبل الاستئناف شكلًا','جزئي':'تأيّد جزئيًا','نقض':'نُقض','إعادة':'نُقض وأُعيد'};
const hijriDeed=v=>{const [y,m,d]=String(v||'').split('/').map(Number);return hijriMonths[m-1]?`${d} ${hijriMonths[m-1]} ${y}هـ`:'';};
// النتيجة المتوقعة التي سجّلها القاضي، تُعرض بخط صغير في بطاقة الجلسة للقاضي وحده (الجدول محمي بصلاحية القاضي أيضًا).
let prepOutcomes=new Map(),prepOutcomesAt=0;
async function loadPrepOutcomes(force=false){
 if(!isJudge()||!state.client)return;
 if(!force&&Date.now()-prepOutcomesAt<60000)return;
 prepOutcomesAt=Date.now();
 const {data,error}=await state.client.from('judge_case_preparation').select('case_id,expected_outcome,custom_outcome').not('expected_outcome','is',null);
 if(error){console.warn('case preparation outcomes',error);return;}
 const next=new Map((data||[]).map(r=>[r.case_id,r]));
 const same=JSON.stringify([...next])===JSON.stringify([...prepOutcomes]);
 prepOutcomes=next;
 if(!same&&['dashboard','cases'].includes(state.screen)&&state.detailId===null&&!state.form&&!state.taskForm)render();
}
function prepOutcomeLine(c){
 if(!isJudge())return '';
 const r=prepOutcomes.get(c.id);if(!r?.expected_outcome)return '';
 const label=r.expected_outcome==='other'?(r.custom_outcome||'أخرى'):(expectedOutcomes.find(([v])=>v===r.expected_outcome)?.[1]||'');
 return label?`<div class="prep-outcome">النتيجة المتوقعة: ${esc(label)}</div>`:'';
}
async function loadMemoryFlags(){
 if(!isJudge()||!state.client)return;
 const numbers=[...new Set(state.cases.map(c=>c.case_number).filter(Boolean))].sort();
 const key=numbers.join(',');if(!numbers.length||key===memoryFlagsKey)return;
 const {data,error}=await state.client.rpc('case_memory_flags',{p_cases:numbers});
 if(error){console.warn('case memory flags',error);return;}
 memoryFlagsKey=key;
 memoryFlags=new Map((data||[]).filter(f=>f.related||f.judged||f.frequent).map(f=>[f.case_number,f]));
 if(['dashboard','cases'].includes(state.screen)&&state.detailId===null&&!state.form&&!state.taskForm)render();
}
function memoryBadge(c){
 if(!isJudge())return '';const f=memoryFlags.get(c.case_number);if(!f)return '';
 if(f.same_parties)return '<span class="memory-badge warn" title="لدى الدائرة قضية أخرى برقم مختلف بين الأطراف أنفسهم">⚠ للأطراف أنفسهم قضية أخرى</span>';
 if(f.judged)return '<span class="memory-badge" title="أصدرت الدائرة حكمًا سابقًا في هذه القضية نفسها">⚖ صدر فيها حكم سابق</span>';
 if(f.related)return `<span class="memory-badge soft" title="لأحد أطراف هذه القضية قضايا أخرى لدى الدائرة">↺ لأحد الأطراف ${f.related===1?'قضية أخرى':f.related===2?'قضيتان أخريان':f.related+' قضايا أخرى'}</span>`;
 return '';
}
async function loadCaseMemory(caseNumber){
 caseMemory=null;
 if(!isJudge()||!caseNumber||!state.client)return;
 const current={caseNumber,data:null};caseMemory=current;
 const [mem,les]=await Promise.all([state.client.rpc('case_memory',{p_case:caseNumber}),state.client.rpc('case_lessons',{p_case:caseNumber})]);
 if(caseMemory!==current)return;
 current.data=mem.error?null:mem.data;
 current.lessons=les.error?null:les.data;
 const panel=$('#case-memory');if(panel)panel.outerHTML=memoryPanel(state.cases.find(x=>x.id===state.detailId));
}
function memoryCaseLine(r){
 const parts=(r.parties||[]).map(p=>p.label?esc(p.label):`هوية ${esc(p.id||'')}`).join('، ');
 const ruling=r.ruling?`${esc(RULING_LABEL[r.ruling]||r.ruling)}${r.deed?' · '+hijriDeed(r.deed):''}`:(r.open?'منظورة الآن':'لم يُحكم فيها بعد');
 const appeal=r.appeal?` · <span class="${['نقض','إعادة','جزئي'].includes(r.appeal)?'memory-red':'memory-green'}">${esc(APPEAL_LABEL[r.appeal]||r.appeal)} استئنافًا</span>`:'';
 return `<li ${openCaseAttrs(r.case)}><b>${caseLink(r.case)}</b>${r.shared>=2?' <span class="memory-badge warn">الأطراف أنفسهم</span>':''} — ${ruling}${appeal}${r.category?` · ${esc(r.category)}`:''}<small>الطرف المشترك: ${parts||'—'}</small></li>`;
}
function memoryPanel(c){
 if(!isJudge()||!c)return '';
 const m=caseMemory?.caseNumber===c.case_number?caseMemory.data:null;
 if(!m)return '<div id="case-memory" hidden></div>';
 const own=m.own||[],related=m.related||[],frequent=m.frequent||[],lessons=caseMemory.lessons?.lessons||[];
 if(!own.length&&!related.length&&!frequent.length&&!lessons.length)return '<div id="case-memory" hidden></div>';
 const ownLine=own.length?`<p class="memory-own">⚖ سبق أن أصدرت الدائرة في هذه القضية نفسها: ${own.map(j=>`${j.kind==='appeal'?`استئناف (${esc(APPEAL_LABEL[j.ruling]||j.ruling)})`:esc(RULING_LABEL[j.ruling]||j.ruling)} · ${hijriDeed(j.deed)} · صك ${esc(latinDigits(j.number))}`).join(' ← ')}</p>`:'';
 const same=related.filter(r=>r.shared>=2);
 const warn=same.length?`<p class="memory-warn">⚠ لدى الدائرة ${same.length===1?'قضية أخرى':same.length===2?'قضيتان أخريان':casesWord(same.length)+' أخرى'} برقم مختلف بين الأطراف أنفسهم، فيحسن التحقق من سبق الفصل في الموضوع أو الارتباط بين الدعويين.</p>`:'';
 const freq=frequent.map(f=>`<li data-open-party="${esc(f.id||f.label||'')}" role="button" tabindex="0" title="عرض قضاياه"><b>${esc(f.label||('هوية '+f.id))}</b> كثير التقاضي عندك: ${f.cases} قضية أخرى${f.judged?` · حُكم في ${f.judged}: إلزام ${f.obliged}، رد ${f.dismissed}`:''}</li>`).join('');
 return `<div id="case-memory" class="detail-field detail-wide memory-card"><small>ذاكرة القضايا · لا يراها غيرك</small>${ownLine}${warn}${related.length?`<ul class="memory-list">${related.map(memoryCaseLine).join('')}</ul>`:''}${freq?`<ul class="memory-list memory-frequent">${freq}</ul>`:''}${lessons.length?lessonsBlock(lessons,caseMemory.lessons.category):''}</div>`;
}
// دروس النقض في تصنيف القضية: السبب الذي نُقض به حكم سابق للدائرة في قضية مماثلة.
function lessonItem(l,withCase=true){
 const kind=l.outcome==='جزئي'?'نُقض جزئيًا':l.outcome==='إعادة'?'نُقض وأُعيد':'نُقض';
 return `<li class="lesson"><div class="lesson-head"><span class="lesson-kind">${kind}</span>${(l.tags||[]).map(t=>`<span class="lesson-tag">${esc(t)}</span>`).join('')}${withCase?`<small>${caseLink(l.case,true)} · ${hijriDeed(l.deed)}</small>`:''}</div>${l.principle?`<p class="lesson-principle">${esc(l.principle)}</p>`:''}${l.summary?`<details><summary>تفاصيل القضية</summary><p>${esc(l.summary)}</p></details>`:(l.principle?'':'<p class="hint">صك نقض جديد، ولم يُلخَّص سببه بعد.</p>')}</li>`;
}
function lessonsBlock(lessons,category){
 return `<details class="lessons"><summary class="lessons-title">⚖ دروس النقض في «${esc(category)}» <span>${lessons.length}</span></summary><ul class="memory-list">${lessons.slice(0,3).map(l=>lessonItem(l)).join('')}</ul></details>`;
}
function memorySearchBox(){
 if(!isJudge())return '';
 return `<details class="memory-search"><summary>🔎 ذاكرة القضايا</summary><input type="search" class="search" data-memory-search placeholder="اسم طرف، أو رقم هوية، أو رقم قضية…"/><div id="memory-results" class="memory-results"><p class="muted">يبحث في كل القضايا التي مرت على الدائرة، ولا يراه غيرك.</p></div><details class="study-box" data-study-box><summary>القضايا المرفوعة للدراسة${studyState.list?` <b>${studyState.list.length}</b>`:''}</summary><div id="study-list">${studyListHtml()}</div></details></details>`;
}
// القضايا المرفوعة للدراسة: آخر جلسة مضبوطة لها انتهت بقرار الدائرة رفعها للدراسة، ولم يصدر فيها حكم.
// يُعتمد آخر قرار للدائرة في الضبط، فلو رُفعت للدراسة ثم قررت الدائرة شيئًا آخر في الجلسة نفسها لا تُحسب.
const studyState={list:null,loading:false};
function studyDecision(tail){
 // يُؤخذ آخر «رفع الجلسة» في الضبط: إن ذُكر معه سبب الدراسة فهي مرفوعة للدراسة،
 // وإن جاء مجردًا («رفعت الجلسة»، «رفع الجلسة لذلك») يُنظر في تعليل الدائرة الذي قبله مباشرة.
 const t=String(tail||'').replace(/\s+/g,' ');
 let i=-1;for(const m of t.matchAll(/رفع(?:ت)?\s+(?:الجلسة|القضية)/g))i=m.index;
 if(i<0)return null;
 const rest=t.slice(i),end=rest.search(/[،.]\s*(?:وختمت|وكان ختامها|وبذلك|والله|وبالله)|\.\s*$/);
 const after=end>0?rest.slice(0,end):rest.slice(0,200);
 if(/دراس|تأمل/.test(after))return clip(t,i,after);
 if(!/^رفع(?:ت)?\s+(?:الجلسة|القضية)\s*(?:لذلك|لأجل ذلك|$|[،.]|وختمت|وكان)/.test(after))return null;
 const base=Math.max(0,i-450);let cut=base;
 for(const m of t.slice(base,i).matchAll(/هكذا\s+\S+|أ\.هـ|["”]/g))cut=base+m.index+m[0].length;
 const before=t.slice(cut,i);
 return /دراس|تأمل/.test(before)?clip(t,cut,t.slice(cut,i)+after):null;
}
function clip(t,start,text){return String(text).replace(/^[\s،.]+/,'').trim();}
async function loadStudyCases(){
 if(!state.client||studyState.loading)return;
 studyState.loading=true;
 const {data,error}=await state.client.rpc('study_cases');
 studyState.loading=false;
 if(error){studyState.list=[];studyState.error=error.message;}
 else studyState.list=(data||[]).filter(r=>!r.judged).map(r=>({...r,decision:studyDecision(r.tail)})).filter(r=>r.decision).map(r=>{const h=r.last_past?hijriFromIso(r.last_past).split('/'):null;return {...r,stale:!!h&&`${h[2]}-${h[1]}-${h[0]}`>String(r.last_key)};}).sort((a,b)=>(a.next_date&&!a.stale?0:a.stale?2:1)-(b.next_date&&!b.stale?0:b.stale?2:1)||String(a.next_date||'').localeCompare(String(b.next_date||''))||String(b.last_key).localeCompare(String(a.last_key)));
 const box=$('#study-list');if(box)box.innerHTML=studyListHtml();
 const sum=document.querySelector('[data-study-box] > summary');if(sum)sum.innerHTML=`القضايا المرفوعة للدراسة <b>${studyState.list.length}</b>`;
}
function studyListHtml(){
 if(!studyState.list)return '<p class="muted">جارٍ الجمع…</p>';
 if(studyState.error)return `<p class="muted">تعذر الجمع: ${esc(studyState.error)}</p>`;
 if(!studyState.list.length)return '<p class="muted">لا توجد قضايا مرفوعة للدراسة حاليًا.</p>';
 return `<ul class="memory-list study-list">${studyState.list.map(r=>`<li ${openCaseAttrs(r.case_number)}><b>${caseLink(r.case_number)}</b>${r.case_type?` · ${esc(r.case_type)}`:''}<br><small>${esc([r.plaintiffs,r.defendants].filter(Boolean).join(' × '))}</small><br>${r.stale?`<span class="study-stale">عُقدت بعدها جلسة في ${hijriText(hijriFromIso(r.last_past))} ولم يُسحب ضبطها بعد، فتحقق من حالتها</span>`:`<span class="study-next">${r.next_date?`الجلسة القادمة: ${hijriText(hijriFromIso(r.next_date))} · ${esc(daysLeftLabel(r.next_date))}`:'لا يوجد موعد جلسة قادمة مسجل'}</span>`}<p class="study-why">${esc(pii(r.decision))}</p></li>`).join('')}</ul>`;
}
function openPartySearch(q){
 if(!q)return;archiveCase=null;caseTrail.length=0;closeModal(false);
 if(state.screen!=='dashboard'){state.screen='dashboard';}
 render();
 const box=document.querySelector('.memory-search'),inp=box?.querySelector('[data-memory-search]');
 if(!box||!inp)return;box.open=true;inp.value=q;box.scrollIntoView({behavior:'smooth',block:'start'});void runMemorySearch(q);
}
async function runMemorySearch(q){
 const box=$('#memory-results');if(!box||!state.client)return;
 if(String(q||'').trim().length<3){box.innerHTML='<p class="muted">اكتب ثلاثة أحرف على الأقل.</p>';return;}
 const {data,error}=await state.client.rpc('case_memory_search',{q});
 if(error){box.innerHTML='<p class="muted">تعذّر البحث.</p>';return;}
 const rows=[...new Map((data||[]).map(r=>[r.case_number,r])).values()];
 box.innerHTML=rows.length?`<ul class="memory-list">${rows.map(r=>`<li ${openCaseAttrs(r.case_number)}><b>${caseLink(r.case_number)}</b> — ${r.ruling?`${esc(RULING_LABEL[r.ruling]||r.ruling)}${r.deed?' · '+hijriDeed(r.deed):''}`:'لم يُحكم فيها بعد'}${r.appeal?` · ${esc(APPEAL_LABEL[r.appeal]||r.appeal)} استئنافًا`:''}${r.category?` · ${esc(r.category)}`:''}${r.label?`<small>${esc(r.label)}</small>`:''}</li>`).join('')}</ul>`:'<p class="muted">لا نتائج.</p>';
}
async function loadCaseHistory(caseNumber){
 caseHistory=null;
 if(!caseNumber||!state.client)return;
 const current={caseNumber,rows:[],loading:true};
 caseHistory=current;
 try{
  const {data,error}=await state.client.from('case_session_history')
   .select('session_hijri,session_key,minutes,outcome').eq('case_number',caseNumber).order('session_key');
  if(error)throw error;
  current.rows=data||[];
 }catch{current.rows=[];}
 finally{
  current.loading=false;
  if(caseHistory===current){const panel=$('#case-history');if(panel)panel.outerHTML=caseHistoryPanel(state.cases.find(x=>x.id===state.detailId));else if(current.rows.length&&state.detailId!==null)render();}
 }
}
const hijriMonths=['محرم','صفر','ربيع الأول','ربيع الآخر','جمادى الأولى','جمادى الآخرة','رجب','شعبان','رمضان','شوال','ذو القعدة','ذو الحجة'];
const hijriText=v=>{const [d,m,y]=String(v||'').split('/').map(Number);return hijriMonths[m-1]?`${d} ${hijriMonths[m-1]} ${y}هـ`:esc(v);};
function sessionDecision(row){
 if(row.outcome)return row.outcome;
 const clip=(t,n=170)=>t.length>n?t.slice(0,n-3)+'…':t;
 const tidy=t=>t.replace(/[ً-ْ]/g,'');
 const tail=t=>t.replace(/[،,]?\s*(و?ختمت|و?أغلقت|والله الموفق).*$/,'').replace(/[،,]?\s*(وعليه|ولأجل ذلك)\s+رفعت الجلسة$/,'').replace(/[،,]\s*$/,'').trim();
 const parts=latinDigits(row.minutes||'').split(/[.؛\n]+/).map(x=>tidy(x.trim())).filter(Boolean);
 const verb=/(قررت|أمهل|امهل|أحال|إحالة|مخاطبة|شطب|حكمت|ندب|حجز|رفعت|رفع الجلسة|رفعها)/;
 const idx=parts.map((x,i)=>verb.test(x)&&!/^(وختمت|ختمت|وأغلقت|أغلقت)/.test(x)?i:-1).filter(i=>i>=0).at(-1);
 if(idx===undefined)return clip(parts.at(-1)||'');
 const sentence=tail(parts[idx]);
 const hits=[...sentence.matchAll(/(?:فقد |وعليه |عليه |لذا |ولأجل ذلك |ولذلك )?قررت(?: الدائرة)?/g)];
 const start=hits.length?hits.at(-1).index:-1;
 let text=(start>=0?sentence.slice(start):sentence).replace(/^(فقد|وعليه|عليه|لذا|ولذلك|ولأجل ذلك)\s+/,'');
 if(/^قررت\s?(الدائرة\s)?(رفع الجلسة|رفعها)$/.test(text)||/^رفعت الجلسة$/.test(text)){
  let before=start>0?sentence.slice(0,start).replace(/^.*?(ونظرا|ونظراً|نظرا|نظراً|ولما|وحيث|فأجبت|فأجيب)/,'$1').replace(/[،,]?\s*(ففهم|ففهما|واستعدا).*$/,'').replace(/[،,]\s*$/,'').trim():'';
  if(/افتتحت الجلسة$/.test(before)||before.length<12)before='';
  if(!before){const prev=parts[idx-1]||'';if(prev&&!/^(هكذا|فقرر|قرر|وقرر)/.test(prev))before=prev.replace(/^.*?(تبين|وجدت|ونظرا|ونظراً|لعدم|لحين)/,'$1');}
  if(before)text=`${clip(before,115)} ← رُفعت الجلسة`;
 }
 return clip(text);
}
// «نسخ للاستشارة»: ينسخ ملف القضية بجلساتها ليلصقه القاضي بنفسه حيث يشاء. لا يُرسل شيء آليًا.
const arabicDigits=n=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
// اسم المحادثة في ChatGPT: «قضية» + اسم عائلة المدعي الأول، أو اسم الجهة إذا كان المدعي شركة أو جهة.
function consultTitle(c){
 const first=latinDigits(String(c.plaintiffs||'')).split(/[،,؛;\n]|\s+و\s+/)[0].replace(/\(.*?\)/g,'').replace(/[|«»"]/g,'').trim();
 if(!first)return `قضية ${latinDigits(String(c.case_number||''))}`;
 const words=first.split(/\s+/).filter(Boolean);
 const entity=/^(شركة|مؤسسة|مصنع|مكتب|بنك|مصرف|مجموعة|جمعية|وزارة|أمانة|بلدية|هيئة|مستشفى|مدارس|مجمع)$/;
 const name=entity.test(words[0])?words.slice(0,2).join(' '):words[words.length-1];
 return `قضية ${name}`;
}
function consultRows(c){
 let rows=caseHistory?.caseNumber===c.case_number?caseHistory.rows:[];
 if(!rows.length&&c.previous_minutes){const p=hijriParts(c.previous_date);rows=[{session_hijri:p?`${String(p.day).padStart(2,'0')}/${String(p.month).padStart(2,'0')}/${p.year}`:'',minutes:c.previous_minutes}];}
 return rows;
}
// «نسخ القضية»: أسماء الأطراف ثم جلسات القضية من أولها إلى آخرها فقط.
function caseText(c){
 const plain=v=>latinDigits(String(v??'')).trim();
 const hText=v=>{const [d,m,y]=String(v||'').split('/').map(Number);return hijriMonths[m-1]?`${d} ${hijriMonths[m-1]} ${y}هـ`:String(v||'');};
 const parties=[c.plaintiffs&&`المدعي: ${plain(c.plaintiffs)}`,c.defendants&&`المدعى عليه: ${plain(c.defendants)}`].filter(Boolean).join('\n');
 const sessions=consultRows(c).map((r,i)=>`الجلسة ${arabicDigits(i+1)}${r.session_hijri?' ('+hText(r.session_hijri)+')':''}:\n${plain(r.minutes)||'لا يوجد ضبط محفوظ'}`);
 return [parties,...sessions].filter(Boolean).join('\n\n');
}
async function copyCase(){
 const c=state.cases.find(x=>x.id===state.detailId);if(!c||!isJudge())return;
 if(caseHistory?.caseNumber===c.case_number&&caseHistory.loading){notify('انتظر اكتمال تحميل ملف القضية ثم أعد المحاولة.');return;}
 try{await navigator.clipboard.writeText(caseText(c));notify('تم نسخ القضية.','success');}
 catch{notify('تعذّر النسخ.','error');}
}
function consultText(c){
 const plain=v=>latinDigits(String(v??'')).trim();
 const hText=v=>{const [d,m,y]=String(v||'').split('/').map(Number);return hijriMonths[m-1]?`${d} ${hijriMonths[m-1]} ${y}هـ`:String(v||'');};
 const rows=consultRows(c);
 const title=consultTitle(c);
 const head=[`سمِّ هذه المحادثة: ${title}`,'',`القضية رقم ${plain(c.case_number)}${c.case_type?' — '+plain(c.case_type):''}`,
  c.plaintiffs&&`المدعي: ${plain(c.plaintiffs)}`,c.defendants&&`المدعى عليه: ${plain(c.defendants)}`,
  c.claim_summary&&`موضوع الدعوى: ${plain(c.claim_summary)}`,c.claim_requests&&`الطلبات: ${plain(c.claim_requests)}`].filter(Boolean);
 const sessions=rows.map((r,i)=>`الجلسة ${arabicDigits(i+1)}${r.session_hijri?' ('+hText(r.session_hijri)+')':''}:\n${plain(r.minutes)||'لا يوجد ضبط محفوظ'}`);
 return [head.join('\n'),...sessions,'لخص لي القضية ووش المتوجه، وتأكد جدًا جدًا وادرسها جيدًا، أريد الحسم.'].join('\n\n');
}
async function copyConsult(){
 const c=state.cases.find(x=>x.id===state.detailId);if(!c||!isJudge())return;
 if(caseHistory?.caseNumber===c.case_number&&caseHistory.loading){notify('انتظر اكتمال تحميل ملف القضية ثم أعد المحاولة.');return;}
 try{await navigator.clipboard.writeText(consultText(c));notify('تم نسخ ملف القضية.','success');}
 catch{notify('تعذّر النسخ.','error');}
}
function caseHistoryPanel(c){
 if(!c||!caseHistory||caseHistory.caseNumber!==c.case_number||!caseHistory.rows.length)return '<div id="case-history" hidden></div>';
 const rows=caseHistory.rows;
 const item=(row,i)=>`<li><div class="history-dot"></div><div class="history-body"><div class="history-head"><b>الجلسة ${i+1}</b><span>${hijriText(row.session_hijri)}</span></div><p>${esc(pii(sessionDecision(row))||'لا يوجد ضبط محفوظ')}</p>${row.minutes?`<details><summary>الضبط كاملًا</summary><div class="source-box">${esc(pii(row.minutes))}</div></details>`:''}</div></li>`;
 return `<div id="case-history" class="detail-field detail-wide history-card"><small>ملف القضية · ${rows.length} ${rows.length===1?'جلسة سابقة':rows.length===2?'جلستان سابقتان':'جلسات سابقة'}</small><ol class="history-list">${rows.map(item).join('')}<li class="history-now"><div class="history-dot"></div><div class="history-body"><div class="history-head"><b>الجلسة ${rows.length+1}</b><span>${hijriLong(c.session_date)}</span></div></div></li></ol></div>`;
}
function detailModal(){
 const c=state.cases.find(x=>x.id===state.detailId);if(!c)return '';
 const info=(title,value,wide=false)=>`<div class="detail-field ${wide?'detail-wide':''}"><small>${title}</small><p>${esc(pii(value)||'غير مدخل')}</p></div>`;
 const m=minutesExtract(c),judge=isJudge();
 return `<div class="modal-backdrop" data-detail-backdrop><div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>القضية رقم ${caseNumberButton(c.case_number)}</h2><small>${esc(c.case_type)} • ${hijriLong(c.session_date)} • ${tm(c.session_time)}</small></div><div class="toolbar">${judge?'<button type="button" class="btn btn-small btn-soft" data-action="copy-case" title="ينسخ أسماء الأطراف وجلسات القضية من أولها إلى آخرها">نسخ القضية</button><button type="button" class="btn btn-small btn-soft" data-action="copy-consult" title="ينسخ ملف القضية كاملًا مع طلب الاستشارة">نسخ للاستشارة</button>':''}${caseTrail.length?'<button type="button" class="btn btn-small btn-soft" data-action="case-back">→ رجوع</button>':''}<button class="icon-button" data-action="close-detail">✕</button></div></div><div class="modal-body"><div class="status-line">${approvalBadge(c.session_date)}<span class="pill">${sessionNumberBadge(c)}</span></div><div class="detail-grid" style="margin-top:24px">${info('المدعي',c.plaintiffs)}${info('المدعى عليه',c.defendants)}${info('موضوع الدعوى',c.claim_summary,true)}${requestsField(c)}${info('مُدخل القضية',profileName(c.created_by))}${c.previous_date?info('تاريخ الجلسة الأخيرة',hijriLong(c.previous_date),true):''}${judge?`<div class="detail-field detail-wide">${judgeSessionLine(c)}</div>`:''}${judge?attachmentsPanel(c):''}${repliesPanel(c)}${caseHistoryPanel(c)}${judge?memoryPanel(c):''}${judge?`<div class="detail-field detail-wide summary-card"><small>معاينة مختصرة آلية من الضبط الأصلي</small><p>${esc(pii(m.overview))}</p>${m.evidence?`<small class="summary-label">عبارة ورود رفع الجلسة في المحضر</small><p class="quote-text">${esc(pii(m.evidence))}</p>`:''}<small class="summary-note">هذا استخراج نصي أولي غير معتمد، وقد لا يوضح سبب الرفع بدقة. راجع الأصل دائمًا.</small></div><div class="detail-field detail-wide"><button class="btn btn-soft" data-action="toggle-source">${state.showSource?'إخفاء':'عرض'} ضبط الجلسة السابقة كاملًا</button>${state.showSource?`<div class="source-box source-expanded">${esc(pii(c.previous_minutes)||'لا يوجد ضبط محفوظ')}</div>`:''}</div>`:`<div class="detail-field detail-wide"><small>الضبط الأصلي كاملًا</small><div class="source-box source-expanded">${esc(pii(c.previous_minutes)||'لا يوجد ضبط محفوظ')}</div></div>`}${outcomeEditor(c)}${judge?'':followupPanel(c)}${judge?preparationPanel():''}<div class="detail-field detail-wide"><small>آخر تحديث</small><p>${stamp(c.updated_at)} • ${esc(profileName(c.updated_by||c.created_by))}</p></div></div></div><div class="modal-foot"><button class="btn" data-action="close-detail">إغلاق</button><button class="btn btn-soft" data-case-task="${esc(c.id)}">＋ مهمة لهذه القضية</button><button class="btn btn-soft" data-edit="${esc(c.id)}">✎ تعديل</button></div></div></div>`;
}
function initialTask(){return {title:'',category:'case',case_number:'',details:'',proposed_action:'',due_date:'',priority:'normal',assigned_to:[],completion_mode:'any'};}
const myAssignment=task=>task.task_assignments?.find(item=>item.assignee_id===viewerId());
const taskComplete=task=>Boolean(task.task_assignments?.length&&task.task_assignments.every(item=>item.confirmed_at));
function taskCardMini(t){
 return `<div class="mini-task"><span class="priority-dot ${esc(t.priority)}"></span><div><b>${esc(short(t.title,62))}</b><small>${esc(profileName(t.created_by))}</small></div><button type="button" class="btn btn-small" data-open-task="${esc(t.id)}">عرض</button></div>`;
}
const taskLists=[['mine','الواردة لي'],['sent','المرسلة مني'],['done','المهام المنفذة'],['pending','بانتظار التأكيد']];
const taskStates={open:'قيد التنفيذ',pending:'بانتظار التأكيد',done:'مكتملة'};
const assignmentState=a=>a.confirmed_at?'done':a.executed_at?'pending':'open';
const taskState=t=>taskComplete(t)?'done':t.task_assignments?.some(a=>assignmentState(a)==='pending')?'pending':'open';
const expandedTaskCards=new Set();
const mailboxTask=t=>t.source==='email'&&t.category==='email'&&t.assigned_to?.length===1&&t.assigned_to[0]===t.created_by;
function taskViewMembership(task){
 const mine=myAssignment(task);
 const sent=!mailboxTask(task)&&(state.viewAs?task.created_by===viewerId():(task.sent_by_me??(task.created_by===actorId())));
 const pending=a=>assignmentState(a)==='pending';
 if(!isJudge()&&sent&&task.sender_ack_at&&!mine)return {mine:false,sent:false,done:false,pending:false,all:false};
 // توجيه القاضي على مهمة أرسلها الموظف يبقى ظاهرًا له في «المرسلة» حتى يضغط «اطّلعت»، ولو اكتملت المهمة.
 if(!isJudge()&&sent&&task.judge_directive&&!task.sender_ack_at)return {mine:false,sent:true,done:false,pending:false,all:false};
 // المهمة المكتملة تختفي من عند الموظف فور اكتمالها، مرسلة كانت أو واردة.
 if(!isJudge()&&taskComplete(task))return {mine:false,sent:false,done:false,pending:false,all:false};
 return {
  mine:!sent&&mine&&assignmentState(mine)==='open',
  sent,
  done:(isJudge()||sent||mine)&&taskComplete(task),
  pending:isJudge()||sent?task.task_assignments?.some(pending):mine&&pending(mine),
  all:isJudge(),
 };
}
function taskMatchesMonitor(task){
 const person=state.taskPersonFilter;
 const status=state.taskStatusFilter;
 if(!person)return !status||taskState(task)===status;
 return (task.created_by===person&&(!status||taskState(task)===status))||
  task.task_assignments?.some(a=>a.assignee_id===person&&(!status||assignmentState(a)===status));
}
function visibleTaskRows(){
 const filter=state.taskFilter;
 const staleCut=Date.now()-30*864e5;
 return state.tasks.filter(task=>!task.deleted_at&&!(state.viewAs&&task.completed_at&&Date.parse(task.completed_at)<staleCut)&&taskViewMembership(task)[filter]&&
  (filter!=='all'||taskMatchesMonitor(task))&&
  latinDigits([task.title,task.details,task.case_number,task.proposed_action].join(' ')).includes(state.taskSearch))
 .map(task=>taskRow(task)).join('')||'<p class="hint">لا توجد مهام في هذا العرض.</p>';
}
function tasksPage(){
 if(state.focusedTaskId){
  const task=state.tasks.find(t=>t.id===state.focusedTaskId);
  return `<h1 class="heading">المهمة</h1><button type="button" class="btn btn-soft" data-nav="tasks">العودة إلى المهام</button><div class="tasks-list">${task?taskRow(task,true):'<p class="hint">هذه المهمة غير متاحة.</p>'}</div>`;
 }
 const lists=isJudge()?[...taskLists,['all','متابعة جميع المهام']]:taskLists.filter(([k])=>k!=='done');
 if(!isJudge()&&state.taskFilter==='done')state.taskFilter='mine';
 const counts={};
 for(const task of state.tasks){
  if(task.deleted_at)continue;
  for(const [key,belongs] of Object.entries(taskViewMembership(task)))if(belongs)counts[key]=(counts[key]||0)+1;
 }
 return `<div class="section-head"><h1 class="heading">المهام والمتابعة</h1><div class="section-actions"><button class="btn btn-soft btn-small" data-action="export-tasks">حفظ صورة</button><button class="btn btn-primary" data-action="new-task">＋ إضافة مهمة</button></div></div>
 <div class="task-views" role="group" aria-label="قوائم المهام">${lists.map(([key,label])=>`<button type="button" data-task-filter="${key}" aria-pressed="${state.taskFilter===key}">${label} <span>${counts[key]||0}</span></button>`).join('')}</div>
 <div class="task-list-filters"><input type="search" class="search" data-task-search aria-label="البحث في المهام" placeholder="ابحث في المهام" value="${esc(state.taskSearch)}">
 ${isJudge()&&state.taskFilter==='all'?`<select class="field" data-task-person-filter aria-label="تصفية حسب الموظف"><option value="">كل المستخدمين</option>${state.profiles.filter(p=>p.is_active).map(p=>`<option value="${esc(p.id)}" ${state.taskPersonFilter===p.id?'selected':''}>${esc(p.display_name)}</option>`).join('')}</select>
 <select class="field" data-task-status-filter aria-label="تصفية حسب الحالة">${[['','كل الحالات'],...Object.entries(taskStates)].map(([key,label])=>`<option value="${key}" ${(state.taskStatusFilter||'')===key?'selected':''}>${label}</option>`).join('')}</select>`:''}</div>
 <div class="tasks-list">${visibleTaskRows()}</div>`;
}
function taskNeedsProposal(task,isNew=false){
 const sender=isNew?state.profile:state.profiles.find(profile=>profile.id===task.created_by);
 if(sender?.role!=='secretary')return false;
 const recipients=task.assigned_to??task.task_assignments?.map(assignment=>assignment.assignee_id)??[];
 return state.profiles.some(profile=>(DEMO||profile.is_active)&&profile.role==='judge'&&
  profile.display_name==='زياد محمد البابطين'&&recipients.includes(profile.id));
}
function syncTaskProposalField(){
 const field=$('#task-proposed-action');
 if(!field)return;
 const required=taskNeedsProposal(state.taskForm,state.taskEditorId==='new');
 field.closest('[data-task-proposal]').style.display=required?'':'none';
 field.required=required;
 field.disabled=!required;
}
function taskRow(t,expanded=false){
 const assignments=t.task_assignments||[];
 const status=taskState(t);
 const edited=a=>t.reopened_at&&a.attempt>0&&!a.executed_at&&!a.return_reason;
 const returned=assignments.some(a=>a.attempt>0&&!a.executed_at&&!edited(a));
 const statusLabel=status==='pending'?'تم التنفيذ · بانتظار التأكيد':status==='open'&&assignments.some(edited)?'معدّلة':status==='open'&&returned?'أُعيدت للاستكمال':taskStates[status];
 return `<details class="task-compact" data-task-card="${esc(t.id)}" ${expanded||expandedTaskCards.has(t.id)?'open':''}>
 <summary><strong>${esc(t.title)}</strong>${t.source==='email'?`<span class="task-source-badge" title="وصلت من البريد">📧 من البريد</span>`:''}<span class="task-card-assignees">${esc(assignments.map(a=>a.assignee_name).join('، ')||'لم يُحدد المكلف')}</span>
 <span class="task-card-status" data-state="${status}">${statusLabel}</span></summary>
 <div class="task-card-body">
 ${t.details?`<div class="task-details">${esc(t.details)}</div>`:''}
 ${taskNeedsProposal(t)&&t.proposed_action?.trim()?`<div class="task-details"><strong>الإجراء المقترح:</strong> ${esc(t.proposed_action)}</div>`:''}
 ${t.source==='email'?`<div class="task-source-note">📧 وصلت هذه المهمة من البريد${t.source_sender?` · المرسل: <strong>${esc(t.source_sender)}</strong>`:''}${t.source_subject?` · الموضوع: ${esc(t.source_subject)}`:''}${t.source_received_at?` · ${stamp(t.source_received_at)}`:''}</div>`:''}
 ${taskDirectiveBox(t)}
 <div class="task-meta"><span>أرسلها: ${mailboxTask(t)?'البريد':esc(profileName(t.created_by))}</span>${t.completion_mode==='any'?'<span>يكفي تنفيذ أحدهم</span>':''}<span>${esc(taskCategories[t.category]||'أخرى')}</span>${t.case_number?`<span>رقم القضية: ${caseNumberButton(t.case_number)}</span>`:''}${t.due_date?`<span>الموعد: ${hijri(t.due_date)}</span>`:''}</div>
 ${assignments.map(a=>{
  const button=(action,label)=>`<button type="button" class="btn btn-small btn-soft" data-task-transition="${action}" data-task-id="${esc(t.id)}" data-assignee="${esc(a.assignee_id)}">${label}</button>`;
  return `<div class="task-card-assignment"><strong>${esc(a.assignee_name)} · ${a.executed_at&&!a.confirmed_at?'تم التنفيذ · بانتظار التأكيد':edited(a)?'معدّلة':a.attempt>0&&!a.executed_at?'أُعيدت للاستكمال':taskStates[assignmentState(a)]}</strong>
  <div class="task-meta"><span>الإسناد: ${stamp(a.assigned_at)}</span>${a.executed_at?`<span>التنفيذ: ${stamp(a.executed_at)}</span>`:''}${a.confirmed_at?`<span>التأكيد: ${stamp(a.confirmed_at)}</span>`:''}</div>
  ${a.return_reason&&!a.executed_at?`<div class="task-note returned"><strong>سبب الإعادة:</strong> ${esc(a.return_reason)}</div>`:''}
  ${a.execution_note&&a.executed_at&&!(profileRole(a.assignee_id)==='judge'&&t.judge_directive&&!isJudge())?`<div class="task-note"><strong>${profileRole(a.assignee_id)==='judge'?'توجيه القاضي':'رسالة التنفيذ'}:</strong> ${esc(a.execution_note)}</div>`:''}
  ${!a.executed_at&&a.assignee_id===actorId()?(isJudge()?(t.created_by!==actorId()?taskNoteForm(t,a,'execute',`توجيهك إلى ${esc(profileName(t.created_by))} (اختياري، يصله ولا يرد عليه)`,'مثال: يُكتب للجهة بطلب الإفادة، ويُعرض علي بعد ورودها','إنهاء وإرسال التوجيه',true):button('execute','إنهاء وأرشفة')):taskNoteForm(t,a,'execute','رسالة التنفيذ (إلزامية)','مثال: تم تنفيذ المهمة وإرسال الخطاب للرئيس لاعتماده','تم التنفيذ')):''}
  ${taskReviewer(t,a)&&a.executed_at&&!a.confirmed_at?button('confirm','تأكيد الإنجاز')+taskNoteForm(t,a,'return','سبب الإعادة (يصل للموظف)','مثال: الخطاب ناقص رقم القضية','إعادة للاستكمال'):''}</div>`;
 }).join('')}
 ${isJudge()||(t.created_by===actorId()&&!t.judge_directive)?`<button class="btn btn-small btn-soft" data-task-edit="${esc(t.id)}">تعديل</button>`:''}
 ${isSubmissionRecipient()?`<button type="button" class="btn btn-small btn-danger" data-task-delete="${esc(t.id)}">حذف نهائي</button>`:''}
 </div></details>`;
}
function profileRole(id){return state.profiles.find(p=>p.id===id)?.role;}
// من يؤكد التنفيذ أو يعيده: القاضي، أو الموظف المرسل في مهمة وجّهها إلى زميله.
const taskReviewer=(t,a)=>isJudge()||(!state.viewAs&&t.created_by===actorId()&&profileRole(t.created_by)!=='judge'&&a.assignee_id!==actorId());
function taskDirectiveBox(t){
 if(!t.judge_directive||t.created_by!==actorId()||isJudge())return '';
 return `<div class="task-note directive"><strong>توجيه القاضي:</strong> ${esc(t.judge_directive)}${t.sender_ack_at?'':`<div style="margin-top:8px"><button type="button" class="btn btn-small btn-primary" data-task-ack="${esc(t.id)}">اطّلعت</button> <small class="hint">بعد الاطلاع تُغلق المهمة عندك. إذا احتجت شيئًا أرسل مهمة جديدة.</small></div>`}</div>`;
}
async function ackTaskDirective(id){
 if(DEMO)return;
 const {error}=await state.client.rpc('ack_task_directive',{p_task:id});
 if(error)return notify('تعذّر الحفظ: '+error.message,'error');
 notify('سُجّل اطلاعك، وأُغلقت المهمة عندك.','success');await loadAll();
}
function taskNoteForm(t,a,action,label,placeholder,submit,optional=false){
 return `<form class="task-note-form" data-task-note-form data-task-id="${esc(t.id)}" data-assignee="${esc(a.assignee_id)}" data-action-name="${action}">
  <label>${label}<textarea class="input" name="note" rows="2" ${optional?'':'minlength="3" required'} maxlength="1000" placeholder="${esc(placeholder)}"></textarea></label>
  <button type="submit" class="btn btn-small ${action==='execute'?'btn-primary':'btn-soft'}">${submit}</button></form>`;
}
async function submitTaskNote(form){
 if(DEMO)return;
 const note=latinDigits(form.elements.note.value).trim();
 if(note.length<3&&!(isJudge()&&form.dataset.actionName==='execute')){form.elements.note.focus();return notify(form.dataset.actionName==='execute'?'اكتب رسالة التنفيذ قبل الإرسال.':'اكتب سبب الإعادة.','error');}
 const btn=form.querySelector('button');btn.disabled=true;
 try{
  const {error}=await state.client.rpc('change_task_assignment',{p_task:form.dataset.taskId,p_assignee:form.dataset.assignee,p_action:form.dataset.actionName,p_note:note});
  if(error)throw error;
  await loadAll();
  notify(form.dataset.actionName==='execute'?(isJudge()?(note?'أُنهيت المهمة ووصل توجيهك للموظف.':'أُنهيت المهمة.'):(profileRole(state.tasks.find(t=>t.id===form.dataset.taskId)?.created_by)!=='judge'&&state.tasks.find(t=>t.id===form.dataset.taskId)?.created_by!==actorId()?'سُجّل التنفيذ ووصلت رسالتك لمرسل المهمة.':'سُجّل التنفيذ ووصلت رسالتك للقاضي.')):'أُعيدت المهمة للموظف مع السبب.','success');
 }catch(e){notify('تعذّر الحفظ: '+(e.message||''),'error');}
 finally{btn.disabled=false;}
}
function taskRecipients(f){
 const profiles=state.profiles.filter(p=>DEMO||p.is_active&&['judge','secretary'].includes(p.role));
 return `<fieldset class="form-group wide"><legend class="form-label">توجيه المهمة إلى <span class="case-required" aria-hidden="true">*</span></legend>
 <div class="task-meta"><label><input type="checkbox" data-task-all ${profiles.length&&f.assigned_to.length===profiles.length?'checked':''}> الجميع</label>
 ${profiles.map(p=>`<label><input type="checkbox" data-task-recipient="${esc(p.id)}" ${f.assigned_to.includes(p.id)?'checked':''}> ${esc(p.display_name)}</label>`).join('')}</div>
 ${state.taskEditorId==='new'?`<div class="task-meta" data-task-mode ${f.assigned_to.length>1?'':'hidden'}><label><input type="radio" name="task-mode" value="any" data-task-mode-input ${(f.completion_mode||'any')==='any'?'checked':''}> يكفي تنفيذ أحدهم، وتُغلق عند الباقين</label><label><input type="radio" name="task-mode" value="all" data-task-mode-input ${f.completion_mode==='all'?'checked':''}> يجب أن ينفذها كل واحد</label></div>`:''}</fieldset>`;
}
function taskEditor(){const f=state.taskForm,id=state.taskEditorId,needsProposal=taskNeedsProposal(f,id==='new');const fld=(name,label,type='text')=>`<div class="form-group"><label class="form-label">${label}</label><input class="input" type="${type}" data-task-field="${name}" value="${esc(f[name]||'')}" />${name==='case_number'?copyCaseFieldButton:''}</div>`;
 return `<div class="modal-backdrop"><div class="modal task-modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>${id==='new'?'إضافة مهمة أو تذكير':'تعديل المهمة'}</h2><small>يُحفظ اسم من أضاف المهمة ومن أنجزها.</small></div><button class="icon-button" data-action="close-task-editor">✕</button></div><form id="task-form"><div class="modal-body">${f.caseTemplates&&id==='new'?`<div class="task-templates"><small>قوالب سريعة للقضية ${esc(f.case_number)} (عدّل ما بين القوسين):</small><div>${CASE_TASK_TEMPLATES.map(([label],i)=>`<button type="button" class="btn btn-small btn-soft" data-task-template="${i}">${label}</button>`).join('')}</div></div>`:''}<div class="form-grid two"><div class="form-group wide"><label class="form-label">عنوان المهمة *</label><input class="input" data-task-field="title" maxlength="220" required placeholder="مثل: الرد على البريد بخصوص القضية ..." value="${esc(f.title||'')}" /></div><div class="form-group"><label class="form-label">نوع المهمة</label><select class="input" data-task-field="category">${Object.entries(taskCategories).map(([k,v])=>`<option value="${k}" ${f.category===k?'selected':''}>${v}</option>`).join('')}</select></div>${fld('case_number','رقم القضية أو التذكرة (اختياري)')}<div class="form-group"><label class="form-label">الأولوية</label><select class="input" data-task-field="priority">${Object.entries(priorityNames).map(([k,v])=>`<option value="${k}" ${f.priority===k?'selected':''}>${v}</option>`).join('')}</select></div>${hijriPicker('due_date',f.due_date,'التاريخ المطلوب (هجري)',{past:5,future:10})}${id==='new'?taskRecipients(f):''}<div class="form-group wide"><label class="form-label">تفاصيل المطلوب</label><textarea class="input" rows="4" data-task-field="details" placeholder="اذكر مضمون الطلب أو الرسالة والمستند الذي يُرجع إليه.">${esc(f.details||'')}</textarea></div><div class="form-group wide" data-task-proposal ${needsProposal?'':'style="display:none"'}><label class="form-label" for="task-proposed-action">الإجراء المقترح <span class="case-required" aria-hidden="true">*</span></label><textarea id="task-proposed-action" class="input" rows="2" data-task-field="proposed_action" aria-describedby="task-proposal-hint" ${needsProposal?'required':'disabled'} placeholder="مثل: إعداد الإفادة المطلوبة والرفع بها للمحكمة">${esc(f.proposed_action||'')}</textarea><small id="task-proposal-hint" class="hint">توصية للعرض على القاضي.</small></div></div></div><div class="modal-foot"><button type="button" class="btn" data-action="close-task-editor">إلغاء</button><button type="submit" class="btn btn-primary">✓ حفظ المهمة</button></div></form></div></div>`;}
// مهمة مربوطة بقضية: رقم القضية والنوع والمكلفون (أمناء السر، يكفي تنفيذ أحدهم) جاهزة، مع قوالب سريعة.
const CASE_TASK_TEMPLATES=[
 ['كتابة خطاب لجهة','إصدار خطاب إلى (الجهة) بشأن القضية رقم {n}، وإرساله للرئيس لاعتماده.'],
 ['طلب إفادة','طلب إفادة من (الجهة) عن (المطلوب) في القضية رقم {n}، ومتابعة ورودها قبل الجلسة.'],
 ['إحالة لخبير أو مقدّر','إعداد خطاب الإحالة إلى (الخبير/الهيئة) في القضية رقم {n} مع المستندات اللازمة.'],
 ['تبليغ الأطراف','تبليغ (الطرف) بموعد الجلسة القادمة في القضية رقم {n} والتأكد من تمام التبليغ.'],
 ['تزويد الأطراف بنسخة','تزويد (الطرف) بنسخة من (المذكرة/المستند) في القضية رقم {n}.'],
];
function openCaseTask(caseId){
 const c=state.cases.find(x=>x.id===caseId);if(!c)return;
 const secretaries=state.profiles.filter(p=>p.is_active&&p.role==='secretary').map(p=>p.id);
 state.editorId=null;state.detailId=null;state.taskEditorId='new';
 state.taskForm={...initialTask(),category:'case',case_number:c.case_number,assigned_to:secretaries,completion_mode:'any',caseTemplates:true};
 render();
}
function applyCaseTaskTemplate(i){
 const f=state.taskForm,t=CASE_TASK_TEMPLATES[i];if(!f||!t)return;
 f.title=`${t[0]} — القضية ${f.case_number}`;f.details=t[1].replace('{n}',f.case_number);
 render();setTimeout(()=>{const d=document.querySelector('[data-task-field="details"]');d?.focus();d?.setSelectionRange(0,0);},50);
}
function openTaskEditor(id='new'){state.editorId=null;state.detailId=null;state.taskEditorId=id;state.taskForm=id==='new'?initialTask():{...state.tasks.find(t=>t.id===id)};render();}
function closeTaskEditor(){state.taskEditorId=null;state.taskForm=null;render();}
const savingTaskForms=new WeakSet();
async function saveTask(){const f=state.taskForm;if(f&&savingTaskForms.has(f))return;if(!f||!f.title?.trim()||f.title.trim().length<3)return notify('اكتب عنوان المهمة على الأقل.','error');const needsProposal=taskNeedsProposal(f,state.taskEditorId==='new');if(needsProposal&&!f.proposed_action?.trim()){ $('#task-proposed-action')?.focus();return notify('أدخل الإجراء المقترح للمهمة.','error');}const due=readHijriPicker('due_date');if(!due.ok)return notify(due.message,'error');f.due_date=due.value;const fields=['title','category','case_number','details','due_date','priority'];if(needsProposal)fields.push('proposed_action');const original=state.tasks.find(task=>task.id===state.taskEditorId);const payload=Object.fromEntries(fields.map(k=>[k,savedText(f[k],original?.[k])]));payload.due_date=payload.due_date||null;const editorId=state.taskEditorId,author=actorId(),isNew=editorId==='new';
 if(isNew&&!f.assigned_to.length){document.querySelector('[data-task-recipient]')?.focus();return notify('اختر من توجه إليه المهمة.','error');}
 if(isNew){payload.assigned_to=f.assigned_to;payload.completion_mode=f.assigned_to.length>1?(f.completion_mode||'any'):'all';}
 savingTaskForms.add(f);
 try{if(DEMO){const old=state.tasks.find(x=>x.id===state.taskEditorId),v={...old,...payload,id:isNew?uid():old.id,status:old?.status||'open',created_by:old?.created_by||actorId(),updated_by:actorId(),created_at:old?.created_at||new Date().toISOString(),updated_at:new Date().toISOString()};if(isNew)v.task_assignments=f.assigned_to.map(id=>({task_id:v.id,assignee_id:id,assignee_name:profileName(id),assigned_at:v.created_at}));state.tasks=isNew?[v,...state.tasks]:state.tasks.map(x=>x.id===v.id?v:x);demoEvent(`${state.profile.display_name} ${isNew?'أضاف':'عدّل'} مهمة: ${v.title}`);closeTaskEditor();notify('تم حفظ المهمة في المعاينة.','success');return;}
  if(isNew)f.id??=crypto.randomUUID();
  const res=isNew
   ?await state.client.rpc('save_directed_task',{p_task:{...payload,id:f.id}})
   :await state.client.from('tasks').update(payload).eq('id',editorId).select('id').single();
  if(res.error)throw res.error;
  if(actorId()!==author||state.taskForm!==f)return;
  if(isNew){state.screen='tasks';state.focusedTaskId=null;state.taskFilter='sent';state.taskSearch='';}
  closeTaskEditor();
  await loadAll();
  notify('تم حفظ المهمة وظهرت في الحسابات المشتركة.','success');
 }catch(e){
  if(actorId()===author&&state.taskForm===f){
   const message=e.message==='task_already_saved'?'حُفظت هذه المهمة في محاولة سابقة. افتحها من حساب المكلف أو القاضي لمراجعتها.':
    e.code==='42501'?'تعذّر حفظ المهمة بصلاحيات هذا الحساب.':'تعذّر حفظ المهمة: '+e.message;
   notify(message,'error');
  }
 }finally{savingTaskForms.delete(f);}
}
async function deleteTaskPermanently(button){
 if(!isSubmissionRecipient()||button.disabled)return;
 const id=button.dataset.taskDelete;
 const task=state.tasks.find(item=>item.id===id);
 if(!task||!window.confirm(`حذف «${task.title}» نهائيًا مع سجل تنفيذها وإشعاراتها؟ لا يمكن التراجع.`))return;
 button.disabled=true;
 try{
  const {error}=await state.client.rpc('delete_task_permanently',{p_task:id});
  if(error)throw error;
  ++loadSequence;
  state.tasks=state.tasks.filter(item=>item.id!==id);
  expandedTaskCards.delete(id);
  if(state.focusedTaskId===id)state.focusedTaskId=null;
  await loadAll();
  notify('حُذفت المهمة نهائيًا.','success');
 }catch{notify('تعذّر حذف المهمة.','error');}
 finally{button.disabled=false;}
}
async function changeTaskAssignment(button){
 if(DEMO||button.disabled)return;
 button.disabled=true;
 try{
  const {error}=await state.client.rpc('change_task_assignment',{
   p_task:button.dataset.taskId,p_assignee:button.dataset.assignee,p_action:button.dataset.taskTransition
  });
  if(error)throw error;
  await loadAll();
  const message=button.dataset.taskTransition==='execute'?(isJudge()?'أُنجزت المهمة.':(profileRole(state.tasks.find(t=>t.id===button.dataset.taskId)?.created_by)==='judge'||!state.tasks.find(t=>t.id===button.dataset.taskId)?'سُجّل التنفيذ وأُشعر القاضي للتأكيد.':'سُجّل التنفيذ وأُشعر مرسل المهمة.')):
   button.dataset.taskTransition==='confirm'?'تم تأكيد الإنجاز.':'أُعيدت المهمة للموظف للاستكمال.';
  notify(message,'success');
 }catch{notify('تعذّر تحديث حالة المهمة.','error');}
 finally{button.disabled=false;}
}
function exportTasksPng(){
 const tasks=state.tasks.filter(t=>myAssignment(t)&&!myAssignment(t).executed_at).slice(0,65);
 if(!tasks.length)return notify('لا توجد مهام مفتوحة لتصدير صورتها.','error');
 try{
  const w=1100,h=320+tasks.length*250,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.direction='rtl';
  ctx.fillStyle='#f2f7f5';ctx.fillRect(0,0,w,h);ctx.fillStyle='#087967';ctx.fillRect(0,0,w,15);ctx.textAlign='right';ctx.font='bold 43px "Thmanyah Sans", Tahoma, Arial, sans-serif';ctx.fillText('تنظيم أعمال الدائرة الرابعة',w-65,91);ctx.font='25px "Thmanyah Sans", Tahoma, Arial, sans-serif';ctx.fillStyle='#59796c';ctx.fillText('قائمة المتابعة • المهام غير المنجزة',w-65,136);
  roundRect(ctx,65,168,w-130,70,8,'#087967');ctx.fillStyle='#fff';ctx.font='bold 26px "Thmanyah Sans", Tahoma, Arial, sans-serif';ctx.fillText(latinDigits(`${tasks.length} مهام تحتاج متابعة`),w-90,212);
  let y=258;for(const [i,t] of tasks.entries()){
   roundRect(ctx,65,y,w-130,224,9,'#fff');ctx.strokeStyle='#dcebe5';ctx.lineWidth=1;ctx.strokeRect(65,y,w-130,224);ctx.fillStyle='#087967';ctx.font='bold 25px "Thmanyah Sans", Tahoma, Arial, sans-serif';ctx.fillText(latinDigits(`${i+1}. ${short(t.title,68)}`),w-88,y+41);
   ctx.fillStyle='#718b81';ctx.font='20px "Thmanyah Sans", Tahoma, Arial, sans-serif';ctx.fillText(latinDigits(`النوع: ${taskCategories[t.category]||'متابعة'} | الأولوية: ${priorityNames[t.priority]||'عادية'}${t.case_number?' | رقم القضية: '+short(t.case_number,20):''}`),w-88,y+80);
   ctx.fillStyle='#325e52';drawWrapped(ctx,short(t.details||'لا توجد تفاصيل إضافية',240),w-88,y+119,w-185,28,{size:19,max:2});
   ctx.fillStyle='#7d988e';ctx.font='19px "Thmanyah Sans", Tahoma, Arial, sans-serif';ctx.fillText(latinDigits(`أضافها: ${short(profileName(t.created_by),34)}${t.due_date?' | المطلوب: '+hijri(t.due_date):''}`),w-88,y+190);y+=250;
  }
  ctx.fillStyle='#607d74';ctx.font='18px "Thmanyah Sans", Tahoma, Arial, sans-serif';ctx.textAlign='center';ctx.fillText('قائمة متابعة داخلية — يلزم التحقق من الأعمال في نظامها الأصلي',w/2,h-30);
  canvas.toBlob(blob=>{if(!blob)return notify('تعذر إنشاء الصورة.','error');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`مهام-الدائرة-الرابعة-${todayRiyadh()}.png`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),12000);notify('تم تجهيز صورة قائمة المهام.','success');},'image/png');
 }catch(e){notify('تعذر إخراج الصورة: '+e.message,'error');}
}
function isReportApproved(){return !!state.reportApprovals.find(r=>r.session_date===state.filterDate&&r.approved_at);}
async function approveReport(){if(!isJudge())return notify('اعتماد التقرير متاح للقاضي فقط.','error');const all=listForDate();if(!all.length||all.some(x=>x.status!=='approved'))return notify('اعتمد جميع ملخصات القضايا أولًا.','error');if(!confirm('هل راجعت قضايا هذا التاريخ وتريد اعتماد التقرير قبل حفظ صورته؟'))return;
 try{if(DEMO){state.reportApprovals=state.reportApprovals.filter(x=>x.session_date!==state.filterDate);state.reportApprovals.push({session_date:state.filterDate,approved_at:new Date().toISOString(),approved_by:actorId(),case_count:all.length});demoEvent(`${state.profile.display_name} اعتمد تقرير جلسات ${state.filterDate}`);render();return;}const {error}=await state.client.from('report_approvals').upsert({session_date:state.filterDate,approved_at:new Date().toISOString(),case_count:all.length},{onConflict:'session_date'});if(error)throw error;await loadAll();notify('تم اعتماد التقرير ويمكن حفظ الصورة.','success');}catch(e){notify('تعذّر اعتماد التقرير: '+e.message,'error');}}
function refreshDiwanNotifications(){
 const header=app.querySelector('.topbar');
 const bell=header?.querySelector('.notification-bell');
 if(!bell)return;
 bell.querySelector('.notif-count')?.remove();
 if(state.unreadCount){
  const count=document.createElement('span');
  count.className='notif-count';
  count.textContent=state.unreadCount;
  bell.append(count);
 }
 header.querySelector('.notif-pop')?.remove();
 if(state.showNotifs)header.insertAdjacentHTML('beforeend',renderNotifPopup());
}

// ===== مراجعة جلسات اليوم (المطابقة مع تقاضي) =====
const reviewState={date:null,snapshots:{},recon:{},checks:[],fuOther:null,fuBusy:null,loaded:false,busy:false};
async function loadReview(){
 if(DEMO||!state.client)return;
 const [s,r,fc]=await Promise.all([state.client.from('taqadi_day_snapshots').select('*'),state.client.from('session_reconciliations').select('*'),state.client.rpc('followup_checks')]);
 if(!fc.error)reviewState.checks=fc.data||[];
 reviewState.snapshots=Object.fromEntries((s.data||[]).map(x=>[x.session_date,x]));
 reviewState.recon=Object.fromEntries((r.data||[]).map(x=>[x.session_date,x]));
 reviewState.loaded=true;reviewState.at=Date.now();
 if(state.screen==='review'||(state.screen==='cases'&&state.casesView==='sheet'))render();
}
function reviewDays(){return fiveWorkdays();}
// ===== قبل تأكيد الجلسات: القضايا المرفوعة لورود إفادة جهة أو تقرير خبير =====
const fuPending=date=>reviewState.checks.filter(x=>x.session_date===date&&(!x.status||x.status==='waiting')).length;
function followupChecksBlock(date){
 const list=reviewState.checks.filter(x=>x.session_date===date);if(!list.length)return '';
 const pend=fuPending(date);
 return `<section class="fu-checks ${pend?'':'all-done'}" aria-label="قضايا بانتظار جهة"><div class="fu-checks-head"><b>قضايا رُفعت بانتظار جهة</b><span>${pend?`حدّد حالة ${pend===1?'قضية واحدة':pend===2?'قضيتين':casesWord(pend)} قبل التأكيد`:'✓ حُدّدت جميعها'}</span></div>${list.map(fuItem).join('')}</section>`;
}
function fuItem(x){
 const fem=x.kind==='info',done=x.status&&x.status!=='waiting',busy=reviewState.fuBusy===x.case_id;
 const btn=(st,label)=>`<button type="button" class="fu-btn ${x.status===st||(st==='other'&&reviewState.fuOther===x.case_id)?'on':''}" data-fu-set="${esc(x.case_id)}|${esc(x.kind)}|${st}" ${busy?'disabled':''}>${label}</button>`;
 const other=reviewState.fuOther===x.case_id||x.status==='other';
 return `<div class="fu-item ${done?'done':''}"><div class="fu-q"><span class="fu-time">${esc(tm(x.session_time))}</span>${caseNumberButton(x.case_number)}<span class="fu-text">${fem?'رُفعت لورود إفادة جهة. هل وردت؟':'رُفعت لأعمال الخبرة. هل ورد تقرير الخبير؟'}</span></div>
 <div class="fu-btns">${btn('arrived',fem?'وردت':'ورد')}${btn('no_reply',fem?'لم ترد':'لم يرد')}${btn('other','أخرى')}</div>
 ${other?`<form class="fu-note" data-fu-note="${esc(x.case_id)}|${esc(x.kind)}"><input class="input" name="note" maxlength="300" required placeholder="اكتب الحالة باختصار" value="${esc(x.status==='other'?x.note||'':'')}"><button class="btn btn-soft" type="submit" ${busy?'disabled':''}>حفظ</button></form>`:''}</div>`;
}
async function setFollowupCheck(caseId,kind,status,note=''){
 const item=reviewState.checks.find(x=>x.case_id===caseId);if(!item||reviewState.fuBusy)return;
 if(needsReply(kind,status)){openReplyPrompt(caseId,kind,note,()=>{item.status=status;render();void loadAll({background:true});});return;}
 reviewState.fuBusy=caseId;render();
 const {error}=await state.client.rpc('set_case_followup',{p_case_id:caseId,p_kind:kind,p_status:status,p_note:latinDigits(note)});
 reviewState.fuBusy=null;
 if(error){notify('تعذّر الحفظ: '+error.message,'error');render();return;}
 item.status=status;item.note=note;if(reviewState.fuOther===caseId)reviewState.fuOther=null;
 render();void loadAll({background:true});
}
document.addEventListener('click',e=>{const b=e.target.closest?.('[data-fu-set]');if(!b)return;const [id,kind,st]=b.dataset.fuSet.split('|');if(st==='other'){reviewState.fuOther=id;render();document.querySelector(`[data-fu-note^="${CSS.escape(id)}|"] input`)?.focus();return;}void setFollowupCheck(id,kind,st);});
document.addEventListener('submit',e=>{const f=e.target.closest?.('[data-fu-note]');if(!f)return;e.preventDefault();const [id,kind]=f.dataset.fuNote.split('|');const note=String(new FormData(f).get('note')||'').trim();if(note)void setFollowupCheck(id,kind,'other',note);});
function reviewRows(date){
 const snap=reviewState.snapshots[date];
 const org=state.cases.filter(c=>c.session_date===date&&!c.deleted_at);
 const byNum=new Map(org.map(c=>[c.case_number,c]));
 const rows=[];
 for(const it of (snap?.items||[])){
  const c=byNum.get(it.case_number);byNum.delete(it.case_number);
  const orgTime=c?String(c.session_time||'').slice(0,5):null;
  const kind=!c?'missing':orgTime!==it.time?'time':'ok';
  rows.push({num:it.case_number,taqadi:it.time,org:orgTime,kind,missing:it.missing||[],status:it.status});
 }
 for(const c of byNum.values())rows.push({num:c.case_number,taqadi:null,org:String(c.session_time||'').slice(0,5),kind:'extra',missing:[]});
 return rows.sort((a,b)=>String(a.taqadi||a.org).localeCompare(String(b.taqadi||b.org)));
}
function reviewPage(){
 const days=reviewDays();
 if(!days.includes(reviewState.date))reviewState.date=days.find(d=>reviewState.snapshots[d])||days[0];
 const date=reviewState.date,snap=reviewState.snapshots[date],rows=reviewRows(date);
 const orgCount=state.cases.filter(c=>c.session_date===date&&!c.deleted_at).length;
 const issues=rows.filter(r=>r.kind!=='ok').length;
 const recon=reviewState.recon[date];
 const confirmed=recon&&snap&&recon.snapshot_fetched_at===snap.fetched_at&&!issues;
 const label={ok:'مطابقة',missing:'ناقصة في المنظم',time:'الوقت مختلف',extra:'غير موجودة في تقاضي'};
 const tabs=`<div class="workday-tabs" role="group" aria-label="اختيار اليوم">${days.map(d=>{const weekday=new Intl.DateTimeFormat('ar-SA',{numberingSystem:'latn',weekday:'long',timeZone:'UTC'}).format(new Date(`${d}T12:00:00Z`));const p=hijriParts(d);const sn=reviewState.snapshots[d],rc=reviewState.recon[d];const st=!sn?'لم تُسحب':rc&&rc.snapshot_fetched_at===sn.fetched_at&&!reviewRows(d).some(r=>r.kind!=='ok')?'✓ مؤكدة':'بانتظار التأكيد';return `<button type="button" data-review-day="${d}" aria-pressed="${d===date}" class="workday-tab ${d===date?'active':''}"><b>${weekday}</b><span>${p.day} ${HIJRI_MONTHS[p.month-1]}</span><small>${st}</small></button>`;}).join('')}</div>`;
 const body=!reviewState.loaded?'<div class="empty"><b>جارٍ التحميل…</b></div>':!snap?`<div class="empty"><div class="empty-icon">▤</div><b>لم تُسحب جلسات هذا اليوم من تقاضي بعد</b><p>تظهر المقارنة بعد تشغيل «بدء» في أداة تقاضي.</p></div>`:`
  <div class="review-counts"><div class="stat"><div class="stat-label">في تقاضي</div><div class="stat-number">${snap.items.length}</div></div><div class="stat"><div class="stat-label">في المنظم</div><div class="stat-number">${orgCount}</div></div><div class="stat ${issues?'review-bad':'review-good'}"><div class="stat-label">ناقص أو مختلف</div><div class="stat-number">${issues}</div></div></div>
  <p class="hint">آخر سحب من تقاضي: ${stamp(snap.fetched_at)}</p>${followupChecksBlock(date)}
  <div class="review-table" role="table" aria-label="مقارنة الجلسات"><div class="review-row review-head" role="row"><span>رقم القضية</span><span>وقت تقاضي</span><span>وقت المنظم</span><span>الحالة</span></div>
  ${rows.map(r=>`<div class="review-row review-${r.kind}" role="row"><span>${caseNumberButton(r.num)}</span><span dir="ltr">${esc(r.taqadi?tm(r.taqadi):'—')}</span><span dir="ltr">${esc(r.org?tm(r.org):'—')}</span><span>${label[r.kind]}${r.kind==='missing'&&r.missing.length?`<small>تعذر استخراج: ${esc(r.missing.join('، '))}</small>`:''}</span></div>`).join('')}</div>
  <div class="review-foot">${confirmed?`<div class="review-confirmed">✓ أكّد المطابقة ${esc(recon.confirmed_by_name)} · ${stamp(recon.confirmed_at)}</div>`:`<button class="btn btn-primary" data-action="confirm-review" ${issues||fuPending(date)||reviewState.busy?'disabled':''}>✓ تأكيد مطابقة الجلسات</button>${issues?'<small class="warning">عالج النقص أو الاختلاف أولًا.</small>':fuPending(date)?'<small class="warning">حدّد حالة القضايا المنتظرة من جهات أعلاه أولًا.</small>':''}`}
  <small class="hint">تأكيد للمراجعة فقط، وليس اعتمادًا قضائيًا للقضايا.</small></div>`;
 return `<div class="eyebrow">المطابقة مع تقاضي</div><h1 class="heading">مراجعة جلسات اليوم</h1><p class="subheading">قارن الجلسات المُدخلة آليًا بقائمة تقاضي، ثم أكّد المطابقة.</p>${tabs}<div class="card review-card">${body}</div>`;
}
async function confirmReview(){
 const date=reviewState.date;if(!date||reviewState.busy)return;
 reviewState.busy=true;render();
 const {error}=await state.client.rpc('confirm_session_reconciliation',{p_date:date});
 reviewState.busy=false;
 if(error)notify(error.message,'error');else notify('تم تأكيد مطابقة الجلسات.','success');
 await loadAll();await loadReview();
}
// جسر أداة تقاضي: تستدعيه إضافة «أرشيف أحكام تقاضي» داخل هذه الصفحة بعد تسجيل الدخول.
window.taqadiBridge={
 version:1,
 extensionLatest:EXTENSION_LATEST,
 // «مساعد تقاضي» يبلّغ إصداره وجهازه، فيظهر للقاضي في الإعدادات إن اختلفت النسخ.
 async reportExtension(device,version){
  if(!state.client||!state.user)return {ok:false};
  const {error}=await state.client.rpc('report_extension',{p_device:String(device||''),p_version:String(version||'')});
  return error?{error:error.message}:{ok:true,latest:EXTENSION_LATEST};
 },
 // نسخة احتياطية كاملة لبيانات المنظم (للقاضي فقط) يحفظها «مساعد تقاضي» في iCloud.
 async backup(){
  if(!state.client||!state.user||!isJudge())return {error:'النسخة الاحتياطية متاحة لحساب القاضي فقط.'};
  touchActivity();
  const {data,error}=await state.client.rpc('export_backup');
  if(!error)systemStatus=null;
  return error?{error:error.message}:{backup:data};
 },
 async status(){
  if(DEMO||!state.client||!state.user||!state.profile?.is_active)return {ready:false};
  touchActivity();
  const {data,error}=await state.client.rpc('taqadi_entry_window');
  if(error)return {ready:false,error:error.message};
  const days=(data||[]).map(x=>typeof x==='string'?x:Object.values(x)[0]).sort();
  return {ready:true,name:state.profile.display_name,days:days.map(iso=>{const p=hijriParts(iso);return {iso,hijri:`${String(p.day).padStart(2,'0')}/${String(p.month).padStart(2,'0')}/${p.year}`};})};
 },
 existing(iso){return state.cases.filter(c=>c.session_date===iso&&!c.deleted_at).map(c=>c.case_number);},
 // قضايا اليوم في المنظم مع حالة ملفها الزمني: هل جلستها السابقة محفوظة في الملف؟
 async existingDetail(iso){
  touchActivity();
  const list=state.cases.filter(c=>c.session_date===iso&&!c.deleted_at);
  const nums=list.map(c=>c.case_number);
  const have=new Set();
  if(nums.length&&state.client){
   const {data,error}=await state.client.from('case_session_history').select('case_number,session_hijri').in('case_number',nums);
   if(error)return {error:error.message};
   for(const r of data||[])have.add(r.case_number+'|'+r.session_hijri);
  }
  const hj=d=>{const p=hijriParts(d);return p?`${String(p.day).padStart(2,'0')}/${String(p.month).padStart(2,'0')}/${p.year}`:'';};
  return list.map(c=>{const prev=c.previous_date?hj(c.previous_date):'';return {case_number:c.case_number,stage:c.stage,previous_hijri:prev,history_ready:!!prev&&have.has(c.case_number+'|'+prev)};});
 },
 // نتائج مسح القضايا القادمة (للقاضي): تُستعمل لإدخال الأيام البعيدة دون الرجوع إلى تقاضي.
 async scanCache(){
  if(!state.client||!state.user||!isJudge())return null;
  touchActivity();
  const today=todayRiyadh();
  const [c,m]=await Promise.all([
   state.client.from('judge_scan_cases').select('case_number,next_date,next_hijri,next_time,end_time,case_type,plaintiffs,defendants,claim,sessions,scanned_at').gte('next_date',today),
   state.client.from('judge_scan_meta').select('*').eq('id',1).maybeSingle()]);
  if(c.error)return {error:c.error.message};
  return {meta:m.data||null,cases:c.data||[]};
 },
 // مسح القضايا القادمة (للقاضي): يحفظ قائمة الجلسات القادمة وسجل كل قضية في مؤشر القضايا.
 async judgeScan(items,meta){
  if(!state.client||!state.user)return {error:'غير مسجل الدخول في المنظم'};
  if(!isJudge())return {error:'المسح متاح لحساب القاضي فقط. سجّل الدخول في المنظم بحساب القاضي.'};
  touchActivity();
  const rows=(items||[]).map(it=>{const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(it.next_hijri||'');return {...it,next_date:m?(fromHijri(+m[3],+m[2],+m[1])||''):''};});
  const {data,error}=await state.client.rpc('judge_scan_import',{p_cases:rows,p_meta:meta||null});
  if(!error)caseInsight=null;
  return error?{error:error.message}:{saved:data};
 },
 // أحكام الاستئناف الجديدة من «مساعد تقاضي»: تُضاف إلى ذاكرة القضايا، والمنقوض منها إلى دروس النقض.
 async archiveSync(rows,lessons){
  if(!state.client||!state.user)return {error:'غير مسجل الدخول في المنظم'};
  if(!isJudge())return {error:'لحساب القاضي فقط'};
  const a=rows?.length?await state.client.rpc('upsert_judge_archive',{rows}):{data:0};
  if(a.error)return {error:a.error.message};
  const l=lessons?.length?await state.client.rpc('upsert_appeal_lessons',{rows:lessons}):{data:0};
  if(l.error)return {error:l.error.message};
  allLessons=null;memoryFlagsKey='';
  return {archive:a.data,lessons:l.data};
 },
 async importHistory(items){
  if(!state.client||!state.user)return {error:'غير مسجل الدخول في المنظم'};
  touchActivity();
  const {data,error}=await state.client.rpc('import_case_history',{p_items:items||[]});
  return error?{error:error.message}:data;
 },
 async requestsMissing(numbers){
  if(!state.client||!state.user)return [];
  const ns=[...new Set((numbers||[]).map(caseDigits).filter(Boolean))];if(!ns.length)return [];
  const {data,error}=await state.client.from('case_requests').select('case_number').in('case_number',ns);
  if(error)return [];
  const have=new Set((data||[]).map(r=>r.case_number));return ns.filter(n=>!have.has(n));
 },
 async reportRun(log){
  if(!state.client||!state.user)return {error:'غير مسجل الدخول'};
  const device=/Windows/i.test(navigator.userAgent)?'Windows':/Mac/i.test(navigator.userAgent)?'Mac':'other';
  const {error}=await state.client.rpc('report_run',{p_device:device,p_log:log||{}});
  return error?{error:error.message}:{ok:true};
 },
 async saveRequests(rows){
  if(!state.client||!state.user)return {error:'غير مسجل الدخول في المنظم'};
  const {data,error}=await state.client.rpc('save_case_requests',{p_rows:rows||[]});
  if(error)return {error:error.message};
  for(const r of rows||[])caseRequests.delete(caseDigits(r.case_number));
  return {saved:data};
 },
 // مرفقات جلسات الغد من «مساعد تقاضي»: ملف PDF واحد لكل قضية في «مرفقاتي» (للقاضي وحده، ويُحذف بعد 5 أيام).
 async attachmentsDone(label){
  if(!state.client||!state.user||!isJudge())return {skipped:true};
  const {data,error}=await state.client.from('judge_attachments').select('case_number,name').like('name','مرفقات تقاضي %').gt('expires_at',new Date().toISOString());
  if(error)return {error:error.message};
  const want=`مرفقات تقاضي ${label}.pdf`,done=new Set(),others=new Set();
  for(const r of data||[])(r.name===want?done:others).add(r.case_number);
  return {done:[...done],others:[...others].filter(n=>!done.has(n))};
 },
 // قضية تغيّر موعد جلستها: يُنقل ملفها السابق إلى الموعد الجديد بدل سحب مرفقاتها من جديد.
 async relabelCaseAttachments(caseNumber,label,sessionIso){
  if(!state.client||!state.user||!isJudge())return {skipped:true};
  const cn=caseDigits(caseNumber);
  const exp=/^\d{4}-\d{2}-\d{2}$/.test(sessionIso||'')?new Date(Date.parse(sessionIso+'T21:00:00Z')+2*864e5).toISOString():null;
  const {data,error}=await state.client.from('judge_attachments').update({name:`مرفقات تقاضي ${label}.pdf`,...(exp?{expires_at:exp}:{})}).eq('case_number',cn).like('name','مرفقات تقاضي %').select('id');
  if(!error)void loadAttachments(true);
  return error?{error:error.message}:{ok:true,moved:(data||[]).length};
 },
 async caseInfo(caseNumber){
  // نص الدعوى والطلبات لصفحة الغلاف في ملف المرفقات (للقاضي وحده).
  if(!state.client||!state.user||!isJudge())return null;
  const n=String(caseNumber||'');if(!/^\d{6,12}$/.test(n))return null;
  let c=(state.cases||[]).filter(x=>x.case_number===n).sort((a,b)=>String(b.session_date||'').localeCompare(String(a.session_date||'')))[0];
  if(!c){const {data}=await state.client.from('cases').select('plaintiffs,defendants,case_type,claim_summary,claim_requests,session_date').eq('case_number',n).order('session_date',{ascending:false}).limit(1);c=data?.[0];}
  return c?{plaintiffs:c.plaintiffs||'',defendants:c.defendants||'',case_type:c.case_type||'',claim:c.claim_summary||'',requests:c.claim_requests||''}:null;
 },
 async saveCaseAttachments(caseNumber,label,b64,sessionIso){
  if(!state.client||!state.user||!isJudge())return {skipped:true};
  touchActivity();
  const cn=caseDigits(caseNumber);if(!cn)return {error:'رقم قضية غير صحيح'};
  const bin=atob(b64),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  const name=`مرفقات تقاضي ${label}.pdf`,path=`${cn}/${crypto.randomUUID()}.pdf`;
  const old=await state.client.from('judge_attachments').select('id,path,size').eq('case_number',cn).like('name','مرفقات تقاضي %');
  // لا يُستبدل ملف سليم بنسخة ناقصة (انقطاع الشبكة أثناء السحب مثلًا): الأصغر كثيرًا من السابق يُترك ويبقى السابق.
  const prev=Math.max(0,...(old.data||[]).map(o=>o.size||0));
  if(prev&&bytes.length<prev*0.6)return {ok:true,kept:true};
  const row=await state.client.from('judge_attachments').insert({case_number:cn,name,path,size:bytes.length,mime:'application/pdf',...(/^\d{4}-\d{2}-\d{2}$/.test(sessionIso||'')?{expires_at:new Date(Date.parse(sessionIso+'T21:00:00Z')+2*864e5).toISOString()}:{})}).select('id').single();
  if(row.error)return {error:row.error.message};
  const up=await state.client.storage.from(ATT_BUCKET).upload(path,new Blob([bytes],{type:'application/pdf'}),{contentType:'application/pdf',upsert:false});
  if(up.error){await state.client.from('judge_attachments').delete().eq('id',row.data.id);return {error:up.error.message};}
  for(const o of old.data||[]){await state.client.storage.from(ATT_BUCKET).remove([o.path]);await state.client.from('judge_attachments').delete().eq('id',o.id);}
  void loadAttachments(true);
  return {ok:true};
 },
 // فهرس «حكم مشابه» من «بيانات الباحث.json» يرفعه «مساعد تقاضي» تلقائيًا عند تغيّره.
 async replaceSimilarIndex(items){
  if(!state.client||!state.user||!isJudge())return {skipped:true};
  const {data,error}=await state.client.rpc('replace_similar_index',{p_items:items||[]});
  if(!error){similarIdx=null;void loadJudgeExtras(true);}
  return error?{error:error.message}:{saved:data};
 },
 // روابط دخول الجلسات (تيمز) من قائمة تقاضي: تُحفظ للقاضي وحده.
 async saveSessionLinks(iso,items){
  if(!state.client||!state.user||!isJudge())return {skipped:true};
  const rows=(items||[]).filter(x=>x&&/^\d{6,12}$/.test(String(x.case_number))&&/^https:\/\//.test(String(x.url)));
  if(!rows.length)return {saved:0};
  const {data,error}=await state.client.rpc('save_session_links',{p_date:iso,p_items:rows});
  if(!error){judgeLinks=null;void loadJudgeExtras(true);}
  return error?{error:error.message}:{saved:data};
 },
 async importDay(iso,items){
  if(!state.client||!state.user)return {error:'غير مسجل الدخول في المنظم'};
  touchActivity();
  const rows=(items||[]).map(it=>{
   let previous_date='';
   const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(it.previous_hijri||'');
   if(m)previous_date=fromHijri(+m[3],+m[2],+m[1])||'';
   return {...it,previous_date};
  });
  const {data,error}=await state.client.rpc('import_taqadi_day',{p_date:iso,p_items:rows});
  if(error)return {error:error.message};
  await loadAll();await loadReview();
  return data;
 }
};
// شاشة البداية: تبقى حتى يكتمل رسم الشعار (نحو ثانيتين)، ثم تتلاشى وتبدأ حركة دخول الواجهة.
let splashReleased=false;
function releaseSplash(){
 if(splashReleased)return;splashReleased=true;
 const splash=document.getElementById('splash');
 setTimeout(()=>{splash?.classList.add('out');document.body.classList.remove('booting');setTimeout(()=>splash?.remove(),800);},Math.max(0,2300-performance.now()));
}
// أثناء الكتابة داخل نافذة (تحضير الجلسة مثلًا) تؤجَّل إعادة الرسم الآتية من التحديث الخلفي حتى يغادر الحقل،
// فلا تقفز الصفحة إلى الأعلى ولا تُغلق لوحة المفاتيح في الآيفون. إعادة الرسم الناتجة عن فعل المستخدم نفسه لا تُؤجَّل.
let renderDeferred=false,userActing=false;
['pointerdown','click','keydown','submit','change'].forEach(t=>document.addEventListener(t,()=>{userActing=true;setTimeout(()=>{userActing=false;},0);},true));
const typingField=el=>!!el&&el.closest?.('.modal')&&(el.matches('textarea,select')||(el.matches('input')&&!/^(checkbox|radio|button|submit|reset|file)$/i.test(el.type)));
document.addEventListener('focusout',()=>{if(!renderDeferred)return;setTimeout(()=>{if(renderDeferred&&!typingField(document.activeElement)){renderDeferred=false;render();}},0);});
function captureScroll(){const m=document.querySelector('.modal');return {win:window.scrollY,detail:state.detailId,modal:m?[m.scrollTop,m.querySelector('.modal-body')?.scrollTop||0,m.closest('.modal-backdrop')?.scrollTop||0]:null};}
function restoreScroll(s){const m=document.querySelector('.modal');if(m&&s.modal&&s.detail===state.detailId){m.scrollTop=s.modal[0];const b=m.querySelector('.modal-body');if(b)b.scrollTop=s.modal[1];const bd=m.closest('.modal-backdrop');if(bd)bd.scrollTop=s.modal[2];}if(Math.abs(window.scrollY-s.win)>2)window.scrollTo(0,s.win);}
function render(){
 if(!userActing&&typingField(document.activeElement)){renderDeferred=true;return;}
 renderDeferred=false;
 // الثيم الرسمي (أبيض + أخضر #15803D + ذهبي): معمّم للجميع (القاضي والموظفين). الصلاحيات وما يظهر لكلٍّ لم تتغيّر.
 document.body.classList.add('theme-judge');
 // نافذة الإفادة: يبقى ما كُتب واختير فيها عند أي تحديث للصفحة.
 const rf=document.getElementById('reply-form'),keep=rf&&{body:rf.elements.body.value,files:rf.elements.file.files};
 const sc=captureScroll();renderInner();restoreScroll(sc);
 const nf=keep&&document.getElementById('reply-form');
 if(nf){nf.elements.body.value=keep.body;if(keep.files?.length){try{const dt=new DataTransfer();for(const f of keep.files)dt.items.add(f);nf.elements.file.files=dt.files;}catch{}}}
}
function renderInner(){releaseSplash();if(!state.viewAsChecked&&state.profile&&(DEMO||state.user)){state.viewAsChecked=true;restoreViewAs();}if(!state.historyDate&&!displayDays().includes(state.filterDate))state.filterDate=displayedWorkday;if(!app)return;if(DEMO&&!state.profile){app.innerHTML=selectUserScreen();return;}if(!DEMO&&!state.user){app.innerHTML=authScreen();bindOrganizerPasskeyLogin();return;}if(!DEMO&&!state.profile&&!state.profileLoaded){app.innerHTML=`<div class="content">${bootSkeleton()}</div>`;return;}if(!DEMO&&!state.profile?.is_active){app.innerHTML=unavailableAccountScreen();return;}if(state.screen==='diwan'&&canShowDiwan(state)&&$('#diwan-slot')&&state.editorId===null&&state.detailId===null&&state.taskEditorId===null&&!bulkEntry){refreshDiwanNotifications();return;}app.innerHTML=shell();updateCurrentSessionHighlight();if(state.screen==='diwan'&&canShowDiwan(state))void mountDiwan(state);if(state.screen==='hearings'){assignmentDays.clear();showHearings();}else void refreshCaseAssignments();}
function selectUserScreen(){return `<div class="choose-screen"><div class="choose-header"><span class="choose-emblem">▦</span><span>${APP_NAME}</span></div><div class="choose-card"><div class="eyebrow">مساحة العمل</div><h1>مرحبًا بك</h1><p>اختر اسمك للدخول، وسيظهر اسمك عند إضافة القضايا والمهام وتعديلها.</p><div class="staff-grid">${STAFF.map(p=>`<button data-person="${esc(p.id)}" class="staff-choice"><span class="staff-avatar">${esc(p.display_name[0])}</span><span><b>${esc(p.display_name)}</b><small>${roleTitle(p.role)}</small></span><span class="staff-arrow">←</span></button>`).join('')}</div><div class="selector-notice">الحفظ الحالي محلي في هذا الجهاز فقط إلى أن تُفعّل قاعدة بيانات مستقلة. اختيار الاسم وحده لا يؤكد هوية الموظف. لا تُدخل معلومات قضائية حقيقية قبل تفعيل الحفظ المشترك المحمي.</div></div><div class="choose-foot">مساحة عمل مستقلة — دون شعار أو انتماء مؤسسي.</div></div>`;}
const loginChoices=[
 ['abdulrahman',STAFF[2].display_name],
 ['yahya',STAFF[1].display_name],
 ['ziyad',STAFF[0].display_name],
];
function authScreen(){
 return `<div class="choose-screen"><div class="choose-header"><span class="choose-emblem">▦</span><span>${APP_NAME}</span></div>
  <div class="choose-card account-card"><h1>تسجيل الدخول</h1>
   <form id="account-login-form">
    <label class="form-label" for="account-name">الاسم</label>
    <select class="input" name="username" id="account-name" autocomplete="username" required>
     <option value="">اختر اسمك</option>${loginChoices.map(([id,name])=>`<option value="${id}">${esc(name)}</option>`).join('')}
    </select>
    <label class="form-label" for="account-password">كلمة المرور</label>
    <input class="input" type="password" name="password" id="account-password" inputmode="numeric" autocomplete="current-password" dir="ltr" required maxlength="128">
    <p class="case-error" role="alert" hidden></p>
    <button type="submit" class="btn btn-primary">دخول</button>
   </form>
   <div id="organizer-passkey-login"></div>
  </div></div>`;
}
const organizerDeviceKey='organizer:ziyad';
let organizerLoginView;

async function invokeOrganizerPasskey(body) {
 const {data,error}=await state.client.functions.invoke('organizer-passkeys',{body});
 if(error)throw error;
 return data;
}

function bindOrganizerPasskeyLogin() {
 organizerLoginView?.abort();
 const username=$('#account-name');
 const container=$('#organizer-passkey-login');
 if(!username || !container || !state.client) return;
 const view=new AbortController();
 organizerLoginView=view;
 let attempt;
 view.signal.addEventListener('abort',()=>attempt?.abort(),{once:true});
 const watcher=new MutationObserver(()=>{if(!container.isConnected)view.abort();});
 watcher.observe(app,{childList:true});
 view.signal.addEventListener('abort',()=>watcher.disconnect(),{once:true});
 function update() {
  attempt?.abort();
  container.replaceChildren();
  if(username.value!=='ziyad')return;
  attempt=new AbortController();
  void addPasskeyUnlock(container,organizerDeviceKey,invokeOrganizerPasskey,async session=>{
   if(state.user || state.authBusy || username.value!=='ziyad')throw Error('login_changed');
   state.authBusy=true;
   try {
    const {error}=await state.client.auth.setSession(session);
    if(error)throw error;
   }finally{state.authBusy=false;}
  },attempt.signal,'organizer');
 }
 username.addEventListener('change',update,{signal:view.signal});
 update();
}

async function loadOrganizerPasskeyAccess() {
 state.organizerPasskeyOwnerUid=null;
 const actor=state.user?.id;
 if (!actor || state.profile?.role!=='judge' || !state.profile.is_active) return;
 try {
  const response=await invokeOrganizerPasskey({action:'list'});
  if (state.user?.id!==actor || !Array.isArray(response?.devices))return;
  state.organizerPasskeyOwnerUid=actor;
  const toolbar=$('.circuit-app .toolbar');
  if (toolbar && !toolbar.querySelector('[data-action="organizer-passkey-settings"]')) {
   toolbar.insertAdjacentHTML('afterbegin',organizerPasskeyButton);
  }
 } catch { /* The standard sign-in remains available independently of passkeys. */ }
}

function showOrganizerPasskeySettings() {
 const actor=state.user?.id;
 if (!actor || state.organizerPasskeyOwnerUid!==actor || state.profile?.role!=='judge' || !state.profile.is_active) return;
 const dialog=document.createElement('dialog');
 dialog.className='organizer-passkey-dialog';
 dialog.setAttribute('aria-label','مفتاح مرور المنظّم');
 dialog.innerHTML=`<div class="section-head"><h2>مفتاح مرور المنظّم</h2>
  <button type="button" class="btn btn-soft">إغلاق</button></div><div class="organizer-passkey-settings"></div>`;
 const view=new AbortController();
 dialog.addEventListener('close',()=>{view.abort();dialog.remove();},{once:true});
 const observer=new MutationObserver(()=>{
  if(!dialog.isConnected){view.abort();return;}
  if(state.user?.id!==actor)dialog.close();
 });
 observer.observe(app,{childList:true});
 view.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
 dialog.querySelector('button').onclick=()=>dialog.close();
 app.append(dialog);
 dialog.showModal();
 const content=dialog.querySelector('.organizer-passkey-settings');
 void addPasskeySettings(content,organizerDeviceKey,body=>{
  if(view.signal.aborted || state.user?.id!==actor)throw Error('session_changed');
  return invokeOrganizerPasskey(body);
 },()=>{},view.signal,'organizer');
 const devices=content.querySelector('details');
 if(devices)devices.open=true;
}

function unavailableAccountScreen(){
 return `<div class="choose-screen"><div class="choose-card account-card"><h1>الحساب غير مخوّل بالدخول</h1>
  <button type="button" class="btn btn-soft" data-action="logout">العودة إلى تسجيل الدخول</button></div></div>`;
}
async function loginAccount(form){
 if(!state.client||state.authBusy)return;
 const {username,password}=form.elements;
 const button=form.querySelector('[type="submit"]');
 const alert=form.querySelector('[role="alert"]');
 state.authBusy=true;
 button.disabled=true;
 alert.hidden=true;
 try{
  const {data,error}=await state.client.functions.invoke('account-login',{
   body:{username:username.value,password:latinDigits(password.value)},
  });
  if(error)throw error;
  const {error:sessionError}=await state.client.auth.setSession(data);
  if(sessionError)throw sessionError;
  password.value='';
 }catch(error){
  const status=error.context?.status;
  alert.textContent=status===429?'محاولات كثيرة. انتظر خمس دقائق ثم أعد المحاولة.'
   :status===401?'تحقق من الاسم وكلمة المرور.':'تعذّر تسجيل الدخول. أعد المحاولة.';
  alert.hidden=false;
  password.focus();
 }finally{
  state.authBusy=false;
  button.disabled=false;
 }
}
function clearPreviousSession(form){
 delete form.previous_parts;
 form.session_number=null;
 form.previous_date=null;
 form.previous_minutes='';
}
function openEditor(id='new',shouldRender=true){
 if(caseSaving)return;
 rememberCaseEntry();
 state.detailId=null;
 casePreparation=null;
 state.showSource=false;
 state.editorId=id;
 bulkEntry=null;
 state.form=getCaseDraft('single:'+id)||(id==='new'?initialForm():{...state.cases.find(x=>x.id===id)});
 if(state.form.stage==='first')clearPreviousSession(state.form);
 if(shouldRender)render();
}
function changeCaseStage(select){
 const row=bulkRowFor(select);
 const form=row||state.form;
 if(!form||!applyCaseStage(form,select))return;
 if(row){
  if(row.stage==='followup')row.expanded=true;
  redrawBulkRows();
 }else render();
 document.getElementById(select.id)?.focus({preventScroll:true});
}
// فتح قضية برقمها: إن كانت في جدول الجلسات فُتحت جلستها الأقرب، وإلا فُتح ملفها من الأرشيف (أحكامها وجلساتها السابقة).
const caseTrail=[];
async function openCaseByNumber(num){
 const n=caseDigits(num);if(!n)return;
 const from=state.detailId!==null?{detail:state.detailId}:archiveCase?{archive:archiveCase.number}:null;
 if(from&&!(from.archive===n))caseTrail.push(from);
 const rows=state.cases.filter(x=>!x.deleted_at&&caseDigits(x.case_number)===n);
 if(rows.length){
  const today=todayRiyadh(),up=rows.filter(x=>x.session_date>=today).sort((a,b)=>a.session_date.localeCompare(b.session_date));
  const pick=up[0]||rows.sort((a,b)=>b.session_date.localeCompare(a.session_date))[0];
  archiveCase=null;await openCaseDetail(pick.id);return;
 }
 if(!isJudge()||!state.client){caseTrail.pop();notify(`القضية ${n} ليست في جدول الجلسات.`);return;}
 state.detailId=null;
 const cur={number:n,loading:true,mem:null,hist:[]};archiveCase=cur;render();
 const [mem,hist]=await Promise.all([state.client.rpc('case_memory',{p_case:n}),state.client.from('case_session_history').select('session_hijri,session_key,minutes,outcome').eq('case_number',n).order('session_key')]);
 if(archiveCase!==cur)return;
 cur.mem=mem.error?null:mem.data;cur.hist=hist.error?[]:(hist.data||[]);cur.loading=false;render();
}
let archiveCase=null;
function archiveModal(){
 const a=archiveCase;if(!a)return '';
 const back=caseTrail.length?'<button type="button" class="btn btn-small btn-soft" data-action="case-back">→ رجوع</button>':'';
 const m=a.mem||{},own=m.own||[],related=(m.related||[]).filter(r=>caseDigits(r.case)!==a.number);
 const ownHtml=own.length?`<div class="detail-field detail-wide"><small>أحكام الدائرة فيها</small><p>${own.map(j=>`${j.kind==='appeal'?`استئناف (${esc(APPEAL_LABEL[j.ruling]||j.ruling)})`:esc(RULING_LABEL[j.ruling]||j.ruling)} · ${hijriDeed(j.deed)} · صك ${esc(latinDigits(j.number))}`).join(' ← ')}</p></div>`:'';
 const hist=a.hist.length?`<div class="detail-field detail-wide history-card"><small>جلساتها · ${a.hist.length}</small><ol class="history-list">${a.hist.map((row,i)=>`<li><div class="history-dot"></div><div class="history-body"><div class="history-head"><b>الجلسة ${dayOrdinal(i+1)}</b><span>${hijriText(row.session_hijri)}</span></div><p>${esc(pii(sessionDecision(row))||'لا يوجد ضبط محفوظ')}</p>${row.minutes?`<details><summary>الضبط كاملًا</summary><div class="source-box">${esc(pii(row.minutes))}</div></details>`:''}</div></li>`).join('')}</ol></div>`:'';
 const rel=related.length?`<div class="detail-field detail-wide memory-card"><small>قضايا مرتبطة بأطرافها</small><ul class="memory-list">${related.map(memoryCaseLine).join('')}</ul></div>`:'';
 const body=a.loading?'<p class="hint">جارٍ تحميل ملف القضية…</p>':(ownHtml+hist+rel)||'<p class="hint">لا يوجد في الأرشيف تفاصيل لهذه القضية.</p>';
 return `<div class="modal-backdrop" data-detail-backdrop><div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>القضية رقم ${caseNumberButton(a.number)}</h2><small>من أرشيف الدائرة · ليست في جدول الجلسات</small></div><div class="toolbar">${back}<button class="icon-button" data-action="close-archive">✕</button></div></div><div class="modal-body"><div class="detail-grid">${body}</div></div></div></div>`;
}
function caseBack(){
 const prev=caseTrail.pop();archiveCase=null;
 if(prev?.detail!==undefined){void openCaseDetail(prev.detail);return;}
 if(prev?.archive){const t=caseTrail.length;void openCaseByNumber(prev.archive).then(()=>{caseTrail.length=t;render();});return;}
 render();
}
// طلبات المدعي كما في صحيفة الدعوى بتقاضي («الطلبات والأسانيد»)، يسحبها «مساعد تقاضي».
const caseRequests=new Map();
async function loadCaseRequests(n){
 n=caseDigits(n);if(!n||!state.client||caseRequests.has(n))return;
 caseRequests.set(n,null);
 const {data}=await state.client.from('case_requests').select('requests').eq('case_number',n).maybeSingle();
 caseRequests.set(n,data?.requests||'');
 const el=$('#case-requests');if(el)el.outerHTML=requestsField(state.cases.find(x=>x.id===state.detailId));
}
function requestsField(c){
 const r=c?caseRequests.get(caseDigits(c.case_number)):'';
 return r?`<div id="case-requests" class="detail-field detail-wide"><small>الطلبات</small><p>${esc(pii(r))}</p></div>`:'<div id="case-requests" hidden></div>';
}
function closeModal(shouldRender=true){
 rememberCaseEntry();
 resetCaseEntry();
 state.detailId=null;
 casePreparation=null;
 state.showSource=false;
 if(shouldRender)render();
}
function discardSingleDraft(){
 if(!state.form||caseSaving||!confirm('حذف مسودة هذه القضية؟'))return;
 storeCaseDraft('single:'+state.editorId,null);
 resetCaseEntry();
 render();
}
async function saveCase(status='approved'){
 if(caseSaving||!state.form)return;
 if(status==='draft'){
  closeModal();
  notify(canStoreCaseDrafts()?'حُفظت المسودة في هذا المتصفح.':'حُفظت المسودة في الصفحة الحالية.','success');
  return;
 }
 const editorId=state.editorId;
 const f=state.form,author=actorId(),editor=$('#case-form');
 const first=showCaseErrors(editor,caseErrors(f,editorId==='new'?(f.submissionRequestId||editorId):editorId));
 if(first){focusCaseField(first);return;}
 const originalCase=state.cases.find(c=>c.id===state.editorId);
 const payload=casePayload(f,undefined,originalCase);
 if(originalCase&&(f.previousSessionDiscarded||f.stage==='first'||originalCase.stage==='first')){
  // Legacy summaries and evidence must not refer to a discarded session.
  Object.assign(payload,{last_session_summary:'',adjournment_reason:'',reason_evidence_quote:'',next_action:'',summary_warning:''});
 }
 payload.status=isSubmissionSender()?'draft':'approved';payload.updated_by=actorId();if(editorId==='new')payload.created_by=author;caseSaving=true;editor.inert=true;state.loading=true;try{if(DEMO){let isNew=state.editorId==='new';const old=state.cases.find(c=>c.id===state.editorId);const doc={...old,...payload,id:isNew?uid():state.editorId,created_at:old?.created_at||new Date().toISOString(),updated_at:new Date().toISOString(),created_by:old?.created_by||actorId()};if(old?.status==='approved'&&JSON.stringify(payload)!==JSON.stringify(Object.fromEntries(Object.keys(payload).map(k=>[k,old[k]])))&&status!=='approved')doc.status='ready';if(status==='approved')doc.approved_by=actorId();state.cases=isNew?[...state.cases,doc]:state.cases.map(x=>x.id===doc.id?doc:x);state.reportApprovals=state.reportApprovals.filter(r=>![doc.session_date,old?.session_date].includes(r.session_date));persistDemo();state.filterDate=doc.session_date;notify('تم الحفظ محليًا في هذه المعاينة.','success');storeCaseDraft('single:'+editorId,null);resetCaseEntry();closeModal();return;}if(isSubmissionSender()){
  f.submissionRequestId??=crypto.randomUUID();
  rememberCaseEntry();
  await saveAndSubmitCases(f.submissionRequestId,[{...payload,id:editorId==='new'?f.submissionRequestId:editorId,clear_previous:Object.hasOwn(payload,'last_session_summary')}],editorId!=='new');
 }else{
  const query=state.client.from('cases');
  const result=editorId==='new'?await query.insert(payload).select('id').single():await query.update(payload).eq('id',editorId).select('id').single();
  if(result.error)throw result.error;
 }if(actorId()!==author||state.form!==f)return;state.historyDate=null;state.filterDate=payload.session_date;notify('حُفظت القضية واعتمدت تلقائيًا.','success');storeCaseDraft('single:'+editorId,null);resetCaseEntry();closeModal();await loadAll();}catch(err){notify(err.message==='case_waiting_for_submission'?'القضية لم تُرسل للقاضي بعد.':'تعذّر الحفظ: '+err.message,'error');}finally{state.loading=false;caseSaving=false;if(editor.isConnected)editor.inert=false;}}
async function softDeleteCase(){const id=state.editorId;if(id==='new')return;if(!window.confirm('هل تريد إزالة هذه القضية من الجدول؟ ستبقى نسخة في سجل المراجعات.'))return;if(DEMO){const c=state.cases.find(x=>x.id===id);state.cases=state.cases.filter(x=>x.id!==id);state.reportApprovals=state.reportApprovals.filter(r=>r.session_date!==c?.session_date);persistDemo();notify('أُزيلت القضية من المعاينة.','success');closeModal();return;}const {error}=await state.client.from('cases').update({deleted_at:new Date().toISOString(),updated_by:state.user.id}).eq('id',id);if(error)return notify(error.message,'error');notify('أُزيلت القضية من العرض.','success');closeModal();await loadAll();}
async function loadProfile(){const {data,error}=await state.client.from('profiles').select('*').eq('id',state.user.id).maybeSingle();if(error)throw error;state.profile=data||null;state.profileLoaded=true;void loadOrganizerPasskeyAccess();void loadDiwanAccess(state).then(()=>{if(state.profile?.is_active&&canShowDiwan(state))render();}).catch(()=>{});}
async function loadSharedCases(){
 const rows=[];
 const pageSize=500;
 for(let offset=0;;offset+=pageSize){
  const {data,error}=await state.client.from('cases').select('*').is('deleted_at',null)
   .order('session_date').order('id').range(offset,offset+pageSize-1);
  if(error)return {error,data:null};
  rows.push(...data);
  if(data.length<pageSize)return {error:null,data:rows};
 }
}
async function loadSessionOutcomes(){
 const rows=[];
 const pageSize=500;
 for(let start=0;;start+=pageSize){
  const {data,error}=await state.client.from('session_outcomes').select('case_key,hearing_date,outcome,is_result,evidence').order('case_key').order('hearing_date').range(start,start+pageSize-1);
  if(error){console.warn('Session outcomes:',error.code);return null;}
  rows.push(...data);
  if(data.length<pageSize)return rows;
 }
}
let lastDataSnapshot = '';
let loadSequence = 0;
// مزامنة خفيفة: بصمة صغيرة لكل جدول، ولا يُعاد تنزيل إلا ما تغيّر. القضايا تُحدَّث صفًا بصف.
let lastFallbackSync=0,syncVersion=null,caseHashes=null,serverCases=null,syncUser=null,lastFullSync=0;
function sortedServerCases(){return [...serverCases.values()].sort((a,b)=>a.session_date<b.session_date?-1:a.session_date>b.session_date?1:a.id<b.id?-1:a.id>b.id?1:0);}
async function syncCases(full){
 const hashes=await state.client.rpc('case_hashes');
 if(full||hashes.error||!serverCases||!caseHashes){
  const all=await loadSharedCases();
  if(all.error)return all;
  serverCases=new Map(all.data.map(c=>[c.id,c]));
  caseHashes=hashes.error?null:new Map(hashes.data.map(x=>[x.id,x.h]));
  return {error:null,data:sortedServerCases()};
 }
 const next=new Map(hashes.data.map(x=>[x.id,x.h]));
 const changed=[...next.keys()].filter(id=>caseHashes.get(id)!==next.get(id)||!serverCases.has(id));
 for(let i=0;i<changed.length;i+=80){
  const {data,error}=await state.client.from('cases').select('*').in('id',changed.slice(i,i+80));
  if(error)return {error,data:null};
  for(const row of data)serverCases.set(row.id,row);
 }
 for(const id of [...serverCases.keys()])if(!next.has(id)||serverCases.get(id).deleted_at)serverCases.delete(id);
 caseHashes=next;
 return {error:null,data:sortedServerCases()};
}
async function loadAll({background=false}={}){if(DEMO){render();return;}if(!state.profile?.is_active)return;void loadAttachments(!background);
 const userId=state.user.id;
 const sequence=++loadSequence;
 if(syncUser!==userId){syncUser=userId;syncVersion=null;caseHashes=null;serverCases=null;lastFullSync=0;}
 const full=Date.now()-lastFullSync>3*60*60e3;
 const v=await state.client.rpc('sync_version');
 const ver=v.error?null:v.data;
 if(!ver&&background){if(Date.now()-lastFallbackSync<120000)return;lastFallbackSync=Date.now();}
 const need=k=>full||!ver||!syncVersion||syncVersion[k]!==ver[k];
 if(background&&ver&&syncVersion&&!full&&!Object.keys(ver).some(k=>ver[k]!==syncVersion[k]))return;
 const small=k=>!background||need(k);
 const skip=Promise.resolve(null);
 const [cases,notifications,profiles,tasks,reports,outcomes,unread,followups]=await Promise.all([
  need('c')||!serverCases?syncCases(full):skip,
  small('n')?state.client.from('notifications').select('*',{count:'exact'}).not('read_at','is',null).order('created_at',{ascending:false}).order('id').limit(state.noticeHistoryLimit||30):skip,
  small('p')?state.client.from('profiles').select('id,display_name,is_active,role'):skip,
  small('t')?state.client.from('tasks').select('*,sent_by_me,task_assignments(*)').is('deleted_at',null).order('created_at',{ascending:false}):skip,
  small('r')?state.client.from('report_approvals').select('*'):skip,
  need('o')?loadSessionOutcomes():skip,
  small('n')?state.client.from('notifications').select('*',{count:'exact'}).is('read_at',null).order('created_at',{ascending:false}).limit(100):skip,
  small('f')?state.client.from('case_followups').select('*'):skip]);
 if(state.user?.id!==userId||sequence!==loadSequence)return;
 const failed=[cases,notifications,profiles,tasks,reports,unread,followups].some(x=>x?.error);
 if(ver&&!failed){syncVersion=ver;if(full)lastFullSync=Date.now();}
 const snapshot=JSON.stringify([cases?.data,notifications?.data,profiles?.data,tasks?.data,reports?.data,outcomes,unread?.data,unread?.count,notifications?.count,followups?.data].map((x,i)=>x??lastSnapParts[i]));
 lastSnapParts=JSON.parse(snapshot);
 const changed=snapshot!==lastDataSnapshot;
 lastDataSnapshot=snapshot;
 if(background&&!changed)return;
 if(outcomes)sessionOutcomes=new Map(outcomes.map(item=>[outcomeKey(item.case_key,item.hearing_date),item]));
 if(cases){if(cases.error)notify('تعذّر تحديث القضايا: '+cases.error.message,'error');else{state.cases=cases.data||[];state._allCases=null;applyViewAsCases();}}
 if(!background||full)void loadCircuitSettings();
 if(tasks){if(tasks.error)notify('تعذّر تحديث المهام: '+tasks.error.message,'error');else state.tasks=sortTasksByRecency(tasks.data||[]);}
 if(reports){if(reports.error)console.warn('Report approvals:',reports.error);else state.reportApprovals=reports.data||[];}
 if(notifications&&unread){if(notifications.error)console.warn('Notifications:',notifications.error);else {
  if(!unread.error){
   state.unreadCount=unread.count??0;
   state.hasMoreNoticeHistory=(notifications.count??0)>(notifications.data?.length??0);
   state.notifications=[...new Map([...(unread.data||[]),...(notifications.data||[]).filter(row=>row.read_at)].map(row=>[row.id,row])).values()];
  }
 }}
 if(profiles&&!profiles.error)state.profiles=profiles.data||[];
 if(followups&&!followups.error)state.followups=new Map((followups.data||[]).map(f=>[f.case_id,f]));
 void loadMemoryFlags();void loadPrepOutcomes();
 if(background&&state.screen==='diwan'){refreshDiwanNotifications();return;}
 if(!background||(!state.form&&!bulkEntry&&!state.taskForm&&!document.activeElement?.closest('#session-outcome-form')))render();
}
let lastSnapParts=[];
// المهمة المعدّلة بعد إنجازها تُعامل كأنها أُرسلت للتو: تصعد لأعلى القائمة عند الجميع.
const taskRecency=t=>{const c=t.created_at||'',r=t.reopened_at||'';return r>c?r:c;};
function sortTasksByRecency(list){return [...list].sort((a,b)=>taskRecency(b).localeCompare(taskRecency(a)));}
async function refreshProfile(){try{await loadProfile();if(state.profile?.is_active)state.booting=true;render();if(state.profile?.is_active){try{await loadAll();}finally{state.booting=false;}render();subscribeChanges();registerPushWorker();openNotificationLink();}}catch(e){state.booting=false;notify(e.message,'error');}}
async function init(){if(DEMO){
  // إزالة جميع بيانات المعاينة القديمة مرة واحدة بعد الترقية.
  if(!localStorage.getItem('fourth-circuit-v3-reset-done')){
    ['fourth-circuit-demo-v2','fourth-circuit-demo-v3-clean','fourth-circuit-demo-profile'].forEach(k=>localStorage.removeItem(k));
    localStorage.setItem('fourth-circuit-v3-reset-done','1');
  }
  const d=safeStored(DEMO_STORE);
  if(d){state.cases=d.cases||[];state.tasks=d.tasks||[];state.notifications=d.notifications||[];state.reportApprovals=d.reportApprovals||[];}else persistDemo();
  const chosen=localStorage.getItem('fourth-circuit-demo-profile');
  state.profile=STAFF.find(p=>p.id===chosen)||null;render();return;}
try{const mod=window.supabase;if(!mod?.createClient)throw new Error('تعذّر تحميل مكتبة الاتصال بأمان');state.client=mod.createClient(CONFIG.supabaseUrl,CONFIG.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true},global:{fetch:meteredFetch}});let {data:{session},error}=await state.client.auth.getSession();if(error)throw error;if(session&&!session.user.is_anonymous&&idleExpired()){await state.client.auth.signOut({scope:'local'});session=null;idleNotice=true;}if(session)touchActivity();if(session?.user.is_anonymous)await state.client.auth.signOut({scope:'local'});state.user=session?.user.is_anonymous?null:session?.user||null;if(state.user){await loadProfile();if(state.profile?.is_active){state.booting=true;render();try{await loadAll();}finally{state.booting=false;}render();subscribeChanges();registerPushWorker();openNotificationLink();}}state.client.auth.onAuthStateChange((_ev,session)=>{if(_ev==='SIGNED_IN')touchActivity();const old=state.user?.id;state.user=session?.user.is_anonymous?null:session?.user||null;if(state.user?.id!==old){assignmentDays.clear();assignmentActor=null;resetCaseEntry();state.detailId=null;casePreparation=null;state.submission=null;state.focusedTaskId=null;if(state.sub){state.client.removeChannel(state.sub);state.sub=null;}state.profile=null;state.profileLoaded=false;state.diwanOwnerUid=null;state.notifications=[];state.unreadCount=0;state.showReadNotices=false;state.noticeHistoryLimit=30;state.hasMoreNoticeHistory=false;state.taskFilter='mine';state.taskStatusFilter='';state.taskPersonFilter='';expandedTaskCards.clear();state.taskSearch='';state.historyDate=null;state.filterDate=displayedWorkday;lastDataSnapshot='';state.initialNotifLoad=true;render();if(state.user){setTimeout(async()=>{await refreshProfile();if(state.profile?.is_active)subscribeChanges();},10);}}});render();if(idleNotice)notify('تم تسجيل الخروج تلقائيًا بعد ساعتين دون استخدام. سجّل الدخول من جديد.');}catch(e){releaseSplash();app.innerHTML=`<div class="empty" style="min-height:90vh"><b>تعذّر تشغيل الموقع</b><p>${esc(e.message)}. تحقق من بيانات الاتصال بالقاعدة والاتصال بالإنترنت.</p></div>`;}}
// حارس الاستهلاك: يحسب ما ينزّله هذا الجهاز يوميًا من القاعدة؛ إن تجاوز الحد يُبطئ التحديث الخلفي فقط (التحديث الفوري عند أي تغيير يبقى كما هو).
const USAGE_KEY='fourth-circuit-usage';
const DAILY_DEVICE_BUDGET=40*1024*1024;
function usageToday(){try{const u=JSON.parse(localStorage.getItem(USAGE_KEY)||'{}');return u.day===todayRiyadh()?u:{day:todayRiyadh(),bytes:0};}catch{return {day:todayRiyadh(),bytes:0};}}
function addUsage(n){if(!(n>0))return;const u=usageToday();u.bytes+=n;try{localStorage.setItem(USAGE_KEY,JSON.stringify(u));}catch{}}
function economyMode(){return usageToday().bytes>DAILY_DEVICE_BUDGET;}
async function meteredFetch(input,init){
 const response=await fetch(input,init);
 const len=Number(response.headers.get('content-length'));
 if(len>0)addUsage(len);else response.clone().arrayBuffer().then(b=>addUsage(b.byteLength)).catch(()=>{});
 return response;
}
let lastBackgroundTick=0;
let backgroundRefreshRunning=false;
async function refreshInBackground(){
 if(backgroundRefreshRunning||!state.profile?.is_active)return;
 backgroundRefreshRunning=true;
 try{await loadAll({background:true});}finally{backgroundRefreshRunning=false;}
}
if(!DEMO){
 window.setInterval(()=>{if(document.visibilityState!=='visible')return;const gap=economyMode()?60000:10000;if(Date.now()-lastBackgroundTick<gap-500)return;lastBackgroundTick=Date.now();refreshInBackground();},10000);
 window.setInterval(()=>{if(!economyMode()||Date.now()%60000<30000)refreshCaseAssignments();},30000);
 document.addEventListener('visibilitychange',refreshCaseAssignments);
 document.addEventListener('visibilitychange',refreshInBackground);
}
function subscribeChanges(){if(state.sub)return;state.sub=state.client.channel('case-team-sync').on('postgres_changes',{event:'*',schema:'public',table:'cases'},refreshInBackground).on('postgres_changes',{event:'*',schema:'public',table:'tasks'},refreshInBackground).on('postgres_changes',{event:'*',schema:'public',table:'task_assignments'},refreshInBackground).on('postgres_changes',{event:'*',schema:'public',table:'report_approvals'},refreshInBackground).on('postgres_changes',{event:'*',schema:'public',table:'case_followups'},refreshInBackground).on('postgres_changes',{event:'*',schema:'public',table:'notifications',filter:`recipient_id=eq.${state.user.id}`},refreshInBackground).subscribe(status=>{if(status==='SUBSCRIBED')refreshInBackground();});}
async function markRead(filters={},redraw=true){
 const actor=actorId();
 const {error}=DEMO?{}:await state.client.rpc('read_circuit_notifications',filters);
 if(actor!==actorId())return false;
 if(error){notify('تعذّر حفظ حالة قراءة الإشعارات.','error');return false;}
 const all=Object.keys(filters).length===0;
 let read=0;
 for(const item of state.notifications){
  if(!item.read_at&&(all||item.id===filters.p_id||item.task_id===filters.p_task&&filters.p_task||item.submission_id===filters.p_submission&&filters.p_submission)){
   item.read_at=new Date().toISOString();read++;
  }
 }
 state.unreadCount=all?0:Math.max(0,(state.unreadCount??0)-read);
 ++loadSequence;
 lastDataSnapshot='';
 if(DEMO)persistDemo();
 if(redraw)render();
 return true;
}
async function enableNotifications(){if(!('Notification' in window))return notify('المتصفح لا يدعم إشعارات الويب بالطريقة الحالية.','error');try{const permission=await Notification.requestPermission();notify(permission==='granted'?'تم السماح بالتنبيهات أثناء عمل الصفحة.':'لم يُسمح بتنبيهات المتصفح.');}catch(e){notify(e.message,'error');}}
function roundRect(ctx,x,y,w,h,r,fill){ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function drawWrapped(ctx,text,x,y,maxWidth,lineH,{size=23,color='#272321',weight='400',max=100}={}){ctx.font=`${weight} ${size}px "Thmanyah Sans", Tahoma, Arial, sans-serif`;ctx.fillStyle=color;ctx.textAlign='right';ctx.direction='rtl';let parts=latinDigits(text||'—').split('\n'),lines=[];for(const part of parts){let line='';for(const word of part.split(/\s+/)){let test=(line?line+' ':'')+word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word;}else line=test;}lines.push(line||' ');}let visible=lines.slice(0,max);if(lines.length>max)visible[visible.length-1]+='…';for(let i=0;i<visible.length;i++)ctx.fillText(visible[i],x,y+i*lineH);return y+visible.length*lineH;}
// تقرير الجلسات كصورة: جدول أفقي مضغوط، سطر واحد لكل قضية.
function buildPosterCanvas(cases){
 const F='"Thmanyah Sans", Tahoma, Arial, sans-serif',S=2,W=1600,P=48,ROW=58,HEAD=230,TH=50,FOOT=70;
 const list=[...cases].sort((x,y)=>String(x.session_time).localeCompare(String(y.session_time)));
 const H=HEAD+TH+list.length*ROW+FOOT;
 const canvas=document.createElement('canvas');canvas.width=W*S;canvas.height=H*S;const ctx=canvas.getContext('2d');ctx.scale(S,S);ctx.direction='rtl';
 const fit=(t,max)=>{t=latinDigits(String(t??'').replace(/\s+/g,' ').trim())||'—';if(ctx.measureText(t).width<=max)return t;while(t.length>1&&ctx.measureText(t+'…').width>max)t=t.slice(0,-1);return t.trim()+'…';};
 // الخلفية والترويسة
 ctx.fillStyle='#f4f8f7';ctx.fillRect(0,0,W,H);
 const g=ctx.createLinearGradient(0,0,W,0);g.addColorStop(0,'#0b6b5a');g.addColorStop(1,'#087967');ctx.fillStyle=g;ctx.fillRect(0,0,W,150);
 ctx.textAlign='right';ctx.fillStyle='#fff';ctx.font=`700 40px ${F}`;ctx.fillText('جلسات الدائرة العامة الرابعة',W-P,72);
 ctx.font=`400 22px ${F}`;ctx.fillStyle='rgba(255,255,255,.85)';ctx.fillText('المحكمة العامة بأبي عريش',W-P,112);
 ctx.textAlign='left';ctx.fillStyle='#fff';ctx.font=`700 30px ${F}`;ctx.fillText(latinDigits(hijriLong(state.filterDate)),P,72);
 ctx.font=`400 22px ${F}`;ctx.fillStyle='rgba(255,255,255,.85)';ctx.fillText(latinDigits(`${list.length} ${list.length>=3&&list.length<=10?'جلسات':'جلسة'}`),P,112);
 const rc=dayApproval(state.filterDate);
 ctx.textAlign='right';ctx.font=`600 21px ${F}`;ctx.fillStyle=rc?'#0c7a5f':'#9a6b12';
 ctx.fillText(rc?`✓ معتمدة من ${shortName(rc.confirmed_by_name||'')||'الموظف المختص'}`:'بانتظار اعتماد الجلسات',W-P,196);
 // الأعمدة (من اليمين)
 const cols=[['م',46,'c'],['الوقت',170,'c'],['رقم القضية',160,'c'],['نوع الدعوى',230,'r'],['الأطراف',370,'r'],['الجلسة',90,'c'],['سبب رفع الجلسة السابقة',258,'r'],['الموظف',180,'r']];
 const xs=[];let x=W-P;for(const c of cols){xs.push([x,c[1]]);x-=c[1];}
 let y=HEAD;roundRect(ctx,P,y,W-2*P,TH,12,'#e3efeb');
 ctx.font=`700 20px ${F}`;ctx.fillStyle='#0b5d4e';
 cols.forEach((c,i)=>{const [r,w]=xs[i];ctx.textAlign=c[2]==='c'?'center':'right';ctx.fillText(c[0],c[2]==='c'?r-w/2:r-12,y+32);});
 y+=TH;
 list.forEach((c,i)=>{
  if(i%2===0)roundRect(ctx,P,y+3,W-2*P,ROW-6,10,'#ffffff');
  const first=c.stage==='first',n=Number(c.session_number);
  const prior=priorOutcome(c);
  const reason=first?(c.struck_before?'سبق شطبها':'—'):(prior?.outcome?String(prior.outcome).replace(/^رفعت\s+/,''):'—');
  const hm=t=>{const [h,m]=String(t||'').split(':').map(Number);return Number.isFinite(h)?`${((h+11)%12)+1}:${String(m||0).padStart(2,'0')}`:'';};const time=c.session_end_time?`${hm(c.session_time)} – ${hm(c.session_end_time)}`:hm(c.session_time);
  const vals=[i+1,time,c.case_number,c.case_type,`${c.plaintiffs||'—'} × ${c.defendants||'—'}`,first?'الأولى':Number.isInteger(n)&&n>1?`${n}`:'لاحقة',pii(reason),/لم يُحدد/.test(assigneeLabel(c))?'—':assigneeLabel(c)];
  cols.forEach((col,k)=>{const [r,w]=xs[k];const center=col[2]==='c';
   ctx.font=`${k===2||k===1?600:400} ${k===4?19:20}px ${F}`;ctx.fillStyle=k===2?'#0b5d4e':k===0?'#8a9894':'#22302c';
   ctx.textAlign=center?'center':'right';ctx.direction=k===1?'ltr':'rtl';ctx.fillText(fit(vals[k],w-22),center?r-w/2:r-12,y+ROW/2+7);ctx.direction='rtl';});
  y+=ROW;});
 ctx.textAlign='center';ctx.font=`400 17px ${F}`;ctx.fillStyle='#7c8b87';
 ctx.fillText(latinDigits(`أعده: ${short(state.profile?.display_name||'',30)} • سبب الرفع مستخلص آليًا من ضبط الجلسة`),W/2,H-28);
 return canvas;}
async function sharePng(){const cases=listForDate().filter(x=>!state.posterApprovedOnly||x.status==='approved');if(!cases.length)return;try{const canvas=buildPosterCanvas(cases);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('تعذّر إنشاء الصورة');const file=new File([blob],`تقرير-القضايا-${state.filterDate}.png`,{type:'image/png'});if(navigator.share && navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'تقرير تنظيم أعمال الدائرة الرابعة'});}else{notify('المشاركة المباشرة غير متاحة في هذا المتصفح؛ استخدم حفظ الصورة ثم أرسلها.');exportPng();}}catch(e){if(e.name!=='AbortError')notify('تعذرت مشاركة الصورة: '+e.message,'error');}}
function exportPng(){const cases=listForDate().filter(x=>!state.posterApprovedOnly||x.status==='approved');if(!cases.length)return notify('لا توجد قضايا لتصديرها.','error');try{const canvas=buildPosterCanvas(cases);canvas.toBlob(blob=>{if(!blob)return notify('لم يتمكن المتصفح من إنشاء الصورة.','error');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`تقرير-القضايا-${state.filterDate}.png`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),12000);notify('تم تجهيز صورة التقرير للحفظ.','success');},'image/png');}catch(e){notify('تعذر حفظ الصورة: '+e.message,'error');}}
document.addEventListener('click',async e=>{{const oc=e.target.closest('[data-open-case]');if(oc&&!e.target.closest('.copy-case-number')){e.preventDefault();void openCaseByNumber(oc.dataset.openCase);return;}const op=e.target.closest('[data-open-party]');if(op){openPartySearch(op.dataset.openParty);return;}const sp=e.target.closest('[data-sort-pick]');if(sp){const mode=daySortMode(),k=sp.dataset.sortPick;daySortPick=k&&currentPick(mode)!==k?{mode,key:k,date:state.historyDate||state.filterDate}:null;render();return;}const ds=e.target.closest('[data-day-sort]');if(ds){daySortPick=null;try{localStorage.setItem(SORT_KEY,ds.dataset.daySort);}catch{}render();return;}}if(!e.target.closest('.copy-case-number')){const ic=e.target.closest('[data-insight-case]');if(ic){openInsightCase(ic.dataset.insightCase,ic.dataset.insightDate);return;}}const va=e.target.closest('[data-view-as-pick],[data-view-as-exit]');if(va){if(va.dataset.viewAsPick)await startViewAs(va.dataset.viewAsPick);else await exitViewAs();return;}const st=e.target.closest('[data-setting]');if(st){applySetting(st.dataset.setting,st.dataset.value);return;}const ws=e.target.closest('[data-week-shift]');if(ws){weeklyEnd=shiftIso(weeklyEnd||weekSaturday(todayRiyadh()),Number(ws.dataset.weekShift));render();return;}if(e.target.matches('[data-detail-backdrop]')){caseTrail.length=0;archiveCase=null;if(state.detailId!==null)closeModal();else render();return;}if(e.target.matches('[data-settings-backdrop]')){state.settingsOpen=false;render();return;}const target=e.target.closest('[data-cases-view],[data-task-ack],[data-case-task],[data-task-template],[data-review-day],[data-task-delete],[data-notice-id],[data-task-transition],[data-copy-case-number],[data-copy-case-field],[data-open-task],[data-open-submission],[data-nav],[data-action],[data-edit],[data-detail],[data-save],[data-stage],[data-person],[data-task-toggle],[data-task-edit],[data-task-filter],[data-day-tab]');if(!target)return;if(target.dataset.casesView){state.casesView=target.dataset.casesView;if(state.casesView==='insight')void loadCaseInsight(true);if(state.casesView==='weekly')void loadWeekly(true);render();return;}if(target.dataset.taskDelete){await deleteTaskPermanently(target);return;}if(target.dataset.caseTask){openCaseTask(target.dataset.caseTask);return;}if(target.dataset.taskAck){await ackTaskDirective(target.dataset.taskAck);return;}if(target.dataset.taskTemplate!==undefined){applyCaseTaskTemplate(Number(target.dataset.taskTemplate));return;}if(target.dataset.noticeId){await openNotice(target.dataset.noticeId);return;}if(target.dataset.taskTransition){await changeTaskAssignment(target);return;}if(target.matches('[data-copy-case-number],[data-copy-case-field]')){void copyCaseNumber(target);return;}if(target.dataset.openTask){void openTaskNotification(target.dataset.openTask);return;}if(target.dataset.openSubmission){void openSubmission(target.dataset.openSubmission);return;}if(target.dataset.dayTab){if(displayDays().includes(target.dataset.dayTab)&&dayOpenToViewer(target.dataset.dayTab)){state.historyDate=null;state.filterDate=target.dataset.dayTab;render();}return;}if(target.dataset.person){const choice=STAFF.find(x=>x.id===target.dataset.person);if(DEMO){state.profile=choice;localStorage.setItem('fourth-circuit-demo-profile',choice.id);notify(`مرحبًا ${choice.display_name}`,'success');render();}return;}if(target.dataset.taskEdit){openTaskEditor(target.dataset.taskEdit);return;}if(target.dataset.taskFilter){state.taskFilter=target.dataset.taskFilter;render();return;}if(target.dataset.nav){navigate(target.dataset.nav);return;}if(target.dataset.reviewDay){reviewState.date=target.dataset.reviewDay;render();return;}if(target.dataset.edit){openEditor(target.dataset.edit);return;}if(target.dataset.detail){caseTrail.length=0;archiveCase=null;void openCaseDetail(target.dataset.detail);return;}if(target.dataset.save){await saveCase(target.dataset.save);return;}if(target.dataset.stage){state.stageFilter=target.dataset.stage;render();return;}const action=target.dataset.action;if(!action)return;switch(action){case 'organizer-passkey-settings':showOrganizerPasskeySettings();break;case 'confirm-review':confirmReview();break;case 'new-case':openEditor();break;case 'case-entry-mode':switchCaseEntry(target.dataset.entryMode);break;case 'close-bulk':case 'discard-bulk':case 'add-bulk-row':case 'bulk-details':case 'remove-bulk-row':bulkAction(action,target);break;case 'discard-case-draft':discardSingleDraft();break;case 'new-task':openTaskEditor();break;case 'close-task-editor':closeTaskEditor();break;case 'approve-report':await approveReport();break;case 'export-tasks':exportTasksPng();break;case 'reload-preparation':void openCaseDetail(state.detailId);break;case 'copy-consult':await copyConsult();break;case 'copy-case':await copyCase();break;case 'back-today':state.historyDate=null;state.filterDate=displayedWorkday;render();break;case 'view-as-menu':state.viewAsMenu=!state.viewAsMenu;state.showNotifs=false;render();break;case 'open-settings':state.settingsOpen=true;state.viewAsMenu=false;state.showNotifs=false;render();break;case 'close-settings':state.settingsOpen=false;render();break;case 'settings-view-as':state.settingsOpen=false;state.viewAsMenu=true;render();break;case 'settings-passkey':state.settingsOpen=false;render();showOrganizerPasskeySettings();break;case 'download-backup':await downloadBackup();break;case 'settings-refresh':state.settingsOpen=false;render();document.querySelector('[data-action="refresh"]')?.click();break;case 'settings-logout':state.settingsOpen=false;render();document.querySelector('.mobile-logout,[data-action="logout"]')?.click();break;case 'print-sheet':window.print();break;case 'reset-view-pin':if(confirm('سيُطلب منك اختيار رمز جديد عند استخدام «عرض بعين الموظف» القادم. متابعة؟')){localStorage.removeItem(viewAsPinKey());notify('أُلغي الرمز السابق.','success');render();}break;case 'reload-insight':caseInsight=null;await loadCaseInsight(true);render();break;case 'close-editor':case 'close-detail':if(!caseSaving){caseTrail.length=0;closeModal();}break;case 'close-archive':archiveCase=null;caseTrail.length=0;render();break;case 'case-back':caseBack();break;case 'toggle-source':state.showSource=!state.showSource;render();break;case 'next-day':state.historyDate=null;state.filterDate=nextWorkday();render();break;case 'delete-case':await softDeleteCase();break;case 'toggle-notifs':state.showNotifs=!state.showNotifs;render();break;case 'mark-read':await markRead();break;case 'notice-history':state.showReadNotices=!state.showReadNotices;render();break;case 'more-notice-history':state.noticeHistoryLimit=(state.noticeHistoryLimit||30)+30;await loadAll();break;case 'inspect-push':await inspectPushDevice();break;case 'local-push-display':await testLocalPushDisplay();break;case 'test-push-worker':await testCasePush(true);break;case 'renew-case-push':await enableCasePush(true);break;case 'test-case-push':await testCasePush();break;case 'enable-case-push':await enableCasePush();break;case 'enable-notifs':await enableNotifications();break;case 'refresh':await loadAll();notify('تم تحديث البيانات من القاعدة.','success');break;case 'logout':state.viewAs=null;state.viewAsChecked=false;try{localStorage.removeItem(VIEW_AS_KEY);}catch{}if(DEMO){resetCaseEntry();state.profile=null;localStorage.removeItem('fourth-circuit-demo-profile');render();}else await signOutAccount();break;case 'toggle-auth':state.authMode=state.authMode==='login'?'signup':'login';render();break;case 'export-png':exportPng();break;case 'share-png':await sharePng();break;}});
document.addEventListener('input',e=>{normalizeNumberInput(e.target);if(e.target.matches('#judge-preparation [name]')){updatePreparationField(e.target);return;}if(e.target.dataset.formField&&e.target.dataset.formField!=='stage'){const row=bulkRowFor(e.target);if(row||state.form){(row||state.form)[e.target.dataset.formField]=e.target.value;rememberCaseEntry();markCaseError(e.target.closest('[data-case-control]'),'');}}if(e.target.dataset.taskField&&state.taskForm){state.taskForm[e.target.dataset.taskField]=e.target.value;}if(e.target.matches('[data-task-search]')){state.taskSearch=e.target.value;const list=$('.tasks-list');if(list)list.innerHTML=visibleTaskRows();}if(e.target.matches('[data-memory-search]')){clearTimeout(memorySearchTimer);const q=e.target.value;memorySearchTimer=setTimeout(()=>void runMemorySearch(q),350);return;}if(e.target.matches('[data-search]')){state.search=e.target.value;const list=$('.cases-list');if(list)list.innerHTML=filteredCases().length?filteredCases().map(c=>caseRow(c,isJudge())).join(''):emptyState();void refreshCaseAssignments();}});
document.addEventListener('toggle',e=>{
 const card=e.target;
 if(!card.isConnected||!card.matches?.('[data-task-card]'))return;
 if(card.open)expandedTaskCards.add(card.dataset.taskCard);
 else expandedTaskCards.delete(card.dataset.taskCard);
},true);
document.addEventListener('change',e=>{
 if(e.target.matches('[data-task-person-filter]')){state.taskPersonFilter=e.target.value;render();return;}
 if(e.target.matches('[data-task-status-filter]')){state.taskStatusFilter=e.target.value;render();return;}
 if(state.taskForm&&e.target.matches('[data-task-all],[data-task-recipient]')){
  const inputs=[...document.querySelectorAll('[data-task-recipient]')];
  if(e.target.matches('[data-task-all]'))inputs.forEach(input=>{input.checked=e.target.checked;});
  state.taskForm.assigned_to=inputs.filter(input=>input.checked).map(input=>input.dataset.taskRecipient);
  syncTaskProposalField();
  $('[data-task-all]').checked=inputs.length>0&&state.taskForm.assigned_to.length===inputs.length;
  const mode=$('[data-task-mode]');if(mode)mode.hidden=state.taskForm.assigned_to.length<2;
  return;
 }
 if(state.taskForm&&e.target.matches('[data-task-mode-input]')){state.taskForm.completion_mode=e.target.value;return;}

 if(e.target.matches('[data-case-time-part]')){updateCaseTime(e.target);return;}
 if(e.target.matches('[data-form-field="stage"]')&&(state.form||bulkEntry)){changeCaseStage(e.target);return;}
 if(e.target.id==='bulk-default-date'&&bulkEntry){bulkEntry.date=e.target.value;rememberCaseEntry();markCaseError(e.target.closest('[data-case-control]'),'');return;}
 if(e.target.matches('[data-previous-sessions]')){state.historyDate=e.target.value||null;state.filterDate=state.historyDate||displayedWorkday;state.search='';state.stageFilter='all';render();return;}
 if(e.target.matches('[data-filter-date]')){if(displayDays().includes(e.target.value)){state.historyDate=null;state.filterDate=e.target.value;render();}else notify('اختر يوم عمل من الأيام الخمسة القادمة.','error');}
 if(e.target.matches('[data-hijri-part]')){
  const fld=e.target.dataset.hijriField;
  if(fld==='previous_date'){const caseForm=bulkRowFor(e.target)||state.form;if(caseForm)updateCaseDatePart(caseForm,e.target);return;}
  const selection=readHijriPicker(fld);
  const form=fld==='previous_date'?state.form:state.taskForm;
  if(selection.ok&&form)form[fld]=selection.value;
  if(!selection.ok && [...document.querySelectorAll(`[data-hijri-field="${fld}"]`)].every(el=>el.value))notify(selection.message,'error');
 }
 if(e.target.matches('[data-approved-only]')){state.posterApprovedOnly=e.target.checked;render();}
});
document.addEventListener('focusout',e=>{
 if(!e.target.matches('[data-bulk-row] [data-case-time-part]'))return;
 const group=e.target.closest('.case-time');
 if(!group.contains(e.relatedTarget))setTimeout(()=>{
  if(group.isConnected&&!group.contains(document.activeElement))reorderBulkRows();
 },0);
});
document.addEventListener('submit',e=>{if(e.target.id==='account-login-form'){e.preventDefault();void loginAccount(e.target);return;}if(e.target.id==='session-outcome-form'){e.preventDefault();void saveSessionOutcome(e.target);return;}if(e.target.id==='judge-preparation'){e.preventDefault();void saveCasePreparation();return;}if(e.target.id==='followup-form'){e.preventDefault();void saveFollowup(e.target,e.submitter);return;}if(e.target.matches('[data-task-note-form]')){e.preventDefault();void submitTaskNote(e.target);return;}if(e.target.id==='bulk-case-form'){e.preventDefault();void saveBulkEntry();}if(e.target.id==='case-form'){e.preventDefault();saveCase('ready');}if(e.target.id==='task-form'){e.preventDefault();saveTask();}});
let hearingsContainer;
let hearingsMount;
function showHearings(){
 const slot=$('#hearings-slot');
 if(!hearingsContainer){
  hearingsContainer=document.createElement('section');
  hearingsContainer.id='hearings-root';
  hearingsContainer.setAttribute('aria-label','توزيع الجلسات');
  hearingsContainer.innerHTML='<p class="hint" role="status">جارٍ فتح توزيع الجلسات…</p>';
 }
 slot.append(hearingsContainer);
 if(hearingsMount)return;
 // توزيع الجلسات: اليوم غير المحفوظ يُعبّأ تلقائيًا بأوقات جلسات المنظم (المطابقة لتقاضي).
 globalThis.__organizerHearings=date=>state.cases.filter(c=>c.session_date===date&&!c.deleted_at&&c.session_time)
  .map(c=>{const [h,m]=String(c.session_time).split(':').map(Number);const hh=Math.min(14,Math.max(8,h||8));const slot={h:hh,m:hh===14?0:Math.min(59,Math.max(0,m||0)),w:(c.stage==='followup'||Number(c.session_number)>=2?Math.max(2,Number(c.session_number)||2):0)+(/ورث[ةه]|المورث|المدعين|المدعى عليهم|المدعيات/.test([c.plaintiffs,c.defendants,c.claim_summary,c.previous_minutes].join(' '))?100:0)};
   if(c.session_end_time){const [eh,em]=String(c.session_end_time).split(':').map(Number);if(eh*60+em>slot.h*60+slot.m&&eh*60+em<=15*60){slot.endH=eh;slot.endM=em;}}
   return slot;})
  .sort((a,b)=>a.h*60+a.m-(b.h*60+b.m));
 // رقم القضية لكل جلسة في جدول التوزيع، بمطابقة الوقت مع جلسات المنظم لذلك اليوم.
 globalThis.__organizerCaseNumbers=(date,hs)=>{const key=t=>{const [h,m]=String(t).split(':').map(Number);const hh=Math.min(14,Math.max(8,h||8));return hh+':'+(hh===14?0:Math.min(59,Math.max(0,m||0)));};const pool=new Map();state.cases.filter(c=>c.session_date===date&&!c.deleted_at&&c.session_time).sort((a,b)=>String(a.session_time).localeCompare(String(b.session_time))||String(a.case_number).localeCompare(String(b.case_number))).forEach(c=>{const k=key(c.session_time);if(!pool.has(k))pool.set(k,[]);pool.get(k).push(c.case_number);});return (hs||[]).map(h=>pool.get(h.h+':'+h.m)?.shift()||'');};
 // الاسم الكامل لمنشئ الجدول في الصورة المحفوظة.
 globalThis.__hearingsCreatorName=name=>{const n=String(name||'');
  if(/الشريف|عبد ?الرحمن/.test(n))return 'عبد الرحمن يحيى علي الشريف';
  if(/بكري|^يحيى/.test(n))return 'يحيى محمد إبراهيم بكري';
  if(/زياد|البابطين/.test(n))return 'زياد بن محمد البابطين';
  return n;};
 hearingsMount=import('./assets/hearings/main.js?v=5.0.53').then(module=>{
  module.mount(hearingsContainer,{
   getToken:async()=>state.client?(await state.client.auth.getSession()).data.session?.access_token??null:null,
   subscribe:listener=>{
    if(!state.client)return ()=>{};
    let activeDevice=state.user?.id;
    const {data:{subscription}}=state.client.auth.onAuthStateChange((event,session)=>{
     if(activeDevice===session?.user.id&&event!=='USER_UPDATED')return;
     activeDevice=session?.user.id;
     setTimeout(listener,0);
    });
    return ()=>subscription.unsubscribe();
   },
   signOut:async()=>{await state.client?.auth.signOut({scope:'local'});navigate('dashboard');}
  });
  hearingsContainer.replaceChildren();
 }).catch(()=>{
  hearingsMount=null;
  hearingsContainer.textContent='تعذّر فتح توزيع الجلسات. اختر القسم مجددًا للمحاولة.';
 });
}
document.addEventListener('change',e=>{const f=e.target.closest?.('[data-leave-form]');if(!f||e.target.tagName!=='SELECT')return;const n=e.target.name[0];leaveDraft[n]={d:+f.elements[n+'d'].value,m:+f.elements[n+'m'].value,y:+f.elements[n+'y'].value};const el=f.querySelector(`[data-dow="${n}"]`);if(el)el.textContent=leaveWeekday(pickedIso(f,n));});
document.addEventListener('submit',e=>{const f=e.target.closest?.('[data-leave-form]');if(!f)return;e.preventDefault();{const a=pickedIso(f,'s'),b=pickedIso(f,'e');if(a&&b&&b>=a&&!confirm(`تسجيل إجازة من ${leaveDay(a)} إلى ${leaveDay(b)}؟`))return;void addLeave(a,b);}});
document.addEventListener('click',e=>{const a=e.target.closest?.('[data-leave-add]');if(a){const [x,y]=a.dataset.leaveAdd.split('|');void addLeave(x,y);return;}const d=e.target.closest?.('[data-leave-del]');if(d&&confirm('حذف هذه الإجازة؟'))void deleteLeave(d.dataset.leaveDel);});
document.addEventListener('change',e=>{const jp=e.target.closest?.('[data-judge-pref]');if(jp&&!state.viewAs)void saveJudgePref(jp.dataset.judgePref,jp.checked);const cs=e.target.closest?.('[data-circuit-setting]');if(cs&&!state.viewAs&&isJudge())void saveCircuitSetting(cs.dataset.circuitSetting,cs.checked);});
window.addEventListener('hashchange',openNotificationLink);
if(location.hash==='#hearings')state.screen='hearings';
init();
window.setInterval(()=>{updateClock();refreshDisplayWorkday();},1000);
// يحدّث سطر الظهر كل 20 ثانية دون إعادة رسم الصفحة.
window.setInterval(()=>{for(const node of document.querySelectorAll('[data-dhuhr-line]')){const t=dhuhrText();if(node.textContent!==t)node.textContent=t;}},20000);
document.addEventListener('toggle',e=>{if(e.target.matches?.('[data-past-sessions]'))pastSessionsOpen=e.target.open;},true);
document.addEventListener('toggle',e=>{if(e.target.matches?.('[data-study-box]')&&e.target.open)void loadStudyCases();},true);
window.setInterval(()=>{
 if(!state.user||state.detailId||state.editorId||state.taskEditorId||!['dashboard','cases'].includes(state.screen))return;
 if(document.activeElement?.matches?.('input,textarea,select'))return;
 const today=todayRiyadh();if(state.filterDate!==today)return;
 const key=state.cases.filter(c=>c.session_date===today&&!c.deleted_at&&sessionEnded(c)).map(c=>c.id).sort().join(',');
 if(key!==pastSessionsKey.split(',').filter(Boolean).sort().join(','))render();
},60000);
document.addEventListener('visibilitychange',refreshDisplayWorkday);
// فتح القضية من لوحة المفاتيح عند التركيز على بطاقتها.
document.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const row=e.target.closest?.('.case-row[data-detail],.sheet-row[data-detail]');if(!row||e.target!==row)return;e.preventDefault();void openCaseDetail(row.dataset.detail);});
// داخل نافذة القضية: Enter يحفظ تحضير الجلسة (إن وُجد) ثم يغلق النافذة ويعود إلى بطاقة القضية في القائمة. Shift+Enter لسطر جديد.
document.addEventListener('keydown',async e=>{
 if(e.key!=='Enter'||e.shiftKey||e.isComposing||state.detailId===null||state.form||state.taskForm)return;
 const field=e.target.closest?.('input,textarea,select');if(!field||!field.closest('.modal'))return;
 e.preventDefault();
 const id=state.detailId;
 if(field.closest('#judge-preparation')&&isJudge()){
  await saveCasePreparation();
  if(casePreparation&&!/تم حفظ/.test(casePreparation.message||''))return;
 }
 if(state.detailId!==id)return;
 closeModal();
 requestAnimationFrame(()=>document.querySelector(`.case-row[data-detail="${CSS.escape(id)}"],.sheet-row[data-detail="${CSS.escape(id)}"]`)?.scrollIntoView({block:'center'}));
});

// تحديث تلقائي: إذا نُشر إصدار أحدث من المنظم أُعيد تحميل الصفحة عند أول لحظة هادئة، فلا يبقى جهاز على نسخة قديمة.
(()=>{
 const mine=(new URL(import.meta.url)).searchParams.get('v');
 if(!mine)return;
 let pending=false;
 const quiet=()=>state.detailId===null&&!state.editingId&&!document.querySelector('.modal-backdrop')&&!(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
 const check=async()=>{
  if(document.hidden&&!pending)return;
  try{
   if(!pending){const html=await (await fetch('index.html?t='+Date.now(),{cache:'no-store'})).text();const live=(html.match(/app\.js\?v=([\d.]+)/)||[])[1];pending=!!live&&live!==mine;}
   if(pending&&quiet())location.reload();
  }catch{}
 };
 setInterval(check,5*60*1000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check();});
})();
