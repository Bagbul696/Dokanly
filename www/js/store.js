/* Dokanly — data store: offline-first local storage + Firebase auth & sync (v1.1.0) */
(function(){
'use strict';
const OWNER_EMAIL='bagbulshops@gmail.com';
function currentShopId(){ try{ return localStorage.getItem('dokanly_shop_id')||''; }catch(e){ return ''; } }
function setShopId(id){ try{ if(id) localStorage.setItem('dokanly_shop_id',id); else localStorage.removeItem('dokanly_shop_id'); }catch(e){} }
function stateKey(){ const id=currentShopId(); return id? 'dokanly_state_v1_'+id : 'dokanly_state_v1'; }
function defaultState(){ return {
  settings:{ shopName:'', phone:'', address:'', upiId:'', gstin:'', footer:'Thank you! Please visit again.', logo:'', pin:'', gstOn:true, lang:'en', lowStockAt:5, printSize:'80', lastBackup:'', businessType:'', ownerEmail:'', appOwner:false, premium:false, setupDone:{}, coins:{enabled:true, perHundred:5, valuePerCoin:0.5, maxRedeemPct:50, minRedeem:20}, extensions:{}, customExtensions:[], theme:{primary:'#1450d8',accent:'#e8710a'}, updateUrl:'', donateUrl:'', donateUpiId:'9734984453@upi', cryptoWallet:'', cryptoNetwork:'USDT (TRC20)' },
  users:[], products:[], categories:[], customers:[], bills:[], purchases:[], suppliers:[], expenses:[], holds:[], activity:[],
  coupons:[], emiPlans:[], attendance:{}, dayCloses:[], recycleBin:[], salaryPayments:[],
  counters:{ bill:0 }, updatedAt:0
};}
function loadState(){
  let st=null;
  try{ st=JSON.parse(localStorage.getItem(stateKey())); }catch(e){}
  if(!st){ try{ st=JSON.parse(localStorage.getItem('dokanly_state_v1')); }catch(e){} }
  if(!st || !st.settings) st=defaultState();
  const d=defaultState();
  Object.keys(d).forEach(k=>{ if(st[k]===undefined) st[k]=d[k]; });
  Object.keys(d.settings).forEach(k=>{ if(st.settings[k]===undefined) st.settings[k]=d.settings[k]; });
  return st;
}
let state=loadState();
let session=null;
try{ session=JSON.parse(localStorage.getItem('dokanly_session')) || JSON.parse(sessionStorage.getItem('dokanly_session')); }catch(e){}
let saveTimer=null, firebaseReady=false, db=null, shopDocRef=null, metaRef=null, shopMeta=null, blocked=false;
let onRemoteCb=null, onMetaCb=null;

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
  try{ localStorage.setItem(stateKey(), JSON.stringify(state)); }catch(e){ console.warn('storage full',e); }
  if(sync && firebaseReady && shopDocRef){ clearTimeout(saveTimer); saveTimer=setTimeout(pushNow, 800); }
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
function setSession(u, remember){
  session=u;
  try{
    if(u){ const s=JSON.stringify(u); if(remember===false){ sessionStorage.setItem('dokanly_session',s); localStorage.removeItem('dokanly_session'); } else { localStorage.setItem('dokanly_session',s); } }
    else { localStorage.removeItem('dokanly_session'); sessionStorage.removeItem('dokanly_session'); }
  }catch(e){}
}
function isOwner(){ return session && session.role==='owner'; }
function isAppOwner(){ return !!(state.settings.appOwner || (state.settings.ownerEmail||'').toLowerCase()===OWNER_EMAIL || currentShopId()==='bagbul-bastralay'); }
function mobileEmail(mobile){ return BBCore.cleanPhone(mobile)+'@dokanly.app'; }

/* ---------- Firebase ---------- */
function initFirebase(onReady, onMeta){
  onRemoteCb=onReady; onMetaCb=onMeta;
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
    firebaseReady=true;
    setBadge('● Firebase','#9be29b');
    attachShop();
    const today=new Date().toISOString().slice(0,10);
    if(state.settings.lastBackup!==today){ state.settings.lastBackup=today; save(); }
  }).catch(err=>{ console.warn('firebase load failed, staying local',err); if(badge){badge.textContent='● Local';} });
}
function attachShop(){
  if(!firebaseReady) return;
  const id=currentShopId();
  if(!id){ setBadge('● Firebase','#9be29b'); return; }
  shopDocRef=db.collection('shops').doc(id);
  shopDocRef.onSnapshot(snap=>{
    if(snap.exists){
      const remote=snap.data();
      if(remote && (remote.updatedAt||0) > (state.updatedAt||0)){
        const keepMeta=state.settings.appOwner;
        state=Object.assign(defaultState(), remote);
        if(keepMeta) state.settings.appOwner=true;
        try{ localStorage.setItem(stateKey(), JSON.stringify(state)); }catch(e){}
        setBadge('● Synced ✓','#9be29b');
        if(onRemoteCb) onRemoteCb('remote');
      } else if((state.updatedAt||0) > ((remote&&remote.updatedAt)||0)){ pushNow(); }
      else setBadge('● Synced ✓','#9be29b');
    } else { pushNow(); }
  }, err=>{ console.warn('firestore listen',err); setBadge('● Offline — will sync','#e8c766'); });
  metaRef=db.collection('shops_meta').doc(id);
  metaRef.onSnapshot(snap=>{
    if(snap.exists){ shopMeta=snap.data(); blocked = shopMeta.status==='blocked' && !isAppOwner(); state.settings.premium=!!shopMeta.premium; }
    else { shopMeta=null; blocked=false; registerMeta(); }
    if(onMetaCb) onMetaCb(shopMeta);
  }, err=>{ console.warn('meta listen',err); });
}
function registerMeta(){
  if(!firebaseReady || !metaRef) return Promise.resolve();
  const owner=(state.users||[]).find(u=>u.role==='owner')||{};
  const data={ shopId:currentShopId(), shopName:state.settings.shopName||'', ownerName:owner.name||'', phone:state.settings.phone||owner.phone||'', ownerEmail:state.settings.ownerEmail||'', status:'active', premium:!!state.settings.premium, createdAt:Date.now(), updatedAt:Date.now() };
  return metaRef.set(data,{merge:true}).catch(e=>console.warn('meta register',e));
}
function switchShop(id){
  setShopId(id);
  state=loadState();
  shopDocRef=null; metaRef=null; shopMeta=null; blocked=false;
  attachShop();
}
function listShopsMeta(){
  if(!firebaseReady) return Promise.reject(new Error('Firebase is not connected.'));
  return db.collection('shops_meta').get().then(snap=>{ const out=[]; snap.forEach(d=>out.push(d.data())); return out.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)); });
}
function setShopMetaStatus(shopId, patch){
  if(!firebaseReady) return Promise.reject(new Error('Firebase is not connected.'));
  patch.updatedAt=Date.now();
  return db.collection('shops_meta').doc(shopId).set(patch,{merge:true});
}
function setGlobalNotice(text){
  if(!firebaseReady) return Promise.reject(new Error('Firebase is not connected.'));
  return db.collection('shops_meta').doc('_notice').set({ notice:text||'', updatedAt:Date.now() },{merge:true});
}
function getGlobalNotice(){
  if(!firebaseReady) return Promise.resolve('');
  return db.collection('shops_meta').doc('_notice').get().then(d=> d.exists? (d.data().notice||'') : '').catch(()=> '');
}

/* ---------- Auth ---------- */
function needFb(){ if(!firebaseReady) throw new Error('Internet/Firebase is not ready yet. Check connection and try again.'); }
async function mobileSignUp(mobile, pass){
  needFb();
  const res=await firebase.auth().createUserWithEmailAndPassword(mobileEmail(mobile), pass);
  return res.user;
}
async function mobileSignIn(mobile, pass){
  needFb();
  const res=await firebase.auth().signInWithEmailAndPassword(mobileEmail(mobile), pass);
  return res.user;
}
async function emailSignIn(email,pass,create){
  needFb();
  const res = create ? await firebase.auth().createUserWithEmailAndPassword(email,pass) : await firebase.auth().signInWithEmailAndPassword(email,pass);
  return res.user;
}
async function googleSignIn(){
  needFb();
  const provider=new firebase.auth.GoogleAuthProvider();
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if(native){
    const FA=window.Capacitor.Plugins && window.Capacitor.Plugins.FirebaseAuthentication;
    if(FA && FA.signInWithGoogle){
      const res=await FA.signInWithGoogle();
      const idToken=res && res.credential && res.credential.idToken;
      if(!idToken) throw new Error('Google sign-in cancelled');
      const cred=firebase.auth.GoogleAuthProvider.credential(idToken);
      const userCred=await firebase.auth().signInWithCredential(cred);
      return userCred.user;
    }
    throw new Error('Google login is being fixed in the next update. Please use Mobile + Password login for now — everything works the same.');
  }
  try{ const res=await firebase.auth().signInWithPopup(provider); return res.user; }
  catch(e){
    if(e && (e.code==='auth/popup-blocked' || e.code==='auth/operation-not-supported-in-this-environment')){ await firebase.auth().signInWithRedirect(provider); throw new Error('Google login page opened. Complete login and return to Dokanly.'); }
    throw e;
  }
}
async function googleRedirectResult(){
  if(!firebaseReady) return null;
  try{ const res=await firebase.auth().getRedirectResult(); return res && res.user ? res.user : null; }catch(e){ console.warn('google redirect',e); return null; }
}
async function sendReset(email){
  needFb();
  await firebase.auth().sendPasswordResetEmail(email);
}
async function anonSignIn(){
  needFb();
  if(firebase.auth().currentUser) return firebase.auth().currentUser;
  const res=await firebase.auth().signInAnonymously();
  return res.user;
}
async function signOutFb(){ if(firebaseReady){ try{ await firebase.auth().signOut(); }catch(e){} } }
function fbUser(){ return firebaseReady? firebase.auth().currentUser : null; }
async function findShopForUser(fbUserObj){
  /* After Google/email login, find the shop owned by this account (by ownerEmail) */
  if(!firebaseReady || !fbUserObj) return null;
  const email=(fbUserObj.email||'').toLowerCase();
  try{
    const snap=await db.collection('shops_meta').where('ownerEmail','==',email).limit(1).get();
    if(!snap.empty) return snap.docs[0].data();
  }catch(e){ console.warn('findShop',e); }
  return null;
}

window.BBStore={ get state(){return state;}, set state(v){state=v;}, save, log, sha256, get session(){return session;}, setSession, isOwner, isAppOwner, initFirebase, attachShop, switchShop, currentShopId, setShopId, registerMeta, listShopsMeta, setShopMetaStatus, setGlobalNotice, getGlobalNotice, mobileSignUp, mobileSignIn, emailSignIn, googleSignIn, googleRedirectResult, sendReset, anonSignIn, signOutFb, fbUser, findShopForUser, mobileEmail, get firebaseReady(){return firebaseReady;}, get shopMeta(){return shopMeta;}, get blocked(){return blocked;} };
})();
