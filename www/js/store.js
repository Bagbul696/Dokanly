/* Dokanly — data store: offline-first local storage + optional Firebase sync */
(function(){
'use strict';
const KEY='dokanly_state_v1';
function defaultState(){ return {
  settings:{ shopName:'BAGBUL BASTRALAY', phone:'9734984453', address:'', upiId:'9734984453@upi', gstin:'', footer:'Thank you! Please visit again.', logo:'', pin:'', gstOn:true, lang:'en', lowStockAt:5, printSize:'80', lastBackup:'', coins:{enabled:true, perHundred:5, valuePerCoin:0.5, maxRedeemPct:50, minRedeem:20}, extensions:{}, customExtensions:[], theme:{primary:'#6b1220',accent:'#c9a227'}, updateUrl:'', donateUrl:'', donateUpiId:'9734984453@upi', cryptoWallet:'', cryptoNetwork:'USDT (TRC20)' },
  users:[], products:[], categories:[], customers:[], bills:[], purchases:[], suppliers:[], expenses:[], holds:[], activity:[],
  counters:{ bill:0 }, updatedAt:0
};}
let state;
try{ state = JSON.parse(localStorage.getItem(KEY)) || defaultState(); }catch(e){ state=defaultState(); }
if(!state.settings) state=defaultState();
let session = null; try{ session=JSON.parse(sessionStorage.getItem('dokanly_session')); }catch(e){}
let saveTimer=null, firebaseReady=false, db=null, shopDocRef=null;

function setBadge(txt,color){ const b=document.getElementById('syncBadge'); if(b){ b.textContent=txt; if(color) b.style.color=color; } }
function pushNow(){
  if(!firebaseReady || !shopDocRef) return Promise.resolve();
  setBadge('● Syncing…','#ffd97a');
  return shopDocRef.set(JSON.parse(JSON.stringify(state)))
    .then(()=>setBadge('● Synced ✓','#9be29b'))
    .catch(err=>{ console.warn('firebase sync',err); setBadge('● Offline — will sync','#e8c766'); });
}
function save(sync=true){
  state.updatedAt=Date.now();
  try{ localStorage.setItem(KEY, JSON.stringify(state)); }catch(e){ console.warn('storage full',e); }
  if(sync && firebaseReady && shopDocRef){
    clearTimeout(saveTimer);
    saveTimer=setTimeout(pushNow, 800);
  }
}
window.addEventListener('online',()=>{ if(firebaseReady) pushNow(); });
window.addEventListener('offline',()=>{ if(firebaseReady) setBadge('● Offline — will sync','#e8c766'); });
function log(action, detail){
  state.activity.unshift({ id:BBCore.uid('a'), at:new Date().toISOString(), user: session? session.name+' ('+session.role+')':'-', action, detail:detail||'' });
  if(state.activity.length>500) state.activity.length=500;
}
async function sha256(text){
  if(crypto && crypto.subtle){ const buf=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join(''); }
  let h=0; for(let i=0;i<text.length;i++){ h=((h<<5)-h+text.charCodeAt(i))|0; } return 'h'+h;
}
function setSession(u){ session=u; if(u) sessionStorage.setItem('dokanly_session', JSON.stringify(u)); else sessionStorage.removeItem('dokanly_session'); }
function isOwner(){ return session && session.role==='owner'; }

/* Firebase (optional — paste config in js/firebase-config.js) */
function initFirebase(onReady){
  const cfg = window.DOKANLY_FIREBASE_CONFIG;
  const badge=document.getElementById('syncBadge');
  if(!cfg || !cfg.apiKey || cfg.apiKey.indexOf('PASTE')===0){ if(badge){badge.textContent='● Local'; badge.style.color='#e8c766';} return; }
  const load=(src)=>new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=rej; document.head.appendChild(s); });
  Promise.all([
    load('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js'),
    load('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js'),
    load('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js')
  ]).then(()=>{
    firebase.initializeApp(cfg);
    db=firebase.firestore();
    try{ db.enablePersistence({synchronizeTabs:true}).catch(()=>{}); }catch(e){}
    shopDocRef=db.collection('shops').doc(cfg.shopId||'bagbul-bastralay');
    firebaseReady=true;
    setBadge('● Firebase','#9be29b');
    shopDocRef.onSnapshot(snap=>{
      if(snap.exists){
        const remote=snap.data();
        if(remote && (remote.updatedAt||0) > (state.updatedAt||0)){
          state=Object.assign(defaultState(), remote);
          localStorage.setItem(KEY, JSON.stringify(state));
          setBadge('● Synced ✓','#9be29b');
          if(onReady) onReady('remote');
        } else if((state.updatedAt||0) > ((remote&&remote.updatedAt)||0)){
          pushNow();
        } else setBadge('● Synced ✓','#9be29b');
      }
      else { pushNow(); }
    }, err=>{ console.warn('firestore listen',err); setBadge('● Offline — will sync','#e8c766'); });
    /* daily automatic backup marker */
    const today=new Date().toISOString().slice(0,10);
    if(state.settings.lastBackup!==today){ state.settings.lastBackup=today; save(); }
  }).catch(err=>{ console.warn('firebase load failed, staying local',err); if(badge){badge.textContent='● Local';} });
}
async function googleSignIn(){
  if(!firebaseReady) throw new Error('Firebase is not configured yet. Paste your Firebase config in js/firebase-config.js (see setup guide).');
  const provider=new firebase.auth.GoogleAuthProvider();
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if(native){
    await firebase.auth().signInWithRedirect(provider);
    throw new Error('Google login page opened. Complete login and return to Dokanly.');
  }
  try{
    const res=await firebase.auth().signInWithPopup(provider);
    return res.user;
  }catch(e){
    if(e && (e.code==='auth/popup-blocked' || e.code==='auth/operation-not-supported-in-this-environment')){
      await firebase.auth().signInWithRedirect(provider);
      throw new Error('Google login page opened. Complete login and return to Dokanly.');
    }
    throw e;
  }
}
async function googleRedirectResult(){
  if(!firebaseReady) return null;
  try{ const res=await firebase.auth().getRedirectResult(); return res && res.user ? res.user : null; }catch(e){ console.warn('google redirect',e); return null; }
}
async function emailSignIn(email,pass,create){
  if(!firebaseReady) throw new Error('Firebase is not configured yet. Paste your Firebase config in js/firebase-config.js (see setup guide).');
  const res = create ? await firebase.auth().createUserWithEmailAndPassword(email,pass) : await firebase.auth().signInWithEmailAndPassword(email,pass);
  return res.user;
}
window.BBStore={ get state(){return state;}, set state(v){state=v;}, save, log, sha256, get session(){return session;}, setSession, isOwner, initFirebase, googleSignIn, googleRedirectResult, emailSignIn, get firebaseReady(){return firebaseReady;} };
})();
