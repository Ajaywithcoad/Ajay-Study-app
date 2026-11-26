/* Ajay Academy Pro — student features (dashboard, player tools, notes, revision, planner, analytics, doubts, premium, profile…)
   Works on top of script.js (Firebase compat). All data lives in Firestore under users/{uid}/…; protected fields (xp, role, premium) are server-controlled. */
(function(){
'use strict';
const AA = window.AA = {};
const $ = id => document.getElementById(id);
const esc = s => escS(s);
const FS = firebase.firestore, TS = FS.Timestamp, FV = FS.FieldValue;
const uc = n => db.collection('users').doc(currentUid).collection(n);
const toDate = v => v && v.toDate ? v.toDate() : (v ? new Date(v) : null);
const dkey = (d=new Date()) => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const daysAgo = n => { const d=new Date(); d.setDate(d.getDate()-n); return d; };
const cfg = () => window.AA_CONFIG || {};
const S = AA.S = { site:{}, charts:{}, cache:null, cacheAt:0, hub:null, player:null, tracker:null };
const fmtMin = m => m>=60 ? Math.floor(m/60)+'h '+Math.round(m%60)+'m' : Math.round(m)+'m';
const pct = (a,b) => b>0 ? Math.round(a*100/b) : 0;
const hashStr = s => { let h=5381; s=String(s||'').toLowerCase().replace(/\s+/g,' ').trim(); for(let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))|0; return (h>>>0).toString(36); };
const safeUrl = u => { try { const x=new URL(u,location.href); return ['https:','http:'].includes(x.protocol)?x.href:''; } catch(_){ return ''; } };
AA.esc = esc;

/* ---------- i18n (UI chrome only; content language comes from the content itself) ---------- */
const I18N = {
 en:{t_dashboard:'🏠 Dashboard',t_continue:'▶ Continue Studying',t_ai:'🤖 AI Study Assistant',t_notes:'📝 My Notes',t_bookmarks:'🔖 Bookmarks',t_mistakes:'✕ Mistake Bank',t_flashcards:'🧠 Flashcards',t_revision:'🔁 Revision',t_planner:'🗓 Planner',t_analytics:'📊 Analytics',t_doubts:'💬 Doubts',t_assignments:'📚 Assignments',t_leaderboard:'🏆 Leaderboard',t_premium:'⭐ Premium',t_help:'❓ Help & Support',t_profile:'👤 Profile & Goals',welcome:'Welcome back',goal:'Today’s goals',streak:'Study streak',days:'days',close:'Close',save:'Save'},
 hi:{t_dashboard:'🏠 डैशबोर्ड',t_continue:'▶ पढ़ाई जारी रखें',t_ai:'🤖 AI स्टडी असिस्टेंट',t_notes:'📝 मेरे नोट्स',t_bookmarks:'🔖 बुकमार्क',t_mistakes:'✕ गलती नोटबुक',t_flashcards:'🧠 फ्लैशकार्ड',t_revision:'🔁 रिवीजन',t_planner:'🗓 प्लानर',t_analytics:'📊 एनालिटिक्स',t_doubts:'💬 डाउट्स',t_assignments:'📚 असाइनमेंट',t_leaderboard:'🏆 लीडरबोर्ड',t_premium:'⭐ प्रीमियम',t_help:'❓ मदद और सपोर्ट',t_profile:'👤 प्रोफ़ाइल और लक्ष्य',welcome:'वापसी पर स्वागत है',goal:'आज के लक्ष्य',streak:'स्टडी स्ट्रीक',days:'दिन',close:'बंद करें',save:'सेव करें'}
};
const lang = () => localStorage.getItem('aa_lang') || 'en';
const t = k => (I18N[lang()]||I18N.en)[k] || I18N.en[k] || k;
AA.t = t;
function applyI18n(){ document.documentElement.lang = lang()==='hi'?'hi':'en'; document.querySelectorAll('[data-i18n]').forEach(e=>{ e.textContent = t(e.dataset.i18n); }); const b=$('aa-lang-btn'); if(b) b.textContent = lang()==='hi'?'EN':'हि'; }
AA.toggleLang = () => { localStorage.setItem('aa_lang', lang()==='hi'?'en':'hi'); applyI18n(); savePref({language:lang()}, true); if(S.hub) AA.openHub(S.hub); };

/* ---------- theme & preferences ---------- */
function applyPrefs(){
  const p = (currentProfile && currentProfile.preferences) || {};
  let th = localStorage.getItem('aa_theme') || (currentProfile&&currentProfile.theme) || 'system';
  const dark = th==='dark' || (th==='system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark?'dark':'light';
  document.documentElement.style.setProperty('--aa-accent', p.accent || '#6366F1'); document.documentElement.style.setProperty('--primary', p.accent || '#6366F1');
  document.documentElement.style.setProperty('--aa-fs', (p.fontSize||16)+'px');
  document.documentElement.dataset.reduced = (p.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches)?'1':'0';
  document.documentElement.dataset.reading = p.readingMode?'1':'0'; document.documentElement.dataset.contrast = p.contrast?'1':'0';
  const f=$('tool-frame'); try{ f && f.contentWindow && f.contentWindow.postMessage({type:'AA_THEME',theme:dark?'dark':'light'},location.origin);}catch(_){}
}
AA.toggleTheme = () => { const cur=document.documentElement.dataset.theme; const n = cur==='dark'?'light':'dark'; localStorage.setItem('aa_theme',n); applyPrefs(); savePref({theme:n}, true); };
async function savePref(obj, topLevel){
  if(!currentUid) return;
  try{
    if(topLevel){ await db.collection('users').doc(currentUid).update(obj); }
    else { const upd={}; Object.keys(obj).forEach(k=>upd['preferences.'+k]=obj[k]); await db.collection('users').doc(currentUid).update(upd); }
  }catch(e){ console.warn('pref save',e); }
}

/* ---------- generic helpers ---------- */
const skeleton = () => '<div class="aa-skel"></div><div class="aa-skel" style="width:70%"></div><div class="aa-skel" style="width:85%"></div>';
const empty = (m,i='✨') => `<div class="aa-empty"><div style="font-size:2rem">${i}</div>${esc(m)}</div>`;
const errBox = e => `<div class="aa-err"><b>Could not load.</b> ${esc(e.code==='failed-precondition'?'A Firestore index is required — open the browser console and click the link Firebase prints, then retry.':(e.message||e))}</div>`;
async function getDocs(q){ const s=await q.get(); const a=[]; s.forEach(d=>a.push({id:d.id,...d.data()})); return a; }
function confirmDo(msg){ return window.confirm(msg); }
function download(name, text, type='application/json'){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type})); a.download=name; document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500); }
function csvEsc(v){ v=v==null?'':String(v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }
AA.download = download; AA.csvEsc = csvEsc;
function drawChart(id, config){ const el=$(id); if(!el) return; if(S.charts[id]) S.charts[id].destroy(); if(!window.Chart){ el.parentNode.innerHTML='<div class="aa-sub">Charts are loading… reopen this tab in a moment (needs internet for Chart.js).</div>'; return; } S.charts[id]=new Chart(el,{...config,options:{responsive:true,maintainAspectRatio:false,...(config.options||{})}}); }
AA.drawChart = drawChart;
function sanitizeHtml(html){
  const allowed=new Set(['B','I','U','STRONG','EM','MARK','UL','OL','LI','H2','H3','P','BR','CODE','PRE','TABLE','TBODY','THEAD','TR','TD','TH','DIV','SPAN','BLOCKQUOTE']);
  const doc=new DOMParser().parseFromString('<div>'+String(html||'')+'</div>','text/html'); const root=doc.body.firstChild;
  (function walk(n){ [...n.childNodes].forEach(c=>{ if(c.nodeType===1){ if(c.tagName==='IMG'){ const src=c.getAttribute('src')||''; const alt=c.getAttribute('alt')||''; [...c.attributes].forEach(a=>c.removeAttribute(a.name)); if(/^https:\/\/firebasestorage\.googleapis\.com\//.test(src)){ c.setAttribute('src',src); c.setAttribute('alt',alt); c.setAttribute('style','max-width:100%'); } else c.remove(); return; } if(!allowed.has(c.tagName)){ c.replaceWith(doc.createTextNode(c.textContent)); return; } [...c.attributes].forEach(a=>c.removeAttribute(a.name)); walk(c); } else if(c.nodeType!==3) c.remove(); }); })(root);
  return root.innerHTML;
}
function renderMath(html){ if(!window.katex) return html; return html.replace(/\$\$([^$]{1,300})\$\$/g,(m,x)=>{ try{ return katex.renderToString(x.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'),{throwOnError:false}); }catch(_){ return m; } }); }
AA.sanitizeHtml = sanitizeHtml;
function hubShell(title, body, extraTop=''){ return `<div class="aa-hub-top"><h2>${title}</h2><div>${extraTop}<button class="aa-btn alt sm" onclick="AA.closeHub()">✕ ${esc(t('close'))}</button></div></div>${body}`; }
function flagOn(k){ const f=S.site.flags||{}; return f[k]!==false; }
AA.flagOn = flagOn;
async function callFn(name, data){ const fns = firebase.app().functions(cfg().functionsRegion||'asia-south1'); const r = await fns.httpsCallable(name)(data||{}); return r.data; }
AA.callFn = callFn;
function fnErr(e){ const m=e && (e.code||'')+''; if(/not-found|unavailable|internal|failed-precondition/.test(m)||/CORS|network|Failed to fetch/i.test(e&&e.message||'')) return 'This feature needs the Cloud Functions backend to be deployed and configured (see README → Cloud Functions). Details: '+(e.message||m); return e.message||String(e); }
AA.fnErr = fnErr;

/* ---------- study log / XP / goals ---------- */
const pendingLog = {};
async function addLog(delta){
  if(!currentUid) return;
  const k=dkey(); const upd={updatedAt:FV.serverTimestamp()}; Object.keys(delta).forEach(f=>upd[f]=FV.increment(delta[f]));
  try{ await uc('studyLog').doc(k).set(upd,{merge:true}); S.cache=null; }catch(e){ console.warn('log',e); }
}
AA.addLog = addLog;
async function awardXp(type, refId){ // server validates + dedupes; client never writes xp
  try{ const r=await callFn('awardXp',{type,refId}); if(r&&r.awarded) showToast('+'+r.awarded+' XP'); }catch(e){ /* functions optional */ }
}
AA.awardXp = awardXp;
function isStudyDay(l){ return l && ((l.sec||0)>=600 || (l.mcqs||0)>=10 || (l.lectures||0)>=1 || (l.focusMin||0)>=10); }
function calcStreak(logs){ let n=0; const d=new Date(); if(!isStudyDay(logs[dkey(d)])) d.setDate(d.getDate()-1); while(isStudyDay(logs[dkey(d)])){ n++; d.setDate(d.getDate()-1); } return n; }
const goals = () => Object.assign({lectures:2,mcqs:25,focusMinutes:60,flashcards:10}, (currentProfile&&currentProfile.dailyGoal)||{});
AA.markingFor = function(cat){
  const P=(S.site.patterns||{})[cat]; if(P&&P.correct!=null) return {correct:Number(P.correct),wrong:Number(P.wrong||0),duration:P.duration,cutoff:P.cutoff,sectionCutoff:P.sectionCutoff};
  const D={SSC:[2,.5],Banking:[1,.25],IBPS:[1,.25],SBI:[1,.25],'RBI Grade B':[1,.25],'SEBI Grade A':[1,.25],'NABARD Grade A':[1,.25],GATE:[1,1/3],NEET:[4,1],JEE:[4,1],UPSC:[2,.66],Railway:[1,1/3],'State Exams':[1,.25],'Insurance Exams':[1,.25],'Computer Science':[1,0],'Current Affairs':[1,.25]};
  const d=D[cat]||[1,0.25]; return {correct:d[0],wrong:d[1]};
};
AA.negativeFor = (q,cat)=>{ const sc=AA.markingFor(cat); if(q.negativeMarks!=null&&q.negativeMarks!=='') return Number(q.negativeMarks); const m=Number(q.marks||sc.correct); return (cat==='GATE'&&m===2)?2/3:sc.wrong; };

/* ---------- hub registry ---------- */
const H = AA.hubs = {};
AA.openHub = async function(name){
  if(!currentUid) return showToast('Please login first.');
  const gate={ai:'ai',doubts:'doubts',leaderboard:'leaderboard',assignments:'assignments',premium:'payments'}[name];
  if(gate && !flagOn(gate)) return showToast('This feature is currently disabled by the admin.');
  const h=H[name]; if(!h) return showToast('Unknown section');
  hideAll(); const box=$('aa-hub'); box.classList.remove('hidden'); box.dataset.hub=name; S.hub=name; S.nonce=(S.nonce||0)+1; const my=S.nonce;
  box.innerHTML=hubShell(esc(h.title()), skeleton()); window.scrollTo({top:0,behavior:'smooth'});
  try{ await h.render(box,my); }catch(e){ console.error(e); if(S.nonce===my) box.innerHTML=hubShell(esc(h.title()), errBox(e)); }
  window.history.pushState(null,null,window.location.href);
};
AA.closeHub = function(){ S.hub=null; S.nonce++; $('aa-hub').classList.add('hidden'); $('aa-hub').innerHTML=''; Object.values(S.charts).forEach(c=>c.destroy()); S.charts={}; renderCategories(); };
const live = my => my===S.nonce;   // guard against late async renders

/* =========================================================
   DASHBOARD
   ========================================================= */
async function loadStats(force){
  if(!force && S.cache && Date.now()-S.cacheAt<45000) return S.cache;
  const from=dkey(daysAgo(364)); const nowTs=TS.now();
  const [logsA, progA, attA, misA, cardsA, tasksA, revA] = await Promise.all([
    getDocs(uc('studyLog').orderBy(FS.FieldPath.documentId()).startAt(from).limit(370)),
    getDocs(uc('progress').orderBy('updatedAt','desc').limit(400)),
    getDocs(uc('attempts').orderBy('createdAt','desc').limit(60)),
    getDocs(uc('mistakes').limit(500)),
    getDocs(uc('flashcards').limit(1000)),
    getDocs(uc('tasks').limit(300)),
    getDocs(uc('revisions').limit(400))
  ]);
  const logs={}; logsA.forEach(l=>logs[l.id]=l);
  const d={logs,progress:progA,attempts:attA,mistakes:misA,cards:cardsA,tasks:tasksA,revisions:revA,now:nowTs};
  d.streak=calcStreak(logs); S.cache=d; S.cacheAt=Date.now(); return d;
}
AA.invalidate = () => { S.cache=null; };
function sumLogs(logs, fromDate, toDateX, f){ let n=0; for(let d=new Date(fromDate); d<=toDateX; d.setDate(d.getDate()+1)){ const l=logs[dkey(d)]; if(l) n+=Number(l[f]||0); } return n; }
function minutesOn(l){ return l ? Math.round(((l.sec||0)/60)+(l.focusMin||0)) : 0; }
function subjectAccuracy(attempts){
  const m={}; attempts.forEach(a=>{ const sub=a.subject||a.category||'General'; const o=m[sub]||(m[sub]={c:0,t:0}); o.c+=a.correct||0; o.t+=(a.correct||0)+(a.wrong||0); });
  return Object.entries(m).filter(([,v])=>v.t>=5).map(([k,v])=>({name:k,acc:pct(v.c,v.t),n:v.t})).sort((a,b)=>a.acc-b.acc);
}
AA.subjectAccuracy = subjectAccuracy;
function learningScore(d){
  const last7=[...Array(7)].filter((_,i)=>isStudyDay(d.logs[dkey(daysAgo(i))])).length;
  const recent=d.attempts.slice(0,5); const acc=recent.length? Math.round(recent.reduce((a,x)=>a+(x.accuracy||0),0)/recent.length):0;
  const done=d.progress.filter(p=>p.completed).length;
  return Math.round(0.4*(last7/7*100)+0.3*acc+0.3*Math.min(100,done/20*100));
}
function productivityToday(d){ const l=d.logs[dkey()]||{}, g=goals(); return Math.min(100, Math.round(Math.min(1,minutesOn(l)/g.focusMinutes)*60+Math.min(1,(l.lectures||0)/g.lectures)*20+Math.min(1,(l.mcqs||0)/g.mcqs)*20)); }
const QUOTES = {en:['Small daily progress beats occasional bursts.','Revise what you learned yesterday before learning something new.','Accuracy first, speed will follow.','A mistake reviewed is a mark earned.','Consistency is your unfair advantage.'],hi:['रोज़ की छोटी प्रगति, कभी-कभी की बड़ी मेहनत से बेहतर है।','नया सीखने से पहले कल का रिवीजन करें।','पहले सटीकता, गति अपने आप आएगी।','सुधारी हुई गलती = कमाया हुआ अंक।','निरंतरता ही आपकी असली ताकत है।']};
function heatmap(logs){
  const cells=[]; const start=daysAgo(7*17-1+new Date().getDay()); // ~17 weeks, aligned to Sunday
  for(let d=new Date(start); d<=new Date(); d.setDate(d.getDate()+1)){ const m=minutesOn(logs[dkey(d)]); const l=m>=120?4:m>=60?3:m>=20?2:m>0?1:0; cells.push(`<i class="${l?'l'+l:''}" title="${dkey(d)}: ${m} min"></i>`); }
  return `<div class="aa-heat">${cells.join('')}</div>`;
}
const WIDGETS = [
 {id:'goals',title:'Today’s goals',render:(d)=>{ const l=d.logs[dkey()]||{}, g=goals(); const row=(n,v,gv,u)=>`<div>${n}: <b>${v}</b> / ${gv} ${u}<div class="aa-bar"><i style="width:${Math.min(100,pct(v,gv))}%"></i></div></div>`; return row('Lectures',l.lectures||0,g.lectures,'')+row('MCQs',l.mcqs||0,g.mcqs,'')+row('Focus',minutesOn(l),g.focusMinutes,'min')+row('Flashcards',l.cards||0,g.flashcards,'')+`<div class="aa-sub">Productivity score today: <b>${productivityToday(d)}</b>/100</div>`; }},
 {id:'overview',title:'Learning overview',render:(d)=>{ const tot=Object.values(d.logs).reduce((a,l)=>a+minutesOn(l),0); const courses=new Set(d.progress.map(p=>(p.exam||'')+'|'+(p.subject||''))); courses.delete('|'); return `<div class="aa-grid compact"><div><div class="aa-stat">${courses.size}</div><div class="aa-sub">Subjects started</div></div><div><div class="aa-stat">${d.progress.filter(p=>p.completed).length}</div><div class="aa-sub">Lectures completed</div></div><div><div class="aa-stat">${d.attempts.length}</div><div class="aa-sub">Tests taken</div></div><div><div class="aa-stat">${fmtMin(tot)}</div><div class="aa-sub">Study time (1 yr)</div></div></div>`; }},
 {id:'xp',title:'XP & level',render:(d)=>{ const xp=currentProfile.xp||0, lv=currentProfile.level||1, next=100*lv*lv, base=100*(lv-1)*(lv-1); return `<div class="aa-stat">Lv ${lv}</div><div class="aa-sub">${xp} XP · next level at ${next}</div><div class="aa-bar"><i style="width:${Math.min(100,pct(xp-base,next-base))}%"></i></div><div class="aa-sub">XP is awarded and verified by the server only.</div>`; }},
 {id:'streak',title:'Streak & score',render:(d)=>`<div class="aa-grid compact"><div><div class="aa-stat">🔥 ${d.streak}</div><div class="aa-sub">${esc(t('days'))} streak</div></div><div><div class="aa-stat">${learningScore(d)}</div><div class="aa-sub">Learning score</div></div></div><div class="aa-sub">A study day = ≥10 min study/focus, or ≥10 MCQs, or ≥1 lecture completed. Logging in alone doesn’t count.</div>`},
 {id:'continue',title:'Continue learning',render:(d)=>{ const p=d.progress.find(x=>!x.completed&&x.url); return p?`<b>${esc(p.title||'Lecture')}</b><div class="aa-sub">${esc([p.exam,p.subject,p.chapter].filter(Boolean).join(' • '))}${p.position?` • resume at ${Math.floor(p.position/60)}:${String(Math.floor(p.position%60)).padStart(2,'0')}`:''}</div><button class="aa-btn sm" onclick="AA.resume('${esc(p.id)}')">▶ Resume</button>`:empty('Nothing in progress yet — open a lecture to begin.','▶'); }},
 {id:'week',title:'This week',render:()=>`<div class="aa-canvas"><canvas id="aa-ch-week"></canvas></div><div class="aa-ctrl"><select id="aa-range" onchange="AA.rangeChart(this.value)"><option value="7">Weekly</option><option value="30">Monthly (30d)</option><option value="365">Yearly (by month)</option></select></div>`},
 {id:'heat',title:'Study heatmap',render:(d)=>heatmap(d.logs)},
 {id:'weak',title:'Weak subject alert',render:(d)=>{ const a=subjectAccuracy(d.attempts); const w=a.filter(x=>x.acc<60).slice(0,3); return w.length?w.map(x=>`<div>⚠ <b>${esc(x.name)}</b> — ${x.acc}% accuracy (${x.n} Qs)</div>`).join('')+'<button class="aa-btn sm alt" onclick="AA.openHub(\'mistakes\')">Open mistake bank</button>':(a.length?'<div class="aa-sub">No weak subjects flagged (below 60%) — nice.</div>':empty('Take a few tests so we can spot weak areas from your real results.','🎯')); }},
 {id:'revision',title:'Today’s revision target',render:(d)=>{ const due=d.cards.filter(c=>toDate(c.dueAt)<=new Date()).length, rev=d.revisions.filter(r=>!r.done&&toDate(r.dueAt)<=new Date()).length, mis=d.mistakes.filter(m=>!m.mastered).length; return `<div>🧠 ${due} flashcards due</div><div>🔁 ${rev} lecture revisions due</div><div>✕ ${mis} unresolved mistakes</div><button class="aa-btn sm" onclick="AA.openHub('revision')">Start revision</button>`; }},
 {id:'tasks',title:'Pending tasks & plan',render:(d)=>{ const p=d.tasks.filter(x=>!x.done).sort((a,b)=>String(a.due||'9').localeCompare(String(b.due||'9'))).slice(0,5); return p.length?p.map(x=>`<div>☐ ${esc(x.title)} <small>${esc(x.due||'')}</small></div>`).join('')+'<button class="aa-btn sm alt" onclick="AA.openHub(\'planner\')">Open planner</button>':empty('No pending tasks. Add some in the planner.','☑'); }},
 {id:'exam',title:'Exam countdown',render:()=>{ const pd=(currentProfile.profileData||{}); if(!pd.examDate) return `<div class="aa-sub">Set your target exam date in Profile & Goals.</div><button class="aa-btn sm alt" onclick="AA.openHub('profile')">Set date</button>`; const left=Math.ceil((new Date(pd.examDate)-new Date())/864e5); return `<div class="aa-stat">${left>0?left:0}</div><div class="aa-sub">days to ${esc(pd.targetExam||'your exam')}${left<=0?' (date passed — update it)':''}</div>`; }},
 {id:'recent',title:'Recent activity',render:(d)=>{ const items=[...d.progress.slice(0,4).map(p=>({t:toDate(p.updatedAt),h:`▶ ${esc(p.title||'Lecture')}`})),...d.attempts.slice(0,4).map(a=>({t:toDate(a.createdAt),h:`📝 Test: ${a.score}/${a.total} (${a.accuracy||0}%)`}))].sort((a,b)=>(b.t||0)-(a.t||0)).slice(0,6); return items.length?items.map(i=>`<div>${i.h} <small>${i.t?i.t.toLocaleDateString():''}</small></div>`).join(''):empty('No activity yet.','🕘'); }},
 {id:'journey',title:'Learning journey',render:(d)=>{ const ms=[]; const done=d.progress.filter(p=>p.completed).length; if(done>=1)ms.push('First lecture completed'); if(done>=10)ms.push('10 lectures completed'); if(d.attempts.length>=1)ms.push('First test taken'); if(d.attempts.length>=10)ms.push('10 tests taken'); if(d.streak>=7)ms.push('7-day streak'); if(d.cards.length>=20)ms.push('20 flashcards created'); return ms.length?ms.map(m=>`<div>🏅 ${esc(m)}</div>`).join(''):empty('Milestones appear as you study.','🏁'); }},
 {id:'motivation',title:'Daily motivation',render:()=>{ const q=QUOTES[lang()==='hi'?'hi':'en']; return `<div style="font-size:1.05rem">“${esc(q[new Date().getDate()%q.length])}”</div>`; }}
];
H.dashboard = {title:()=>t('welcome')+', '+((currentProfile&&currentProfile.name)||'Student'), async render(box,my){
  const [d,ann,courses,banners]=await Promise.all([loadStats(), getDocs(db.collection('announcements').orderBy('createdAt','desc').limit(15)).catch(()=>[]), getDocs(db.collection('courses').where('status','==','published').limit(30)).catch(()=>[]), getDocs(db.collection('siteContent').where('type','==','banner').limit(10)).catch(()=>[])]);
  if(!live(my)) return;
  const prefs=(currentProfile.preferences||{}); const order=(prefs.widgetOrder||[]).filter(id=>WIDGETS.some(w=>w.id===id)); WIDGETS.forEach(w=>{ if(!order.includes(w.id)) order.push(w.id); });
  const hidden=prefs.widgets||{}; const compact=prefs.layout==='compact';
  const live_ann=ann.filter(a=>!a.expiresAt||toDate(a.expiresAt)>new Date()).slice(0,3);
  const rec = recommend(d, courses);
  const extra=[
    {id:'announce',title:'Announcements',html:live_ann.length?live_ann.map(a=>`<div><b>${esc(a.title)}</b><div class="aa-sub">${esc(a.message||'')}</div></div>`).join(''):empty('No announcements.','📢')},
    {id:'recommend',title:'Recommended for you',html:rec}
  ];
  const cards=order.filter(id=>hidden[id]!==false).map(id=>{ const w=WIDGETS.find(x=>x.id===id); return `<div class="aa-card aa-widget ${['week','heat'].includes(id)?'aa-wide':''}" draggable="true" data-w="${id}"><h4>${esc(w.title)}</h4>${w.render(d)}</div>`; });
  extra.forEach(w=>{ if(hidden[w.id]!==false) cards.push(`<div class="aa-card aa-widget" data-w="${w.id}"><h4>${esc(w.title)}</h4>${w.html}</div>`); });
  const custom=[...WIDGETS.map(w=>[w.id,w.title]),...extra.map(w=>[w.id,w.title])].map(([id,tt])=>`<label style="display:inline-flex;gap:4px;margin:3px 10px 3px 0"><input type="checkbox" ${hidden[id]!==false?'checked':''} onchange="AA.toggleWidget('${id}',this.checked)"> ${esc(tt)}</label>`).join('');
  box.innerHTML=hubShell(esc(H.dashboard.title()), `<div class="aa-inline"><button class="aa-btn alt sm" onclick="document.getElementById('aa-custom').classList.toggle('hidden')">⚙ Customize</button><select onchange="AA.setLayout(this.value)"><option value="comfortable" ${compact?'':'selected'}>Comfortable layout</option><option value="compact" ${compact?'selected':''}>Compact layout</option></select><button class="aa-btn alt sm" onclick="AA.openHub('analytics')">📊 Full analytics</button></div><div id="aa-custom" class="aa-card hidden" style="margin-bottom:10px"><b>Show / hide widgets</b> (drag cards to reorder)<div>${custom}</div></div>${banners.filter(b=>b.active).map(b=>`<div class="aa-announcement">${esc(b.title)} ${esc(b.text||'')} ${safeUrl(b.link)?`<a href="${esc(safeUrl(b.link))}" target="_blank" rel="noopener">Open</a>`:''}</div>`).join('')}<div class="aa-grid ${compact?'compact':''}" id="aa-widgets">${cards.join('')}</div>`);
  wireDnD(); AA.rangeChart('7');
}};
function recommend(d, courses){
  const acc=subjectAccuracy(d.attempts); const weak=acc.filter(a=>a.acc<60).map(a=>a.name.toLowerCase());
  const pd=currentProfile.profileData||{}; const target=(pd.targetExam||'').toLowerCase();
  const scored=courses.map(c=>{ let s=0; if(target&&String(c.exam||'').toLowerCase()===target) s+=3; if(weak.some(w=>String(c.name||'').toLowerCase().includes(w)||(c.tags||[]).join(' ').toLowerCase().includes(w))) s+=2; return {c,s}; }).sort((a,b)=>b.s-a.s||(toDate(b.c.createdAt)||0)-(toDate(a.c.createdAt)||0)).slice(0,4);
  if(!scored.length) return empty('Courses published by the admin will show here.','🎓');
  return scored.map(({c,s})=>`<div>🎓 <b>${esc(c.name)}</b> <small>${esc(c.exam||'')} ${c.difficulty?'• '+esc(c.difficulty):''}</small>${s?'<div class="aa-sub">'+(s>=3?'Matches your target exam':'Covers a weak area')+'</div>':''}</div>`).join('');
}
AA.rangeChart = function(v){
  const d=S.cache; if(!d||!$('aa-ch-week')) return; const n=Number(v); let labels=[],data=[];
  if(n===365){ const m={}; Object.entries(d.logs).forEach(([k,l])=>{ const mk=k.slice(0,7); m[mk]=(m[mk]||0)+minutesOn(l)/60; }); labels=Object.keys(m).sort(); data=labels.map(k=>Math.round(m[k]*10)/10); }
  else { for(let i=n-1;i>=0;i--){ const dt=daysAgo(i); labels.push(n<=7?dt.toLocaleDateString(undefined,{weekday:'short'}):dkey(dt).slice(5)); data.push(Math.round(minutesOn(d.logs[dkey(dt)])/6)/10*6); } }
  drawChart('aa-ch-week',{type:'bar',data:{labels,datasets:[{label:n===365?'Hours':'Minutes',data,backgroundColor:'#6366F1'}]},options:{plugins:{legend:{display:false}}}});
};
AA.toggleWidget=(id,on)=>{ const w=Object.assign({}, (currentProfile.preferences||{}).widgets||{}); w[id]=on; savePref({widgets:w}).then(()=>setTimeout(()=>AA.openHub('dashboard'),300)); };
AA.setLayout=l=>{ savePref({layout:l}).then(()=>setTimeout(()=>AA.openHub('dashboard'),300)); };
function wireDnD(){
  const grid=$('aa-widgets'); if(!grid) return; let dragged=null;
  grid.querySelectorAll('.aa-widget[draggable=true]').forEach(el=>{
    el.addEventListener('dragstart',e=>{dragged=el;e.dataTransfer.effectAllowed='move';});
    el.addEventListener('dragover',e=>{e.preventDefault();el.classList.add('drag-over');}); el.addEventListener('dragleave',()=>el.classList.remove('drag-over'));
    el.addEventListener('drop',e=>{ e.preventDefault(); el.classList.remove('drag-over'); if(!dragged||dragged===el) return; const all=[...grid.children]; if(all.indexOf(dragged)<all.indexOf(el)) el.after(dragged); else el.before(dragged); savePref({widgetOrder:[...grid.querySelectorAll('[data-w]')].map(x=>x.dataset.w)}); });
  });
}

/* =========================================================
   PLAYER TOOLS: resume, speed, ±5/10s, theater, PiP, complete, rating, timestamp notes, bookmarks, offline
   ========================================================= */
AA.trackContent = function(){};
let ytApiPromise=null;
function loadYT(){ if(window.YT&&YT.Player) return Promise.resolve(); if(ytApiPromise) return ytApiPromise; ytApiPromise=new Promise(res=>{ const prev=window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady=()=>{prev&&prev();res();}; const s=document.createElement('script'); s.src='https://www.youtube.com/iframe_api'; s.onerror=()=>res(); document.head.appendChild(s); }); return ytApiPromise; }
const P = () => S.player;
const speedPref = () => Number((currentProfile.preferences||{}).playerSpeed||1);
function getPos(){ const p=P(); if(!p) return 0; try{ if(p.yt&&p.yt.getCurrentTime) return p.yt.getCurrentTime()||0; if(p.html5) return p.html5.currentTime||0; }catch(_){} return 0; }
function getDur(){ const p=P(); if(!p) return 0; try{ if(p.yt&&p.yt.getDuration) return p.yt.getDuration()||0; if(p.html5) return p.html5.duration||0; }catch(_){} return 0; }
function seekTo(sec){ const p=P(); if(!p) return; sec=Math.max(0,sec); try{ if(p.yt&&p.yt.seekTo) p.yt.seekTo(sec,true); else if(p.html5) p.html5.currentTime=sec; }catch(_){} }
AA.seek = d => seekTo(getPos()+d);
AA.setSpeed = v => { v=Number(v); const p=P(); try{ if(p&&p.yt&&p.yt.setPlaybackRate) p.yt.setPlaybackRate(v); if(p&&p.html5) p.html5.playbackRate=v; }catch(_){} const sel=$('aa-speed'); if(sel) sel.value=String(v); savePref({playerSpeed:v}); };
function injectControls(){
  const sel=$('aa-speed'); if(sel && !sel.dataset.x){ sel.dataset.x='1'; sel.innerHTML=[0.25,0.5,0.75,1,1.25,1.5,1.75,2].map(x=>`<option value="${x}">${x}x</option>`).join(''); sel.value=String(speedPref()); }
  const bar=document.querySelector('#player-view .resource-bar'); if(!bar||$('aa-ctrl')) return;
  const d=document.createElement('div'); d.id='aa-ctrl'; d.className='aa-ctrl';
  d.innerHTML=`<button onclick="AA.seek(-10)" title="Back 10s (←/J)">⏪10</button><button onclick="AA.seek(-5)">⏪5</button><button onclick="AA.seek(5)">5⏩</button><button onclick="AA.seek(10)" title="Forward 10s (→/L)">10⏩</button><button onclick="AA.theater()" title="Theater (T)">▭ Theater</button><button onclick="AA.fullscreen()" title="Fullscreen (F)">⛶</button><button onclick="AA.pip()">PiP</button><button onclick="AA.markComplete()" id="aa-done" title="Mark completed (C)">✔ Complete</button><label style="display:flex;gap:4px;align-items:center;font-size:.8rem"><input type="checkbox" id="aa-autonext"> Auto-next</label><select id="aa-rate" onchange="AA.rate(this.value)" aria-label="Rate lecture"><option value="">Rate…</option><option value="5">★★★★★</option><option value="4">★★★★</option><option value="3">★★★</option><option value="2">★★</option><option value="1">★</option></select>`;
  bar.after(d); const panel=document.createElement('div'); panel.id='aa-tsnotes'; panel.className='aa-card hidden'; panel.style.marginTop='10px'; d.after(panel);
  $('aa-autonext').checked=!!(currentProfile.preferences||{}).autoNext; $('aa-autonext').onchange=e=>savePref({autoNext:e.target.checked});
}
AA.onPlayerOpen = function(item){
  stopTracker(true); injectControls();
  const id=item.id||('x'+hashStr((item.link||'')+(item.title||'')));
  const p=S.player={item,id,pending:0,pos:0,dur:0,completed:false,saved:null,yt:null,html5:null,last:Date.now()};
  $('aa-tsnotes')&&$('aa-tsnotes').classList.add('hidden'); const rt=$('aa-rate'); if(rt) rt.value='';
  uc('progress').doc(id).get().then(s=>{ p.saved=s.exists?s.data():{}; p.completed=!!p.saved.completed; if($('aa-done')) $('aa-done').textContent=p.completed?'✔ Completed':'✔ Complete'; if(rt&&p.saved.rating) rt.value=String(p.saved.rating); resumePlayback(p); }).catch(()=>{p.saved={};});
  const h5=$('aa-html5'); if(h5){ p.html5=h5; h5.addEventListener('ended',()=>onEnded()); h5.addEventListener('loadedmetadata',()=>resumePlayback(p)); h5.playbackRate=speedPref(); }
  const yf=$('aa-yt'); if(yf){ loadYT().then(()=>{ if(!window.YT||!YT.Player||S.player!==p) return; p.yt=new YT.Player('aa-yt',{events:{onReady:()=>{ try{p.yt.setPlaybackRate(speedPref());}catch(_){} resumePlayback(p); },onStateChange:e=>{ if(e.data===0) onEnded(); }}}); }); }
  p.timer=setInterval(tick,5000); flushSoon();
  if(window.AA&&item&&item.sec!=='Notes') {} 
};
function resumePlayback(p){ if(p.resumed||!p.saved||S.player!==p) return; const pos=Number(p.saved.position||0); const ready=(p.html5&&p.html5.readyState>0)||(p.yt&&p.yt.seekTo); if(!ready) return; p.resumed=true; if(pos>15&&!p.saved.completed){ seekTo(pos-3); showToast('Resumed from '+Math.floor(pos/60)+':'+String(Math.floor(pos%60)).padStart(2,'0')); } }
function tick(){ const p=P(); if(!p) return; if(document.visibilityState==='visible' && !$('player-view').classList.contains('hidden')){ p.pending+=5; } p.pos=getPos()||p.pos; p.dur=getDur()||p.dur; if(p.dur>60&&p.pos/p.dur>=0.9&&!p.completed) AA.markComplete(true); if(p.pending>=30) flush(); }
function flushSoon(){ /* periodic flush is done by tick; this keeps API symmetrical */ }
async function flush(){
  const p=P(); if(!p||!currentUid) return; const sec=p.pending; p.pending=0; const it=p.item||{};
  const base={title:it.title||'',exam:it.cat||currentCat||'',subject:it.sub||currentSub||'',chapter:it.chap||'',url:it.link||it.notes||'',itemId:p.id,position:Math.floor(p.pos||0),duration:Math.floor(p.dur||0),updatedAt:FV.serverTimestamp(),kind:it.sec==='Notes'?'pdf':'video'};
  try{ if(sec>0){ await Promise.all([uc('progress').doc(p.id).set({...base,watchedSeconds:FV.increment(sec)},{merge:true}), addLog({sec})]); } else await uc('progress').doc(p.id).set(base,{merge:true}); }catch(e){ console.warn('progress',e); }
}
function stopTracker(silent){ const p=P(); if(!p) return; clearInterval(p.timer); p.pos=getPos()||p.pos; p.dur=getDur()||p.dur; const pending=p.pending; if(pending>0||p.pos>0) flush(); try{ p.yt&&p.yt.destroy&&p.yt.destroy(); }catch(_){} S.player=null; }
AA.onPlayerClose = () => stopTracker();
window.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='hidden'&&P()){ P().pos=getPos()||P().pos; flush(); } });
window.addEventListener('pagehide',()=>{ if(P()){ P().pos=getPos()||P().pos; flush(); } });
function onEnded(){ const p=P(); if(!p) return; if(!p.completed) AA.markComplete(true); if($('aa-autonext')&&$('aa-autonext').checked&&currentPlayIndex<currentPlaylist.length-1) setTimeout(()=>playNextVideo(),1200); }
AA.markComplete = async function(auto){
  const p=P(); if(!p||p.completed){ if(!auto&&p) showToast('Already completed'); return; } p.completed=true; if($('aa-done')) $('aa-done').textContent='✔ Completed'; const it=p.item||{};
  try{
    const batch=db.batch(); batch.set(uc('progress').doc(p.id),{title:it.title||'',exam:it.cat||currentCat||'',subject:it.sub||currentSub||'',chapter:it.chap||'',url:it.link||'',itemId:p.id,completed:true,completedAt:FV.serverTimestamp(),position:0,updatedAt:FV.serverTimestamp()},{merge:true});
    [1,3,7,21].forEach((off,i)=>{ const due=new Date(); due.setDate(due.getDate()+off); batch.set(uc('revisions').doc(p.id+'_'+i),{itemId:p.id,title:it.title||'',exam:it.cat||'',subject:it.sub||'',chapter:it.chap||'',url:it.link||'',stage:i,dueAt:TS.fromDate(due),done:false,createdAt:FV.serverTimestamp()}); });
    await batch.commit(); await addLog({lectures:1}); showToast(auto?'Lecture auto-completed ✔ — revision scheduled':'Marked completed — revisions scheduled'); awardXp('lecture',p.id);
  }catch(e){ p.completed=false; showToast('Could not save: '+e.message); }
};
AA.rate = async v => { const p=P(); if(!p||!v) return; try{ await uc('progress').doc(p.id).set({rating:Number(v),updatedAt:FV.serverTimestamp()},{merge:true}); showToast('Rated '+v+'★'); }catch(e){ showToast(e.message); } };
AA.theater = () => { $('player-wrapper').classList.toggle('theater'); };
AA.fullscreen = () => { const w=$('player-wrapper'); if(document.fullscreenElement) document.exitFullscreen(); else if(w.requestFullscreen) w.requestFullscreen(); };
AA.pip = async () => { const v=$('aa-html5'); if(!v) return showToast('Picture-in-picture is available for direct MP4 videos. For YouTube, use the YouTube player’s own PiP/mini-player.'); try{ if(document.pictureInPictureElement) await document.exitPictureInPicture(); else await v.requestPictureInPicture(); }catch(e){ showToast('PiP not supported here'); } };
document.addEventListener('keydown',e=>{
  if($('player-view').classList.contains('hidden')||/INPUT|TEXTAREA|SELECT/.test((e.target||{}).tagName||'')||e.target.isContentEditable||e.ctrlKey||e.metaKey) return;
  const k=e.key.toLowerCase(), p=P(); if(!p) return;
  if(k==='arrowleft'||k==='j'){AA.seek(-10);e.preventDefault();} else if(k==='arrowright'||k==='l'){AA.seek(10);e.preventDefault();}
  else if(k===' '||k==='k'){ try{ if(p.yt){ p.yt.getPlayerState()===1?p.yt.pauseVideo():p.yt.playVideo(); } else if(p.html5){ p.html5.paused?p.html5.play():p.html5.pause(); } }catch(_){} e.preventDefault(); }
  else if(k==='f') AA.fullscreen(); else if(k==='t') AA.theater(); else if(k==='c') AA.markComplete(); else if(k==='b') AA.bookmarkCurrent(); else if(k==='n') AA.openNotes();
  else if(k==='arrowup'||k==='arrowdown'){ const l=[0.25,0.5,0.75,1,1.25,1.5,1.75,2]; const i=Math.max(0,l.indexOf(Number($('aa-speed').value))); AA.setSpeed(l[Math.min(l.length-1,Math.max(0,i+(k==='arrowup'?1:-1)))]); e.preventDefault(); }
  else if(k==='n'&&e.shiftKey) playNextVideo();
});
AA.bookmarkCurrent = async function(){
  const p=P(); const it=(p&&p.item)||currentPlaylist[currentPlayIndex]; if(!it) return showToast('Open a lecture first.'); const id=it.id||('x'+hashStr(it.link||it.title));
  try{ await uc('bookmarks').doc('lec_'+id).set({type:it.sec==='Notes'?'pdf':'lecture',title:it.title||'',itemId:id,url:it.link||it.notes||'',exam:it.cat||currentCat||'',subject:it.sub||currentSub||'',chapter:it.chap||'',position:Math.floor(getPos()||0),createdAt:FV.serverTimestamp()}); showToast('Bookmarked 🔖'); }catch(e){ showToast(e.message); }
};
AA.bookmarkQuestion = async function(){
  const q=examQuestions[currentQIndex]; if(!q) return; const id='q_'+hashStr(q.q);
  try{ await uc('bookmarks').doc(id).set({type:'question',title:String(q.q||'').slice(0,140),itemId:q.id||'',exam:currentCat||'',subject:currentSub||'',chapter:q.chap||'',payload:{q:q.q||'',a:q.a||'',b:q.b||'',c:q.c||'',d:q.d||'',ans:String(q.ans||''),expl:q.expl||'',type:q.type||'mcq',topic:q.topic||'',chap:q.chap||''},createdAt:FV.serverTimestamp()}); showToast('Question bookmarked ☆→★'); $('aa-qbm').textContent='★'; }catch(e){ showToast(e.message); }
};
AA.onQuestion = q => { const b=$('aa-qbm'); if(b) b.textContent='☆'; };
AA.saveOfflineCurrent = async function(){
  const it=(P()&&P().item)||currentPlaylist[currentPlayIndex]; if(!it) return showToast('Open content first.'); const url=safeUrl(it.sec==='Notes'?(it.link||it.notes):(it.notes||it.link));
  if(!url||!('caches' in window)) return showToast('Offline save is not supported for this item.');
  if(/youtu\.?be/.test(url)) { await AA.bookmarkCurrent(); return showToast('YouTube videos cannot be stored offline. Saved a bookmark instead; PDFs/notes can be saved.'); }
  try{ const r=await fetch(url,{mode:'cors',credentials:'omit'}); if(!r.ok) throw new Error('HTTP '+r.status); const c=await caches.open('aa-offline-v1'); await c.put(url,r); showToast('Saved for offline reading ✔'); }
  catch(e){ showToast('The host does not allow an offline copy (CORS). Use the Bookmarks list instead.'); }
};
/* timestamp notes panel inside player */
AA.openNotes = async function(){
  const panel=$('aa-tsnotes'); const p=P(); if(!panel||!p) return showToast('Open a lecture first.'); panel.classList.toggle('hidden'); if(panel.classList.contains('hidden')) return;
  panel.innerHTML=skeleton(); const list=await getDocs(uc('notes').where('itemId','==',p.id)).catch(()=>[]);
  list.sort((a,b)=>(a.timestamp||0)-(b.timestamp||0));
  panel.innerHTML=`<h4>Timestamp notes</h4><div class="aa-inline"><input id="aa-tsn-text" placeholder="Note at current time…" maxlength="500"><button class="aa-btn sm" onclick="AA.addTsNote()">＋ Add @ <span id="aa-tsn-now">now</span></button></div><div class="aa-list" id="aa-tsn-list">${list.map(n=>`<div class="aa-row"><div><a href="#" onclick="AA.seekTo(${Number(n.timestamp)||0});return false"><b>${fmtTs(n.timestamp)}</b></a> ${esc(n.text)}</div><button class="aa-btn sm danger" onclick="AA.delNote('${n.id}',this)">✕</button></div>`).join('')||empty('No timestamp notes yet.','⏱')}</div>`;
  $('aa-tsn-now').textContent=fmtTs(getPos());
};
const fmtTs = s => { s=Math.floor(s||0); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };
AA.seekTo = s => seekTo(s);
AA.addTsNote = async function(){ const p=P(); const tx=($('aa-tsn-text').value||'').trim(); if(!tx) return showToast('Type a note first.'); try{ await uc('notes').add({kind:'ts',itemId:p.id,title:(p.item&&p.item.title)||'',timestamp:Math.floor(getPos()),text:tx.slice(0,500),createdAt:FV.serverTimestamp(),updatedAt:FV.serverTimestamp()}); $('aa-tsnotes').classList.add('hidden'); AA.openNotes(); }catch(e){ showToast(e.message); } };
AA.delNote = async (id,btn) => { await uc('notes').doc(id).delete().catch(e=>showToast(e.message)); if(btn&&btn.closest('.aa-row')) btn.closest('.aa-row').remove(); };
AA.pomodoro = function(){ AA.openFocus(); };

/* Resume / open saved item */
async function openSaved(id, pos){
  const d=await uc('progress').doc(id).get(); const x=d.exists?d.data():null; if(!x||!x.url) return showToast('Item not found.');
  const item={id,title:x.title||'Lecture',link:x.url,sec:x.kind==='pdf'?'Notes':'Lecture',cat:x.exam,sub:x.subject,chap:x.chapter,notes:'',dpp:''};
  currentCat=x.exam||currentCat; currentSub=x.subject||currentSub; openPlayer([item],0);
  const want=pos!=null?pos:x.position; if(want>5) setTimeout(()=>seekTo(want),2500);
}
AA.resume = id => openSaved(id);

/* =========================================================
   EXAM HOOKS: resume, attempts, mistakes, results analysis
   ========================================================= */
let persistT=null;
AA.persistExam = function(){
  clearTimeout(persistT); persistT=setTimeout(()=>{ try{ if(isPracticeMode||!examQuestions.length||$('quiz-view').classList.contains('hidden')) return;
    localStorage.setItem('aa_active_exam',JSON.stringify({uid:currentUid,questions:examQuestions,responses:userResponses,idx:currentQIndex,questionTimes,startedAt:examStartedAt,endsAt:examEndsAt,cat:currentCat,sub:currentSub,sec:currentSec,lang:currentLang,savedAt:Date.now()})); }catch(e){ /* quota */ } },350);
};
function checkResumeExam(){
  try{ const st=JSON.parse(localStorage.getItem('aa_active_exam')||'null'); if(!st) return; if(st.uid!==currentUid||st.endsAt<Date.now()-3600e3){ localStorage.removeItem('aa_active_exam'); return; }
    const b=$('aa-announcement-banner'); b.classList.remove('hidden'); const left=Math.max(0,Math.round((st.endsAt-Date.now())/60000));
    b.innerHTML=`⏱ You have an unfinished test (${st.questions.length} questions, ${left} min left). <button class="aa-btn sm" onclick="AA.resumeExam()">Resume</button> <button class="aa-btn sm alt" onclick="AA.discardExam()">Discard</button>`; }catch(_){}
}
AA.resumeExam = () => { try{ const st=JSON.parse(localStorage.getItem('aa_active_exam')); $('aa-announcement-banner').classList.add('hidden'); resumeExamFromState(st); }catch(e){ showToast('Could not resume: '+e.message); } };
AA.discardExam = () => { localStorage.removeItem('aa_active_exam'); $('aa-announcement-banner').classList.add('hidden'); };
async function upsertMistake(q, selected, extra={}){
  const id=hashStr(q.q); const ref=uc('mistakes').doc(id); const snap=await ref.get();
  const opts={a:q.a||'',b:q.b||'',c:q.c||'',d:q.d||''};
  if(snap.exists){ await ref.update({wrongCount:FV.increment(1),lastWrongAt:FV.serverTimestamp(),mastered:false,streakCorrect:0,selected:Array.isArray(selected)?selected.join(','):String(selected==null?'':selected)}); }
  else { const data={question:q.q||'',options:opts,answer:String(q.ans||''),type:q.type||'mcq',explanation:q.expl||'',selected:Array.isArray(selected)?selected.join(','):String(selected==null?'':selected),exam:currentCat||'',subject:currentSub||q.sub||'',chapter:q.chap||'',topic:q.topic||'',tag:'unclassified',mastered:false,streakCorrect:0,wrongCount:1,qHash:id,createdAt:FV.serverTimestamp(),lastWrongAt:FV.serverTimestamp()}; if(q.image) data.image=q.image; if(q.tolerance!=null) data.tolerance=q.tolerance; Object.assign(data,extra); await ref.set(data); }
}
AA.saveAttempt = async function(sum, wrongItems){
  const attempted=sum.correct+sum.wrong; const acc=pct(sum.correct,attempted);
  try{
    const ref=await uc('attempts').add({score:sum.score,correct:sum.correct,wrong:sum.wrong,skipped:sum.skipped,negative:sum.negative,total:sum.total,accuracy:acc,timeSeconds:sum.timeSeconds,questionTimes:(sum.questionTimes||[]).slice(0,300),category:sum.category,subject:sum.subject,chapter:sum.chapter,sections:sum.sections||{},topics:sum.topics||{},perQ:(sum.perQ||[]).slice(0,300),createdAt:FV.serverTimestamp()});
    const avg=sum.timeSeconds/Math.max(1,sum.total);
    for(const w of wrongItems){ try{ await upsertMistake(w.question,w.selected,{autoTag:(w.timeSec>avg*1.8?'time':'')}); }catch(e){ console.warn('mistake',e); } }
    await addLog({mcqs:attempted,tests:1}); AA.invalidate(); showToast(`Result saved. ${wrongItems.length?wrongItems.length+' wrong answer(s) added to your Mistake Bank.':''}`); awardXp('attempt',ref.id);
  }catch(e){ console.error(e); showToast('Result could not be saved: '+e.message); }
};
AA.savePracticeMistakes = function(){};
AA.onPracticeAnswer = async function(q,r,res){
  addLog({mcqs:1});
  try{
    if(q._mid){ const ref=uc('mistakes').doc(q._mid); if(res.state==='correct'){ const s=await ref.get(); const sc=((s.data()||{}).streakCorrect||0)+1; await ref.update({streakCorrect:sc,mastered:sc>=2,lastReviewedAt:FV.serverTimestamp()}); showToast(sc>=2?'Mastered ✔':'Correct — one more correct answer to master it'); } else if(res.state==='wrong'){ await ref.update({streakCorrect:0,mastered:false,wrongCount:FV.increment(1),lastWrongAt:FV.serverTimestamp()}); } }
    else if(res.state==='wrong'){ await upsertMistake(q,r.selected); }
  }catch(e){ console.warn(e); }
};
AA.decorateResult = function(sum){
  const box=$('aa-result-extra'); if(!box) return; const sc=AA.markingFor(currentCat); const attempted=sum.correct+sum.wrong; const acc=pct(sum.correct,attempted);
  const times=(sum.questionTimes||[]).map((x,i)=>({i,x})).filter(o=>o.x>0); const avg=times.length?Math.round(times.reduce((a,o)=>a+o.x,0)/times.length):0; const fast=times.slice().sort((a,b)=>a.x-b.x)[0], slow=times.slice().sort((a,b)=>b.x-a.x)[0];
  const rows=(m)=>Object.entries(m).map(([k,v])=>`<tr><td data-l="Name">${esc(k)}</td><td data-l="Marks">${v.marks}/${v.full}</td><td data-l="✔">${v.correct}</td><td data-l="✘">${v.wrong}</td><td data-l="–">${v.skipped}</td><td data-l="Acc">${pct(v.correct,v.correct+v.wrong)}%</td><td data-l="Time">${Math.round(v.time/60*10)/10}m</td></tr>`).join('');
  const table=(m,h)=>Object.keys(m).length>1||h==='Section'?`<h4 style="margin:14px 0 6px">${h}-wise performance</h4><div class="aa-table-wrap"><table class="aa-table stack"><thead><tr><th>${h}</th><th>Marks</th><th>✔</th><th>✘</th><th>–</th><th>Accuracy</th><th>Time</th></tr></thead><tbody>${rows(m)}</tbody></table></div>`:'';
  let cut=''; if(sc.cutoff!=null) cut+=`<div class="aa-pill ${sum.score>=sc.cutoff?'ok':'bad'}">Overall cutoff ${sc.cutoff}: ${sum.score>=sc.cutoff?'cleared':'not cleared'}</div>`; if(sc.sectionCutoff!=null){ const fails=Object.entries(sum.sections).filter(([,v])=>v.marks<sc.sectionCutoff).map(([k])=>k); cut+=`<div class="aa-pill ${fails.length?'bad':'ok'}">Sectional cutoff ${sc.sectionCutoff}: ${fails.length?'below in '+esc(fails.join(', ')):'cleared in all'}</div>`; }
  box.innerHTML=`<div style="text-align:left;margin:16px 0"><div class="aa-grid compact"><div class="aa-card"><div class="aa-stat">${acc}%</div><div class="aa-sub">Accuracy (of attempted)</div></div><div class="aa-card"><div class="aa-stat">-${sum.negative}</div><div class="aa-sub">Negative marks</div></div><div class="aa-card"><div class="aa-stat">${avg}s</div><div class="aa-sub">Avg / question</div></div><div class="aa-card"><div class="aa-stat">${Math.round(sum.timeSeconds/60)}m</div><div class="aa-sub">Total time</div></div></div>
  <div class="aa-sub" style="margin-top:8px">${fast?`Fastest: Q${fast.i+1} (${fast.x}s) • `:''}${slow?`Slowest: Q${slow.i+1} (${slow.x}s)`:''}</div>${cut}${table(sum.sections,'Section')}${table(sum.topics,'Topic')}<div id="aa-compare" class="aa-sub" style="margin-top:10px"></div><div class="aa-ctrl"><button onclick="AA.openHub('mistakes')">Open Mistake Bank</button><button onclick="AA.openHub('analytics')">Full analytics</button></div></div>`;
  uc('attempts').orderBy('createdAt','desc').limit(15).get().then(s=>{ const arr=[]; s.forEach(d=>arr.push(d.data())); const prev=arr.find(a=>a.category===sum.category&&a.subject===sum.subject&&a.chapter===sum.chapter&&a.createdAt&&Date.now()-a.createdAt.toMillis()>15000); const el=$('aa-compare'); if(el&&prev){ const d=acc-(prev.accuracy||0); el.innerHTML=`Compared with your previous attempt of this test: score ${prev.score} → ${sum.score}, accuracy ${prev.accuracy||0}% → ${acc}% (<b style="color:${d>=0?'#10b981':'#ef4444'}">${d>=0?'+':''}${d}%</b>).`; } }).catch(()=>{});
};

/* =========================================================
   CONTINUE / NOTES / BOOKMARKS / MISTAKES / FLASHCARDS / REVISION
   ========================================================= */
H.continue = {title:()=>t('t_continue'), async render(box,my){
  const list=await getDocs(uc('progress').orderBy('updatedAt','desc').limit(30)); if(!live(my)) return;
  box.innerHTML=hubShell(esc(t('t_continue')), list.length?`<div class="aa-list">${list.map(p=>{ const pc=p.duration?Math.min(100,pct(p.position||0,p.duration)):0; return `<div class="aa-row"><div><b>${esc(p.title||'Untitled')}</b> ${p.completed?'<span class="aa-pill ok">completed</span>':''}<br><small>${esc([p.exam,p.subject,p.chapter].filter(Boolean).join(' • '))} • ${fmtMin((p.watchedSeconds||0)/60)} watched</small><div class="aa-bar"><i style="width:${p.completed?100:pc}%"></i></div></div><button class="aa-btn sm" onclick="AA.resume('${esc(p.id)}')">${p.completed?'Rewatch':'▶ Resume'}</button></div>`; }).join('')}</div>`:empty('Open any lecture or PDF and it will appear here.','▶'));
}};

/* ---- notes ---- */
const NOTE_COLORS={indigo:'#6366f1',green:'#10b981',amber:'#f59e0b',red:'#ef4444',sky:'#0ea5e9'};
let notesCache=[];
H.notes = {title:()=>t('t_notes'), async render(box,my){
  notesCache=(await getDocs(uc('notes').orderBy('updatedAt','desc').limit(300))).filter(n=>n.kind!=='ts'); if(!live(my)) return;
  box.innerHTML=hubShell(esc(t('t_notes')), `<div class="aa-inline"><input id="nt-q" placeholder="Search notes…" oninput="AA.filterNotes()"><select id="nt-f" onchange="AA.filterNotes()"><option value="active">Active</option><option value="pinned">Pinned</option><option value="archived">Archived</option></select><button class="aa-btn" onclick="AA.editNote()">＋ New note</button><button class="aa-btn alt" onclick="AA.exportNotes()">⬇ PDF (all shown)</button></div><div id="nt-editor"></div><div id="nt-list" class="aa-list"></div>`);
  AA.filterNotes();
}};
AA.filterNotes=function(){ const q=($('nt-q').value||'').toLowerCase(), f=$('nt-f').value; const L=notesCache.filter(n=>(f==='archived'?n.archived:(!n.archived&&(f!=='pinned'||n.pinned)))&&(!q||[n.title,n.subject,n.chapter,(n.tags||[]).join(' '),String(n.html||'').replace(/<[^>]+>/g,' ')].join(' ').toLowerCase().includes(q))).sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0));
  $('nt-list').innerHTML=L.length?L.map(n=>`<div class="aa-row aa-note" style="--nc:${NOTE_COLORS[n.color]||'#6366f1'}"><div><b>${n.pinned?'📌 ':''}${esc(n.title||'Untitled')}</b> <small>${esc([n.subject,n.chapter].filter(Boolean).join(' • '))}</small> ${(n.tags||[]).map(x=>`<span class="aa-pill">${esc(x)}</span>`).join('')}<div class="body">${renderMath(sanitizeHtml(n.html))}</div></div><div class="aa-ctrl"><button onclick="AA.editNote('${n.id}')">Edit</button><button onclick="AA.noteAct('${n.id}','pin')">${n.pinned?'Unpin':'Pin'}</button><button onclick="AA.noteAct('${n.id}','arch')">${n.archived?'Restore':'Archive'}</button><button onclick="AA.exportNotes('${n.id}')">PDF</button><button onclick="AA.noteAct('${n.id}','del')">Delete</button></div></div>`).join(''):empty('No notes here yet.','📝'); };
AA.noteAct=async(id,a)=>{ const n=notesCache.find(x=>x.id===id); if(!n) return; try{ if(a==='del'){ if(!confirmDo('Delete this note permanently?')) return; await uc('notes').doc(id).delete(); notesCache=notesCache.filter(x=>x.id!==id); } else if(a==='pin'){ await uc('notes').doc(id).update({pinned:!n.pinned}); n.pinned=!n.pinned; } else { await uc('notes').doc(id).update({archived:!n.archived}); n.archived=!n.archived; } AA.filterNotes(); }catch(e){ showToast(e.message); } };
let noteTimer=null, noteId=null;
AA.editNote=function(id){ const n=notesCache.find(x=>x.id===id)||{}; noteId=id||null; const ed=$('nt-editor');
  ed.innerHTML=`<div class="aa-card aa-form" style="margin-bottom:12px"><input id="ne-title" placeholder="Title" maxlength="120" value="${esc(n.title||'')}"><div class="aa-inline"><input id="ne-sub" placeholder="Subject" value="${esc(n.subject||'')}"><input id="ne-chap" placeholder="Chapter / topic" value="${esc(n.chapter||'')}"><input id="ne-tags" placeholder="tags, comma, separated" value="${esc((n.tags||[]).join(', '))}"><select id="ne-color">${Object.keys(NOTE_COLORS).map(c=>`<option ${n.color===c?'selected':''}>${c}</option>`).join('')}</select></div>
  <div class="aa-tb"><button onclick="AA.fmt('bold')"><b>B</b></button><button onclick="AA.fmt('italic')"><i>I</i></button><button onclick="AA.fmt('underline')"><u>U</u></button><button onclick="AA.fmt('hiliteColor','#fde047')">Highlight</button><button onclick="AA.fmt('formatBlock','h3')">H</button><button onclick="AA.fmt('insertUnorderedList')">• List</button><button onclick="AA.fmt('insertOrderedList')">1. List</button><button onclick="AA.fmt('formatBlock','pre')">Code</button><button onclick="AA.insTable()">Table</button><button onclick="AA.insFormula()">∑ Formula</button><button onclick="document.getElementById('ne-img').click()">🖼 Image</button><input type="file" id="ne-img" accept="image/png,image/jpeg,image/webp" class="hidden" onchange="AA.noteImg(this)"></div>
  <div id="ne-body" class="aa-editor" contenteditable="true" oninput="AA.autoSaveNote()">${sanitizeHtml(n.html||'')}</div><div class="aa-inline"><span id="ne-status" class="aa-sub">Auto-saves as you type.</span>${(n.versions||[]).length?`<select id="ne-ver" onchange="AA.restoreVer(this.value)"><option value="">Version history (${n.versions.length})</option>${n.versions.map((v,i)=>`<option value="${i}">${toDate(v.at)?toDate(v.at).toLocaleString():'v'+i}</option>`).join('')}</select>`:''}<button class="aa-btn ok" onclick="AA.saveNote(true)">Save</button><button class="aa-btn alt" onclick="document.getElementById('nt-editor').innerHTML=''">Close</button></div></div>`;
  ed.querySelectorAll('input,select').forEach(i=>i.addEventListener('input',AA.autoSaveNote)); };
AA.fmt=(c,v)=>{ $('ne-body').focus(); document.execCommand(c,false,v||null); AA.autoSaveNote(); };
AA.insTable=()=>{ $('ne-body').focus(); document.execCommand('insertHTML',false,'<table><tr><th>Col 1</th><th>Col 2</th></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table><p><br></p>'); AA.autoSaveNote(); };
AA.insFormula=()=>{ const f=prompt('LaTeX formula (e.g. \\frac{a}{b}) — shown rendered when the note is viewed:'); if(f){ $('ne-body').focus(); document.execCommand('insertText',false,' $$'+f+'$$ '); AA.autoSaveNote(); } };
AA.noteImg=async inp=>{ const f=inp.files[0]; if(!f) return; if(f.size>5*1024*1024) return showToast('Image must be under 5 MB.'); try{ const ref=firebase.storage().ref(`users/${currentUid}/notes/${Date.now()}_${f.name.replace(/[^\w.]/g,'_')}`); await ref.put(f,{contentType:f.type}); const url=await ref.getDownloadURL(); $('ne-body').focus(); document.execCommand('insertHTML',false,`<img src="${url}" alt="note image" style="max-width:100%">`); AA.autoSaveNote(); }catch(e){ showToast('Upload failed: '+e.message); } };
AA.restoreVer=i=>{ const n=notesCache.find(x=>x.id===noteId); if(n&&n.versions[i]&&confirmDo('Replace current text with this version?')){ $('ne-body').innerHTML=sanitizeHtml(n.versions[i].html); AA.autoSaveNote(); } };
AA.autoSaveNote=()=>{ clearTimeout(noteTimer); const s=$('ne-status'); if(s) s.textContent='Typing…'; noteTimer=setTimeout(()=>AA.saveNote(false),1500); };
AA.saveNote=async function(manual){ clearTimeout(noteTimer); const html=sanitizeHtml($('ne-body').innerHTML), title=($('ne-title').value||'').trim()||'Untitled';
  const data={kind:'note',title,subject:$('ne-sub').value.trim(),chapter:$('ne-chap').value.trim(),tags:$('ne-tags').value.split(',').map(x=>x.trim()).filter(Boolean).slice(0,10),color:$('ne-color').value,html:html.slice(0,60000),updatedAt:FV.serverTimestamp()};
  try{ if(noteId){ const n=notesCache.find(x=>x.id===noteId)||{}; const vs=(n.versions||[]).slice(); const last=vs[vs.length-1]; if(n.html&&n.html!==html&&(!last||Date.now()-toDate(last.at)>300000)){ vs.push({html:String(n.html).slice(0,20000),at:TS.now()}); data.versions=vs.slice(-5); } await uc('notes').doc(noteId).update(data); Object.assign(n,data,{updatedAt:TS.now()}); }
    else { data.createdAt=FV.serverTimestamp(); data.pinned=false; data.archived=false; data.versions=[]; const r=await uc('notes').add(data); noteId=r.id; notesCache.unshift({id:r.id,...data,updatedAt:TS.now()}); }
    const s=$('ne-status'); if(s) s.textContent='Saved ✓ '+new Date().toLocaleTimeString(); AA.filterNotes(); }catch(e){ showToast('Save failed: '+e.message); } };
AA.exportNotes=function(id){ const L=id?notesCache.filter(n=>n.id===id):notesCache.filter(n=>!n.archived); if(!L.length) return showToast('No notes to export.');
  const w=window.open('','_blank'); if(!w) return showToast('Allow pop-ups to export.'); w.document.write(`<html><head><meta charset="utf-8"><title>Ajay Academy Notes</title><style>body{font-family:Arial;max-width:800px;margin:20px auto}h1{font-size:20px}h2{border-bottom:1px solid #ccc;padding-bottom:4px;margin-top:28px}mark{background:#fde047}table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px 8px}img{max-width:100%}pre{background:#f1f5f9;padding:8px}</style></head><body><h1>Ajay Academy — Notes</h1>${L.map(n=>`<h2>${esc(n.title)}</h2><small>${esc([n.subject,n.chapter,(n.tags||[]).join(', ')].filter(Boolean).join(' • '))}</small>${sanitizeHtml(n.html)}`).join('')}<script>setTimeout(()=>print(),400)<\/script></body></html>`); w.document.close(); };

/* ---- bookmarks ---- */
H.bookmarks = {title:()=>t('t_bookmarks'), async render(box,my){
  const L=await getDocs(uc('bookmarks').orderBy('createdAt','desc').limit(300)); if(!live(my)) return;
  box.innerHTML=hubShell(esc(t('t_bookmarks')), `<div class="aa-tabs">${['all','lecture','pdf','question'].map(x=>`<button class="aa-tab ${x==='all'?'on':''}" onclick="AA.bmFilter('${x}',this)">${x}</button>`).join('')}</div><div id="bm-list" class="aa-list"></div>`); S.bm=L; AA.bmFilter('all');
}};
AA.bmFilter=(f,btn)=>{ if(btn){ btn.parentNode.querySelectorAll('.aa-tab').forEach(b=>b.classList.remove('on')); btn.classList.add('on'); } const L=(S.bm||[]).filter(b=>f==='all'||b.type===f);
  $('bm-list').innerHTML=L.length?L.map(b=>`<div class="aa-row"><div><span class="aa-pill">${esc(b.type)}</span><b>${esc(b.title)}</b><br><small>${esc([b.exam,b.subject,b.chapter].filter(Boolean).join(' • '))}</small>${b.type==='question'?`<div id="bq-${b.id}" class="hidden aa-sub">${esc(b.payload&&b.payload.q)}<br>Answer: <b>${esc(b.payload&&b.payload.ans)}</b><br>${esc(b.payload&&b.payload.expl)}</div>`:''}</div><div class="aa-ctrl">${b.type==='question'?`<button onclick="document.getElementById('bq-${b.id}').classList.toggle('hidden')">Show</button><button onclick="AA.practiceBm('${b.id}')">Practice</button>`:`<button onclick="AA.resume('${esc(b.itemId)}')">Open</button>`}<button onclick="AA.delBm('${b.id}')">Remove</button></div></div>`).join(''):empty('Nothing bookmarked yet.','🔖'); };
AA.delBm=async id=>{ await uc('bookmarks').doc(id).delete().catch(e=>showToast(e.message)); S.bm=S.bm.filter(b=>b.id!==id); AA.bmFilter('all'); };
AA.practiceBm=id=>{ const b=S.bm.find(x=>x.id===id); if(!b||!b.payload) return; currentCat=b.exam||currentCat; currentSub=b.subject||currentSub; startPractice([{...b.payload,id:'bm_'+id}]); };

/* ---- mistakes ---- */
const MCATS={unclassified:'Unclassified',conceptual:'Conceptual',calculation:'Calculation',reading:'Reading / misread',time:'Time management'};
H.mistakes = {title:()=>t('t_mistakes'), async render(box,my){
  const L=await getDocs(uc('mistakes').orderBy('lastWrongAt','desc').limit(500)); if(!live(my)) return; S.mis=L; const open=L.filter(m=>!m.mastered);
  const by=(k)=>Object.entries(L.reduce((a,m)=>{const x=m[k]||'—';a[x]=(a[x]||0)+1;return a;},{})).sort((a,b)=>b[1]-a[1]).slice(0,6);
  box.innerHTML=hubShell(esc(t('t_mistakes')), `<div class="aa-grid compact"><div class="aa-card"><div class="aa-stat">${open.length}</div><div class="aa-sub">Unresolved</div></div><div class="aa-card"><div class="aa-stat">${L.length-open.length}</div><div class="aa-sub">Resolved</div></div><div class="aa-card"><div class="aa-stat">${L.filter(m=>m.wrongCount>1).length}</div><div class="aa-sub">Repeated mistakes</div></div></div>
  <div class="aa-grid" style="margin:12px 0"><div class="aa-card"><h4>By subject</h4>${by('subject').map(([k,v])=>`<div>${esc(k)}: <b>${v}</b></div>`).join('')||'—'}</div><div class="aa-card"><h4>By chapter / topic</h4>${by('chapter').map(([k,v])=>`<div>${esc(k)}: <b>${v}</b></div>`).join('')||'—'}</div><div class="aa-card"><h4>By type</h4>${by('tag').map(([k,v])=>`<div>${esc(MCATS[k]||k)}: <b>${v}</b></div>`).join('')||'—'}</div></div>
  <div class="aa-inline"><input id="ms-q" placeholder="Search…" oninput="AA.filterMis()"><select id="ms-f" onchange="AA.filterMis()"><option value="open">Unresolved</option><option value="done">Resolved</option><option value="rep">Most repeated</option><option value="all">All</option></select><button class="aa-btn" onclick="AA.practiceMistakes()">▶ Practice unresolved (${Math.min(30,open.length)})</button></div><div id="ms-list" class="aa-list"></div>`); AA.filterMis();
}};
AA.filterMis=()=>{ const q=($('ms-q').value||'').toLowerCase(), f=$('ms-f').value; let L=(S.mis||[]).filter(m=>(f==='all'||(f==='open'&&!m.mastered)||(f==='done'&&m.mastered)||(f==='rep'&&m.wrongCount>1))&&(!q||String(m.question+' '+m.subject+' '+m.chapter).toLowerCase().includes(q))); if(f==='rep') L.sort((a,b)=>b.wrongCount-a.wrongCount);
  $('ms-list').innerHTML=L.length?L.slice(0,100).map(m=>`<div class="aa-row"><div><b>${esc(String(m.question).slice(0,200))}</b> ${m.wrongCount>1?`<span class="aa-pill warn">wrong ×${m.wrongCount}</span>`:''}${m.mastered?'<span class="aa-pill ok">resolved</span>':''}${m.autoTag==='time'?'<span class="aa-pill">slow</span>':''}<br><small>${esc([m.exam,m.subject,m.chapter].filter(Boolean).join(' • '))} • You: ${esc(m.selected||'—')} • Correct: <b>${esc(m.answer)}</b></small><div class="aa-sub">${esc(m.explanation||'')}</div></div><div class="aa-ctrl"><select onchange="AA.tagMis('${m.id}',this.value)">${Object.entries(MCATS).map(([k,v])=>`<option value="${k}" ${m.tag===k?'selected':''}>${v}</option>`).join('')}</select><button onclick="AA.misCard('${m.id}')">→ Flashcard</button><button onclick="AA.explainMistake('${m.id}')">🤖 Explain</button><button onclick="AA.misDone('${m.id}')">${m.mastered?'Reopen':'Mark resolved'}</button></div></div>`).join(''):empty('No mistakes here. Mistakes from tests and practice are saved automatically.','✅'); };
AA.tagMis=async(id,v)=>{ await uc('mistakes').doc(id).update({tag:v}).catch(e=>showToast(e.message)); const m=S.mis.find(x=>x.id===id); if(m) m.tag=v; };
AA.misDone=async id=>{ const m=S.mis.find(x=>x.id===id); await uc('mistakes').doc(id).update({mastered:!m.mastered,streakCorrect:0}).catch(e=>showToast(e.message)); m.mastered=!m.mastered; AA.filterMis(); };
AA.misCard=async id=>{ const m=S.mis.find(x=>x.id===id); const ans=m.answer; try{ await uc('flashcards').doc('m_'+id).set(newCard(String(m.question).slice(0,500),`Answer: ${ans}\n${m.explanation||''}`.slice(0,800),m.subject,'hard',{source:'mistake'})); showToast('Flashcard created'); }catch(e){ showToast(e.message); } };
AA.practiceMistakes=()=>{ const L=(S.mis||[]).filter(m=>!m.mastered).sort((a,b)=>(b.wrongCount||0)-(a.wrongCount||0)).slice(0,30); if(!L.length) return showToast('No unresolved mistakes 🎉'); startPractice(L.map(m=>({id:'m_'+m.id,_mid:m.id,q:m.question,a:m.options&&m.options.a,b:m.options&&m.options.b,c:m.options&&m.options.c,d:m.options&&m.options.d,ans:m.answer,type:m.type,expl:m.explanation,chap:m.chapter,topic:m.topic,image:m.image,tolerance:m.tolerance}))); };

/* ---- flashcards (SM-2 spaced repetition) ---- */
function newCard(front,back,subject,difficulty,extra){ return {front,back,subject:subject||'',difficulty:difficulty||'medium',ef:2.5,interval:0,repetitions:0,dueAt:TS.now(),reviews:0,createdAt:FV.serverTimestamp(),...(extra||{})}; }
function sm2(c,q){ let {ef=2.5,interval=0,repetitions=0}=c; let due=new Date(); if(q<3){ repetitions=0; interval=0; due=new Date(Date.now()+10*60000); } else { repetitions++; interval=repetitions===1?1:repetitions===2?6:Math.round(interval*ef); ef=Math.max(1.3,ef+0.1-(5-q)*(0.08+(5-q)*0.02)); due.setDate(due.getDate()+interval); } return {ef:Math.round(ef*100)/100,interval,repetitions,dueAt:TS.fromDate(due),lastReviewed:FV.serverTimestamp(),reviews:FV.increment(1)}; }
const cardHtml = s => renderMath(esc(s).replace(/\n/g,'<br>'));
H.flashcards = {title:()=>t('t_flashcards'), async render(box,my){
  const L=await getDocs(uc('flashcards').limit(1000)); if(!live(my)) return; S.cards=L; S.queue=L.filter(c=>toDate(c.dueAt)<=new Date()).sort((a,b)=>toDate(a.dueAt)-toDate(b.dueAt));
  const today=(S.cache&&S.cache.logs[dkey()]||{}).cards||0; const g=goals().flashcards;
  box.innerHTML=hubShell(esc(t('t_flashcards')), `<div class="aa-grid compact"><div class="aa-card"><div class="aa-stat">${L.length}</div><div class="aa-sub">Cards</div></div><div class="aa-card"><div class="aa-stat">${S.queue.length}</div><div class="aa-sub">Due now</div></div><div class="aa-card"><div class="aa-stat">${L.filter(c=>(c.ef||2.5)<2).length}</div><div class="aa-sub">Hard (low ease)</div></div><div class="aa-card"><div class="aa-stat">${today}/${g}</div><div class="aa-sub">Daily target</div></div></div>
  <div class="aa-grid" style="margin-top:12px"><div class="aa-card" id="fc-review"></div><div class="aa-card aa-form"><h4>Create card</h4><textarea id="fc-f" placeholder="Front (question / formula $$x^2$$)"></textarea><textarea id="fc-b" placeholder="Back (answer)"></textarea><div class="aa-inline"><input id="fc-s" placeholder="Subject / chapter"><select id="fc-d"><option>easy</option><option selected>medium</option><option>hard</option></select></div><button class="aa-btn" onclick="AA.addCard()">Add card</button><details><summary>Bulk add (front | back per line)</summary><textarea id="fc-bulk" placeholder="Capital of France | Paris"></textarea><button class="aa-btn alt sm" onclick="AA.bulkCards()">Import lines</button></details></div></div><h4 style="margin:14px 0 6px">All cards</h4><div id="fc-all" class="aa-list"></div>`);
  AA.nextCard(); $('fc-all').innerHTML=L.slice(0,60).map(c=>`<div class="aa-row"><div>${cardHtml(c.front)}<br><small>${esc(c.subject||'')} • ${esc(c.difficulty||'')} • next ${toDate(c.dueAt)?toDate(c.dueAt).toLocaleDateString():''}</small></div><button class="aa-btn sm danger" onclick="AA.delCard('${c.id}')">✕</button></div>`).join('')||empty('No cards yet.','🧠');
}};
AA.nextCard=()=>{ const el=$('fc-review'); if(!el) return; const c=S.queue[0]; if(!c){ el.innerHTML='<h4>Review</h4>'+empty('No cards due. Great job!','🎉'); return; } S.cur=c; el.innerHTML=`<h4>Review <small>${S.queue.length} left</small></h4><div class="aa-fc" id="fc-face" onclick="AA.flipCard()">${cardHtml(c.front)}</div><div class="aa-ctrl" id="fc-rate" style="display:none"><button onclick="AA.rateCard(1)">Again</button><button onclick="AA.rateCard(3)">Hard</button><button onclick="AA.rateCard(4)">Good</button><button onclick="AA.rateCard(5)">Easy</button></div><div class="aa-sub">Tap the card to reveal the answer.</div>`; S.flip=false; };
AA.flipCard=()=>{ S.flip=!S.flip; $('fc-face').innerHTML=cardHtml(S.flip?S.cur.back:S.cur.front); $('fc-rate').style.display=S.flip?'flex':'none'; };
AA.rateCard=async q=>{ const c=S.cur; try{ const upd=sm2(c,q); await uc('flashcards').doc(c.id).update(upd); addLog({cards:1}); }catch(e){ showToast(e.message); } S.queue.shift(); AA.nextCard(); };
AA.addCard=async()=>{ const f=$('fc-f').value.trim(), b=$('fc-b').value.trim(); if(!f||!b) return showToast('Fill front and back.'); await uc('flashcards').add(newCard(f.slice(0,600),b.slice(0,1000),$('fc-s').value.trim(),$('fc-d').value)).catch(e=>showToast(e.message)); AA.openHub('flashcards'); };
AA.bulkCards=async()=>{ const lines=$('fc-bulk').value.split('\n').map(x=>x.split('|')).filter(x=>x.length>=2&&x[0].trim()&&x[1].trim()).slice(0,200); if(!lines.length) return showToast('Use: front | back'); for(let i=0;i<lines.length;i+=400){ const b=db.batch(); lines.forEach(l=>b.set(uc('flashcards').doc(),newCard(l[0].trim().slice(0,600),l.slice(1).join('|').trim().slice(0,1000),'','medium'))); await b.commit(); } showToast(lines.length+' cards added'); AA.openHub('flashcards'); };
AA.delCard=async id=>{ await uc('flashcards').doc(id).delete().catch(e=>showToast(e.message)); AA.openHub('flashcards'); };

/* ---- revision planner ---- */
H.revision = {title:()=>t('t_revision'), async render(box,my){
  const d=await loadStats(true); if(!live(my)) return; const now=new Date(), end=new Date(Date.now()+14*864e5);
  const pend=d.revisions.filter(r=>!r.done).sort((a,b)=>toDate(a.dueAt)-toDate(b.dueAt)); const due=pend.filter(r=>toDate(r.dueAt)<=now), up=pend.filter(r=>toDate(r.dueAt)>now&&toDate(r.dueAt)<=end);
  const dueCards=d.cards.filter(c=>toDate(c.dueAt)<=now).length, open=d.mistakes.filter(m=>!m.mastered).length;
  const lastRev={}; d.revisions.filter(r=>r.done).forEach(r=>{ const t0=toDate(r.doneAt); if(!lastRev[r.itemId]||t0>lastRev[r.itemId]) lastRev[r.itemId]=t0; });
  const forgotten=d.progress.filter(p=>p.completed&&toDate(p.completedAt)&&Date.now()-toDate(p.completedAt)>21*864e5&&(!lastRev[p.id]||Date.now()-lastRev[p.id]>21*864e5)).slice(0,8);
  const topics={}; d.attempts.forEach(a=>Object.entries(a.topics||{}).forEach(([k,v])=>{const o=topics[k]||(topics[k]={c:0,t:0});o.c+=v.correct;o.t+=v.correct+v.wrong;})); const weak=Object.entries(topics).filter(([,v])=>v.t>=4&&pct(v.c,v.t)<60).sort((a,b)=>pct(a[1].c,a[1].t)-pct(b[1].c,b[1].t)).slice(0,6);
  const done30=d.revisions.filter(r=>r.done&&toDate(r.doneAt)>daysAgo(30)).length;
  box.innerHTML=hubShell(esc(t('t_revision')), `<div class="aa-grid compact"><div class="aa-card"><div class="aa-stat">${due.length}</div><div class="aa-sub">Lecture revisions due</div></div><div class="aa-card"><div class="aa-stat">${dueCards}</div><div class="aa-sub">Flashcards due</div></div><div class="aa-card"><div class="aa-stat">${open}</div><div class="aa-sub">Mistakes to fix</div></div><div class="aa-card"><div class="aa-stat">${done30}</div><div class="aa-sub">Revisions done (30d)</div></div></div>
  <div class="aa-ctrl" style="margin:10px 0"><button onclick="AA.openHub('flashcards')">Review flashcards</button><button onclick="AA.openHub('mistakes')">Fix mistakes</button><button onclick="AA.weeklyReport()">🖨 Weekly revision report</button></div>
  <h4>Due & overdue</h4><div class="aa-list">${due.map(r=>`<div class="aa-row"><div><b>${esc(r.title)}</b> <span class="aa-pill warn">revision ${r.stage+1}/4</span><br><small>due ${toDate(r.dueAt).toLocaleDateString()} • ${esc([r.subject,r.chapter].filter(Boolean).join(' • '))}</small></div><div class="aa-ctrl"><button onclick="AA.resume('${esc(r.itemId)}')">Open</button><button onclick="AA.revDone('${esc(r.id)}')">Done ✔</button></div></div>`).join('')||empty('Nothing due.','🎉')}</div>
  <h4 style="margin-top:14px">Next 14 days</h4><div class="aa-list">${up.map(r=>`<div class="aa-row"><div>${esc(r.title)} <small>${toDate(r.dueAt).toLocaleDateString()} • revision ${r.stage+1}/4</small></div></div>`).join('')||'<div class="aa-sub">No upcoming revisions.</div>'}</div>
  <h4 style="margin-top:14px">Possibly forgotten (completed 3+ weeks ago, not revised)</h4><div class="aa-list">${forgotten.map(p=>`<div class="aa-row"><div>${esc(p.title)}</div><button class="aa-btn sm" onclick="AA.resume('${esc(p.id)}')">Revise</button></div>`).join('')||'<div class="aa-sub">None.</div>'}</div>
  <h4 style="margin-top:14px">Weak topics from your test results</h4>${weak.map(([k,v])=>`<div>⚠ ${esc(k)} — ${pct(v.c,v.t)}% (${v.t} Qs)</div>`).join('')||'<div class="aa-sub">Not enough test data yet.</div>'}`);
}};
AA.revDone=async id=>{ await uc('revisions').doc(id).update({done:true,doneAt:FV.serverTimestamp()}).catch(e=>showToast(e.message)); AA.openHub('revision'); awardXp('revision',id); };
AA.weeklyReport=async function(){ const d=await loadStats(true); const w=window.open('','_blank'); if(!w) return showToast('Allow pop-ups.'); const rows=[...Array(7)].map((_,i)=>{ const k=dkey(daysAgo(6-i)), l=d.logs[k]||{}; return `<tr><td>${k}</td><td>${minutesOn(l)} min</td><td>${l.lectures||0}</td><td>${l.mcqs||0}</td><td>${l.cards||0}</td></tr>`; }).join(''); const att=d.attempts.filter(a=>toDate(a.createdAt)>daysAgo(7)); w.document.write(`<html><head><meta charset="utf-8"><title>Weekly report</title><style>body{font-family:Arial;max-width:760px;margin:20px auto}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px}</style></head><body><h1>Ajay Academy — Weekly Report</h1><p>${esc(currentProfile.name||'')} • generated ${new Date().toLocaleString()}</p><table><tr><th>Date</th><th>Study</th><th>Lectures</th><th>MCQs</th><th>Cards</th></tr>${rows}</table><h3>Tests this week: ${att.length}${att.length?` • avg accuracy ${Math.round(att.reduce((a,x)=>a+(x.accuracy||0),0)/att.length)}%`:''}</h3><p>Streak: ${d.streak} days • Learning score: ${learningScore(d)}</p><p><small>Generated from your own activity data; not an official evaluation.</small></p><script>setTimeout(()=>print(),400)<\/script></body></html>`); w.document.close(); };

/* =========================================================
   PLANNER / FOCUS / ANALYTICS
   ========================================================= */
H.planner = {title:()=>t('t_planner'), async render(box,my){
  const [tasks,plan,sess,d]=await Promise.all([getDocs(uc('tasks').limit(300)),uc('plans').doc('current').get(),getDocs(uc('focusSessions').orderBy('at','desc').limit(8)),loadStats()]); if(!live(my)) return;
  S.tasks=tasks; S.plan=plan.exists?plan.data():null; S.calMonth=new Date(); S.calLogs=d.logs;
  box.innerHTML=hubShell(esc(t('t_planner')), `<div class="aa-tabs">${['tasks','timetable','calendar','focus'].map((x,i)=>`<button class="aa-tab ${i?'':'on'}" onclick="AA.planTab('${x}',this)">${x}</button>`).join('')}</div><div id="pl-body"></div>`);
  S.sess=sess; AA.planTab('tasks');
}};
AA.planTab=(tab,btn)=>{ if(btn){ btn.parentNode.querySelectorAll('.aa-tab').forEach(b=>b.classList.remove('on')); btn.classList.add('on'); } const b=$('pl-body'), today=dkey();
  if(tab==='tasks'){ const L=S.tasks.slice().sort((a,b)=>(a.done?1:0)-(b.done?1:0)||String(a.due||'9').localeCompare(String(b.due||'9')));
    b.innerHTML=`<div class="aa-inline"><input id="tk-t" placeholder="Task (e.g. Finish Polity ch.3)" maxlength="140"><input type="date" id="tk-d" value="${today}"><select id="tk-p"><option value="2">High</option><option value="1" selected>Medium</option><option value="0">Low</option></select><button class="aa-btn" onclick="AA.addTask()">Add</button><button class="aa-btn alt" onclick="AA.reschedule()">↻ Move missed to today</button></div><div class="aa-list">${L.map(k=>`<div class="aa-row"><div><label><input type="checkbox" ${k.done?'checked':''} onchange="AA.toggleTask('${k.id}',this.checked)"> <span style="${k.done?'text-decoration:line-through;opacity:.6':''}">${esc(k.title)}</span></label><br><small>${esc(k.due||'')} ${k.due&&k.due<today&&!k.done?'<span class="aa-pill bad">overdue</span>':''} ${['Low','Medium','High'][k.priority||0]}</small></div><button class="aa-btn sm danger" onclick="AA.delTask('${k.id}')">✕</button></div>`).join('')||empty('No tasks. Add your first one.','☑')}</div>`; }
  else if(tab==='timetable'){ const pd=currentProfile.profileData||{}; const subs=(DATA[pd.targetExam]||{}).subjects||[];
    b.innerHTML=`<div class="aa-card aa-form"><h4>Generate weekly timetable</h4><div class="aa-inline"><label>Hours / day<input type="number" id="tt-h" min="1" max="12" value="${Math.max(1,Math.round((goals().focusMinutes||120)/60))}"></label><label>Start time<input type="time" id="tt-s" value="06:00"></label></div><label>Subjects (comma separated)<input id="tt-sub" value="${esc(subs.join(', '))}" placeholder="Maths, Reasoning, English"></label><div class="aa-sub">Weak subjects (below 60% in your tests) automatically get more time. Last slot of each day is revision; Sunday ends with a mock test.</div><button class="aa-btn" onclick="AA.genPlan()">Generate</button></div><div id="tt-out" style="margin-top:12px"></div>`; AA.showPlan(); }
  else if(tab==='calendar'){ AA.drawCal(); }
  else { b.innerHTML=`<div class="aa-ctrl"><button onclick="AA.openFocus()">🍅 Start Pomodoro</button></div><h4 style="margin-top:10px">Recent focus sessions</h4><div class="aa-list">${S.sess.map(x=>`<div class="aa-row"><div>${x.minutes} min <small>${toDate(x.at)?toDate(x.at).toLocaleString():''}</small></div></div>`).join('')||empty('No focus sessions yet.','🍅')}</div>`; } };
AA.addTask=async()=>{ const ti=$('tk-t').value.trim(); if(!ti) return showToast('Enter a task.'); await uc('tasks').add({title:ti,due:$('tk-d').value,priority:Number($('tk-p').value),done:false,createdAt:FV.serverTimestamp()}).catch(e=>showToast(e.message)); AA.invalidate(); AA.openHub('planner'); };
AA.toggleTask=async(id,v)=>{ await uc('tasks').doc(id).update({done:v,doneAt:v?FV.serverTimestamp():null}).catch(e=>showToast(e.message)); const k=S.tasks.find(x=>x.id===id); if(k) k.done=v; AA.invalidate(); if(v) addLog({tasks:1}); };
AA.delTask=async id=>{ await uc('tasks').doc(id).delete().catch(e=>showToast(e.message)); AA.openHub('planner'); };
AA.reschedule=async()=>{ const today=dkey(); const miss=S.tasks.filter(k=>!k.done&&k.due&&k.due<today); if(!miss.length) return showToast('No missed tasks.'); const b=db.batch(); miss.forEach(k=>b.update(uc('tasks').doc(k.id),{due:today,rescheduled:FV.increment(1)})); await b.commit(); showToast(miss.length+' task(s) moved to today'); AA.openHub('planner'); };
AA.genPlan=async()=>{ const hrs=Math.min(12,Math.max(1,Number($('tt-h').value)||2)), start=$('tt-s').value||'06:00'; const subs=$('tt-sub').value.split(',').map(x=>x.trim()).filter(Boolean); if(!subs.length) return showToast('Add at least one subject.');
  const acc=subjectAccuracy((S.cache&&S.cache.attempts)||[]); const w=subs.map(s=>{ const a=acc.find(x=>x.name.toLowerCase()===s.toLowerCase()); return a&&a.acc<60?1+(60-a.acc)/60:1; });
  const slotsPerDay=Math.max(1,Math.round(hrs*60/90)); const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']; const slots=[]; let credit=subs.map(()=>0); const [sh,sm]=start.split(':').map(Number);
  days.forEach(day=>{ for(let i=0;i<slotsPerDay;i++){ const st=sh*60+sm+i*100; const last=i===slotsPerDay-1&&slotsPerDay>1; let sub; if(last) sub=day==='Sun'?'Mock test + analysis':'Revision (flashcards, mistakes, due lectures)'; else { credit=credit.map((c,k)=>c+w[k]); const k=credit.indexOf(Math.max(...credit)); credit[k]-=w.reduce((a,b)=>a+b,0)/1; sub=subs[k]; } const f=m=>String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0'); slots.push({day,start:f(st),end:f(st+90),subject:sub}); } });
  S.plan={slots,createdAt:TS.now(),hours:hrs}; await uc('plans').doc('current').set({slots,hours:hrs,subjects:subs,createdAt:FV.serverTimestamp()}).catch(e=>showToast(e.message)); AA.showPlan(); showToast('Timetable saved'); };
AA.showPlan=()=>{ const o=$('tt-out'); if(!o) return; if(!S.plan||!S.plan.slots){ o.innerHTML=empty('No timetable yet.','🗓'); return; } const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']; const todayName=days[(new Date().getDay()+6)%7];
  o.innerHTML=`<div class="aa-card" style="margin-bottom:10px"><h4>Today’s study plan (${todayName})</h4>${S.plan.slots.filter(x=>x.day===todayName).map(x=>`<div>${x.start}–${x.end} — <b>${esc(x.subject)}</b></div>`).join('')||'Rest day'}</div><div class="aa-table-wrap"><table class="aa-table"><tr><th>Day</th><th>Plan</th></tr>${days.map(d=>`<tr><td>${d}</td><td>${S.plan.slots.filter(x=>x.day===d).map(x=>`${x.start} ${esc(x.subject)}`).join(' → ')}</td></tr>`).join('')}</table></div>`; };
AA.drawCal=()=>{ const m=S.calMonth, y=m.getFullYear(), mo=m.getMonth(); const first=new Date(y,mo,1), n=new Date(y,mo+1,0).getDate(); const pd=currentProfile.profileData||{}; let cells=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>`<div class="h">${x}</div>`).join(''); for(let i=0;i<first.getDay();i++) cells+='<div></div>';
  for(let d=1;d<=n;d++){ const k=dkey(new Date(y,mo,d)), mins=minutesOn(S.calLogs[k]), tk=S.tasks.filter(x=>x.due===k); cells+=`<div class="${k===dkey()?'today':''}"><b>${d}</b>${mins?`<div class="aa-sub">${mins}m</div>`:''}${tk.slice(0,2).map(x=>`<div class="aa-sub">${x.done?'☑':'☐'} ${esc(x.title.slice(0,12))}</div>`).join('')}${pd.examDate===k?'<div class="aa-pill bad">EXAM</div>':''}</div>`; }
  $('pl-body').innerHTML=`<div class="aa-inline"><button class="aa-btn alt sm" onclick="AA.calNav(-1)">◀</button><b>${m.toLocaleString(undefined,{month:'long',year:'numeric'})}</b><button class="aa-btn alt sm" onclick="AA.calNav(1)">▶</button></div><div class="aa-cal">${cells}</div>`; };
AA.calNav=d=>{ S.calMonth=new Date(S.calMonth.getFullYear(),S.calMonth.getMonth()+d,1); AA.drawCal(); };
/* Pomodoro / focus mode */
AA.openFocus=function(){
  if($('aa-focus')) return; const o=document.createElement('div'); o.id='aa-focus'; o.className='aa-focus';
  o.innerHTML=`<div id="fo-mode">Focus</div><div class="t" id="fo-t">25:00</div><div class="aa-ctrl"><select id="fo-len"><option value="25">25 / 5</option><option value="50">50 / 10</option><option value="15">15 / 3</option></select><button id="fo-go" class="aa-btn">Start</button><button id="fo-stop" class="aa-btn alt">Finish & exit</button></div><div class="aa-sub">Distraction-free mode. Completed focus time is saved to your study log.</div>`; document.body.appendChild(o);
  let left=0, running=false, brk=false, focusDone=0, last=0, tickT=null; const len=()=>Number($('fo-len').value), brkLen=()=>len()===25?5:len()===50?10:3;
  const show=()=>{ const s=Math.max(0,Math.round(left)); $('fo-t').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'); };
  left=len()*60; show(); $('fo-len').onchange=()=>{ if(!running&&!focusDone){ left=len()*60; show(); } };
  const save=async mins=>{ if(mins>=5){ await addLog({focusMin:mins}); await uc('focusSessions').add({minutes:mins,at:FV.serverTimestamp()}).catch(()=>{}); showToast('Saved '+mins+' focus minutes'); awardXp('focus',String(Date.now())); } };
  const loop=()=>{ const now=Date.now(); const dt=(now-last)/1000; last=now; left-=dt; if(!brk) focusDone+=dt/60; show();
    if(left<=0){ clearInterval(tickT); running=false; if(!brk){ save(Math.round(focusDone)); focusDone=0; try{ new Notification('Focus complete — take a break'); }catch(_){} showToast('Focus complete — break time'); brk=true; $('fo-mode').textContent='Break'; left=brkLen()*60; } else { brk=false; $('fo-mode').textContent='Focus'; left=len()*60; showToast('Break over — start the next round'); } show(); $('fo-go').textContent='Start'; } };
  $('fo-go').onclick=()=>{ if(running){ running=false; clearInterval(tickT); $('fo-go').textContent='Resume'; return; } running=true; last=Date.now(); $('fo-go').textContent='Pause'; clearInterval(tickT); tickT=setInterval(loop,500); };
  $('fo-stop').onclick=()=>{ clearInterval(tickT); if(!brk) save(Math.round(focusDone)); o.remove(); };
};

/* ---- analytics ---- */
H.analytics = {title:()=>t('t_analytics'), async render(box,my){
  const d=await loadStats(true); if(!live(my)) return; const A=d.attempts.slice().reverse();
  const sa=subjectAccuracy(d.attempts); const topics={}, chaps={}; let neg=0, tq=0, tt=0, att=0;
  d.attempts.forEach(a=>{ neg+=a.negative||0; att+=(a.correct||0)+(a.wrong||0); Object.entries(a.topics||{}).forEach(([k,v])=>{ const o=topics[k]||(topics[k]={c:0,t:0}); o.c+=v.correct; o.t+=v.correct+v.wrong; }); const ck=a.chapter||a.subject||'—'; const c=chaps[ck]||(chaps[ck]={c:0,t:0}); c.c+=a.correct||0; c.t+=(a.correct||0)+(a.wrong||0); tq+=a.total||0; tt+=a.timeSeconds||0; });
  const tl=Object.entries(topics).filter(([,v])=>v.t>=3).map(([k,v])=>({k,a:pct(v.c,v.t),n:v.t})).sort((a,b)=>a.a-b.a); const weak=tl.filter(x=>x.a<60).slice(0,6), strong=tl.filter(x=>x.a>=80).reverse().slice(0,6);
  const last=A[A.length-1], prev=A[A.length-2]; const imp=last&&prev?(last.accuracy||0)-(prev.accuracy||0):null;
  const readiness=readinessScore(d,A); const totalMin=Object.values(d.logs).reduce((a,l)=>a+minutesOn(l),0); const m30=sumLogs(d.logs,daysAgo(29),new Date(),'sec')/60+sumLogs(d.logs,daysAgo(29),new Date(),'focusMin');
  box.innerHTML=hubShell(esc(t('t_analytics')), `<div class="aa-grid compact"><div class="aa-card"><div class="aa-stat">${readiness}%</div><div class="aa-sub">Exam readiness estimate</div></div><div class="aa-card"><div class="aa-stat">${d.attempts.length?Math.round(d.attempts.slice(0,5).reduce((a,x)=>a+(x.accuracy||0),0)/Math.min(5,d.attempts.length)):0}%</div><div class="aa-sub">Avg accuracy (last 5)</div></div><div class="aa-card"><div class="aa-stat">${imp==null?'—':(imp>=0?'+':'')+imp+'%'}</div><div class="aa-sub">Change vs previous test</div></div><div class="aa-card"><div class="aa-stat">${fmtMin(m30)}</div><div class="aa-sub">Study (30 days)</div></div><div class="aa-card"><div class="aa-stat">${tq?Math.round(tt/tq):0}s</div><div class="aa-sub">Avg time / question</div></div><div class="aa-card"><div class="aa-stat">-${Math.round(neg*100)/100}</div><div class="aa-sub">Negative marks (all tests)</div></div></div>
  <div class="aa-sub" style="margin:6px 0">Readiness = 45% recent accuracy + 20% syllabus lectures completed (capped at 50 lectures) + 20% 7-day consistency + 15% revision completion. It is an estimate from your own data, not a prediction of an official result.</div>
  <div class="aa-grid"><div class="aa-card aa-wide"><h4>Daily study minutes (30 days)</h4><div class="aa-canvas"><canvas id="an-study"></canvas></div></div><div class="aa-card"><h4>Test accuracy trend</h4><div class="aa-canvas"><canvas id="an-trend"></canvas></div></div><div class="aa-card"><h4>Subject-wise accuracy</h4><div class="aa-canvas"><canvas id="an-sub"></canvas></div></div>
  <div class="aa-card"><h4>Weak topics</h4>${weak.map(x=>`<div>⚠ ${esc(x.k)} — ${x.a}% <small>(${x.n} Qs)</small></div>`).join('')||'<div class="aa-sub">Not enough data.</div>'}</div><div class="aa-card"><h4>Strong topics</h4>${strong.map(x=>`<div>💪 ${esc(x.k)} — ${x.a}%</div>`).join('')||'<div class="aa-sub">Not enough data.</div>'}</div>
  <div class="aa-card"><h4>Chapter-wise accuracy</h4>${Object.entries(chaps).filter(([,v])=>v.t>=3).sort((a,b)=>pct(a[1].c,a[1].t)-pct(b[1].c,b[1].t)).slice(0,8).map(([k,v])=>`<div>${esc(k)}: <b>${pct(v.c,v.t)}%</b></div>`).join('')||'<div class="aa-sub">Not enough data.</div>'}</div><div class="aa-card"><h4>Attempt comparison</h4>${d.attempts.slice(0,5).map(a=>`<div>${toDate(a.createdAt)?toDate(a.createdAt).toLocaleDateString():''} • ${esc(a.chapter||a.subject||'')} • ${a.score}/${a.total} • ${a.accuracy||0}%</div>`).join('')||'<div class="aa-sub">No tests yet.</div>'}</div></div>
  <div class="aa-ctrl" style="margin-top:12px"><button onclick="AA.exportAttempts()">⬇ Export attempts (CSV)</button><button onclick="AA.weeklyReport()">🖨 Weekly report (PDF)</button></div>`);
  const labels=[],data=[]; for(let i=29;i>=0;i--){ const dt=daysAgo(i); labels.push(dkey(dt).slice(5)); data.push(minutesOn(d.logs[dkey(dt)])); }
  drawChart('an-study',{type:'line',data:{labels,datasets:[{label:'Minutes',data,borderColor:'#6366F1',backgroundColor:'rgba(99,102,241,.15)',fill:true,tension:.3}]},options:{plugins:{legend:{display:false}}}});
  drawChart('an-trend',{type:'line',data:{labels:A.map((a,i)=>'#'+(i+1)),datasets:[{label:'Accuracy %',data:A.map(a=>a.accuracy||0),borderColor:'#10B981',tension:.3}]},options:{scales:{y:{min:0,max:100}},plugins:{legend:{display:false}}}});
  drawChart('an-sub',{type:'bar',data:{labels:sa.map(x=>x.name),datasets:[{data:sa.map(x=>x.acc),backgroundColor:sa.map(x=>x.acc<60?'#EF4444':x.acc<80?'#F59E0B':'#10B981')}]},options:{indexAxis:'y',scales:{x:{min:0,max:100}},plugins:{legend:{display:false}}}});
}};
function readinessScore(d,A){ const acc=A.slice(-5).length?A.slice(-5).reduce((a,x)=>a+(x.accuracy||0),0)/A.slice(-5).length:0; const done=Math.min(50,d.progress.filter(p=>p.completed).length)/50*100; const cons=[...Array(7)].filter((_,i)=>isStudyDay(d.logs[dkey(daysAgo(i))])).length/7*100; const rv=d.revisions.length?d.revisions.filter(r=>r.done).length/d.revisions.length*100:0; return Math.round(.45*acc+.2*done+.2*cons+.15*rv); }
AA.exportAttempts=async()=>{ const L=await getDocs(uc('attempts').orderBy('createdAt','desc').limit(500)); const h=['date','category','subject','chapter','score','total','correct','wrong','skipped','negative','accuracy','timeSeconds']; download('attempts.csv',[h.join(',')].concat(L.map(a=>[toDate(a.createdAt)?toDate(a.createdAt).toISOString():'',a.category,a.subject,a.chapter,a.score,a.total,a.correct,a.wrong,a.skipped,a.negative,a.accuracy,a.timeSeconds].map(csvEsc).join(','))).join('\n'),'text/csv'); };

/* =========================================================
   DOUBTS / ASSIGNMENTS / LEADERBOARD
   ========================================================= */
H.doubts = {title:()=>t('t_doubts'), async render(box,my){
  const L=await getDocs(db.collection('doubts').orderBy('createdAt','desc').limit(100)); if(!live(my)) return; S.doubts=L;
  box.innerHTML=hubShell(esc(t('t_doubts')), `<div class="aa-grid"><div class="aa-card aa-form"><h4>Ask a doubt</h4><div class="aa-inline"><input id="db-sub" placeholder="Subject"><input id="db-chap" placeholder="Chapter / topic"></div><textarea id="db-text" maxlength="1500" placeholder="Describe your doubt clearly…"></textarea><label>Attach image / PDF (max 2, 5 MB each)<input type="file" id="db-file" multiple accept="image/png,image/jpeg,image/webp,application/pdf"></label><button class="aa-btn" onclick="AA.askDoubt()">Post doubt</button></div>
  <div class="aa-card"><div class="aa-inline"><input id="db-q" placeholder="Search doubts…" oninput="AA.filterDoubts()"><select id="db-f" onchange="AA.filterDoubts()"><option value="all">All</option><option value="mine">Mine</option><option value="un">Unanswered</option><option value="res">Resolved</option></select></div><div id="db-list" class="aa-list"></div></div></div>`); AA.filterDoubts();
}};
AA.filterDoubts=()=>{ const q=($('db-q').value||'').toLowerCase(), f=$('db-f').value; const L=S.doubts.filter(d=>(f==='all'||(f==='mine'&&d.ownerUid===currentUid)||(f==='un'&&!d.answered&&d.status!=='resolved')||(f==='res'&&d.status==='resolved'))&&(!q||String(d.text+' '+(d.subject||'')+' '+(d.chapter||'')).toLowerCase().includes(q)));
  $('db-list').innerHTML=L.length?L.map(d=>`<div class="aa-row" style="flex-direction:column"><div style="width:100%"><span class="aa-pill ${d.status==='resolved'?'ok':d.answered?'warn':''}">${d.status==='resolved'?'resolved':d.answered?'answered':'open'}</span><b>${esc(String(d.text).slice(0,160))}</b><br><small>${esc(d.authorName||'Student')} • ${esc([d.subject,d.chapter].filter(Boolean).join(' • '))} • ${toDate(d.createdAt)?toDate(d.createdAt).toLocaleDateString():''}</small></div><div id="dd-${d.id}" style="width:100%"></div><button class="aa-btn sm alt" onclick="AA.openDoubt('${d.id}')">Open thread</button></div>`).join(''):empty('No doubts found.','💬'); };
AA.askDoubt=async()=>{ const text=$('db-text').value.trim(); if(text.length<8) return showToast('Please describe your doubt (min 8 characters).'); const files=[...$('db-file').files].slice(0,2); const atts=[];
  try{ for(const f of files){ if(f.size>5*1024*1024) throw new Error(f.name+' is larger than 5 MB'); const ref=firebase.storage().ref(`doubts/${currentUid}/${Date.now()}_${f.name.replace(/[^\w.]/g,'_')}`); await ref.put(f,{contentType:f.type}); atts.push({name:f.name,url:await ref.getDownloadURL(),type:f.type}); }
    await db.collection('doubts').add({ownerUid:currentUid,authorName:currentProfile.name||'Student',text,subject:$('db-sub').value.trim().slice(0,60),chapter:$('db-chap').value.trim().slice(0,80),context:[$('db-sub').value.trim(),$('db-chap').value.trim()].filter(Boolean).join(' • ').slice(0,160),status:'open',answered:false,upvotes:0,attachments:atts,createdAt:FV.serverTimestamp(),updatedAt:FV.serverTimestamp()}); showToast('Doubt posted'); AA.openHub('doubts'); }catch(e){ showToast('Could not post: '+e.message); } };
AA.openDoubt=async id=>{ const box=$('dd-'+id); if(box.innerHTML){ box.innerHTML=''; return; } box.innerHTML=skeleton(); const d=S.doubts.find(x=>x.id===id); const [cm,votes]=await Promise.all([getDocs(db.collection('doubts').doc(id).collection('comments').orderBy('createdAt','asc').limit(100)),getDocs(db.collection('doubts').doc(id).collection('votes'))]);
  const mine=d.ownerUid===currentUid, voted=votes.some(v=>v.id===currentUid);
  box.innerHTML=`<div class="aa-card" style="margin:8px 0"><div>${esc(d.text)}</div>${(d.attachments||[]).map(a=>`<div><a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">📎 ${esc(a.name)}</a></div>`).join('')}<div class="aa-ctrl"><button onclick="AA.voteDoubt('${id}',${voted})">${voted?'▲ Voted':'▲ Upvote'} (${votes.length})</button>${mine?`<button onclick="AA.setDoubtStatus('${id}','${d.status==='resolved'?'open':'resolved'}')">${d.status==='resolved'?'Mark unresolved':'Mark resolved'}</button>`:''}</div><div class="aa-list" style="margin-top:8px">${cm.map(c=>`<div class="aa-row"><div>${c.isStaff?'<span class="aa-pill ok">Teacher/Admin</span>':''}${d.bestCommentId===c.id?'<span class="aa-pill warn">★ Best answer</span>':''}<b>${esc(c.authorName||'')}</b>: ${esc(c.text)}</div>${mine&&d.bestCommentId!==c.id?`<button class="aa-btn sm alt" onclick="AA.bestAnswer('${id}','${c.id}')">Best</button>`:''}</div>`).join('')||'<div class="aa-sub">No replies yet.</div>'}</div><div class="aa-inline" style="margin-top:8px"><input id="dc-${id}" maxlength="1000" placeholder="Write a reply…"><button class="aa-btn sm" onclick="AA.replyDoubt('${id}')">Reply</button></div></div>`; };
AA.replyDoubt=async id=>{ const tx=$('dc-'+id).value.trim(); if(!tx) return; try{ await db.collection('doubts').doc(id).collection('comments').add({ownerUid:currentUid,authorName:currentProfile.name||'Student',text:tx,isStaff:isAdmin||isTeacher,createdAt:FV.serverTimestamp()}); if(isAdmin||isTeacher) await db.collection('doubts').doc(id).update({answered:true,updatedAt:FV.serverTimestamp()}).catch(()=>{}); $('dd-'+id).innerHTML=''; AA.openDoubt(id); }catch(e){ showToast(e.message); } };
AA.voteDoubt=async(id,voted)=>{ const r=db.collection('doubts').doc(id).collection('votes').doc(currentUid); try{ voted?await r.delete():await r.set({at:FV.serverTimestamp()}); $('dd-'+id).innerHTML=''; AA.openDoubt(id); }catch(e){ showToast(e.message); } };
AA.setDoubtStatus=async(id,st)=>{ await db.collection('doubts').doc(id).update({status:st,updatedAt:FV.serverTimestamp()}).catch(e=>showToast(e.message)); AA.openHub('doubts'); };
AA.bestAnswer=async(id,cid)=>{ await db.collection('doubts').doc(id).update({bestCommentId:cid,updatedAt:FV.serverTimestamp()}).catch(e=>showToast(e.message)); const d=S.doubts.find(x=>x.id===id); d.bestCommentId=cid; $('dd-'+id).innerHTML=''; AA.openDoubt(id); };

H.assignments = {title:()=>t('t_assignments'), async render(box,my){
  const L=await getDocs(db.collection('assignments').orderBy('createdAt','desc').limit(30)); if(!live(my)) return;
  const subs=await Promise.all(L.map(a=>db.collection('assignments').doc(a.id).collection('submissions').doc(currentUid).get().then(s=>s.exists?s.data():null).catch(()=>null)));
  box.innerHTML=hubShell(esc(t('t_assignments')), L.length?`<div class="aa-list">${L.map((a,i)=>{ const s=subs[i], due=a.due?new Date(a.due):null, late=due&&due<new Date(); return `<div class="aa-card"><h4>${esc(a.title)} <span class="aa-pill ${s?(s.status==='evaluated'?'ok':'warn'):late?'bad':''}">${s?esc(s.status):late?'overdue':'pending'}</span></h4><div class="aa-sub">${esc([a.exam,a.subject].filter(Boolean).join(' • '))} • due ${a.due?esc(a.due):'—'} • max ${a.maxMarks||'—'}</div><p>${esc(a.instructions||'')}</p>${a.link?`<a href="${esc(safeUrl(a.link))}" target="_blank" rel="noopener">Resource</a>`:''}${s&&s.status==='evaluated'?`<div class="aa-card"><b>Marks: ${s.marks}/${a.maxMarks||'—'}</b><br>${esc(s.feedback||'')}</div>`:''}${s&&s.status==='returned'?`<div class="aa-err">Returned for correction: ${esc(s.feedback||'')}</div>`:''}${!s||s.status==='returned'||s.status==='submitted'?`<div class="aa-form"><textarea id="as-${a.id}" placeholder="Your answer…">${esc(s?s.text:'')}</textarea><label>Attach PDF/image (optional)<input type="file" id="asf-${a.id}" accept="image/png,image/jpeg,image/webp,application/pdf"></label><button class="aa-btn sm" onclick="AA.submitAssign('${a.id}','${a.due||''}')">${s?'Update submission':'Submit'}</button></div>`:''}${s&&s.late?'<span class="aa-pill bad">late submission</span>':''}</div>`; }).join('')}</div>`:empty('No assignments yet.','📚'));
}};
AA.submitAssign=async(id,due)=>{ const text=$('as-'+id).value.trim(); const f=$('asf-'+id).files[0]; if(!text&&!f) return showToast('Write an answer or attach a file.'); try{ let att=[]; if(f){ if(f.size>5*1024*1024) throw new Error('File over 5 MB'); const ref=firebase.storage().ref(`doubts/${currentUid}/asg_${id}_${Date.now()}_${f.name.replace(/[^\w.]/g,'_')}`); await ref.put(f,{contentType:f.type}); att=[{name:f.name,url:await ref.getDownloadURL()}]; }
  const ref=db.collection('assignments').doc(id).collection('submissions').doc(currentUid); const ex=await ref.get(); const data={ownerUid:currentUid,name:currentProfile.name||'',text:text.slice(0,5000),attachments:att,status:'submitted',late:!!(due&&new Date(due+'T23:59:59')<new Date()),submittedAt:FV.serverTimestamp()}; if(ex.exists){ delete data.ownerUid; delete data.name; } await (ex.exists?ref.update(data):ref.set(data)); showToast('Submitted ✔'); AA.openHub('assignments'); }catch(e){ showToast('Submit failed: '+e.message); } };

H.leaderboard = {title:()=>t('t_leaderboard'), async render(box,my){
  const [all,wk]=await Promise.all([db.collection('leaderboards').doc('alltime').get().catch(()=>null),db.collection('leaderboards').doc('weekly').get().catch(()=>null)]); if(!live(my)) return; S.lb={alltime:all&&all.exists?all.data():null,weekly:wk&&wk.exists?wk.data():null};
  box.innerHTML=hubShell(esc(t('t_leaderboard')), `<div class="aa-tabs"><button class="aa-tab on" onclick="AA.lbTab('weekly',this)">This week</button><button class="aa-tab" onclick="AA.lbTab('alltime',this)">All time</button></div><div id="lb-body"></div><div class="aa-sub">Rankings are computed on the server from verified XP. You can hide your name in Profile → Privacy.</div>`); AA.lbTab('weekly');
}};
AA.lbTab=(k,btn)=>{ if(btn){ btn.parentNode.querySelectorAll('.aa-tab').forEach(b=>b.classList.remove('on')); btn.classList.add('on'); } const d=S.lb[k]; if(!d||!d.entries||!d.entries.length){ $('lb-body').innerHTML=empty('Leaderboard has not been generated yet. It refreshes automatically once the server functions are deployed.','🏆'); return; }
  $('lb-body').innerHTML=`<div class="aa-list">${d.entries.map((e,i)=>`<div class="aa-row" ${e.uid===currentUid?'style="outline:2px solid var(--aa-accent)"':''}><div><b>#${i+1}</b> ${esc(e.name)} <small>Lv ${e.level||1}</small></div><b>${e.xp} XP</b></div>`).join('')}</div><div class="aa-sub">Updated ${d.updatedAt&&toDate(d.updatedAt)?toDate(d.updatedAt).toLocaleString():''}</div>`; };

/* =========================================================
   PREMIUM / HELP / LEGAL / PROFILE / AI / NOTIFICATIONS
   ========================================================= */
const DEFAULT_PLANS=[{id:'monthly',name:'Monthly Premium',days:30},{id:'quarterly',name:'Quarterly Premium',days:90},{id:'halfyearly',name:'Half-Yearly Premium',days:180},{id:'yearly',name:'Yearly Premium',days:365}];
H.premium = {title:()=>t('t_premium'), async render(box,my){
  const pay=await getDocs(db.collection('payments').where('uid','==',currentUid).limit(50)).catch(()=>[]); if(!live(my)) return; const plans=(S.site.plansList&&S.site.plansList.length)?S.site.plansList:DEFAULT_PLANS;
  const exp=toDate(currentProfile.premiumExpiry), active=currentProfile.isPremium&&(!exp||exp>new Date()); const canPay=!!cfg().razorpayKeyId;
  box.innerHTML=hubShell(esc(t('t_premium')), `<div class="aa-card"><h4>Your plan</h4><div class="aa-stat">${active?'Premium':'Free'}</div><div class="aa-sub">${active?(exp?'Valid until '+exp.toLocaleDateString()+' ('+Math.max(0,Math.ceil((exp-new Date())/864e5))+' days left)':'No expiry'):'Upgrade to unlock premium lectures, PDFs, mock tests, advanced analytics and higher AI limits.'}</div></div>
  <div class="aa-grid" style="margin:12px 0">${plans.map(p=>`<div class="aa-card"><h4>${esc(p.name)}</h4><div class="aa-stat">${p.price!=null?'₹'+esc(p.price):'—'}</div><div class="aa-sub">${esc(p.days)} days</div><div>${(p.features||[]).map(f=>'✔ '+esc(f)).join('<br>')}</div><div class="aa-inline" style="margin-top:8px"><input id="cp-${esc(p.id)}" placeholder="Coupon (optional)"><button class="aa-btn sm" ${canPay&&p.price!=null?'':'disabled title="Payments are not configured"'} onclick="AA.buy('${esc(p.id)}')">Buy</button></div></div>`).join('')}</div>
  ${canPay?'':'<div class="aa-announcement">Online payment is not configured yet (admin must add Razorpay keys and deploy the payment functions). Ask support to activate premium manually.</div>'}
  <h4 style="margin-top:14px">Payment history</h4><div class="aa-list">${pay.sort((a,b)=>(toDate(b.createdAt)||0)-(toDate(a.createdAt)||0)).map(p=>`<div class="aa-row"><div>${esc(p.planName||p.planId)} — ₹${esc(p.amount)} <span class="aa-pill ${p.status==='paid'?'ok':'bad'}">${esc(p.status)}</span><br><small>${toDate(p.createdAt)?toDate(p.createdAt).toLocaleString():''} • ${esc(p.paymentId||p.orderId||'')}</small></div>${p.status==='paid'?`<button class="aa-btn sm alt" onclick='AA.invoice(${JSON.stringify(p.id)})'>Invoice</button>`:''}</div>`).join('')||empty('No payments yet.','💳')}</div>`); S.pay=pay;
}};
function loadScript(src){ return new Promise((res,rej)=>{ if(document.querySelector(`script[src="${src}"]`)) return res(); const s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=()=>rej(new Error('Could not load '+src)); document.head.appendChild(s); }); }
AA.buy=async planId=>{ try{ showToast('Creating secure order…'); const coupon=($('cp-'+planId)||{}).value||''; const o=await callFn('createOrder',{planId,coupon}); await loadScript('https://checkout.razorpay.com/v1/checkout.js');
  new Razorpay({key:cfg().razorpayKeyId,order_id:o.orderId,amount:o.amount,currency:o.currency,name:'Ajay Academy',description:o.planName,prefill:{name:currentProfile.name,email:currentProfile.email},handler:async resp=>{ showToast('Payment received — verifying with the server…'); try{ await callFn('verifyPayment',{orderId:resp.razorpay_order_id,paymentId:resp.razorpay_payment_id,signature:resp.razorpay_signature}); }catch(e){ console.warn('verifyPayment (webhook may still activate):',e); } let n=0; const iv=setInterval(()=>{ n++; if(currentProfile.isPremium||n>20){ clearInterval(iv); AA.openHub('premium'); } },2000); }}).open(); }catch(e){ showToast(fnErr(e)); } };
AA.invoice=id=>{ const p=(S.pay||[]).find(x=>x.id===id); if(!p) return; const w=window.open('','_blank'); if(!w) return showToast('Allow pop-ups.'); const amt=Number(p.amount)||0; w.document.write(`<html><head><meta charset="utf-8"><title>Invoice</title><style>body{font-family:Arial;max-width:640px;margin:30px auto}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:8px;text-align:left}</style></head><body><h2>Ajay Academy — Payment receipt</h2><p>Receipt for: ${esc(currentProfile.name)} (${esc(currentProfile.email)})<br>Date: ${toDate(p.createdAt)?toDate(p.createdAt).toLocaleString():''}<br>Payment ID: ${esc(p.paymentId||'')}<br>Order ID: ${esc(p.orderId||'')}</p><table><tr><th>Item</th><th>Amount (INR)</th></tr><tr><td>${esc(p.planName||p.planId)}</td><td>${amt.toFixed(2)}</td></tr></table><p><small>This is a payment receipt, not a GST tax invoice. Add your GSTIN/invoice numbering with your accountant before issuing tax invoices.</small></p><script>setTimeout(()=>print(),400)<\/script></body></html>`); w.document.close(); };

H.help = {title:()=>t('t_help'), async render(box,my){
  const [faq,tick]=await Promise.all([getDocs(db.collection('siteContent').where('type','==','faq').limit(100)).catch(()=>[]),getDocs(db.collection('tickets').where('ownerUid','==',currentUid).limit(30)).catch(()=>[])]); if(!live(my)) return; const c=S.site.contact||{};
  box.innerHTML=hubShell(esc(t('t_help')), `<div class="aa-tabs"><button class="aa-tab on" onclick="AA.helpTab('faq',this)">FAQ</button><button class="aa-tab" onclick="AA.helpTab('guide',this)">Getting started</button><button class="aa-tab" onclick="AA.helpTab('ticket',this)">Contact support</button><button class="aa-tab" onclick="AA.helpTab('mine',this)">My tickets (${tick.length})</button></div><div id="hp-body"></div>`);
  const bodies={faq:faq.length?`<div class="aa-list">${faq.sort((a,b)=>(a.order||0)-(b.order||0)).map(f=>`<details class="aa-card"><summary><b>${esc(f.title)}</b></summary><p>${esc(f.body)}</p></details>`).join('')}</div>`:empty('No FAQs published yet.','❓'),
   guide:`<div class="aa-list">${['Pick your exam on the home screen → subject → Lectures / Mock / PYQ / Notes.','Lectures resume automatically. Use ← → keys (±10s), Space, T (theater), C (complete), B (bookmark), N (note).','Finish a lecture to schedule spaced revisions (1, 3, 7 and 21 days).','Wrong answers go to your Mistake Bank automatically; practise them until marked resolved.','Open Dashboard to see goals, streak, heatmap and weak subjects.','Set your target exam and date in Profile & Goals.'].map((x,i)=>`<div class="aa-row"><div><b>${i+1}.</b> ${x}</div></div>`).join('')}</div>`,
   ticket:`<div class="aa-form aa-card"><select id="tk-type"><option value="support">Support</option><option value="bug">Bug report</option><option value="feature">Feature request</option><option value="feedback">Feedback / suggestion</option></select><input id="tk-subj" maxlength="100" placeholder="Subject"><textarea id="tk-msg" maxlength="2000" placeholder="Describe the problem or idea…"></textarea><button class="aa-btn" onclick="AA.sendTicket()">Send</button><div class="aa-sub">${[c.email,c.phone,c.whatsapp].filter(Boolean).map(esc).join(' • ')||esc(cfg().supportEmail||'')}</div></div>`,
   mine:`<div class="aa-list">${tick.map(k=>`<div class="aa-card"><b>${esc(k.subject)}</b> <span class="aa-pill ${k.status==='closed'?'ok':'warn'}">${esc(k.status)}</span><div class="aa-sub">${esc(k.type)} • ${toDate(k.createdAt)?toDate(k.createdAt).toLocaleDateString():''}</div><p>${esc(k.message)}</p>${k.reply?`<div class="aa-card"><b>Reply:</b> ${esc(k.reply)}</div>`:''}</div>`).join('')||empty('No tickets.','🎫')}</div>`};
  S.helpBodies=bodies; AA.helpTab('faq');
}};
AA.helpTab=(k,btn)=>{ if(btn){ btn.parentNode.querySelectorAll('.aa-tab').forEach(b=>b.classList.remove('on')); btn.classList.add('on'); } $('hp-body').innerHTML=S.helpBodies[k]; };
AA.sendTicket=async()=>{ const sj=$('tk-subj').value.trim(), m=$('tk-msg').value.trim(); if(!sj||m.length<10) return showToast('Add a subject and a message (10+ chars).'); try{ await db.collection('tickets').add({ownerUid:currentUid,name:currentProfile.name||'',email:currentProfile.email||'',type:$('tk-type').value,subject:sj,message:m,status:'open',priority:'normal',createdAt:FV.serverTimestamp()}); showToast('Sent — we will reply here.'); AA.openHub('help'); }catch(e){ showToast(e.message); } };
H.legal = {title:()=>'Privacy & Terms', async render(box){ const L=S.site.legal||{}; box.innerHTML=hubShell('Privacy & Terms',`<div class="aa-card"><h4>Privacy Policy</h4><p style="white-space:pre-wrap">${esc(L.privacy||'We store your name, email, study progress, notes, test attempts and uploads you create, only to run Ajay Academy. Data is stored in Google Firebase. You can export or delete your data from Profile → Privacy. We do not sell personal data.\n\n(Template text — the owner must replace it in Admin → Website → Legal with a policy reviewed for their situation.)')}</p></div><div class="aa-card" style="margin-top:10px"><h4>Terms & Conditions</h4><p style="white-space:pre-wrap">${esc(L.terms||'Content is for personal study by registered students. Do not share accounts or redistribute paid material. Accounts that abuse the platform may be suspended. Results, AI answers and readiness scores are study aids, not official evaluations.\n\n(Template text — replace in Admin → Website → Legal.)')}</p></div>`); }};

H.profile = {title:()=>t('t_profile'), async render(box,my){
  const pd=currentProfile.profileData||{}, pr=currentProfile.preferences||{}, g=goals(), nf=pr.notif||{}; const logins=await getDocs(uc('logins').orderBy('at','desc').limit(5)).catch(()=>[]); if(!live(my)) return; const u=firebase.auth().currentUser;
  box.innerHTML=hubShell(esc(t('t_profile')), `<div class="aa-grid"><div class="aa-card aa-form"><h4>Profile</h4><div style="display:flex;gap:12px;align-items:center">${pd.photoURL?`<img src="${esc(safeUrl(pd.photoURL))}" alt="Profile photo" style="width:64px;height:64px;border-radius:50%;object-fit:cover">`:'<div style="font-size:2.4rem">👤</div>'}<label>Photo<input type="file" id="pf-photo" accept="image/png,image/jpeg,image/webp" onchange="AA.uploadPhoto(this)"></label></div>
  <label>Full name<input id="pf-name" value="${esc(currentProfile.name||'')}" maxlength="80"></label><label>Student ID<input value="AA-${esc((currentUid||'').slice(0,8).toUpperCase())}" disabled></label><label>Email<input value="${esc(currentProfile.email||'')}" disabled> ${u&&!u.emailVerified?'<button class="aa-btn sm alt" onclick="AA.verifyEmail()">Send verification email</button>':'<span class="aa-pill ok">verified</span>'}</label><label>Phone (optional)<input id="pf-phone" maxlength="15" value="${esc(pd.phone||'')}"></label>
  <label>Target exam<select id="pf-exam"><option value="">—</option>${Object.keys(DATA).map(k=>`<option ${pd.targetExam===k?'selected':''}>${esc(k)}</option>`).join('')}</select></label><label>Exam date<input type="date" id="pf-date" value="${esc(pd.examDate||'')}"></label><label>Attempt year<input id="pf-year" maxlength="4" value="${esc(pd.attemptYear||'')}"></label><label>Preferred study time<select id="pf-time">${['','Morning','Afternoon','Evening','Night'].map(x=>`<option ${pd.studyTime===x?'selected':''}>${x}</option>`).join('')}</select></label><label>Bio<textarea id="pf-bio" maxlength="300">${esc(pd.bio||'')}</textarea></label><label style="display:flex;gap:6px"><input type="checkbox" id="pf-hide" ${pd.hideFromLeaderboard?'checked':''} style="width:auto"> Hide my name on leaderboards</label></div>
  <div class="aa-card aa-form"><h4>Daily goals</h4><label>Lectures<input type="number" id="g-l" min="0" max="20" value="${g.lectures}"></label><label>MCQs<input type="number" id="g-m" min="0" max="500" value="${g.mcqs}"></label><label>Focus minutes<input type="number" id="g-f" min="0" max="720" value="${g.focusMinutes}"></label><label>Flashcards<input type="number" id="g-c" min="0" max="200" value="${g.flashcards}"></label>
  <h4>Appearance & accessibility</h4><label>Theme<select id="pf-theme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label><label>Accent colour<input type="color" id="pf-accent" value="${esc(pr.accent||'#6366F1')}"></label><label>Text size (${pr.fontSize||16}px)<input type="range" id="pf-fs" min="14" max="22" value="${pr.fontSize||16}"></label><label style="display:flex;gap:6px"><input type="checkbox" id="pf-rm" ${pr.reducedMotion?'checked':''} style="width:auto"> Reduce motion</label><label style="display:flex;gap:6px"><input type="checkbox" id="pf-rd" ${pr.readingMode?'checked':''} style="width:auto"> Reading mode</label><label style="display:flex;gap:6px"><input type="checkbox" id="pf-hc" ${pr.contrast?'checked':''} style="width:auto"> High contrast</label>
  <h4>Notifications</h4>${[['lectures','New lectures / tests'],['revision','Revision reminders'],['goal','Daily study reminder'],['doubts','Doubt replies'],['premium','Premium expiry']].map(([k,l])=>`<label style="display:flex;gap:6px"><input type="checkbox" class="pf-nf" data-k="${k}" ${nf[k]!==false?'checked':''} style="width:auto"> ${l}</label>`).join('')}<button class="aa-btn alt sm" onclick="AA.enablePush()">Enable browser / push notifications</button></div></div>
  <div class="aa-ctrl" style="margin:12px 0"><button class="aa-btn ok" onclick="AA.saveProfile()">Save all</button><button class="aa-btn alt" onclick="AA.openHub('certificates')">🎓 Certificates</button></div>
  <div class="aa-grid"><div class="aa-card aa-form"><h4>Security</h4><input type="password" id="pw-old" placeholder="Current password" autocomplete="current-password"><input type="password" id="pw-new" placeholder="New password (min 8)" autocomplete="new-password"><button class="aa-btn alt" onclick="AA.changePw()">Change password</button><h4>Recent sign-ins</h4>${logins.map(l=>`<div class="aa-sub">${toDate(l.at)?toDate(l.at).toLocaleString():''} — ${esc(String(l.ua||'').slice(0,60))}</div>`).join('')||'<div class="aa-sub">—</div>'}<div class="aa-sub">Firebase does not expose a list of active sessions to the browser. To end a session on another device, change your password.</div></div>
  <div class="aa-card"><h4>Privacy</h4><div class="aa-ctrl"><button onclick="AA.exportMyData()">⬇ Export my data (JSON)</button><button style="color:#ef4444" onclick="AA.deleteAccount()">Delete my account</button></div><div class="aa-sub">Deleting removes your profile, progress, notes, flashcards and attempts permanently.</div></div></div>`); $('pf-theme').value=localStorage.getItem('aa_theme')||currentProfile.theme||'system';
}};
AA.saveProfile=async()=>{ const nf={}; document.querySelectorAll('.pf-nf').forEach(c=>nf[c.dataset.k]=c.checked); const th=$('pf-theme').value; localStorage.setItem('aa_theme',th);
  const upd={name:$('pf-name').value.trim().slice(0,80)||currentProfile.name,theme:th,dailyGoal:{lectures:+$('g-l').value||0,mcqs:+$('g-m').value||0,focusMinutes:+$('g-f').value||0,flashcards:+$('g-c').value||0},
   profileData:{...(currentProfile.profileData||{}),phone:$('pf-phone').value.trim(),targetExam:$('pf-exam').value,examDate:$('pf-date').value,attemptYear:$('pf-year').value.trim(),studyTime:$('pf-time').value,bio:$('pf-bio').value.trim(),hideFromLeaderboard:$('pf-hide').checked},
   preferences:{...(currentProfile.preferences||{}),accent:$('pf-accent').value,fontSize:+$('pf-fs').value,reducedMotion:$('pf-rm').checked,readingMode:$('pf-rd').checked,contrast:$('pf-hc').checked,notif:nf}};
  try{ await db.collection('users').doc(currentUid).update(upd); if(upd.name!==firebase.auth().currentUser.displayName) await firebase.auth().currentUser.updateProfile({displayName:upd.name}); AA.invalidate(); showToast('Profile saved ✔'); setTimeout(applyPrefs,400); }catch(e){ showToast('Save failed: '+e.message); } };
AA.uploadPhoto=async inp=>{ const f=inp.files[0]; if(!f) return; if(f.size>3*1024*1024) return showToast('Photo must be under 3 MB.'); try{ const ref=firebase.storage().ref(`users/${currentUid}/avatar_${Date.now()}`); await ref.put(f,{contentType:f.type}); const url=await ref.getDownloadURL(); await db.collection('users').doc(currentUid).update({profileData:{...(currentProfile.profileData||{}),photoURL:url}}); showToast('Photo updated'); AA.openHub('profile'); }catch(e){ showToast('Upload failed: '+e.message); } };
AA.verifyEmail=async()=>{ try{ await firebase.auth().currentUser.sendEmailVerification(); showToast('Verification email sent.'); }catch(e){ showToast(e.message); } };
AA.changePw=async()=>{ const o=$('pw-old').value, n=$('pw-new').value; if(n.length<8) return showToast('New password must be at least 8 characters.'); try{ const u=firebase.auth().currentUser; await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email,o)); await u.updatePassword(n); showToast('Password changed ✔'); $('pw-old').value=$('pw-new').value=''; }catch(e){ showToast(e.code==='auth/wrong-password'||e.code==='auth/invalid-credential'?'Current password is wrong.':e.message); } };
AA.exportMyData=async()=>{ const out={profile:{...currentProfile},exportedAt:new Date().toISOString()}; for(const c of ['progress','notes','bookmarks','mistakes','attempts','flashcards','tasks','studyLog','revisions','focusSessions','mentorData']){ try{ out[c]=(await getDocs(uc(c).limit(2000))).map(x=>JSON.parse(JSON.stringify(x))); }catch(_){} } download('ajay-academy-my-data.json',JSON.stringify(out,null,2)); };
AA.deleteAccount=async()=>{ if(!confirmDo('This permanently deletes your account and ALL your data. Continue?')) return; if(prompt('Type DELETE to confirm')!=='DELETE') return; try{ await callFn('deleteMyAccount',{}); showToast('Account deleted.'); setTimeout(()=>location.reload(),800); }catch(e){ showToast(fnErr(e)); } };

/* ---- certificates (issued and verified by the server) ---- */
H.certificates = {title:()=>'Certificates', async render(box,my){
  const [cert,d]=await Promise.all([getDocs(db.collection('certificates').where('uid','==',currentUid).limit(50)).catch(()=>[]),loadStats()]); if(!live(my)) return;
  const groups={}; d.progress.filter(p=>p.completed&&p.exam&&p.subject&&p.chapter).forEach(p=>{ const k=[p.exam,p.subject,p.chapter].join('||'); groups[k]=(groups[k]||0)+1; }); S.certs=cert;
  box.innerHTML=hubShell('Certificates',`<div class="aa-sub">A certificate is issued only when the server confirms you completed every lecture of a chapter. Each has a unique ID anyone can verify below.</div><div class="aa-list" style="margin:10px 0">${Object.entries(groups).map(([k,n])=>{ const [e,s2,c]=k.split('||'); return `<div class="aa-row"><div><b>${esc(c)}</b><br><small>${esc(e)} • ${esc(s2)} • ${n} lecture(s) completed by you</small></div><button class="aa-btn sm" onclick="AA.claimCert('${esc(e)}','${esc(s2)}','${esc(c).replace(/'/g,'&#39;')}')">Claim</button></div>`; }).join('')||empty('Complete lectures to unlock certificates.','🎓')}</div><h4>My certificates</h4><div class="aa-list">${cert.map(c=>`<div class="aa-row"><div><b>${esc(c.course)}</b><br><small>ID ${esc(c.id)} • ${toDate(c.issuedAt)?toDate(c.issuedAt).toLocaleDateString():''}</small></div><button class="aa-btn sm alt" onclick="AA.printCert('${esc(c.id)}')">Print / PDF</button></div>`).join('')||'<div class="aa-sub">None yet.</div>'}</div><h4 style="margin-top:12px">Verify a certificate</h4><div class="aa-inline"><input id="cv-id" placeholder="Certificate ID"><button class="aa-btn" onclick="AA.verifyCert()">Verify</button></div><div id="cv-out"></div>`); }};
AA.claimCert=async(e,s2,c)=>{ try{ const r=await callFn('issueCertificate',{exam:e,subject:s2,chapter:c}); showToast('Certificate issued: '+r.id); AA.openHub('certificates'); }catch(x){ showToast(fnErr(x)); } };
AA.verifyCert=async()=>{ try{ const r=await callFn('verifyCertificate',{id:$('cv-id').value.trim()}); $('cv-out').innerHTML=r.valid?`<div class="aa-pill ok">VALID</div> ${esc(r.name)} — ${esc(r.course)} (${esc(r.date)})`:'<div class="aa-pill bad">Not found</div>'; }catch(x){ $('cv-out').innerHTML=`<div class="aa-err">${esc(fnErr(x))}</div>`; } };
AA.printCert=id=>{ const c=(S.certs||[]).find(x=>x.id===id); if(!c) return; const w=window.open('','_blank'); if(!w) return showToast('Allow pop-ups.'); w.document.write(`<html><head><meta charset="utf-8"><title>Certificate ${esc(id)}</title><style>body{font-family:Georgia,serif;text-align:center;border:10px double #6366f1;margin:20px;padding:50px}h1{font-size:40px;color:#4338ca}</style></head><body><h1>Certificate of Completion</h1><p>This certifies that</p><h2>${esc(c.name)}</h2><p>has successfully completed</p><h3>${esc(c.course)}</h3><p>Issued ${toDate(c.issuedAt)?toDate(c.issuedAt).toLocaleDateString():''}</p><p><small>Certificate ID: ${esc(id)} — verify inside Ajay Academy → Profile → Certificates</small></p><script>setTimeout(()=>print(),400)<\/script></body></html>`); w.document.close(); };

/* ---- AI assistant (server-side only; API key never in browser) ---- */
const AI_MODES={ask:'Ask / explain a concept',simple:'Explain in simple language',summary:'Topic summary',notes:'Revision notes',mcq:'Practice MCQs',flash:'Flashcards',plan:'Study plan suggestions',evaluate:'Evaluate my descriptive answer',pdf:'Ask about my PDF text'};
H.ai = {title:()=>t('t_ai'), async render(box){
  box.innerHTML=hubShell(esc(t('t_ai')), `<div class="aa-card aa-form"><div class="aa-inline"><select id="ai-mode">${Object.entries(AI_MODES).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select><select id="ai-lang"><option value="${lang()==='hi'?'Hindi':'English'}">${lang()==='hi'?'हिन्दी':'English'}</option><option value="${lang()==='hi'?'English':'Hindi'}">${lang()==='hi'?'English':'हिन्दी'}</option></select></div><textarea id="ai-q" placeholder="Type your question, topic, or answer to evaluate…" maxlength="4000"></textarea><label>Optional: upload a PDF (text is read in your browser; first ~30 pages)<input type="file" id="ai-pdf" accept="application/pdf" onchange="AA.readPdf(this)"></label><textarea id="ai-ctx" placeholder="Context from your PDF / lecture notes (optional)" maxlength="14000" style="min-height:60px"></textarea><button class="aa-btn" id="ai-go" onclick="AA.runAI()">Ask AI</button><div class="aa-sub">AI can make mistakes — verify important facts. Marks given for descriptive answers are practice feedback, not an official evaluation. Usage limits depend on your plan.</div></div><div id="ai-out" class="aa-card" style="margin-top:12px"></div>`);
  if(S.aiPrefill){ $('ai-q').value=S.aiPrefill; S.aiPrefill=''; }
}};
AA.askAI=p=>{ S.aiPrefill=p; AA.openHub('ai'); };
AA.explainMistake=id=>{ const m=S.mis.find(x=>x.id===id); AA.askAI(`Explain why the correct answer is "${m.answer}" for this question and why my answer "${m.selected}" is wrong:\n${m.question}\nOptions: ${Object.entries(m.options||{}).map(([k,v])=>k.toUpperCase()+') '+v).join(' ')}`); };
AA.readPdf=async inp=>{ const f=inp.files[0]; if(!f) return; if(f.size>15*1024*1024) return showToast('PDF too large (max 15 MB).'); try{ showToast('Reading PDF…'); await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; const pdf=await pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise; let txt=''; for(let i=1;i<=Math.min(30,pdf.numPages)&&txt.length<14000;i++){ const pg=await pdf.getPage(i); txt+=(await pg.getTextContent()).items.map(x=>x.str).join(' ')+'\n'; } $('ai-ctx').value=txt.slice(0,14000); $('ai-mode').value='pdf'; showToast(txt.trim()?'PDF text loaded':'No selectable text found (scanned PDFs need OCR, not supported).'); }catch(e){ showToast('Could not read PDF: '+e.message); } };
AA.runAI=async()=>{ const q=$('ai-q').value.trim(); if(!q) return showToast('Type something first.'); const b=$('ai-go'); b.disabled=true; $('ai-out').innerHTML=skeleton();
  try{ const r=await callFn('aiAssist',{mode:$('ai-mode').value,prompt:q,context:$('ai-ctx').value,language:$('ai-lang').value}); S.aiLast=r.text; $('ai-out').innerHTML=`<div style="white-space:pre-wrap">${esc(r.text).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>')}</div><div class="aa-sub">${r.remaining!=null?r.remaining+' AI requests left today':''}</div><div class="aa-ctrl"><button onclick="AA.aiToNote()">Save as note</button>${$('ai-mode').value==='flash'?'<button onclick="AA.aiToCards()">Create flashcards</button>':''}</div>`; }
  catch(e){ $('ai-out').innerHTML=`<div class="aa-err">${esc(fnErr(e))}</div>`; } b.disabled=false; };
AA.aiToNote=async()=>{ await uc('notes').add({kind:'note',title:'AI: '+($('ai-q').value.slice(0,60)||'note'),html:sanitizeHtml('<p>'+esc(S.aiLast).replace(/\n/g,'<br>')+'</p>'),subject:'',chapter:'',tags:['ai'],color:'indigo',pinned:false,archived:false,versions:[],createdAt:FV.serverTimestamp(),updatedAt:FV.serverTimestamp()}).catch(e=>showToast(e.message)); showToast('Saved to My Notes'); };
AA.aiToCards=async()=>{ const m=[...String(S.aiLast).matchAll(/Q[:.)]\s*(.+?)\n+\s*A[:.)]\s*(.+?)(?=\n+\s*Q[:.)]|$)/gs)].slice(0,30); if(!m.length) return showToast('Could not find Q:/A: pairs in the answer.'); const b=db.batch(); m.forEach(x=>b.set(uc('flashcards').doc(),newCard(x[1].trim(),x[2].trim(),'AI','medium',{source:'ai'}))); await b.commit(); showToast(m.length+' flashcards created'); };

/* ---- notifications ---- */
H.notifications = {title:()=>'Notifications', async render(box,my){ const L=await getDocs(uc('notifications').orderBy('createdAt','desc').limit(50)); if(!live(my)) return;
  box.innerHTML=hubShell('Notifications',`<div class="aa-ctrl"><button onclick="AA.readAll()">Mark all read</button><button onclick="AA.enablePush()">Enable browser / push</button></div><div class="aa-list" style="margin-top:10px">${L.map(n=>`<div class="aa-row" style="${n.read?'opacity:.65':''}"><div><b>${esc(n.title)}</b> ${n.read?'':'<span class="aa-pill bad">new</span>'}<br>${esc(n.body||'')}<br><small>${toDate(n.createdAt)?toDate(n.createdAt).toLocaleString():''} • ${esc(n.type||'')}</small></div></div>`).join('')||empty('No notifications yet.','🔔')}</div>`); }};
AA.readAll=async()=>{ const L=await getDocs(uc('notifications').where('read','==',false).limit(100)); const b=db.batch(); L.forEach(n=>b.update(uc('notifications').doc(n.id),{read:true})); await b.commit().catch(()=>{}); AA.openHub('notifications'); };
AA.enablePush=async()=>{ if(!('Notification' in window)) return showToast('Notifications are not supported in this browser.'); const p=await Notification.requestPermission(); if(p!=='granted') return showToast('Permission not granted.'); if(!cfg().vapidKey) return showToast('Browser reminders enabled. Server push needs a VAPID key in js/config.js.'); try{ await loadScript('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js'); const reg=await navigator.serviceWorker.ready; const tok=await firebase.messaging().getToken({vapidKey:cfg().vapidKey,serviceWorkerRegistration:reg}); if(tok) await uc('fcmTokens').doc(tok.slice(-40)).set({token:tok,ua:navigator.userAgent.slice(0,120),at:FV.serverTimestamp()}); showToast('Push notifications enabled ✔'); }catch(e){ showToast('Push setup failed: '+e.message); } };
function watchNotifications(){ try{ uc('notifications').where('read','==',false).limit(30).onSnapshot(s=>{ const b=$('aa-bell-count'); if(!b) return; b.textContent=s.size>=30?'30+':s.size; b.classList.toggle('hidden',s.size===0); },()=>{}); }catch(_){} }

/* =========================================================
   INIT: settings, maintenance, announcements, mentor sync, offline, reminders
   ========================================================= */
AA.onProfile = ()=>{ applyPrefs(); if(window.AD) AD.setup(); };
AA.init = async function(){
  applyPrefs(); applyI18n(); if(window.AD) AD.setup();
  try{ const [site,pat,plans]=await Promise.all([db.collection('settings').doc('site').get(),db.collection('settings').doc('patterns').get(),db.collection('settings').doc('plans').get()]); S.site=site.exists?site.data():{}; S.site.patterns=pat.exists?(pat.data().exams||{}):{}; S.site.plansList=plans.exists?(plans.data().plans||[]):[]; }catch(e){ S.site={patterns:{},plansList:[]}; }
  if(S.site.maintenance&&!isAdmin){ $('aa-maint-msg').textContent=S.site.maintenanceMessage||'Ajay Academy is being updated. Please check back soon.'; $('aa-maint').classList.remove('hidden'); }
  if(S.site.seo&&S.site.seo.title) document.title=S.site.seo.title; const c=S.site.contact||{}; $('aa-contact').textContent=[c.email,c.phone].filter(Boolean).join(' • ');
  if(S.site.footer) $('aa-contact').textContent=S.site.footer;
  if(!sessionStorage.getItem('aa_login_logged')){ sessionStorage.setItem('aa_login_logged','1'); uc('logins').add({at:FV.serverTimestamp(),ua:navigator.userAgent.slice(0,140)}).catch(()=>{}); }
  checkResumeExam(); watchNotifications(); showAnnouncement(); applyI18n();
  window.addEventListener('online',()=>$('aa-offline').classList.add('hidden')); window.addEventListener('offline',()=>$('aa-offline').classList.remove('hidden')); if(!navigator.onLine) $('aa-offline').classList.remove('hidden');
  if(!localStorage.getItem('aa_onboarded_'+currentUid)){ localStorage.setItem('aa_onboarded_'+currentUid,'1'); setTimeout(()=>{ showToast('Welcome! Open ❓ Help & Support → Getting started for a quick tour.'); },1500); }
  dueReminder();
};
async function showAnnouncement(){ try{ const L=await getDocs(db.collection('announcements').orderBy('createdAt','desc').limit(10)); const a=L.filter(x=>!x.expiresAt||toDate(x.expiresAt)>new Date()).sort((x,y)=>(y.pinned?1:0)-(x.pinned?1:0))[0]; const b=$('aa-announcement-banner'); if(a&&b.classList.contains('hidden')&&!localStorage.getItem('aa_resume_banner')){ const hid=localStorage.getItem('aa_ann_seen')===a.id; if(!hid){ b.classList.remove('hidden'); b.innerHTML=`📢 <b>${esc(a.title)}</b> ${esc(a.message||'')} <button class="aa-btn sm alt" onclick="localStorage.setItem('aa_ann_seen','${esc(a.id)}');this.parentNode.classList.add('hidden')">Dismiss</button>`; } } }catch(_){} }
async function dueReminder(){ try{ const pr=(currentProfile.preferences||{}).notif||{}; if(pr.revision===false||!('Notification' in window)||Notification.permission!=='granted'||localStorage.getItem('aa_rem_'+dkey())) return; const n=(await uc('flashcards').where('dueAt','<=',TS.now()).limit(50).get()).size; if(n>0){ localStorage.setItem('aa_rem_'+dkey(),'1'); new Notification('Time to revise',{body:`${n} flashcard(s) are due today.`}); } }catch(_){} }
/* mentor (EXAM_MENTOR.html iframe) cloud sync — last write wins at profile level */
let mentorT=null;
const mentorKey=()=>{ try{ return (new URL($('tool-frame').getAttribute('src'),location.href).searchParams.get('exam')||'default').replace(/[^\w-]/g,'_'); }catch(_){ return 'default'; } };
window.addEventListener('message',async e=>{
  if(e.origin!==location.origin||!e.data||!currentUid) return; const m=e.data;
  if(m.type==='AA_MENTOR_SYNC'&&m.payload){ clearTimeout(mentorT); mentorT=setTimeout(async()=>{ try{ const ex=String(m.payload.exam||'default').replace(/[^\w-]/g,'_'); const json=JSON.stringify(m.payload.state); if(json.length>900000) return showToast('Mentor data too large to sync.'); await uc('mentorData').doc(ex).set({payload:json,updatedAtMs:m.payload.updatedAt,updatedAt:FV.serverTimestamp()}); localStorage.setItem('aa_mentor_sync_'+ex,String(m.payload.updatedAt)); }catch(err){ console.warn('mentor sync',err); } },2500); }
  if(m.type==='AA_MENTOR_READY'){ try{ const ex=mentorKey(); const doc=await uc('mentorData').doc(ex).get(); if(!doc.exists) return; const cloud=doc.data(); const last=Number(localStorage.getItem('aa_mentor_sync_'+ex)||0); if((cloud.updatedAtMs||0)>last){ localStorage.setItem('aa_mentor_sync_'+ex,String(cloud.updatedAtMs)); e.source.postMessage({type:'AA_MENTOR_RESTORE',payload:{state:JSON.parse(cloud.payload)}},location.origin); } }catch(err){ console.warn('mentor restore',err); } }
  if(m.type==='AA_MENTOR_READY'){ applyPrefs(); }
});
})();
