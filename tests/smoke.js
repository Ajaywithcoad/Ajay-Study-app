// Smoke test: loads the real index.html + scripts in jsdom with a fake in-memory Firebase and exercises every hub, admin tab and exam type.
const {JSDOM,VirtualConsole}=require('jsdom'); const fs=require('fs'), path=require('path'); const root=path.join(__dirname,'..');
const errors=[]; const vc=new VirtualConsole(); vc.on('jsdomError',e=>errors.push('jsdomError: '+(e.detail&&e.detail.stack||e.message))); vc.on('error',e=>errors.push('console.error: '+e)); 
const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g,'');
const dom=new JSDOM(html,{runScripts:'dangerously',url:'http://localhost/',pretendToBeVisual:true,virtualConsole:vc}); const w=dom.window;
const snap=(docs=[])=>({exists:docs.length>0,size:docs.length,empty:!docs.length,docs:docs.map(d=>({id:d.id,data:()=>d,ref:{}})),forEach(f){docs.forEach(d=>f({id:d.id,data:()=>d,ref:{}}))},data:()=>docs[0],id:docs[0]&&docs[0].id});
const store={}; // collection path -> [{id,...}]
function mk(pathStr){ const q={ _p:pathStr, where(){return q},orderBy(){return q},limit(){return q},startAt(){return q},startAfter(){return q},
  get:async()=>snap(store[pathStr]||[]), onSnapshot(cb){cb(snap([]));return()=>{}}, add:async d=>{(store[pathStr]=store[pathStr]||[]).push({id:'n'+Math.random(),...d});return{id:'x'}},
  doc:id=>({id:id||'auto',collection:n=>mk(pathStr+'/'+(id||'auto')+'/'+n),get:async()=>{const f=(store[pathStr]||[]).find(d=>d.id===id);return f?{exists:true,id,data:()=>f}:{exists:false,id,data:()=>undefined}},set:async()=>{},update:async()=>{},delete:async()=>{}}) }; return q; }
const fsFn=()=>({collection:mk,collectionGroup:mk,doc:p=>{const [c,i]=p.split('/');return mk(c).doc(i)},batch:()=>({set(){},update(){},delete(){},commit:async()=>{}}),enablePersistence:()=>Promise.resolve(),settings(){}});
fsFn.FieldValue={increment:n=>n,serverTimestamp:()=>new Date(),arrayUnion:x=>x,delete:()=>null}; fsFn.Timestamp={now:()=>({toDate:()=>new Date(),toMillis:()=>Date.now()}),fromDate:d=>({toDate:()=>d,toMillis:()=>+d}),fromMillis:m=>({toDate:()=>new Date(m),toMillis:()=>m})}; fsFn.FieldPath={documentId:()=>'__name__'};
w.firebase={initializeApp(){},apps:[1],app:()=>({functions:()=>({httpsCallable:()=>async()=>{throw Object.assign(new Error('not deployed'),{code:'not-found'})}}),options:{projectId:'t',storageBucket:'b'}}),auth:Object.assign(()=>({onAuthStateChanged(cb){cb(null)},currentUser:{emailVerified:false,updateProfile:async()=>{}}}),{EmailAuthProvider:{credential(){}}}),firestore:fsFn,storage:()=>({ref:()=>({put:async()=>{},getDownloadURL:async()=>'https://firebasestorage.googleapis.com/x'})})};
w.matchMedia=()=>({matches:false,addEventListener(){}}); w.scrollTo=()=>{}; w.alert=()=>{}; w.confirm=()=>true; w.prompt=()=>'30'; w.requestAnimationFrame=f=>setTimeout(f,0);
const load=f=>{ const el=w.document.createElement('script'); el.textContent=fs.readFileSync(path.join(root,f),'utf8'); w.document.body.appendChild(el); };
const ev=c=>{ const el=w.document.createElement('script'); el.textContent=c; w.document.body.appendChild(el); };
const g=n=>{ ev('window.__t='+n); return w.__t; };
let fails=0; const ok=(c,m)=>{ if(c) console.log('  ✔',m); else {fails++;console.log('  ✘',m);} };
(async()=>{
  load('script.js'); load('js/config.js'); load('js/academy-features.js'); load('js/admin-panel.js');
  ev("currentUid='u1';currentProfile={name:'Test User',email:'t@x.com',role:'admin',xp:150,level:2,isPremium:true,preferences:{},dailyGoal:{},profileData:{targetExam:'SSC'}};isAdmin=true;");
  const now={toDate:()=>new Date(),toMillis:()=>Date.now()};
  store['users/u1/progress']=[{id:'c1',title:'Lec 1',url:'https://youtu.be/abc',exam:'SSC',subject:'Maths',chapter:'Algebra',completed:false,position:120,duration:600,updatedAt:now,watchedSeconds:300}];
  store['users/u1/attempts']=[{id:'a1',score:8,total:10,correct:8,wrong:2,skipped:0,accuracy:80,negative:0.5,timeSeconds:300,category:'SSC',subject:'Maths',chapter:'Algebra',createdAt:now,topics:{Algebra:{correct:8,wrong:2,total:10}},perQ:[]}];
  store['users/u1/mistakes']=[{id:'m1',question:'2+2?',options:{a:'3',b:'4'},answer:'b',selected:'a',wrongCount:2,mastered:false,subject:'Maths',lastWrongAt:now}];
  store['users/u1/flashcards']=[{id:'f1',front:'Capital of France',back:'Paris',dueAt:now,ef:2.5}]; store['users/u1/notes']=[{id:'n1',kind:'note',title:'N',html:'<p>hi <script>alert(1)</script><b>b</b></p>',updatedAt:now,tags:['x']}];
  store['users']=[{id:'u1',name:'Test',email:'t@x.com',role:'admin',createdAt:now,lastActive:now,xp:5}]; store['doubts']=[{id:'d1',text:'What is x?',ownerUid:'u2',createdAt:now,status:'open',attachments:[]}]; store['assignments']=[{id:'as1',title:'HW',due:'2099-01-01',createdAt:now}];
  console.log('Student hubs');
  await w.AA.init();
  for(const h of Object.keys(w.AA.hubs)){ await w.AA.openHub(h); await new Promise(r=>setTimeout(r,30)); const box=w.document.getElementById('aa-hub'); ok(box.innerHTML.length>80&&!box.querySelector('.aa-err'),'hub '+h+(box.querySelector('.aa-err')?' → '+box.querySelector('.aa-err').textContent.slice(0,120):'')); }
  console.log('Sanitizer'); const clean=w.AA.sanitizeHtml('<p onclick="x()">a<script>alert(1)</script><img src=x onerror=y><iframe src=z></iframe><b>b</b></p>'); ok(!/script|onclick|onerror|iframe|<img/i.test(clean)&&/<b>b<\/b>/.test(clean),'strips scripts/handlers/images: '+clean);
  console.log('Admin tabs'); w.AD.toggle(); for(const t of ['overview','content','questions','courses','students','assignments','tickets','website','plans','logs','backup','upload']){ await w.AD.tab(t); await new Promise(r=>setTimeout(r,40)); const b=w.document.getElementById('ad-body'); ok(!b.querySelector('.aa-err'),'admin tab '+t+(b.querySelector('.aa-err')?' → '+b.querySelector('.aa-err').textContent.slice(0,120):'')); }
  await w.AD.tab('website'); for(const k of ['settings','announcements','banners','faq','testimonials','legal']){ await w.AD.wTab(k); await new Promise(r=>setTimeout(r,20)); } 
  await w.AD.tab('questions'); for(const k of ['import','export','stats','paper']) { w.AD.qTab(k); await new Promise(r=>setTimeout(r,20)); }
  console.log('Question import validation'); w.AD.qTab('import'); w.document.getElementById('qi-t').value='q,a,b,c,d,ans,type\n"What is 2+2?",3,4,5,6,b,mcq\n"Pick primes",2,4,5,6,"a,c",msq\n"Value of pi",,,,,3.14,nat\n"Bad",1,2,,,z,mcq'; const v=w.AD.qValidate(); ok(v&&v.rows.length===4&&v.errs.length===1,'CSV parse: 4 rows, 1 invalid');
  console.log('Exam engine (4 question types)');
  const Q=[{q:'mcq q',a:'A1',b:'B1',c:'C1',d:'D1',ans:'b',type:'mcq',chap:'T',topic:'t1',expl:'e'},{q:'msq q',a:'A',b:'B',c:'C',d:'D',ans:'a,c',type:'msq',chap:'T',topic:'t1'},{q:'nat q',ans:'3.14',tolerance:0.01,type:'nat',chap:'T',topic:'t2'},{q:'tf q',ans:'true',type:'tf',chap:'T',topic:'t2'},{q:'skipped',a:'x',b:'y',ans:'a',chap:'T'}];
  ev("currentCat='SSC';currentSub='Maths';currentSec='Mock';"); w.startExam(Q,10,{});
  const R=g('userResponses'); w.handleOptionClick(String.fromCharCode(97+R[0].perm.indexOf('b'))); w.saveAndNext();
  w.handleOptionClick('a'); w.handleOptionClick('c'); w.saveAndNext();
  w.document.getElementById('nat-input').value='3.145'; w.natInput('3.145'); w.saveAndNext();
  w.handleOptionClick('b'); // tf: 'b' = False (wrong; answer true)
  const out=w.collectResults(); ok(out.correct===3&&out.wrong===1&&out.skipped===1,`results correct=${out.correct} wrong=${out.wrong} skipped=${out.skipped}`);
  ok(Math.abs(out.score-(2*3-0.5))<1e-9,'SSC marking +2/-0.5 → score '+out.score);
  const st=w.localStorage; await new Promise(r=>setTimeout(r,500)); ok(!!st.getItem('aa_active_exam'),'exam state persisted for resume');
  w.confirm=()=>true; await w.submitExam(true); ok(w.document.getElementById('res-score').innerText==String(out.score),'result view shows score'); ok(w.document.getElementById('aa-result-extra').innerHTML.includes('Topic-wise'),'analysis rendered');
  console.log('Shuffle options keeps answer mapping'); w.startExam([Q[0]],5,{shuffleO:true}); const perm=g('userResponses')[0].perm; w.handleOptionClick(String.fromCharCode(97+perm.indexOf('b'))); ok(w.collectResults().correct===1,'correct after shuffle');
  console.log('Practice mode'); w.startPractice([Q[1]]); w.handleOptionClick('a'); w.handleOptionClick('c'); w.practiceCheck(); ok(!w.document.getElementById('practice-expl').classList.contains('hidden'),'msq practice check shows explanation');
  await new Promise(r=>setTimeout(r,200));
  console.log('\nJS errors captured:',errors.length); errors.slice(0,8).forEach(e=>console.log('  !',e.slice(0,300)));
  console.log(fails||errors.length?`\nFAILED (${fails} assertion(s), ${errors.length} error(s))`:'\nALL SMOKE CHECKS PASSED'); process.exit(fails||errors.length?1:0);
})().catch(e=>{console.error('TEST CRASH',e);process.exit(2)});
