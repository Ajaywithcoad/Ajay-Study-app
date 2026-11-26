/* CONFIG */
const firebaseConfig = {
    apiKey: "AIzaSyAaigk1DTs7rHRSMGGAjnZ9DjeUc9s9AKI",
    authDomain: "ajayacademyonline.firebaseapp.com",
    projectId: "ajayacademyonline",
    storageBucket: "ajayacademyonline.firebasestorage.app",
    messagingSenderId: "178607233248",
    appId: "1:178607233248:web:e94ff41b8b259917061885",
    measurementId: "G-B2MBPVFWTH"
};
if (!firebase.apps.length) { firebase.initializeApp(firebaseConfig); }
const db = firebase.firestore();
db.enablePersistence({synchronizeTabs:true}).catch(err=>console.warn("Firestore offline persistence:",err.code||err));

/* DATA */
const DATA = {
    "SSC": { color:"c-ssc", icon:"fa-briefcase", subjects:["Maths", "Reasoning", "English", "GS"] },
    "Computer Science": { color:"c-cs", icon:"fa-laptop-code", subjects:["Python","javascript", "Java", "C++", "DSA"] },
    "GATE": { color:"c-gate", icon:"fa-cogs", subjects:["CS & IT", "Mechanical", "Electrical", "Civil"] },
    "NEET": { color:"c-neet", icon:"fa-user-md", subjects:["Physics", "Chemistry", "Botany", "Zoology"] },
    "JEE": { color:"c-jee", icon:"fa-atom", subjects:["Physics", "Maths", "Chemistry"] },
    "UPSC": { color:"c-upsc", icon:"fa-landmark", subjects:["History", "Polity", "Geography"] },
    "Banking": { color:"c-ssc", icon:"fa-building-columns", subjects:["Quantitative Aptitude", "Reasoning", "English", "Banking Awareness"] },
    "RBI Grade B": { color:"c-gate", icon:"fa-building-columns", subjects:["Economics", "Finance", "Management", "Reasoning", "English"] },
    "SEBI Grade A": { color:"c-gate", icon:"fa-chart-line", subjects:["Commerce", "Finance", "Management", "Economics", "Reasoning"] },
    "NABARD Grade A": { color:"c-neet", icon:"fa-seedling", subjects:["Agriculture", "Rural Development", "Economics", "Reasoning"] },
    "Railway": { color:"c-jee", icon:"fa-train", subjects:["Maths", "Reasoning", "General Science", "General Awareness"] },
    "State Exams": { color:"c-upsc", icon:"fa-landmark", subjects:["General Studies", "History", "Geography", "State GK"] },
    "IBPS": { color:"c-ssc", icon:"fa-building-columns", subjects:["Quantitative Aptitude", "Reasoning", "English", "Banking Awareness"] },
    "SBI": { color:"c-ssc", icon:"fa-building-columns", subjects:["Quantitative Aptitude", "Reasoning", "English", "Banking Awareness"] },
    "Insurance Exams": { color:"c-upsc", icon:"fa-shield-heart", subjects:["Reasoning", "Quantitative Aptitude", "English", "Insurance Awareness"] },
    "Current Affairs": { color:"c-neet", icon:"fa-newspaper", subjects:["Daily", "Weekly", "Monthly", "RBI / SEBI / NABARD Updates", "Economy & Budget", "Editorial Analysis"] }
};
const ROLE_STAFF = ["admin","teacher"];
let isTeacher=false;

let currentUser="", isAdmin=false, currentCat="", currentSub="", currentSec="", currentLang="";
let currentProfile=null, currentUid=null, examStartedAt=0, questionStartedAt=0, questionTimes=[];
let examQuestions=[], userResponses=[], currentQIndex=0, timerInterval, pendingExamData=null;
let globalDataMap = {}; 
let isPracticeMode = false;
let currentPlaylist = [], currentPlayIndex = 0;

// TOAST SYSTEM
function showToast(msg) {
    const t = document.getElementById('toast');
    t.innerText = msg;
    t.classList.remove('hidden');
    setTimeout(() => { t.classList.add('hidden'); }, 3300);
}

/* INIT */
window.onload = function() {
    firebase.auth().onAuthStateChanged(async user => {
        if (!user) {
            document.getElementById('auth-screen').classList.remove('hidden');
            document.getElementById('dashboard').classList.add('hidden');
            return;
        }
        try {
            const ref = db.collection("users").doc(user.uid);
            let snap = await ref.get();
            if (!snap.exists) {
                await ref.set({name:user.displayName||(user.email||"student").split("@")[0],email:user.email,role:"student",isPremium:false,xp:0,level:1,streak:0,dailyGoal:{lectures:2,mcqs:25,focusMinutes:60},lastActive:firebase.firestore.FieldValue.serverTimestamp(),isBanned:false,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
                snap = await ref.get();
            }
            currentProfile = snap.data();
            if (currentProfile.isBanned) { await firebase.auth().signOut(); showToast("Account disabled. Contact support."); return; }
            currentUid = user.uid;
            currentProfile.email = user.email;
            ref.onSnapshot(s => {
                if (!s.exists) return;
                currentProfile = s.data();
                isAdmin = currentProfile.role === "admin"; isTeacher = currentProfile.role === "teacher";
                document.getElementById('admin-panel').classList.toggle('hidden',!(isAdmin||isTeacher));
                if (currentProfile.isBanned) { firebase.auth().signOut(); return; }
                if (window.AA && AA.onProfile) AA.onProfile();
            });
            currentUser = user.email;
            isAdmin = currentProfile.role === "admin"; isTeacher = currentProfile.role === "teacher";
            document.getElementById('auth-screen').classList.add('hidden');
            document.getElementById('dashboard').classList.remove('hidden');
            if (isAdmin || isTeacher) document.getElementById('admin-panel').classList.remove('hidden');
            ref.update({lastActive:firebase.firestore.FieldValue.serverTimestamp()}).catch(()=>{});
            renderCategories();
            if (window.AA) AA.init();
        } catch (e) { console.error(e); showToast("Sign-in profile error: "+e.message); }
    });
    window.history.pushState(null, null, window.location.href);
    window.onpopstate = function() {
        if(!document.getElementById('tool-view').classList.contains('hidden')) closeTool(true);
        else if(!document.getElementById('search-view').classList.contains('hidden')) closeSearch(true);
        else if(!document.getElementById('player-view').classList.contains('hidden')) closePlayer();
        else if(!document.getElementById('quiz-view').classList.contains('hidden')) { if(confirm("Exit Exam?")) closeQuiz(); else window.history.pushState(null,null,window.location.href); }
        else if(!document.getElementById('list-view').classList.contains('hidden')) showMed();
        else if(!document.getElementById('medium-view').classList.contains('hidden')) goBackFromMedium();
        else if(!document.getElementById('section-view').classList.contains('hidden')) showSub();
        else if(!document.getElementById('sub-view').classList.contains('hidden')) showCat();
    };
};

/* SMART EMBED (VIDEO & PDF) */
function getVideoEmbed(url, type) {
    if (!url) return "<p>No resource URL was provided.</p>";
    let u;
    try { u = new URL(String(url).trim(), location.href); }
    catch (_) { return "<p>Invalid content URL.</p>"; }
    if (!['https:', 'http:'].includes(u.protocol) || (u.protocol === 'http:' && u.origin !== location.origin))
        return "<p>Blocked unsafe content URL.</p>";
    const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]));
    const isPdf = type === 'Notes' || /\.pdf(?:$|[?#])/i.test(u.href);
    if (isPdf) {
        document.getElementById('player-wrapper').classList.add('pdf-mode');
        return `<iframe src="${esc(u.href)}#toolbar=0" title="Study PDF" loading="lazy" referrerpolicy="no-referrer" style="width:100%;height:100%;border:0" allowfullscreen></iframe>`;
    }
    document.getElementById('player-wrapper').classList.remove('pdf-mode');
    const host = u.hostname.toLowerCase();
    let videoId = '';
    if (host === 'youtu.be') videoId = u.pathname.split('/').filter(Boolean)[0] || '';
    else if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'www.youtube-nocookie.com') {
        videoId = u.searchParams.get('v') || u.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/)?.[1] || '';
    }
    if (videoId) {
        if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return "<p>Invalid YouTube video ID.</p>";
        return `<iframe id="aa-yt" data-vid="${videoId}" src="https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&enablejsapi=1&playsinline=1&origin=${encodeURIComponent(location.origin)}" title="YouTube lecture" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    }
    if (/\.mp4(?:$|[?#])/i.test(u.href))
        return `<video id="aa-html5" src="${esc(u.href)}" controls playsinline preload="metadata" style="width:100%;height:100%;background:#000"></video>`;
    return `<div style="color:white;text-align:center;padding:50px"><h3>External Content</h3><a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer" class="btn-grad">Open Link</a></div>`;
}

/* AUTH & ADMIN */
function toggleAuth(m){document.getElementById('login-form').classList.toggle('hidden',m!=='login');document.getElementById('reg-form').classList.toggle('hidden',m!=='reg');}
async function register(){
    const nameInput = document.getElementById('r-user');
    const emailInput = document.getElementById('r-email');
    const passInput = document.getElementById('r-pass');
    const name = nameInput ? nameInput.value.trim() : '';
    const email = emailInput ? emailInput.value.trim().toLowerCase() : '';
    const pass = passInput ? passInput.value : '';

    // Give a specific validation message so the user can identify the field
    // that is preventing Firebase from receiving the registration request.
    if (!name) {
        showToast('Please enter your full name.');
        if (nameInput) nameInput.focus();
        return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Please enter a valid email, for example name@gmail.com.');
        if (emailInput) emailInput.focus();
        return;
    }
    if (pass.length < 8) {
        showToast('Password must contain at least 8 characters.');
        if (passInput) passInput.focus();
        return;
    }
    try {
        const cred = await firebase.auth().createUserWithEmailAndPassword(email, pass);
        await cred.user.updateProfile({ displayName: name });
        await db.collection("users").doc(cred.user.uid).set({
            name, email, role: "student", isPremium: false, xp: 0, level: 1, streak: 0,
            dailyGoal: { lectures: 2, mcqs: 25, focusMinutes: 60 },
            lastActive: firebase.firestore.FieldValue.serverTimestamp(),
            isBanned: false, createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        showToast("Account created successfully. You are now logged in.");
    } catch (e) {
        console.error("Registration error:", e);
        const messages = {
            "auth/email-already-in-use": "This email is already registered. Please log in instead.",
            "auth/invalid-email": "Please enter a valid email address.",
            "auth/weak-password": "Please choose a stronger password (at least 8 characters).",
            "auth/operation-not-allowed": "Email/Password sign-in is not enabled in Firebase Authentication.",
            "auth/network-request-failed": "Network error. Check your internet connection and try again.",
            "permission-denied": "Firebase Firestore Rules blocked profile creation. Please check that the latest firestore.rules are published.",
            "unavailable": "Firebase is temporarily unavailable. Please try again."
        };
        showToast(messages[e.code] || (e.code ? e.code + ": " : "") + (e.message || "Account creation failed."));
    }
}
async function login(){
    const email=document.getElementById('l-user').value.trim(), pass=document.getElementById('l-pass').value;
    if(!email || !pass) return showToast("Enter email and password.");
    try { await firebase.auth().signInWithEmailAndPassword(email,pass); }
    catch(e){showToast(e.message);}
}
async function forgotPassword(){
    const email=document.getElementById('l-user').value.trim();
    if(!email) return showToast("Enter your email first.");
    try { await firebase.auth().sendPasswordResetEmail(email); showToast("Password reset email sent."); }
    catch(e){showToast(e.message);}
}
function startApp(n,a,p){ currentUser=n; isAdmin=a; document.getElementById('auth-screen').classList.add('hidden'); document.getElementById('dashboard').classList.remove('hidden'); if(a)document.getElementById('admin-panel').classList.remove('hidden'); renderCategories(); }
function logout(){ firebase.auth().signOut().then(()=>location.reload()); }

/* ADMIN UPLOADS */
function populateAdminExams(){const el=document.getElementById('u-cat'); if(!el||el.dataset.ready)return; el.dataset.ready="1"; el.innerHTML='<option value="">Select Exam...</option>'+Object.keys(DATA).map(k=>`<option>${escS(k)}</option>`).join('');}
function loadAdminSubjects(){populateAdminExams();const c=document.getElementById('u-cat').value, s=document.getElementById('u-sub');s.innerHTML='<option value="">Subject...</option>';if(c&&DATA[c])DATA[c].subjects.forEach(x=>s.innerHTML+=`<option value="${x}">${x}</option>`);}
function toggleAdminInputs(){
    const sec = document.getElementById('u-sec').value; 
    const isQ = (sec === 'Mock' || sec === 'PYQ' || sec === 'FullTest'); 
    document.getElementById('video-inputs').classList.toggle('hidden', isQ); 
    document.getElementById('quiz-inputs').classList.toggle('hidden', !isQ);
    
    // Change Placeholder JSON text to help admin
    if(isQ) document.getElementById('json-format-hint').innerText = `[{"q":"Question?","a":"Opt A","b":"Opt B","c":"Opt C","d":"Opt D","ans":"a","expl":"Solution"}]`;
    else document.getElementById('json-format-hint').innerText = `[{"title":"Lec 1", "link":"vid_or_pdf_url"}]`;
}

// Single Upload
function adminExtra(){ const g=id=>document.getElementById(id)?.value?.trim()||""; const x={}; if(g('u-topic'))x.topic=g('u-topic'); if(g('u-diff'))x.difficulty=g('u-diff'); if(g('u-year'))x.year=Number(g('u-year'))||g('u-year'); if(g('u-section'))x.section=g('u-section'); if(g('u-qtype'))x.type=g('u-qtype'); if(g('u-marks'))x.marks=Number(g('u-marks')); if(g('u-neg'))x.negativeMarks=Number(g('u-neg')); return x; }
function adminTarget(){ return (document.getElementById('u-draft')?.checked || isTeacher) ? "contentDrafts" : "content"; }
function uploadContent(){ 
    const c=document.getElementById('u-cat').value, s=document.getElementById('u-sub').value, se=document.getElementById('u-sec').value, ch=document.getElementById('u-chap').value, lg=document.getElementById('u-lang').value; 
    if(!c||!s||!se||!ch) return showToast("Please fill Goal, Subject, Type, and Chapter!"); 
    const d = { cat:c, sub:s, sec:se, chap:ch, lang:lg, isPremiumOnly:document.getElementById("u-premium")?.checked===true, order:Date.now() }; 
    if(se==='Mock'||se==='PYQ'||se==='FullTest'){ 
        d.q=document.getElementById('q-text').value; d.a=document.getElementById('opt-a').value; d.b=document.getElementById('opt-b').value; d.c=document.getElementById('opt-c').value; d.d=document.getElementById('opt-d').value; d.ans=document.getElementById('q-ans').value; d.expl=document.getElementById('q-expl').value; d.title="Question"; 
    } else { 
        d.title=document.getElementById('u-title').value; d.link=document.getElementById('u-link').value; d.notes=document.getElementById('u-notes').value; d.dpp=document.getElementById('u-dpp').value; 
    } 
    Object.assign(d, adminExtra()); const target=adminTarget();
    if(target==="contentDrafts"){ d.createdBy=currentUid; d.status=isTeacher?"pending":"draft"; const pa=document.getElementById('u-publish-at')?.value; if(pa) d.publishAt=firebase.firestore.Timestamp.fromDate(new Date(pa)); }
    db.collection(target).add(d).then(()=>{ showToast(target==="content"?"Content Uploaded!":"Saved as draft / for approval"); if(window.AD) AD.log("upload",{target,cat:c,sub:s,sec:se,chap:ch}); if(target==="content" && currentCat===c && currentSub===s) openFinalList(lg); }).catch(e=>showToast("Upload failed: "+e.message)); 
}

// Bulk upload (Mock/PYQ/Video/Notes), JSON array. Supports extended question fields, duplicate skipping, drafts.
const Q_FIELDS=["q","a","b","c","d","ans","expl","type","topic","difficulty","year","section","marks","negativeMarks","tolerance","image"];
function buildBulkDocs(arr,c,s,se,ch,lg,premium){
    const isQ=(se==='Mock'||se==='PYQ'||se==='FullTest'); const base=Date.now();
    return arr.map((i,idx)=>{
        let d={cat:c,sub:s,sec:se,chap:i.chap||ch,lang:lg,isPremiumOnly:premium,order:base+idx};
        if(isQ){ if(!i.q) return null; Q_FIELDS.forEach(k=>{ if(i[k]!==undefined&&i[k]!==null&&i[k]!=="") d[k]=i[k]; }); d.title="Question"; d.expl=i.expl||""; if(d.ans!==undefined) d.ans=String(d.ans); }
        else { d={...d,title:i.title||"Item",link:i.link||"",notes:i.notes||"",dpp:i.dpp||""}; }
        return d;
    }).filter(Boolean);
}
async function dedupeAgainstExisting(docs,c,s,se,target){
    const snap=await db.collection(target).where("cat","==",c).where("sub","==",s).get(); const seen=new Set();
    snap.forEach(x=>{const d=x.data(); if(d.sec===se) seen.add(normS((d.chap||"")+"|"+(d.q||d.title||"")+"|"+(d.link||"")));});
    const out=[]; let dup=0; docs.forEach(d=>{const k=normS(d.chap+"|"+(d.q||d.title||"")+"|"+(d.link||"")); if(seen.has(k)){dup++;} else {seen.add(k); out.push(d);}}); return {out,dup};
}
async function commitDocs(target,docs){ for(let i=0;i<docs.length;i+=400){ const b=db.batch(); docs.slice(i,i+400).forEach(d=>b.set(db.collection(target).doc(),d)); await b.commit(); } }
async function uploadBulk(){ 
    const c=document.getElementById('u-cat').value, s=document.getElementById('u-sub').value, se=document.getElementById('u-sec').value, ch=document.getElementById('u-chap').value, lg=document.getElementById('u-lang').value, txt=document.getElementById('bulk-text').value; 
    if(!txt || !c || !s || !se || !ch) return showToast("Fill all upper fields & Paste JSON!"); 
    try { 
        const arr = JSON.parse(txt); if(!Array.isArray(arr)) throw new Error("JSON must be an array [ {...}, {...} ]");
        const target=adminTarget(); let docs=buildBulkDocs(arr,c,s,se,ch,lg,document.getElementById("u-premium")?.checked===true);
        if(target==="contentDrafts") docs=docs.map(d=>({...d,createdBy:currentUid,status:isTeacher?"pending":"draft"}));
        const {out,dup}=await dedupeAgainstExisting(docs,c,s,se,target); await commitDocs(target,out);
        showToast(`Uploaded ${out.length} item(s)${dup?`, skipped ${dup} duplicate(s)`:""}${target==="contentDrafts"?" as drafts":""}`);
        if(window.AD) AD.log("bulk_upload",{target,count:out.length,dup,cat:c,sub:s,sec:se,chap:ch});
        if(target==="content" && currentCat===c && currentSub===s) openFinalList(lg); 
    } catch(e){ showToast("JSON Error: " + e.message); } 
}

// 🔴 NEW: YOUTUBE PLAYLIST FETCHER
async function fetchAndUploadPlaylist() {
    const c=document.getElementById('u-cat').value, s=document.getElementById('u-sub').value, se=document.getElementById('u-sec').value, ch=document.getElementById('u-chap').value, lg=document.getElementById('u-lang').value;
    const pUrl = document.getElementById('yt-playlist-url').value.trim();
    const apiKey = document.getElementById('yt-api-key').value.trim();
    if(!c || !s || !se || !ch || !pUrl || !apiKey) return showToast("Fill all upper fields, Playlist URL, and API Key!");
    let playlistId = pUrl; if (pUrl.includes('list=')) { playlistId = pUrl.split('list=')[1].split('&')[0]; }
    try {
        showToast("Fetching playlist from YouTube...");
        const items=[]; let token="";
        do {  // FIX: old code stopped after the first 50 videos
            const r=await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(playlistId)}&key=${encodeURIComponent(apiKey)}${token?`&pageToken=${token}`:""}`);
            const data=await r.json(); if(data.error) throw new Error(data.error.message);
            items.push(...(data.items||[])); token=data.nextPageToken||"";
        } while(token && items.length<500);
        if(items.length===0) throw new Error("No videos found in playlist.");
        const target=adminTarget(), premium=document.getElementById("u-premium")?.checked===true;
        const docs=items.filter(i=>i.snippet?.resourceId?.videoId && i.snippet.title!=="Private video" && i.snippet.title!=="Deleted video").map((item,idx)=>{
            const d={cat:c,sub:s,sec:se,chap:ch,lang:lg,title:item.snippet.title,link:`https://www.youtube.com/watch?v=${item.snippet.resourceId.videoId}`,notes:"",dpp:"",isPremiumOnly:premium,order:Date.now()+idx};
            if(target==="contentDrafts"){d.createdBy=currentUid;d.status=isTeacher?"pending":"draft";} return d; });
        const {out,dup}=await dedupeAgainstExisting(docs,c,s,se,target); await commitDocs(target,out);
        showToast(`Success! ${out.length} videos uploaded${dup?`, ${dup} duplicates skipped`:""} 🚀`);
        if(window.AD) AD.log("playlist_import",{count:out.length,cat:c,sub:s,chap:ch});
        if(target==="content" && currentCat===c && currentSub===s) openFinalList(lg);
    } catch(err) { showToast("API Error: " + err.message); }
}

async function deleteChapter(chapterName, event) { event.stopPropagation(); if(!confirm(`Delete ALL in "${chapterName}"?`)) return; const snap = await db.collection("content").where("cat","==",currentCat).where("sub","==",currentSub).where("sec","==",currentSec).where("chap","==",chapterName).get(); const batch = db.batch(); snap.docs.forEach(d=>batch.delete(d.ref)); await batch.commit(); showToast("Deleted successfully!"); openFinalList(currentLang); }

/* NAVIGATION */
function hideAll(){ ['cat-view','sub-view','section-view','medium-view','list-view','player-view','quiz-view','result-view','setup-view','search-view','tool-view','aa-hub'].forEach(x=>document.getElementById(x).classList.add('hidden')); }
function renderCategories(){ hideAll(); document.getElementById('cat-view').classList.remove('hidden'); const g=document.getElementById('cat-grid'); g.innerHTML=""; for(let k in DATA)g.innerHTML+=`<div class='card ${DATA[k].color}' onclick='openSub("${k}")'><i class='fas ${DATA[k].icon}'></i><h3>${k}</h3></div>`; g.innerHTML+=`<div class='card c-neetatt' onclick='openTool()' style='border-top:5px solid #0ea5e9'><i class='fas fa-user-check'></i><h3>NEET Attendance</h3><p>Daily Study Mentor</p></div>`; }
function openSub(k){ currentCat=k; hideAll(); document.getElementById('sub-view').classList.remove('hidden'); const g=document.getElementById('sub-grid'); g.innerHTML=""; g.innerHTML += `<div class='card c-full' onclick='openSec("FullTest")' style='border-top:5px solid #EF4444'><i class='fas fa-clipboard-check'></i><h3>Full Syllabus Test</h3></div>`; DATA[k].subjects.forEach(s=>g.innerHTML+=`<div class='card' style='border-top:5px solid #5B4DFF' onclick='openSec("${s}")'><h3>${s}</h3></div>`); g.innerHTML+=`<div class='card c-att' onclick='openTool("${k}")' style='border-top:5px solid #0ea5e9'><i class='fas fa-user-check'></i><h3>Attendance & Mentor</h3><p>${k} Study Tracker</p></div>`; window.history.pushState(null, null, window.location.href); }
function openSec(s){ currentSub=s; hideAll(); document.getElementById('section-view').classList.remove('hidden'); window.history.pushState(null, null, window.location.href); }
function selectMedium(s){ currentSec=s; hideAll(); document.getElementById('medium-view').classList.remove('hidden'); window.history.pushState(null, null, window.location.href); }
function goBackFromMedium(){ if(currentSub === "FullTest") openSub(currentCat); else showSec(); }
function goBack() { window.history.back(); }

function openFinalList(lang){ 
    currentLang=lang; hideAll(); document.getElementById('list-view').classList.remove('hidden'); document.getElementById('list-head').innerText=`${currentSec} (${lang})`; 
    window.history.pushState(null, null, window.location.href);
    let qSec = currentSec, qSub = currentSub;
    if(currentSub === "FullTest") { qSec = "Mock"; } 
    globalDataMap={}; 
    let contentQuery=db.collection("content").where("cat","==",currentCat).where("sub","==",qSub);
    if(!isAdmin && !currentProfile?.isPremium) contentQuery=contentQuery.where("isPremiumOnly","==",false);
    contentQuery.get().then(snap=>{ 
        const g=document.getElementById('pl-grid'); g.innerHTML=""; const map={}; 
        snap.forEach(doc=>{ const d=doc.data(); d.id=doc.id; let l=d.lang||"English"; if(d.sec===qSec && l===currentLang && (!d.isPremiumOnly || currentProfile?.isPremium || isAdmin)){ if(!map[d.chap])map[d.chap]=[]; map[d.chap].push(d); } }); 
        
        // Sort items inside map by order
        for(let k in map) { map[k].sort((a,b) => (a.order||0) - (b.order||0)); }
        
        globalDataMap=map; 
        if(Object.keys(map).length===0){ g.innerHTML="<p style='text-align:center; padding:20px; color:#666;'>No content added yet.</p>"; return; } 
        for(let c in map){
            let ico='fa-play-circle', css=`type-${qSec}`;
            if(qSec==='Mock') ico='fa-clock'; if(qSec==='PYQ') ico='fa-check-double'; if(qSec==='Notes') ico='fa-file-pdf';
            const card=document.createElement('div'); card.className=`yt-card ${css}`; card.addEventListener('click',()=>handleC(c));
            if(isAdmin){const del=document.createElement('button');del.type='button';del.className='del-btn-floating';del.setAttribute('aria-label','Delete chapter');del.innerHTML='<i class="fas fa-trash-alt"></i>';del.addEventListener('click',ev=>deleteChapter(c,ev));card.appendChild(del);}
            const icon=document.createElement('div');icon.className='yt-icon';icon.innerHTML=`<i class="fas ${ico}"></i>`;
            const info=document.createElement('div');info.className='yt-info';const title=document.createElement('div');title.className='yt-title';title.textContent=c;const meta=document.createElement('div');meta.className='yt-meta';meta.textContent=`${map[c].length} Items`;info.append(title,meta);card.append(icon,info);g.appendChild(card);
        } 
    }); 
}

window.handleC=(c)=>{ 
    const items = globalDataMap[c]; 
    if(!items || items.length === 0) { showToast("No items found."); return; }
    if(currentSub === "FullTest") { isPracticeMode=false; startExam(items, 180); } 
    else if(currentSec==='Mock') { isPracticeMode=false; openTestSetup(items); } 
    else if(currentSec==='PYQ') { isPracticeMode=true; startPractice(items); } 
    else openPlayer(items, 0); // Video & Notes both use the player now
};
function showCat(){renderCategories();} function showSub(){openSub(currentCat);} function showSec(){openSec(currentSub);} function showMed(){selectMedium(currentSec);}

/* EXAM ENGINE — single choice, multiple select, numerical, true/false; shuffle; resume; sections/topics analysis */
const OPT_KEYS=['a','b','c','d'];
let examEndsAt=0, examWarned={};
function qType(q){ const t=String(q&&q.type||'mcq').toLowerCase(); return (t==='msq'||t==='nat'||t==='tf')?t:'mcq'; }
function qOptionKeys(q){ return qType(q)==='tf'?['a','b']:OPT_KEYS.filter(k=>q[k]!==undefined&&q[k]!==null&&String(q[k])!==""); }
function qOptText(q,k){ if(qType(q)==='tf'&&!q[k]) return k==='a'?'True':'False'; return q[k]==null?"":String(q[k]); }
function qAns(q){ let a=String(q.ans==null?"":q.ans).trim().toLowerCase(); if(qType(q)==='tf'){ if(['true','t','yes','1'].includes(a)) a='a'; else if(['false','f','no','0'].includes(a)) a='b'; } return a; }
function shuffleArr(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function isAnswered(q,r){ return qType(q)==='msq' ? (r.selected||[]).length>0 : !(r.selected===null||r.selected===undefined||r.selected===''); }
function r2(n){ return Math.round(n*100)/100; }
function evalQ(q,r,cat){
    const sc=AA.markingFor(cat), t=qType(q), full=Number(q.marks||sc.correct);
    if(!isAnswered(q,r)) return {state:'skipped',marks:0,full};
    let ok=false;
    if(t==='nat'){ const a=parseFloat(q.ans), u=parseFloat(r.selected); ok=isFinite(a)&&isFinite(u)&&Math.abs(a-u)<=Number(q.tolerance||0)+1e-9; }
    else if(t==='msq'){ ok=qAns(q).split(/[\s,;]+/).filter(Boolean).sort().join(',')===r.selected.slice().sort().join(','); }
    else ok=String(r.selected).toLowerCase()===qAns(q);
    if(ok) return {state:'correct',marks:full,full};
    return {state:'wrong',marks:-(t==='nat'?Number(q.negativeMarks??0):AA.negativeFor(q,cat)),full};
}
function newResponses(list,opts){ return list.map(q=>({status:'not-visited',selected:qType(q)==='msq'?[]:null,review:false,perm:(opts.shuffleO&&qType(q)==='mcq')?shuffleArr(qOptionKeys(q)):qOptionKeys(q)})); }
function openTestSetup(data){ pendingExamData = data; document.getElementById('setup-view').classList.remove('hidden'); }
function startExamWithTime(m){
    const opts={shuffleQ:!!document.getElementById('opt-shuffle-q')?.checked, shuffleO:!!document.getElementById('opt-shuffle-o')?.checked};
    if(m==='custom'){ m=parseInt(document.getElementById('custom-min')?.value,10); if(!(m>0&&m<=360)) return showToast("Enter minutes between 1 and 360."); }
    document.getElementById('setup-view').classList.add('hidden'); startExam(pendingExamData, m, opts);
}
function closeSetup(){ document.getElementById('setup-view').classList.add('hidden'); }
function showQuizChrome(practice){
    hideAll(); document.getElementById('quiz-view').classList.remove('hidden');
    document.getElementById('btn-submit').classList.toggle('hidden',practice); document.getElementById('btn-exit').classList.toggle('hidden',!practice);
    document.getElementById('timer-area').classList.toggle('hidden',practice);
    window.history.pushState(null, null, window.location.href);
}
function startExam(q, m, opts){
    if(!q || q.length===0){ showToast("No questions available!"); return; }
    opts=opts||{}; isPracticeMode=false; examQuestions = opts.shuffleQ?shuffleArr(q.slice()):q.slice(); userResponses=newResponses(examQuestions,opts);
    currentQIndex = 0; examStartedAt=Date.now(); questionStartedAt=Date.now(); questionTimes=new Array(examQuestions.length).fill(0); examWarned={};
    showQuizChrome(false);
    const scheme=AA.markingFor(currentCat); document.getElementById('exam-marking').innerText=`+${scheme.correct} | -${r2(scheme.wrong)}`;
    startTimer(m * 60); loadQuestion(0); updatePalette(); AA.persistExam();
}
function startPractice(q){
    if(!q || q.length===0){ showToast("No questions available!"); return; }
    isPracticeMode=true; examQuestions=q.slice(); userResponses=newResponses(examQuestions,{}); currentQIndex=0; examStartedAt=Date.now(); questionStartedAt=Date.now(); questionTimes=new Array(q.length).fill(0);
    showQuizChrome(true); document.getElementById('exam-marking').innerText="Practice"; loadQuestion(0); updatePalette();
}
function resumeExamFromState(st){
    examQuestions=st.questions; userResponses=st.responses; currentQIndex=st.idx||0; questionTimes=st.questionTimes||new Array(examQuestions.length).fill(0);
    examStartedAt=st.startedAt; questionStartedAt=Date.now(); currentCat=st.cat||""; currentSub=st.sub||""; currentSec=st.sec||"Mock"; currentLang=st.lang||""; isPracticeMode=false; examWarned={};
    const left=Math.round((st.endsAt-Date.now())/1000); showQuizChrome(false);
    const scheme=AA.markingFor(currentCat); document.getElementById('exam-marking').innerText=`+${scheme.correct} | -${r2(scheme.wrong)}`;
    if(left<=0){ loadQuestion(currentQIndex); updatePalette(); submitExam(true); return; }
    startTimer(left); loadQuestion(currentQIndex); updatePalette();
}
function startTimer(d){
    clearInterval(timerInterval); examEndsAt=Date.now()+d*1000;
    const tick=()=>{
        const t=Math.max(0,Math.ceil((examEndsAt-Date.now())/1000)); let m=Math.floor(t/60), s=t%60, h=Math.floor(m/60); m=m%60;
        document.getElementById('quiz-timer').innerText=`${h}:${m<10?'0'+m:m}:${s<10?'0'+s:s}`;
        if(t===300&&!examWarned[300]){examWarned[300]=1;showToast("5 minutes left");} if(t===60&&!examWarned[60]){examWarned[60]=1;showToast("1 minute left!");}
        if(t<=0){ clearInterval(timerInterval); submitExam(true); }
    };
    tick(); timerInterval=setInterval(tick,1000);
}
function loadQuestion(i){
    if (typeof currentQIndex === 'number' && questionStartedAt && examQuestions[currentQIndex]) questionTimes[currentQIndex] += Math.round((Date.now()-questionStartedAt)/1000);
    currentQIndex = i; questionStartedAt=Date.now(); const q = examQuestions[i], r=userResponses[i], t=qType(q);
    document.getElementById('current-q-num').innerText = i + 1;
    const qd=document.getElementById('q-display'); qd.textContent=q.q||""; 
    if(q.image && /^https:\/\//i.test(q.image)){ const im=document.createElement('img'); im.src=q.image; im.alt="Question figure"; im.loading="lazy"; im.style.cssText="display:block;max-width:100%;margin-top:12px;border-radius:8px"; qd.appendChild(im); }
    const tag=document.getElementById('q-type-tag'); if(tag) tag.textContent={mcq:'Single choice',msq:'Multiple select',nat:'Numerical',tf:'True / False'}[t];
    document.getElementById('practice-expl').classList.add('hidden');
    OPT_KEYS.forEach((slot,idx)=>{
        const row=document.getElementById(`opt-row-${slot}`), key=r.perm[idx];
        row.style.background=""; row.style.border=""; row.style.pointerEvents="auto"; row.className="opt-row";
        if(t==='nat'||!key){ row.classList.add('hidden'); return; }
        row.classList.remove('hidden'); document.getElementById(`txt-${slot}`).innerText=qOptText(q,key);
        const sel=t==='msq'?r.selected.includes(key):r.selected===key; if(sel&&!isPracticeMode) row.classList.add('selected');
    });
    const nb=document.getElementById('nat-box'); nb.classList.toggle('hidden',t!=='nat'); const ni=document.getElementById('nat-input'); ni.value=t==='nat'&&r.selected!=null?r.selected:""; ni.disabled=false;
    document.getElementById('btn-check').classList.toggle('hidden',!(isPracticeMode&&(t==='msq'||t==='nat')));
    if(!isPracticeMode){ if(r.status==='not-visited'){ r.status='not-ans'; updatePalette(); } }
    else if(r.checked){ practiceCheck(true); }
    if(window.AA&&AA.onQuestion) AA.onQuestion(q);
}
function setStatus(i){ const q=examQuestions[i], r=userResponses[i]; r.status=isAnswered(q,r)?(r.review?'answered-review':'answered'):(r.review?'review':'not-ans'); }
function handleOptionClick(slot){
    const q=examQuestions[currentQIndex], r=userResponses[currentQIndex], t=qType(q), key=r.perm[OPT_KEYS.indexOf(slot)]; if(!key||t==='nat') return;
    if(isPracticeMode&&r.checked) return;
    if(t==='msq'){ const k=r.selected.indexOf(key); if(k>=0) r.selected.splice(k,1); else r.selected.push(key); document.getElementById(`opt-row-${slot}`).classList.toggle('selected',k<0); }
    else { r.selected=key; OPT_KEYS.forEach(x=>document.getElementById(`opt-row-${x}`).classList.remove('selected')); document.getElementById(`opt-row-${slot}`).classList.add('selected'); }
    if(!isPracticeMode){ setStatus(currentQIndex); updatePalette(); AA.persistExam(); return; }
    if(t==='mcq'||t==='tf') practiceCheck();
}
function natInput(v){ const r=userResponses[currentQIndex]; r.selected=String(v).trim(); if(!isPracticeMode){ setStatus(currentQIndex); updatePalette(); AA.persistExam(); } }
function practiceCheck(restore){
    const q=examQuestions[currentQIndex], r=userResponses[currentQIndex], t=qType(q);
    if(!restore&&!isAnswered(q,r)) return showToast("Select or enter an answer first.");
    r.checked=true; const res=evalQ(q,r,currentCat); r.result=res.state;
    const correctKeys=t==='nat'?[]:qAns(q).split(/[\s,;]+/).filter(Boolean);
    OPT_KEYS.forEach((slot,idx)=>{ const row=document.getElementById(`opt-row-${slot}`), key=r.perm[idx]; row.style.pointerEvents="none"; if(!key) return;
        const isC=correctKeys.includes(key), isS=t==='msq'?r.selected.includes(key):r.selected===key;
        if(isC){row.style.background="#D1FAE5";row.style.border="1px solid #10B981";} else if(isS){row.style.background="#FEE2E2";row.style.border="1px solid #EF4444";} });
    document.getElementById('nat-input').disabled=true; document.getElementById('btn-check').classList.add('hidden');
    document.getElementById('practice-expl').classList.remove('hidden');
    document.getElementById('ans-label').innerText = t==='nat' ? String(q.ans) : "("+correctKeys.map(k=>OPT_KEYS[r.perm.indexOf(k)]||k).join(', ').toUpperCase()+")";
    document.getElementById('p-expl-text').innerText = q.expl || "No explanation attached.";
    if(!restore&&window.AA&&AA.onPracticeAnswer) AA.onPracticeAnswer(q,r,res);
}
function markReview(){ if(isPracticeMode) return; const r=userResponses[currentQIndex]; r.review=!r.review; setStatus(currentQIndex); updatePalette(); AA.persistExam(); }
function saveAndNext(){ if(!isPracticeMode){ setStatus(currentQIndex); updatePalette(); AA.persistExam(); } if(currentQIndex < examQuestions.length - 1) loadQuestion(currentQIndex + 1); }
function prevQuestion(){ if(currentQIndex>0) loadQuestion(currentQIndex-1); }
function clearResponse(){ if(isPracticeMode) return; const q=examQuestions[currentQIndex], r=userResponses[currentQIndex]; r.selected=qType(q)==='msq'?[]:null; setStatus(currentQIndex); loadQuestion(currentQIndex); updatePalette(); AA.persistExam(); }
function bump(map,key,res,t){ const o=map[key]||(map[key]={total:0,correct:0,wrong:0,skipped:0,marks:0,full:0,time:0}); o.total++; o[res.state]++; o.marks=r2(o.marks+res.marks); o.full+=res.full; o.time+=t||0; }
function collectResults(){
    const perQ=[], sections={}, topics={}, wrongItems=[]; let score=0,correct=0,wrong=0,skipped=0,negative=0;
    examQuestions.forEach((q,i)=>{ const r=userResponses[i], res=evalQ(q,r,currentCat), t=questionTimes[i]||0;
        score+=res.marks; if(res.state==='correct')correct++; else if(res.state==='wrong'){wrong++;negative+=-res.marks;wrongItems.push({question:q,selected:r.selected,index:i,timeSec:t});} else skipped++;
        bump(sections,q.section||q.sub||'General',res,t); bump(topics,q.topic||q.chap||'General',res,t);
        perQ.push({qid:q.id||"",type:qType(q),state:res.state,marks:r2(res.marks),t,topic:q.topic||q.chap||"",section:q.section||"",difficulty:q.difficulty||""}); });
    return {score:r2(score),correct,wrong,skipped,negative:r2(negative),total:examQuestions.length,perQ,sections,topics,wrongItems};
}
function answerText(q,sel){ const t=qType(q); if(sel==null||sel===''||(Array.isArray(sel)&&!sel.length)) return "Skipped"; if(t==='nat') return String(sel); const keys=Array.isArray(sel)?sel:[sel]; return keys.map(k=>String(k).toUpperCase()+". "+qOptText(q,k)).join("; "); }
async function submitExam(autoSubmit=false){
    if(!isPracticeMode && !autoSubmit && !confirm("Submit Exam?")) return;
    clearInterval(timerInterval);
    if(questionStartedAt && examQuestions[currentQIndex]) questionTimes[currentQIndex] += Math.round((Date.now()-questionStartedAt)/1000);
    const R=collectResults(); let html="";
    examQuestions.forEach((q,i)=>{ const r=userResponses[i], res=evalQ(q,r,currentCat); const bg={correct:"#dcfce7",wrong:"#fee2e2",skipped:"#f3f4f6"}[res.state];
        const corr=qType(q)==='nat'?String(q.ans):qAns(q).split(/[\s,;]+/).filter(Boolean).map(k=>k.toUpperCase()+". "+qOptText(q,k)).join("; ");
        html+=`<div class="sol-item" style="background:${bg};padding:12px;margin:8px 0;border-radius:9px"><b>Q${i+1}</b> <small>(${escS(qType(q).toUpperCase())}${q.topic?" • "+escS(q.topic):""} • ${questionTimes[i]||0}s • ${r2(res.marks)} marks)</small><br>${escS(q.q||"")}<br><br>You: <b>${escS(answerText(q,r.selected))}</b><br>Correct: <b>${escS(corr)}</b><br><small>${escS(q.expl||"")}</small></div>`; });
    hideAll(); document.getElementById('result-view').classList.remove('hidden');
    document.getElementById('res-score').innerText=R.score; document.getElementById('res-correct').innerText=R.correct; document.getElementById('res-wrong').innerText=R.wrong; document.getElementById('res-skip').innerText=R.skipped;
    document.getElementById('solution-list').innerHTML=html;
    const summary={score:R.score,correct:R.correct,wrong:R.wrong,skipped:R.skipped,negative:R.negative,total:R.total,timeSeconds:Math.round((Date.now()-examStartedAt)/1000),questionTimes,category:currentCat,subject:currentSub,chapter:examQuestions[0]?.chap||"",sections:R.sections,topics:R.topics,perQ:R.perQ};
    if(window.AA&&AA.decorateResult) AA.decorateResult(summary);
    if(!isPracticeMode) await AA.saveAttempt(summary,R.wrongItems);
    localStorage.removeItem('aa_active_exam');
}
function updatePalette(){ 
    const g = document.getElementById('palette-grid'); g.innerHTML = ""; 
    userResponses.forEach((r,i)=>{
        const b = document.createElement('button'); b.className = `pal-btn ${r.status}`; if(r.status==='review') b.classList.add('aa-review'); if(r.status==='answered-review') b.classList.add('aa-answer-review');
        if(i === currentQIndex) b.classList.add('current');
        b.innerText = i + 1; b.onclick = () => loadQuestion(i); g.appendChild(b);
    }); 
}
function closeQuiz(){ 
    if(isPracticeMode && !document.getElementById('quiz-view').classList.contains('hidden') && window.AA&&AA.savePracticeMistakes){ if(questionStartedAt&&examQuestions[currentQIndex]) questionTimes[currentQIndex]+=Math.round((Date.now()-questionStartedAt)/1000); AA.savePracticeMistakes(); }
    clearInterval(timerInterval); hideAll(); document.getElementById('list-view').classList.remove('hidden'); 
}

/* NEW PLAYER (SUPPORTS EMBEDDED PDF & VIDEO) */
function openPlayer(items, index){ 
    currentPlaylist = items; currentPlayIndex = index; let item = items[index]; window.AA && window.AA.trackContent(item);
    hideAll(); document.getElementById('player-view').classList.remove('hidden'); 
    
    // Inject the PDF or Video
    const viewUrl = item.sec === 'Notes' ? (item.link || item.notes) : item.link;
    document.getElementById('video-frame').innerHTML = getVideoEmbed(viewUrl, item.sec);
    document.getElementById('v-title').innerText = item.title;
    
    // Resource Buttons (Hide if viewing Notes directly)
    document.getElementById('btn-notes').style.display = (item.notes && item.sec !== 'Notes') ? 'flex' : 'none';
    document.getElementById('btn-dpp').style.display = item.dpp ? 'flex' : 'none';
    document.getElementById('btn-next-vid').style.display = (index < items.length - 1) ? 'flex' : 'none';

    // Build side Playlist
    const pList = document.getElementById('playlist-list'); pList.innerHTML = "";
    if(window.AA&&AA.onPlayerOpen) setTimeout(()=>AA.onPlayerOpen(item),0);
    items.forEach((it, idx) => {
        let activeClass = idx === index ? 'active' : '';
        let icon = it.sec === 'Notes' ? 'fa-file-pdf' : (idx === index ? 'fa-play' : 'fa-play-circle');
        pList.innerHTML += `<div class="pl-item ${activeClass}" onclick='openPlayer(currentPlaylist, ${idx})'><div class="pl-index">${idx + 1}</div><div class="pl-info"><h4>${escS(it.title||'Untitled')}</h4></div><div class="pl-icon"><i class="fas ${icon}"></i></div></div>`;
    });
}

function openResource(type){
    let item = currentPlaylist[currentPlayIndex];
    if(type === 'notes' && item.notes) window.open(item.notes, '_blank', 'noopener,noreferrer');
    if(type === 'dpp' && item.dpp) window.open(item.dpp, '_blank', 'noopener,noreferrer');
}

function playNextVideo(){
    if(currentPlayIndex < currentPlaylist.length - 1) openPlayer(currentPlaylist, currentPlayIndex + 1);
    else showToast("You have finished this chapter!");
}

function closePlayer(){ if(window.AA&&AA.onPlayerClose)AA.onPlayerClose(); hideAll(); document.getElementById('list-view').classList.remove('hidden'); document.getElementById('video-frame').innerHTML=""; }

/* =========================================================
   NEET ATTENDANCE TOOL (NEET_ATTENDENCE.html as-it-is)
   ========================================================= */
function openTool(exam){
    const ex = (typeof exam === 'string' && exam) ? exam : 'NEET';
    const src = 'EXAM_MENTOR.html?exam=' + encodeURIComponent(ex);
    const f = document.getElementById('tool-frame');
    if(f.getAttribute('src') !== src) f.setAttribute('src', src);   // same exam dobara kholne par timer chalta rehta hai
    document.getElementById('tool-title').innerText = ex + ' Attendance & Mentor';
    document.getElementById('tool-newtab').setAttribute('href', src);
    document.getElementById('tool-view').classList.remove('hidden');
    window.history.pushState(null, null, window.location.href);
}
function closeTool(fromBack){
    document.getElementById('tool-view').classList.add('hidden');
}

/* =========================================================
   GLOBAL SEARCH
   ========================================================= */
const SEC_INFO = {
    Lecture: { label:"Lectures", icon:"fa-chalkboard-teacher", words:"lecture lectures class classes video videos batch course" },
    Notes:   { label:"Notes Only", icon:"fa-file-pdf", words:"notes note pdf library" },
    Mock:    { label:"Mock Test", icon:"fa-clock", words:"mock mocktest test tests exam nta timed" },
    PYQ:     { label:"PYQ Bank", icon:"fa-check-double", words:"pyq pyqs previous year question questions practice bank" },
    OneShot: { label:"OneShot", icon:"fa-fire", words:"oneshot one shot marathon revision" }
};
let searchCache = null, searchCacheTime = 0, searchLoading = null;

function normS(t){ return (t==null?"":String(t)).toLowerCase().replace(/[^a-z0-9\u0900-\u097f+#&\s]/g," ").replace(/\s+/g," ").trim(); }
function escS(t){ return String(t==null?"":t).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
function invalidateSearchCache(){ searchCache = null; searchCacheTime = 0; }

// Upload/delete ke baad search data refresh ho (purana code same hai, bas wrap kiya)
['uploadContent','uploadBulk','fetchAndUploadPlaylist','deleteChapter'].forEach(fn=>{
    const orig = window[fn];
    if(typeof orig !== 'function') return;
    window[fn] = function(){ invalidateSearchCache(); const r = orig.apply(this, arguments); setTimeout(invalidateSearchCache, 4000); return r; };
});

function openSearch(){
    const v = document.getElementById('search-view');
    const wasHidden = v.classList.contains('hidden');
    v.classList.remove('hidden');
    if(wasHidden) window.history.pushState(null, null, window.location.href);
    setTimeout(()=>document.getElementById('search-input').focus(), 50);
    renderSearchChips();
    runSearch();
}
function closeSearch(fromBack){
    document.getElementById('search-view').classList.add('hidden');
}
function clearSearch(){
    const i = document.getElementById('search-input'); i.value = ""; i.focus(); runSearch();
}
function setSearch(t){
    document.getElementById('search-input').value = t; runSearch();
}
function renderSearchChips(){
    const c = document.getElementById('search-chips');
    if(c.dataset.ready) return;
    c.dataset.ready = "1";
    const chips = Object.keys(DATA).concat(["Mock Test","Lectures","PYQ","Notes","OneShot","Hindi","English","Full Syllabus Test","NEET Attendance"]);
    c.innerHTML = chips.map(x=>`<button type="button" class="s-chip" data-q="${escS(x)}">${escS(x)}</button>`).join("");
    c.querySelectorAll('.s-chip').forEach(b=>b.onclick=()=>setSearch(b.dataset.q));
}

function loadSearchData(){
    if(searchCache && (Date.now()-searchCacheTime) < 120000) return Promise.resolve();
    if(searchLoading) return searchLoading;
    let sq=db.collection("content"); if(!isAdmin && !isTeacher && !currentProfile?.isPremium) sq=sq.where("isPremiumOnly","==",false);  // FIX: unfiltered query is denied by rules for free users
    searchLoading = sq.get().then(snap=>{
        const arr = []; snap.forEach(d=>arr.push(d.data()));
        searchCache = arr; searchCacheTime = Date.now();
    }).catch(e=>{
        searchCache = searchCache || [];
        showToast("Search load error: " + e.message);
    }).then(()=>{ searchLoading = null; });
    return searchLoading;
}

function buildSearchIndex(){
    const groups = {};
    (searchCache||[]).forEach(d=>{
        const lang = d.lang || "English";
        const key = [d.cat,d.sub,d.sec,lang,d.chap].join("||");
        if(!groups[key]) groups[key] = { type:"chapter", cat:d.cat, sub:d.sub, sec:d.sec, lang:lang, chap:d.chap, items:[] };
        groups[key].items.push(d);
    });
    const list = [];
    Object.values(groups).forEach(g=>{
        g.items.sort((a,b)=>(a.order||0)-(b.order||0));
        const isQ = (g.sec==='Mock'||g.sec==='PYQ'||g.sec==='FullTest');
        const secKey = (g.sub==="FullTest") ? "Mock" : g.sec;
        const info = SEC_INFO[secKey] || {label:g.sec, icon:"fa-folder", words:""};
        const subName = g.sub==="FullTest" ? "Full Syllabus Test full test syllabus" : g.sub;
        let hay = [g.cat, subName, info.label, info.words, g.sec, g.lang, (g.lang==="Hindi"?"hindi medium":"english medium"), g.chap].join(" ");
        hay += " " + g.items.map(i=>i.title||"").join(" ");
        if(isQ) hay += " " + g.items.map(i=>i.q||"").join(" ");
        g.isQ = isQ; g.info = info; g.hay = normS(hay);
        g.chapNorm = normS(g.chap);
        g.titlesNorm = g.items.map(i=>normS(i.title||""));
        list.push(g);
    });
    Object.keys(DATA).forEach(k=>{
        list.push({ type:"exam", cat:k, icon:DATA[k].icon, hay:normS(k+" exam goal "+DATA[k].subjects.join(" ")) });
        DATA[k].subjects.forEach(sb=>list.push({ type:"subject", cat:k, sub:sb, hay:normS(k+" "+sb+" subject") }));
        list.push({ type:"fulltest", cat:k, hay:normS(k+" full syllabus test full test mock exam") });
    });
    list.push({ type:"tool", hay:normS("neet attendance attendence tracker daily study mentor timetable schedule roadmap revision tests planner 2027 ai mentor tool") });
    return list;
}

function runSearch(){
    const inp = document.getElementById('search-input');
    document.getElementById('search-clear').classList.toggle('hidden', !inp.value);
    const out = document.getElementById('search-results');
    const status = document.getElementById('search-status');
    if(!searchCache){
        status.innerText = "Loading content...";
        loadSearchData().then(()=>runSearch());
        return;
    }
    // cache purana ho gaya ho to peeche se refresh
    if((Date.now()-searchCacheTime) >= 120000) loadSearchData().then(()=>{ if(!document.getElementById('search-view').classList.contains('hidden')) runSearch(); });

    const q = normS(inp.value);
    const index = buildSearchIndex();
    const toks = q ? q.split(" ").filter(Boolean) : [];
    let res = [];
    if(!toks.length){
        res = index.map(x=>({x, score:0}));
        const order = {tool:0, exam:1, subject:2, fulltest:3, chapter:4};
        res.sort((a,b)=>order[a.x.type]-order[b.x.type]);
        status.innerText = "Sab kuch yahan hai - type karke filter karein";
    } else {
        index.forEach(x=>{
            let score = 0;
            for(const t of toks){
                if(!x.hay.includes(t)){ score = -1; break; }
                score += 1;
                if(x.type==="chapter" && x.chapNorm.includes(t)) score += 3;
                if(x.type==="chapter" && x.titlesNorm.some(tt=>tt.includes(t))) score += 2;
                if(x.type==="exam" && normS(x.cat)===t) score += 5;
                if(x.type==="subject" && normS(x.sub)===t) score += 4;
            }
            if(score>0) res.push({x, score});
        });
        res.sort((a,b)=>b.score-a.score);
        status.innerText = res.length ? (res.length + " result mile") : "";
    }
    const shown = res.slice(0, 100);
    window._searchList = shown.map(r=>r.x);
    if(!shown.length){
        out.innerHTML = `<div class="s-empty"><i class="fas fa-search"></i><p>"${escS(inp.value)}" ke liye kuch nahi mila</p><small>Dusra word try karein, jaise: ssc, mock, physics, hindi</small></div>`;
        return;
    }
    const hl = (t)=>{
        let e = escS(t);
        toks.forEach(k=>{ const safe = k.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"); e = e.replace(new RegExp("("+safe+")","ig"), "<mark>$1</mark>"); });
        return e;
    };
    out.innerHTML = window._searchList.map((x,i)=>{
        if(x.type==="tool") return `<div class="s-card s-tool" onclick="searchGo(${i})"><div class="s-ico"><i class="fas fa-user-check"></i></div><div class="s-info"><div class="s-title">NEET Attendance</div><div class="s-meta">Daily study mentor &bull; Tool</div></div><span class="s-tag">TOOL</span></div>`;
        if(x.type==="exam") return `<div class="s-card" onclick="searchGo(${i})"><div class="s-ico"><i class="fas ${x.icon}"></i></div><div class="s-info"><div class="s-title">${hl(x.cat)}</div><div class="s-meta">Exam / Goal</div></div><span class="s-tag">EXAM</span></div>`;
        if(x.type==="subject") return `<div class="s-card" onclick="searchGo(${i})"><div class="s-ico"><i class="fas fa-book"></i></div><div class="s-info"><div class="s-title">${hl(x.sub)}</div><div class="s-meta">${hl(x.cat)} &bull; Subject</div></div><span class="s-tag">SUBJECT</span></div>`;
        if(x.type==="fulltest") return `<div class="s-card" onclick="searchGo(${i})"><div class="s-ico"><i class="fas fa-clipboard-check"></i></div><div class="s-info"><div class="s-title">${hl(x.cat)} Full Syllabus Test</div><div class="s-meta">Mock tests</div></div><span class="s-tag">FULL TEST</span></div>`;
        const subShown = x.sub==="FullTest" ? "Full Syllabus Test" : x.sub;
        let matchLines = "";
        if(!x.isQ && toks.length){
            const hits = [];
            x.items.forEach((it,ix)=>{ const tn = normS(it.title||""); if(toks.some(t=>tn.includes(t))) hits.push(ix); });
            matchLines = hits.slice(0,3).map(ix=>`<div class="s-sub" onclick="event.stopPropagation(); searchGo(${i}, ${ix})"><i class="fas fa-play-circle"></i> ${hl(x.items[ix].title||"Item")}</div>`).join("");
        }
        const count = x.isQ ? (x.items.length + " Questions") : (x.items.length + " Items");
        return `<div class="s-card" onclick="searchGo(${i})"><div class="s-ico"><i class="fas ${x.info.icon}"></i></div><div class="s-info"><div class="s-title">${hl(x.chap)}</div><div class="s-meta">${hl(x.cat)} &bull; ${hl(subShown)} &bull; ${hl(x.info.label)} &bull; ${hl(x.lang)} &bull; ${count}</div>${matchLines}</div><span class="s-tag">${escS(x.info.label.toUpperCase())}</span></div>`;
    }).join("");
}

function searchGo(i, itemIdx){
    const x = (window._searchList||[])[i];
    if(!x) return;
    if(x.type==="tool"){ openTool(); return; }
    if(x.type==="exam"){ openSub(x.cat); return; }
    if(x.type==="subject"){ openSub(x.cat); openSec(x.sub); return; }
    if(x.type==="fulltest"){ openSub(x.cat); openSec("FullTest"); return; }
    currentCat = x.cat; currentSub = x.sub; currentLang = x.lang;
    currentSec = (x.sub==="FullTest") ? "Mock" : x.sec;
    openFinalList(x.lang);                       // back dabane par list par wapas aayega
    globalDataMap = {}; globalDataMap[x.chap] = x.items;
    if(typeof itemIdx === "number" && !x.isQ) openPlayer(x.items, itemIdx);
    else handleC(x.chap);
}