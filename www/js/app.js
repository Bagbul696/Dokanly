/* Dokanly — main app */
(function(){
'use strict';
const APP_VERSION='1.0.4';
try{ if(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()) document.body.classList.add('native-app'); }catch(e){}
const S=()=>BBStore.state, T=()=>BBI18N[S().settings.lang||'bn'];
const main=document.getElementById('main'), nav=document.getElementById('bottomnav');
let route='dashboard', cart=[], coinRedeem=0, cartCustomer={name:'',phone:''}, discount={type:'amt',value:0}, payMode='cash', splitPay={cash:0,upi:0,card:0,due:0}, editingProduct=null, reportRange={from:'',to:''}, importData=null, locked=false;

function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fmt(n){ return '₹'+Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2}); }
function toast(msg){ const t=document.getElementById('toast'); t.textContent=msg; t.style.display='block'; clearTimeout(t._h); t._h=setTimeout(()=>t.style.display='none',3200); }
function save(msg){ BBStore.save(); if(msg) toast(msg); render(); }
function log(a,d){ BBStore.log(a,d); }
function ownerOnly(){ return BBStore.isOwner(); }
function extOn(id){ return window.DokanlyExtensions ? DokanlyExtensions.isEnabled(id) : true; }
function customExts(){ if(!S().settings.customExtensions) S().settings.customExtensions=[]; return S().settings.customExtensions; }
function todayStr(){ return new Date().toISOString().slice(0,10); }
function findCustomer(phone,name){ return S().customers.find(c=> (phone&&c.phone===phone) || (name&&c.name.toLowerCase()===String(name).toLowerCase())); }
function ensureCustomer(name,phone){ if(!name&&!phone) return null; let c=findCustomer(phone,name); if(!c){ c={id:BBCore.uid('c'),name:name||phone,phone:phone||'',due:0,stamps:0,gifts:0,coins:0,history:[]}; S().customers.push(c);} return c; }
function productByBarcode(code){ return S().products.find(p=>BBCore.norm(p.barcode)===BBCore.norm(code)); }

function modal(html){
  const root=document.getElementById('modalRoot');
  root.innerHTML=`<div class="modal-bg" onclick="if(event.target===this)BBApp.closeModal()"><div class="modal"><button class="x" onclick="BBApp.closeModal()" aria-label="Close">✕</button>${html}</div></div>`;
}
function closeModal(){ document.getElementById('modalRoot').innerHTML=''; const s=document.getElementById('scanBox'); if(s&&window._scanner){ window._scanner.clear().catch(()=>{}); window._scanner=null; } }

/* ---------- NAV ---------- */
const NAV=[['dashboard','🏠','home'],['billing','🧾','sale'],['account','👤','account']];
function renderNav(){ nav.innerHTML=NAV.map(([r,ic,k])=>`<button class="${route===r?'active':''}" onclick="BBApp.go('${r}')"><span class="ic">${ic}</span>${T()[k]}</button>`).join(''); }
function go(r){ route=r; render(); window.scrollTo(0,0); }

/* ---------- AUTH / PIN ---------- */
function authOptionsHTML(t,setupMode){
  return `<div class="auth-divider"><span>${t.otherLogin}</span></div>
  <p><button class="btn light block" onclick="BBApp.googleLogin()">G&nbsp; ${t.googleLogin}</button></p>
  <label>${t.email}</label><input id="emEmail" type="email" autocomplete="email" placeholder="you@example.com">
  <label>${t.password}</label><input id="emPass" type="password" autocomplete="current-password">
  <p><button class="btn block" onclick="BBApp.emailLogin()">${setupMode?t.createEmailAccount:t.emailLogin}</button></p>
  <p class="small muted">${BBStore.firebaseReady?'Firebase connected — Google & Email login ready.':'Local mode — add Firebase config for Google/Email sign-in & sync (see setup guide).'}</p>`;
}
function renderAuth(){
  nav.innerHTML=''; document.getElementById('logoutBtn').style.display='none'; document.getElementById('lockBtn').style.display='none';
  const t=T(), s=S();
  if(locked && s.settings.pin){
    main.innerHTML=`<div class="auth-wrap card"><h2 class="page center">🔒 Dokanly</h2><p class="center">${t.enterPin}</p><div class="pin-dots" id="pinDots">○○○○</div><div class="kbd">${[1,2,3,4,5,6,7,8,9,'',0,'⌫'].map(k=>`<button onclick="BBApp.pinKey('${k}')">${k}</button>`).join('')}</div></div>`;
    window._pin=''; return;
  }
  if(!s.users.length){
    main.innerHTML=`<div class="auth-wrap card"><h2 class="page">${t.setupTitle}</h2><p>${t.setupText}</p>
    <p class="small muted"><strong>${t.mobileLogin}</strong></p>
    <label>${t.name}</label><input id="suName" placeholder="Bagbul Mondal">
    <label>${t.mobile}</label><input id="suMobile" inputmode="tel" value="${esc(s.settings.phone)}">
    <label>${t.password}</label><input id="suPass" type="password">
    <label>${t.shopName}</label><input id="suShop" value="${esc(s.settings.shopName)}">
    <p><button class="btn gold block" onclick="BBApp.setup()">${t.createAccount}</button></p>
    ${authOptionsHTML(t,true)}</div>`;
    return;
  }
  main.innerHTML=`<div class="auth-wrap card"><h2 class="page">${t.login} — Dokanly</h2>
  <p class="small muted"><strong>${t.mobileLogin}</strong></p>
  <label>${t.mobile}</label><input id="liMobile" inputmode="tel">
  <label>${t.password}</label><input id="liPass" type="password">
  <p><button class="btn block" onclick="BBApp.login()">${t.login}</button></p>
  ${authOptionsHTML(t,false)}</div>`;
}
async function setup(){
  const name=document.getElementById('suName').value.trim(), mobile=document.getElementById('suMobile').value.trim(), pass=document.getElementById('suPass').value, shop=document.getElementById('suShop').value.trim();
  if(!name||!mobile||!pass){ toast('Name, mobile and password are required'); return; }
  const u={id:BBCore.uid('u'),name,mobile,passHash:await BBStore.sha256(pass),role:'owner'};
  S().users.push(u); S().settings.shopName=shop||S().settings.shopName; S().settings.phone=mobile;
  BBStore.setSession({id:u.id,name:u.name,role:u.role}); log('Setup','Owner account created'); save(); render();
}
async function login(){
  const mobile=document.getElementById('liMobile').value.trim(), pass=document.getElementById('liPass').value;
  const h=await BBStore.sha256(pass);
  const u=S().users.find(x=>x.mobile===mobile&&x.passHash===h);
  if(!u){ toast('Wrong mobile or password'); return; }
  BBStore.setSession({id:u.id,name:u.name,role:u.role}); log('Login',u.name); BBStore.save(); render();
}
function completeExternalLogin(fbUser,provider){
  const email=(fbUser&&fbUser.email)||'';
  if(!email){ toast('Login email not found'); return; }
  let u=S().users.find(x=>x.googleEmail===email || x.email===email);
  if(!u){
    if(S().users.length && provider==='email'){ toast('This email is not added yet. Ask the owner to add you in Users.'); return; }
    u={id:BBCore.uid('u'),name:fbUser.displayName||email,mobile:'',email,passHash:'',role:S().users.length?'staff':'owner'};
    if(provider==='google') u.googleEmail=email;
    S().users.push(u);
  }else{
    if(provider==='google') u.googleEmail=email; else u.email=email;
    if(!u.name) u.name=fbUser.displayName||email;
  }
  const shopEl=document.getElementById('suShop'), mobEl=document.getElementById('suMobile');
  if(shopEl && shopEl.value.trim()) S().settings.shopName=shopEl.value.trim();
  if(mobEl && mobEl.value.trim()){ S().settings.phone=mobEl.value.trim(); if(!u.mobile) u.mobile=mobEl.value.trim(); }
  BBStore.setSession({id:u.id,name:u.name,role:u.role}); log(provider==='google'?'Google login':'Email login',u.name); BBStore.save(); render();
}
async function googleLogin(){
  try{ let gu=await BBStore.googleRedirectResult(); if(!gu) gu=await BBStore.googleSignIn(); completeExternalLogin(gu,'google'); }
  catch(e){ toast(e.message||'Google sign-in failed'); }
}
async function emailLogin(){
  try{
    const email=(document.getElementById('emEmail').value||'').trim(), pass=document.getElementById('emPass').value||'';
    if(!email||!pass){ toast('Email and password are required'); return; }
    const eu=await BBStore.emailSignIn(email,pass,!S().users.length);
    completeExternalLogin(eu,'email');
  }catch(e){ toast(e.message||'Email sign-in failed'); }
}
async function checkGoogleRedirect(){
  if(BBStore.session) return;
  try{ const gu=await BBStore.googleRedirectResult(); if(gu) completeExternalLogin(gu,'google'); }catch(e){}
}
function pinKey(k){
  if(k==='⌫') window._pin=(window._pin||'').slice(0,-1); else if(k!=='') window._pin=(window._pin||'')+k;
  document.getElementById('pinDots').textContent='●'.repeat(Math.min(4,window._pin.length))+'○'.repeat(Math.max(0,4-window._pin.length));
  if(window._pin.length>=4){ if(window._pin===S().settings.pin){ locked=false; render(); } else { toast('Wrong PIN'); window._pin=''; render(); } }
}

/* ---------- DASHBOARD ---------- */
function dashboard(){
  const t=T(), s=S(), today=todayStr();
  const rep=BBCore.reportSummary(s.bills,today,today);
  const month=BBCore.reportSummary(s.bills,today.slice(0,8)+'01',today);
  const low=BBCore.lowStock(s.products);
  const totalDue=s.customers.reduce((a,c)=>a+(c.due||0),0);
  main.innerHTML=`
  <div class="action-grid2">
    <button class="action-tile2 blue" onclick="BBApp.go('billing')"><span class="action-ic">🧾</span>${t.newBill}</button>
    <button class="action-tile2 orange" onclick="BBApp.go('purchases')"><span class="action-ic">🚚</span>${t.purchase}</button>
    <button class="action-tile2 navy" onclick="BBApp.go('products');setTimeout(()=>BBApp.productForm(),50)"><span class="action-ic">+</span>${t.addItem}</button>
    <button class="action-tile2 green" onclick="BBApp.go('baki')"><span class="action-ic">₹</span>${t.getPayment}</button>
  </div>
  <button class="baki-tile" onclick="BBApp.go('baki')"><span class="store-ic">📒</span><span><strong>${t.baki}</strong><small>${t.bakiTileSub}</small></span><span class="baki-amt">${fmt(totalDue)}<small>${s.customers.length} ${t.customers||'customers'}</small></span></button>
  <button class="store-tile" onclick="BBApp.go('store')"><span class="store-ic">🌐</span><span><strong>${t.onlineStore||'Online Store'}</strong><small>${t.storeTileSub||'Your shop website — share & take orders on WhatsApp'}</small></span><span class="store-arrow">›</span></button>
  <div class="sale-card">
    <div class="sale-label">${t.todaysSale}</div>
    <div class="sale-amount">${fmt(rep.sales)}</div>
    ${ownerOnly()?`<span class="profit-badge">${t.profit} ${fmt(rep.profit)}</span>`:''}
    <div class="sale-tiles white">
      <button class="sale-tile" onclick="BBApp.go('baki')"><span>${t.toCollect}</span><strong>${fmt(totalDue)}</strong></button>
      <button class="sale-tile" onclick="BBApp.go('products')"><span>${t.lowStock}</span><strong class="red">${low.length} ${t.items}</strong></button>
    </div>
    <button class="sale-month" onclick="BBApp.go('reports')">${t.thisMonth}: sale <strong>${fmt(month.sales)}</strong> • profit <strong>${fmt(month.profit)}</strong> <span>›</span></button>
  </div>
  <div class="card glance">
    <div class="glance-head"><h3>${t.todayGlance}</h3><button class="link-btn" onclick="BBApp.go('bills')">${t.history} ›</button></div>
    <div class="glance-grid">
      <div><span>${t.billsCount}</span><strong>${rep.billCount}</strong></div>
      <div><span>${t.cash}</span><strong>${fmt(rep.cash)}</strong></div>
      <div><span>${t.upi}</span><strong>${fmt(rep.upi)}</strong></div>
      <div><span>${t.due}</span><strong>${fmt(rep.due)}</strong></div>
    </div>
    ${rep.bills.length?rep.bills.slice().reverse().slice(0,5).map(b=>`<div class="list-item"><span>#${b.billNo} · ${esc(b.customerName||'-')}</span><strong>${fmt(b.grandTotal)}</strong></div>`).join(''):`<p class="muted">${t.noBillsToday}</p>`}
  </div>
  <div class="row"><button class="btn gold" onclick="BBApp.go('tools')">🧰 ${t.tools}</button><button class="btn light" onclick="BBApp.go('account')">👤 ${t.account}</button></div>
  <p></p>
  ${low.length?`<div class="card low-card"><div class="glance-head"><h3>⚠️ ${t.lowStock}</h3><button class="link-btn" onclick="BBApp.go('products')">${t.seeAll} (${low.length}) ›</button></div>${low.slice(0,5).map(p=>`<div class="list-item"><span>${esc(p.name)} ${esc(p.size||'')} ${esc(p.colour||'')}</span><span class="badge bad">${p.stock} ${esc(p.unit)}</span></div>`).join('')}</div>`:''}`;
}

/* ---------- PRODUCTS ---------- */
function products(){
  const t=T(), s=S();
  main.innerHTML=`<h2 class="page">${t.products} (${s.products.length})</h2>
  <div class="card"><div class="row">
    <button class="btn gold" onclick="BBApp.productForm()">${t.addProduct}</button>
    ${extOn('excel-import')?`<button class="btn light" onclick="BBApp.importForm()">${t.importExcel}</button>
    <button class="btn light" onclick="BBApp.exportProducts()">${t.exportExcel}</button>`:''}
  </div><div class="row" style="margin-top:10px">
    <button class="btn light small" onclick="BBApp.downloadTemplate()">${t.template}</button>
    <button class="btn light small" onclick="BBApp.categoriesForm()">${t.categories}</button>
    <button class="btn light small" onclick="BBApp.printLabels()">${t.printLabels}</button>
  </div>
  <label>${t.search}</label><input class="big-search" id="pSearch" placeholder="${t.searchProduct}" oninput="BBApp.renderProductList(this.value)">
  <div id="pList"></div></div>`;
  renderProductList('');
}
function renderProductList(q){
  const t=T(); q=BBCore.norm(q||'');
  const list=S().products.filter(p=>!q||BBCore.norm(p.name+' '+p.barcode+' '+(p.category||'')+' '+(p.imei||'')).includes(q));
  document.getElementById('pList').innerHTML = list.length? `<div style="overflow:auto"><table><tr><th>${t.name}</th><th>${t.sellPrice}</th><th>${t.stock}</th><th></th></tr>${list.map(p=>`<tr><td><strong>${esc(p.name)}</strong><br><span class="small muted">${esc(p.category||'')} ${esc(p.size||'')} ${esc(p.colour||'')} · ${esc(p.barcode)}${BBCore.collectCustomFields(customExts()).map(f=>p.custom&&p.custom[f.key]?` · ${esc(f.label)}: ${esc(p.custom[f.key])}`:'').join('')}</span></td><td>${fmt(p.sellPrice)}${ownerOnly()?`<br><span class="small muted">${t.buyPrice}: ${fmt(p.buyPrice)}</span>`:''}</td><td><span class="badge ${p.stock<=(p.lowStockAt||5)?'bad':'ok'}">${p.stock} ${esc(p.unit)}</span></td><td><button class="btn light small" onclick="BBApp.productForm('${p.id}')">${t.edit}</button> <button class="btn light small" onclick="BBApp.adjustForm('${p.id}')">${t.adjustStock}</button> ${ownerOnly()?`<button class="btn danger small" onclick="BBApp.deleteProduct('${p.id}')">${t.delete}</button>`:''}</td></tr>`).join('')}</table></div>` : `<div class="empty"><span class="ic">👕</span>${t.noProducts}</div>`;
}
function productForm(id){
  const t=T(); editingProduct=id||null;
  const p=id? S().products.find(x=>x.id===id) : {name:'',category:'',size:'',colour:'',barcode:'',imei:'',buyPrice:'',sellPrice:'',mrp:'',stock:0,unit:'pc',warrantyMonths:0,gstPct:0,lowStockAt:5};
  const priceLock = !ownerOnly() && id ? 'disabled' : '';
  modal(`<h3>${id?t.edit:t.addProduct}</h3>
  <label>${t.name} *</label><input id="pfName" value="${esc(p.name)}">
  <div class="row"><div><label>${t.category}</label><input id="pfCat" list="catList" value="${esc(p.category||'')}"><datalist id="catList">${S().categories.map(c=>`<option value="${esc(c)}">`).join('')}</datalist></div><div><label>${t.size}</label><input id="pfSize" value="${esc(p.size||'')}"></div><div><label>${t.colour}</label><input id="pfColour" value="${esc(p.colour||'')}"></div></div>
  <div class="row"><div><label>${t.barcode}</label><input id="pfBarcode" value="${esc(p.barcode||'')}"></div><div><label>${t.imei}</label><input id="pfImei" value="${esc(p.imei||'')}"></div></div>
  <div class="row"><div><label>${t.buyPrice}</label><input id="pfBuy" type="number" ${priceLock} value="${p.buyPrice}"></div><div><label>${t.sellPrice} *</label><input id="pfSell" type="number" ${priceLock} value="${p.sellPrice}"></div><div><label>${t.mrp}</label><input id="pfMrp" type="number" ${priceLock} value="${p.mrp}"></div></div>
  <div class="row"><div><label>${t.stock}</label><input id="pfStock" type="number" value="${p.stock}"></div><div><label>${t.unit}</label><input id="pfUnit" value="${esc(p.unit||'pc')}"></div><div><label>${t.warranty}</label><input id="pfWar" type="number" value="${p.warrantyMonths||0}"></div><div><label>GST %</label><input id="pfGst" type="number" value="${p.gstPct||0}"></div><div><label>🪙 Coin bonus / unit</label><input id="pfCoin" type="number" value="${p.coinBonus||0}"></div></div>
  ${BBCore.collectCustomFields(customExts()).map(f=>`<label>🧩 ${esc(f.label)}</label><input id="cf_${f.key}" value="${esc((p.custom||{})[f.key]||'')}">`).join('')}
  <p><button class="btn gold block" onclick="BBApp.saveProduct()">${t.save}</button></p>`);
}
function saveProduct(){
  const v=id=>document.getElementById(id).value.trim(), n=id=>BBCore.num(document.getElementById(id).value);
  if(!v('pfName')||n('pfSell')<=0){ toast('Product name and selling price are required'); return; }
  const data={name:v('pfName'),category:v('pfCat'),size:v('pfSize'),colour:v('pfColour'),barcode:v('pfBarcode')||BBCore.genBarcode(S().products.length+1),imei:v('pfImei'),buyPrice:n('pfBuy'),sellPrice:n('pfSell'),mrp:n('pfMrp')||n('pfSell'),stock:n('pfStock'),unit:v('pfUnit')||'pc',warrantyMonths:n('pfWar'),gstPct:n('pfGst'),coinBonus:n('pfCoin'),lowStockAt:5,custom:{}}; BBCore.collectCustomFields(customExts()).forEach(f=>{ const el=document.getElementById('cf_'+f.key); if(el) data.custom[f.key]=el.value.trim(); });
  if(editingProduct){ Object.assign(S().products.find(p=>p.id===editingProduct), data); log('Edit product',data.name); }
  else { data.id=BBCore.uid('p'); data.createdAt=new Date().toISOString(); S().products.push(data); log('Add product',data.name); if(window.DokanlyExtensions) DokanlyExtensions.emit('productAdded',data); }
  if(data.category && !S().categories.includes(data.category)) S().categories.push(data.category);
  closeModal(); save('Saved ✓');
}
function deleteProduct(id){ if(!ownerOnly())return; if(!confirm('Delete this product?'))return; const p=S().products.find(x=>x.id===id); S().products=S().products.filter(x=>x.id!==id); log('Delete product',p?p.name:id); save('Deleted'); }
function adjustForm(id){
  const t=T(), p=S().products.find(x=>x.id===id);
  modal(`<h3>${t.adjustStock} — ${esc(p.name)}</h3><p>${t.stock}: <strong>${p.stock} ${esc(p.unit)}</strong></p>
  <label>${t.qty} (+ / −)</label><input id="adjQty" type="number" value="0">
  <label>${t.reason}</label><select id="adjReason"><option>Damage</option><option>Lost</option><option>Found</option><option>Correction</option><option>Other</option></select>
  <p><button class="btn gold block" onclick="BBApp.saveAdjust('${id}')">${t.save}</button></p>`);
}
function saveAdjust(id){ const p=S().products.find(x=>x.id===id); const q=BBCore.num(document.getElementById('adjQty').value); p.stock=Math.max(0,(p.stock||0)+q); log('Stock adjust',p.name+' '+q+' ('+document.getElementById('adjReason').value+')'); closeModal(); save('Saved ✓'); }
function categoriesForm(){
  const t=T();
  modal(`<h3>${t.categories}</h3>${S().categories.length?S().categories.map(c=>`<div class="list-item"><span>${esc(c)}</span><span><button class="btn light small" onclick="BBApp.renameCat('${esc(c)}')">${t.edit}</button> <button class="btn danger small" onclick="BBApp.deleteCat('${esc(c)}')">${t.delete}</button></span></div>`).join(''):'<p class="muted">—</p>'}
  <label>${t.add}</label><div class="row"><input id="newCat"><button class="btn gold fixed" onclick="BBApp.addCat()">${t.add}</button></div>`);
}
function addCat(){ const c=document.getElementById('newCat').value.trim(); if(c&&!S().categories.includes(c)){S().categories.push(c); log('Add category',c); save(); categoriesForm();} }
function renameCat(old){ const c=prompt('New name',old); if(!c)return; S().categories=S().categories.map(x=>x===old?c:x); S().products.forEach(p=>{if(p.category===old)p.category=c;}); log('Rename category',old+' → '+c); save(); categoriesForm(); }
function deleteCat(c){ if(!confirm('Delete category "'+c+'"? Products stay, category becomes blank.'))return; S().categories=S().categories.filter(x=>x!==c); S().products.forEach(p=>{if(p.category===c)p.category='';}); log('Delete category',c); save(); categoriesForm(); }
function printLabels(){
  const s=S(); if(!s.products.length){ toast(T().noProducts); return; }
  const pa=document.getElementById('printArea');
  pa.innerHTML=`<div class="labels">${s.products.map(p=>`<div class="label"><strong>${esc(s.settings.shopName)}</strong><br>${esc(p.name)} ${esc(p.size||'')} ${esc(p.colour||'')}<br><svg class="bc" data-code="${esc(p.barcode)}"></svg><br>${esc(p.barcode)} · ${fmt(p.sellPrice)}</div>`).join('')}</div>`;
  document.querySelectorAll('.bc').forEach(el=>{ try{ JsBarcode(el, el.dataset.code, {format:'CODE128', height:38, fontSize:11}); }catch(e){} });
  setTimeout(()=>window.print(),150);
}

/* ---------- EXCEL IMPORT / EXPORT ---------- */
function downloadTemplate(){
  const rows=[BBCore.TEMPLATE_COLUMNS];
  if(window.XLSX){ const ws=XLSX.utils.aoa_to_sheet(rows); const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Products'); XLSX.writeFile(wb,'dokanly-product-template.xlsx'); }
  else downloadText(rows[0].join(',')+'\n','dokanly-product-template.csv');
  toast('Template downloaded ✓');
}
function downloadText(text,filename){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})); a.download=filename; a.click(); }
function exportProducts(){
  const rows=S().products.map(p=>({'Product Name':p.name,'Category':p.category,'Size':p.size,'Colour':p.colour,'Barcode':p.barcode,'IMEI/Serial':p.imei,'Buying Price':p.buyPrice,'Selling Price':p.sellPrice,'MRP':p.mrp,'Stock Qty':p.stock,'Unit':p.unit,'Warranty (months)':p.warrantyMonths,'GST %':p.gstPct}));
  if(window.XLSX){ const ws=XLSX.utils.json_to_sheet(rows); const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Products'); XLSX.writeFile(wb,'dokanly-products.xlsx'); }
  else { const head=BBCore.TEMPLATE_COLUMNS; downloadText(head.join(',')+'\n'+rows.map(r=>head.map(h=>'"'+String(r[h]==null?'':r[h]).replace(/"/g,'""')+'"').join(',')).join('\n'),'dokanly-products.csv'); }
  log('Export products',rows.length+' rows'); BBStore.save(); toast('Exported ✓');
}
function importForm(){
  const t=T();
  modal(`<h3>${t.importExcel}</h3><p class="small muted">.xls / .xlsx / .csv — ${t.template}: <button class="btn light small" onclick="BBApp.downloadTemplate()">${t.template}</button></p>
  <label>File</label><input type="file" id="impFile" accept=".xls,.xlsx,.csv" onchange="BBApp.readImportFile(this)">
  <div id="impBody"></div>`);
}
function readImportFile(input){
  const file=input.files[0]; if(!file)return;
  const reader=new FileReader();
  reader.onload=e=>{
    try{
      let headers, rows;
      if(/\.csv$/i.test(file.name)){ const parsed=BBCore.parseCSV(e.target.result); headers=parsed.headers; rows=parsed.rows; }
      else { if(!window.XLSX) throw new Error('Excel reader still loading — check internet once, then try again. CSV works offline.'); const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array'}); const ws=wb.Sheets[wb.SheetNames[0]]; rows=XLSX.utils.sheet_to_json(ws,{defval:''}); headers=rows.length?Object.keys(rows[0]):[]; }
      if(!rows.length) throw new Error('No rows found in file');
      importData={headers,rows,mapping:BBCore.autoMatchColumns(headers)};
      renderImportMapping();
    }catch(err){ toast(err.message); }
  };
  if(/\.csv$/i.test(file.name)) reader.readAsText(file); else reader.readAsArrayBuffer(file);
}
function renderImportMapping(){
  const t=T(), {headers,mapping}=importData;
  document.getElementById('impBody').innerHTML=`<h4>Column matching</h4>${BBCore.FIELD_MAP.map(f=>`<div class="row"><label class="fixed" style="min-width:150px">${f.label}${f.required?' *':''}</label><select id="map_${f.key}"><option value="">—</option>${headers.map(h=>`<option ${mapping[f.key]===h?'selected':''} value="${esc(h)}">${esc(h)}</option>`).join('')}</select></div>`).join('')}
  <p><button class="btn gold block" onclick="BBApp.previewImport()">${t.preview}</button></p><div id="impPreview"></div>`;
}
function previewImport(){
  const t=T(); const mapping={}; BBCore.FIELD_MAP.forEach(f=>mapping[f.key]=document.getElementById('map_'+f.key).value);
  importData.mapping=mapping;
  const mapped=BBCore.mapRows(importData.rows,mapping);
  const validated=BBCore.validateRows(mapped,S().products);
  importData.validated=validated;
  const errCount=validated.filter(r=>r._errors.length).length;
  document.getElementById('impPreview').innerHTML=`<h4>${t.preview} — ${validated.length} rows, ${errCount} ${t.errors}</h4>
  <div style="overflow:auto;max-height:320px"><table><tr><th>#</th><th>${t.name}</th><th>${t.sellPrice}</th><th>${t.stock}</th><th>${t.barcode}</th><th>${t.errors}</th></tr>
  ${validated.map(r=>`<tr class="${r._errors.length?'err':(r._warnings.length?'warn':'')}"><td>${r._row}</td><td>${esc(r.name)}</td><td>${r.sellPrice||''}</td><td>${r.stock||0}</td><td>${esc(r.barcode||'(auto)')}</td><td class="small">${r._errors.concat(r._warnings).map(esc).join('<br>')}</td></tr>`).join('')}</table></div>
  <label>${t.duplicateAction}</label><select id="dupStrategy"><option value="skip">${t.skip}</option><option value="updateStock">${t.updateStock}</option><option value="replace">${t.replace}</option></select>
  <p><button class="btn gold block" onclick="BBApp.doImport()">${t.importNow}</button></p>`;
}
function doImport(){
  const strategy=document.getElementById('dupStrategy').value;
  const res=BBCore.applyImport(importData.validated,S().products,strategy,S().products.length);
  S().products=res.products; S().categories=res.categories;
  log('Excel import',`added ${res.added}, updated ${res.updated}, replaced ${res.replaced}, skipped ${res.skipped}, errors ${res.errors}`);
  closeModal(); save(`Import done ✓ Added ${res.added}, Updated ${res.updated}, Replaced ${res.replaced}, Skipped ${res.skipped}, Errors ${res.errors}`);
}

/* ---------- BILLING (POS) ---------- */
function billing(){
  const t=T(), s=S();
  main.innerHTML=`<h2 class="page">${t.billing}</h2>
  <div class="card"><div class="row"><input class="big-search" id="posSearch" placeholder="${t.searchProduct}" oninput="BBApp.posResults(this.value)" onkeydown="if(event.key==='Enter')BBApp.posEnter(this.value)">
  ${extOn('barcode-scanner')?`<button class="btn gold fixed" onclick="BBApp.scanBarcode()">📷 ${t.scan}</button>`:''}${extOn('voice-search')?`<button class="btn light fixed" onclick="BBApp.voiceSearch()">🎤 ${t.voice}</button>`:''}</div>
  <div id="posList"></div></div>
  <div class="card"><h3>🛒 ${t.billing}</h3><div id="cartBox"></div>
  <div class="row"><div><label>${t.customerName}</label><input id="cName" value="${esc(cartCustomer.name)}" oninput="BBApp.setCustomer('name',this.value)"></div><div><label>${t.customerPhone}</label><input id="cPhone" inputmode="tel" value="${esc(cartCustomer.phone)}" oninput="BBApp.setCustomer('phone',this.value)"></div></div>
  <div class="row"><div><label>${t.discount}</label><div class="row"><select id="dType" onchange="BBApp.setDiscount()"><option value="amt" ${discount.type==='amt'?'selected':''}>₹</option><option value="pct" ${discount.type==='pct'?'selected':''}>%</option></select><input id="dVal" type="number" value="${discount.value||''}" oninput="BBApp.setDiscount()"></div></div>
  <div><label>${t.gst}</label><select id="gstToggle" onchange="BBApp.setGst(this.value)"><option value="on" ${s.settings.gstOn?'selected':''}>ON</option><option value="off" ${!s.settings.gstOn?'selected':''}>OFF</option></select></div></div>
  <div id="coinBox"></div><label>Payment</label><div class="row" id="payChips">${['cash','upi','card','split','due'].map(m=>`<button class="chip fixed ${payMode===m?'on':''}" onclick="BBApp.setPayMode('${m}')">${m==='split'?t.splitPayment:t[m]||m}</button>`).join('')}</div>
  <div id="splitBox"></div><div id="billTotals"></div>
  <div class="row"><button class="btn gold" id="saveBillBtn" onclick="BBApp.saveBill()">${t.saveBill}</button><button class="btn light" onclick="BBApp.holdBill()">${t.holdBill}</button></div>
  ${s.holds.length?`<h4>${t.heldBills}</h4>${s.holds.map(h=>`<div class="list-item"><span>${esc(h.customer.name||'-')} · ${h.cart.length} items · ${new Date(h.at).toLocaleTimeString()}</span><span><button class="btn light small" onclick="BBApp.resumeHold('${h.id}')">Resume</button> <button class="btn danger small" onclick="BBApp.deleteHold('${h.id}')">${t.delete}</button></span></div>`).join('')}`:''}
  </div>`;
  posResults(''); renderCart();
}
function posResults(q){
  q=BBCore.norm(q||'');
  const list=S().products.filter(p=>!q||BBCore.norm(p.name+' '+p.barcode+' '+(p.category||'')+' '+(p.imei||'')).includes(q)).slice(0,30);
  document.getElementById('posList').innerHTML=list.length?list.map(p=>`<div class="list-item"><span><strong>${esc(p.name)}</strong> <span class="small muted">${esc(p.size||'')} ${esc(p.colour||'')}</span><br><span class="small muted">${fmt(p.sellPrice)} · ${T().stock}: ${p.stock}</span></span><button class="btn gold small fixed" ${p.stock<=0?'disabled':''} onclick="BBApp.addToCart('${p.id}')">${T().add} +</button></div>`).join(''):`<div class="empty">${T().noProducts}</div>`;
}
function posEnter(v){ const p=productByBarcode(v); if(p){ addToCart(p.id); document.getElementById('posSearch').value=''; posResults(''); } }
function addToCart(id){
  const p=S().products.find(x=>x.id===id); if(!p)return;
  const ex=cart.find(c=>c.productId===id);
  if(ex){ if(ex.qty>=p.stock){ toast('Not enough stock'); return; } ex.qty++; }
  else cart.push({productId:id,name:p.name,size:p.size||'',colour:p.colour||'',barcode:p.barcode,imei:p.imei||'',sellPrice:p.sellPrice,buyPrice:p.buyPrice||0,gstPct:p.gstPct||0,warrantyMonths:p.warrantyMonths||0,coinBonus:p.coinBonus||0,qty:1});
  renderCart();
}
function setQty(i,q){ const p=S().products.find(x=>x.id===cart[i].productId); q=Math.max(1,Math.min(q, p?p.stock:q)); cart[i].qty=q; renderCart(); }
function removeCart(i){ cart.splice(i,1); renderCart(); }
function setCustomer(k,v){ cartCustomer[k]=v; }
function setDiscount(){ discount={type:document.getElementById('dType').value,value:BBCore.num(document.getElementById('dVal').value)}; renderCart(); }
function setGst(v){ S().settings.gstOn=(v==='on'); BBStore.save(); renderCart(); }
function setPayMode(m){ payMode=m; renderCart(); }
function setSplit(k,v){ splitPay[k]=BBCore.num(v); renderTotals(); }
function renderCart(){
  const t=T(); const box=document.getElementById('cartBox'); if(!box)return;
  box.innerHTML=cart.length?cart.map((c,i)=>`<div class="cart-line"><span><strong>${esc(c.name)}</strong> ${esc(c.size)} ${esc(c.colour)}<br><span class="small muted">${fmt(c.sellPrice)} ${c.imei?'· IMEI '+esc(c.imei):''}</span></span>
  <span class="qtybox"><button onclick="BBApp.setQty(${i},${c.qty-1})">−</button><input type="number" value="${c.qty}" onchange="BBApp.setQty(${i},this.value)"><button onclick="BBApp.setQty(${i},${c.qty+1})">+</button><strong>${fmt(c.sellPrice*c.qty)}</strong><button onclick="BBApp.removeCart(${i})">✕</button></span></div>`).join(''):'<p class="muted">Cart is empty — search or scan a product.</p>';
  document.querySelectorAll('#payChips .chip').forEach((el,i)=>el.classList.toggle('on',['cash','upi','card','split','due'][i]===payMode));
  const sb=document.getElementById('splitBox');
  if(payMode==='split'){ sb.innerHTML=`<div class="row">${['cash','upi','card','due'].map(k=>`<div><label>${t[k]}</label><input type="number" value="${splitPay[k]||''}" oninput="BBApp.setSplit('${k}',this.value)"></div>`).join('')}</div>`; } else sb.innerHTML='';
  renderTotals();
}
function billCalc(){ let base=BBCore.computeBill(cart,{gstOn:S().settings.gstOn,discountType:discount.type,discountValue:discount.value});
  const extD=BBCore.extensionDiscount(base.subtotal, customExts());
  if(extD.amount>0){ base=BBCore.computeBill(cart,{gstOn:S().settings.gstOn,discountType:'amt',discountValue:Math.min(base.subtotal, base.discount+extD.amount)}); base.extDiscount=extD.amount; base.extDiscountName=extD.extension?extD.extension.name:''; }
  const coinCfg=S().settings.coins||{}; const cust=findCustomer(cartCustomer.phone,cartCustomer.name);
  const useCoins=Math.min(coinRedeem||0, cust?(cust.coins||0):0);
  const rv=BBCore.coinRedeemValue(useCoins,coinCfg,base.grandTotal);
  const c=BBCore.computeBill(cart,{gstOn:S().settings.gstOn,discountType:discount.type,discountValue:discount.value,coinRedeemValue:rv});
  c.coinsRedeemed = rv>0? Math.ceil(rv/(coinCfg.valuePerCoin||1)) : 0; c.coinRedeemValue=rv; return c; }
function setCoinRedeem(v){ coinRedeem=Math.max(0,Math.floor(BBCore.num(v))); renderCart(); }
function renderTotals(){
  const t=T(), c=billCalc(); const el=document.getElementById('billTotals'); if(!el)return;
  const cust=findCustomer(cartCustomer.phone,cartCustomer.name);
  const coinCfg=S().settings.coins||{enabled:true,perHundred:5,valuePerCoin:0.5,maxRedeemPct:50,minRedeem:20};
  const cb=document.getElementById('coinBox');
  if(cb){ const bal=cust?(cust.coins||0):0; const earn=BBCore.coinsEarned(cart,c.grandTotal,coinCfg);
    cb.innerHTML = coinCfg.enabled? `<div class="card" style="background:#fdf6e0"><strong>🪙 Coins</strong> · Balance: <strong>${bal}</strong> (=${fmt(bal*(coinCfg.valuePerCoin||0))}) · This bill earns: <strong>+${earn}</strong>
    ${bal>=(coinCfg.minRedeem||0)?`<div class="row"><div><label>Redeem coins</label><input type="number" id="coinRedeemInp" value="${coinRedeem||''}" max="${bal}" oninput="BBApp.setCoinRedeem(this.value)"></div><div class="fixed" style="align-self:end"><button class="btn gold small" onclick="BBApp.setCoinRedeem(${bal})">Use all</button></div></div>`:`<p class="small muted">Redeem from ${coinCfg.minRedeem||0} coins · Earn ${coinCfg.perHundred} coins per ₹100</p>`}</div>` : ''; }
  const giftNote = cust && cust.stamps>=5 ? `<p class="badge ok">🎁 ${t.giftReady} (${cust.stamps} ${t.loyaltyStamps})</p>`:'';
  el.innerHTML=`${giftNote}<table><tr><td>${t.total}</td><td class="right">${fmt(c.subtotal)}</td></tr><tr><td>${t.discount}</td><td class="right">− ${fmt(c.discount)}</td></tr><tr><td>${t.gst}</td><td class="right">+ ${fmt(c.gstTotal)}</td></tr>${c.coinDiscount?`<tr><td>🪙 Coins redeemed (${c.coinsRedeemed})</td><td class="right">− ${fmt(c.coinDiscount)}</td></tr>`:''}${c.extDiscount?`<tr><td>🧩 ${esc(c.extDiscountName||'Extension discount')}</td><td class="right">− ${fmt(c.extDiscount)}</td></tr>`:''}<tr><td><strong>${t.grandTotal}</strong></td><td class="right"><strong>${fmt(c.grandTotal)}</strong></td></tr></table>${payMode==='upi'||payMode==='split'?'<div id="upiQr" class="center"></div>':''}`;
  if((payMode==='upi'||payMode==='split') && S().settings.upiId && window.QRCode){ const q=document.getElementById('upiQr'); q.innerHTML=''; new QRCode(q,{text:`upi://pay?pa=${encodeURIComponent(S().settings.upiId)}&pn=${encodeURIComponent(S().settings.shopName)}&am=${c.grandTotal.toFixed(2)}&cu=INR`,width:150,height:150}); }
}
function paymentsFor(total){
  if(payMode==='cash') return {cash:total,upi:0,card:0,due:0};
  if(payMode==='upi') return {cash:0,upi:total,card:0,due:0};
  if(payMode==='card') return {cash:0,upi:0,card:total,due:0};
  if(payMode==='due') return {cash:0,upi:0,card:0,due:total};
  const p={cash:splitPay.cash||0,upi:splitPay.upi||0,card:splitPay.card||0,due:splitPay.due||0};
  const sum=p.cash+p.upi+p.card+p.due; if(sum<total) p.due+= (total-sum);
  return p;
}
function saveBill(){
  const t=T();
  if(!cart.length){ toast('Cart is empty'); return; }
  const btn=document.getElementById('saveBillBtn'); btn.disabled=true; btn.textContent='Saving…';
  setTimeout(()=>{ /* never stuck: save is local & instant, UI always recovers */
    try{
      const c=billCalc(); const payments=paymentsFor(c.grandTotal);
      const cust=ensureCustomer(cartCustomer.name.trim(),cartCustomer.phone.trim());
      const billNo=++S().counters.bill;
      const bill={id:BBCore.uid('b'),billNo,date:new Date().toISOString(),customerName:cartCustomer.name.trim(),customerPhone:cartCustomer.phone.trim(),customerId:cust?cust.id:'',lines:c.lines,subtotal:c.subtotal,discount:c.discount,gstTotal:c.gstTotal,grandTotal:c.grandTotal,profit:c.profit,payments,soldBy:BBStore.session?BBStore.session.name:'',giftGiven:false,coinsEarned:0,coinsRedeemed:c.coinsRedeemed||0,coinRedeemValue:c.coinRedeemValue||0};
      cart.forEach(ci=>{ const p=S().products.find(x=>x.id===ci.productId); if(p) p.stock=Math.max(0,p.stock-ci.qty); });
      if(cust){
        const coinCfg=S().settings.coins||{};
        if(bill.coinsRedeemed>0){ cust.coins=Math.max(0,(cust.coins||0)-bill.coinsRedeemed); cust.history.unshift({at:bill.date,text:`🪙 Redeemed ${bill.coinsRedeemed} coins (−${fmt(bill.coinRedeemValue)}) on bill #${billNo}`}); }
        bill.coinsEarned=BBCore.coinsEarned(bill.lines,bill.grandTotal,coinCfg);
        if(bill.coinsEarned>0){ cust.coins=(cust.coins||0)+bill.coinsEarned; cust.history.unshift({at:bill.date,text:`🪙 Earned ${bill.coinsEarned} coins on bill #${billNo}`}); }
        if(payments.due>0){ cust.due=(cust.due||0)+payments.due; cust.history.unshift({at:bill.date,text:`Bill #${billNo} due +${fmt(payments.due)}`}); }
        cust.stamps=(cust.stamps||0)+1;
        if(cust.stamps>=6){ bill.giftGiven=true; cust.gifts=(cust.gifts||0)+1; cust.stamps=0; cust.history.unshift({at:bill.date,text:`🎁 Gift given on bill #${billNo} (6th purchase)`}); }
      }
      S().bills.push(bill); log('Bill saved','#'+billNo+' '+fmt(bill.grandTotal)); if(window.DokanlyExtensions){ DokanlyExtensions.emit('billSaved',bill); BBCore.lowStock(S().products).forEach(p=>DokanlyExtensions.emit('lowStock',{name:p.name,stock:p.stock,barcode:p.barcode})); }
      cart=[]; coinRedeem=0; cartCustomer={name:'',phone:''}; discount={type:'amt',value:0}; splitPay={cash:0,upi:0,card:0,due:0};
      BBStore.save();
      modal(`<div class="success-ic">✅</div><h3 class="center">${t.billSaved}</h3><p class="center">${t.billNo}: <strong>#${bill.billNo}</strong> · ${fmt(bill.grandTotal)}${bill.giftGiven?'<br>🎁 Gift given!':''}${bill.coinsEarned?'<br>🪙 +'+bill.coinsEarned+' coins earned':''}${bill.coinsRedeemed?'<br>🪙 '+bill.coinsRedeemed+' coins redeemed':''}</p>
      <div class="row"><button class="btn light" onclick="BBApp.closeModal()">${t.close}</button><button class="btn gold" onclick="BBApp.printBill('${bill.id}')">${t.print}</button><button class="btn ok" onclick="BBApp.shareBill('${bill.id}')">WhatsApp ${t.share}</button></div>`);
      render();
    }catch(e){ toast('Save failed: '+e.message); }
    finally{ const b=document.getElementById('saveBillBtn'); if(b){b.disabled=false; b.textContent=T().saveBill;} }
  },30);
}
function holdBill(){ if(!cart.length){toast('Cart is empty');return;} S().holds.unshift({id:BBCore.uid('h'),at:new Date().toISOString(),cart:JSON.parse(JSON.stringify(cart)),customer:Object.assign({},cartCustomer)}); cart=[]; cartCustomer={name:'',phone:''}; log('Hold bill',''); save('Bill held ✓'); }
function resumeHold(id){ const h=S().holds.find(x=>x.id===id); if(!h)return; cart=h.cart; cartCustomer=h.customer; S().holds=S().holds.filter(x=>x.id!==id); BBStore.save(); render(); }
function deleteHold(id){ S().holds=S().holds.filter(x=>x.id!==id); save(); }
function scanBarcode(){
  modal(`<h3>${T().scanBarcode}</h3><div id="scanBox" style="min-height:220px"></div><label>${T().typeBarcode}</label><div class="row"><input id="manualBc"><button class="btn gold fixed" onclick="BBApp.manualBarcode()">${T().add}</button></div>`);
  if(window.Html5Qrcode){ try{ window._scanner=new Html5Qrcode('scanBox'); window._scanner.start({facingMode:'environment'},{fps:10,qrbox:220},code=>{ const p=productByBarcode(code); closeModal(); if(p) addToCart(p.id); else toast('Product not found: '+code); },()=>{}).catch(()=>{}); }catch(e){} }
}
function manualBarcode(){ const code=document.getElementById('manualBc').value.trim(); const p=productByBarcode(code); closeModal(); if(p) addToCart(p.id); else toast('Product not found: '+code); }
function voiceSearch(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){ toast('Voice search is not supported in this browser'); return; }
  const r=new SR(); r.lang=(S().settings.lang==='bn'?'bn-IN':'en-IN'); r.onresult=e=>{ const txt=e.results[0][0].transcript; document.getElementById('posSearch').value=txt; posResults(txt); }; r.onerror=()=>toast('Voice search failed'); r.start(); toast('🎤 Listening…');
}
function billHTML(b,forPrint){
  const t=T(), s=S().settings;
  const pay=Object.entries(b.payments||{}).filter(([,v])=>v>0).map(([k,v])=>`${t[k]||k}: ${fmt(v)}`).join(' · ');
  return `<div class="center">${s.logo?`<img src="${s.logo}" style="max-height:60px"><br>`:''}<strong style="font-size:1.2em">${esc(s.shopName)}</strong><br>${esc(s.address||'')}<br>${t.phone}: ${esc(s.phone)}${s.gstin?'<br>GSTIN: '+esc(s.gstin):''}</div>
  <p>${t.billNo}: <strong>#${b.billNo}</strong> · ${t.date}: ${new Date(b.date).toLocaleString('en-IN')}<br>${b.customerName?esc(b.customerName)+' · ':''}${esc(b.customerPhone||'')}</p>
  <table><tr><th>${t.name}</th><th>${t.qty}</th><th>${t.price}</th><th class="right">${t.total}</th></tr>
  ${b.lines.map(l=>`<tr><td>${esc(l.name)} ${esc(l.size||'')} ${esc(l.colour||'')}${l.imei?'<br><span class="small">IMEI: '+esc(l.imei)+'</span>':''}${l.warrantyMonths?'<br><span class="small">'+t.warrantyTill+': '+BBCore.addMonths(b.date,l.warrantyMonths)+'</span>':''}</td><td>${l.qty}</td><td>${fmt(l.sellPrice)}</td><td class="right">${fmt(l.lineTotal)}</td></tr>`).join('')}</table>
  <table><tr><td>${t.total}</td><td class="right">${fmt(b.subtotal)}</td></tr><tr><td>${t.discount}</td><td class="right">− ${fmt(b.discount)}</td></tr><tr><td>${t.gst}</td><td class="right">+ ${fmt(b.gstTotal)}</td></tr><tr><td><strong>${t.grandTotal}</strong></td><td class="right"><strong>${fmt(b.grandTotal)}</strong></td></tr></table>
  <p>${pay}${b.giftGiven?'<br>🎁 Gift given':''}${b.coinsEarned?'<br>🪙 Coins earned: +'+b.coinsEarned:''}${b.coinsRedeemed?'<br>🪙 Coins redeemed: '+b.coinsRedeemed+' (−'+fmt(b.coinRedeemValue||0)+')':''}</p><div id="billQr" class="center"></div><p class="center">${esc(s.footer||t.thankYou)}</p>`;
}
function printBill(id){
  const b=S().bills.find(x=>x.id===id); if(!b)return;
  const pa=document.getElementById('printArea');
  pa.innerHTML=`<div class="bill${S().settings.printSize||'80'}">${billHTML(b,true)}</div>`;
  if(S().settings.upiId&&window.QRCode){ const q=pa.querySelector('#billQr'); if(q) new QRCode(q,{text:`upi://pay?pa=${encodeURIComponent(S().settings.upiId)}&pn=${encodeURIComponent(S().settings.shopName)}&am=${b.grandTotal.toFixed(2)}&cu=INR`,width:110,height:110}); }
  setTimeout(()=>window.print(),200);
}
function shareBill(id){
  const b=S().bills.find(x=>x.id===id); if(!b)return;
  const text=`${S().settings.shopName}\nBill #${b.billNo} · ${new Date(b.date).toLocaleDateString('en-IN')}\n`+b.lines.map(l=>`${l.name} x${l.qty} = ${fmt(l.lineTotal)}`).join('\n')+`\nTotal: ${fmt(b.grandTotal)}\n${S().settings.footer||''}`;
  const phone=(b.customerPhone||'').replace(/\D/g,'');
  window.open(`https://wa.me/${phone.length===10?'91'+phone:phone}?text=${encodeURIComponent(text)}`,'_blank');
  toast('For PDF: Print → Save as PDF, then attach in WhatsApp');
}

/* ---------- BILLS / RETURNS ---------- */
function bills(){
  const t=T();
  main.innerHTML=`<h2 class="page">${t.bills}</h2><div class="card"><label>${t.searchSale}</label><input class="big-search" oninput="BBApp.renderBillList(this.value)"><div id="billList"></div></div>`;
  renderBillList('');
}
function renderBillList(q){
  const t=T(); q=BBCore.norm(q||'');
  const list=S().bills.filter(b=>!b.deleted).filter(b=>!q||BBCore.norm('#'+b.billNo+' '+b.billNo+' '+(b.customerPhone||'')+' '+(b.customerName||'')+' '+b.lines.map(l=>l.imei||'').join(' ')).includes(q)).slice().reverse();
  document.getElementById('billList').innerHTML=list.length?list.map(b=>`<div class="list-item"><span><strong>#${b.billNo}</strong> · ${esc(b.customerName||'-')} ${esc(b.customerPhone||'')}<br><span class="small muted">${new Date(b.date).toLocaleString('en-IN')}${b.returned?' · Returned':''}</span></span><span><strong>${fmt(b.grandTotal)}</strong><br><button class="btn light small" onclick="BBApp.viewBill('${b.id}')">${t.bills}</button> <button class="btn light small" onclick="BBApp.printBill('${b.id}')">${t.print}</button> <button class="btn ok small" onclick="BBApp.shareBill('${b.id}')">WhatsApp</button></span></div>`).join(''):'<p class="muted">—</p>';
}
function viewBill(id){
  const b=S().bills.find(x=>x.id===id), t=T();
  modal(`<h3>${t.billNo} #${b.billNo}</h3>${billHTML(b)}
  <div class="row"><button class="btn light" onclick="BBApp.closeModal()">${t.close}</button><button class="btn gold" onclick="BBApp.printBill('${b.id}')">${t.print}</button><button class="btn ok" onclick="BBApp.shareBill('${b.id}')">WhatsApp</button></div>
  <div class="row" style="margin-top:10px"><button class="btn light" onclick="BBApp.returnForm('${b.id}')">${t.returnBill} / ${t.exchange}</button>${ownerOnly()?`<button class="btn danger" onclick="BBApp.deleteBill('${b.id}')">${t.delete}</button>`:''}</div>`);
  if(S().settings.upiId&&window.QRCode){ const q=document.querySelector('.modal #billQr'); if(q) new QRCode(q,{text:`upi://pay?pa=${encodeURIComponent(S().settings.upiId)}&pn=${encodeURIComponent(S().settings.shopName)}&am=${b.grandTotal.toFixed(2)}&cu=INR`,width:120,height:120}); }
}
function deleteBill(id){ if(!ownerOnly()){toast('Staff cannot delete bills');return;} if(!confirm('Delete this bill? Stock will be restored.'))return; const b=S().bills.find(x=>x.id===id); b.lines.forEach(l=>{const p=S().products.find(x=>x.id===l.productId); if(p)p.stock+=l.qty;}); b.deleted=true; log('Delete bill','#'+b.billNo); closeModal(); save('Bill deleted, stock restored'); }
function returnForm(id){
  const b=S().bills.find(x=>x.id===id), t=T();
  modal(`<h3>${t.returnBill} / ${t.exchange} — #${b.billNo}</h3>${b.lines.map((l,i)=>`<div class="list-item"><span>${esc(l.name)} × ${l.qty}</span><input type="number" id="ret_${i}" value="0" min="0" max="${l.qty}" style="width:80px"></div>`).join('')}
  <label>${t.reason}</label><input id="retReason">
  <div class="row"><button class="btn gold" onclick="BBApp.doReturn('${id}',false)">${t.returnBill}</button><button class="btn light" onclick="BBApp.doReturn('${id}',true)">${t.exchange}</button></div>`);
}
function doReturn(id,exchange){
  const b=S().bills.find(x=>x.id===id); let refund=0;
  b.lines.forEach((l,i)=>{ const q=Math.min(l.qty,BBCore.num(document.getElementById('ret_'+i).value)); if(q>0){ refund+=l.sellPrice*q; const p=S().products.find(x=>x.id===l.productId); if(p)p.stock+=q; l.returnedQty=(l.returnedQty||0)+q; } });
  if(!refund){ toast('Enter return quantity'); return; }
  b.returned=true; b.refund=(b.refund||0)+refund;
  const cust=b.customerId?S().customers.find(c=>c.id===b.customerId):null;
  if(cust && b.payments.due>0){ const cut=Math.min(cust.due,refund); cust.due-=cut; cust.history.unshift({at:new Date().toISOString(),text:`Return on bill #${b.billNo}: due −${fmt(cut)}`}); }
  log(exchange?'Exchange':'Return',`Bill #${b.billNo} refund ${fmt(refund)}`);
  closeModal(); save(`Return done ✓ Refund ${fmt(refund)}${exchange?' — now make the new bill for the exchanged item':''}`);
  if(exchange) go('billing');
}

/* ---------- BAKI KHATA ---------- */
function baki(){
  const t=T(), s=S();
  const totalDue=s.customers.reduce((a,c)=>a+(c.due||0),0);
  main.innerHTML=`<h2 class="page">${t.baki}</h2>
  <div class="card"><div class="glance-grid"><div><span>${t.toCollect}</span><strong>${fmt(totalDue)}</strong></div><div><span>${t.customers}</span><strong>${s.customers.length}</strong></div></div>
  <div class="row" style="margin-top:12px"><button class="btn gold" onclick="BBApp.customerForm()">${t.addCustomer}</button><button class="btn ok" onclick="BBApp.importContacts()">📇 ${t.importContacts}</button></div>
  <input type="file" id="contactsFile" accept=".vcf,.csv,.txt" style="display:none" onchange="BBApp.contactsFile(this)">
  <p class="small muted">Phone contacts theke customer anle Baki Khata te jog hobe. Contact file (.vcf/.csv) o upload kora jabe.</p>
  <label>${t.search}</label><input class="big-search" oninput="BBApp.renderCustomers(this.value)"><div id="custList"></div></div>`;
  renderCustomers('');
}
let pendingContacts=[];
async function importContacts(){
  if(navigator.contacts && navigator.contacts.select){
    try{
      const picked=await navigator.contacts.select(['name','tel'],{multiple:true});
      if(picked&&picked.length){ previewContacts(picked.map(c=>({name:(c.name||[])[0]||'',phone:BBCore.cleanPhone((c.tel||[])[0]||'')}))); return; }
    }catch(e){ /* fall through to file picker */ }
  }
  const f=document.getElementById('contactsFile'); if(f) f.click();
}
function contactsFile(input){
  const file=input.files&&input.files[0]; if(!file) return;
  const reader=new FileReader();
  reader.onload=()=>{ previewContacts(BBCore.parseContacts(String(reader.result||''))); };
  reader.readAsText(file);
}
function previewContacts(list){
  pendingContacts=(list||[]).filter(c=>c.name||c.phone);
  if(!pendingContacts.length){ toast('No contacts found in file'); return; }
  const existing=new Set(S().customers.map(c=>BBCore.cleanPhone(c.phone)||BBCore.norm(c.name)));
  const fresh=pendingContacts.filter(c=>!existing.has(c.phone||BBCore.norm(c.name)));
  modal(`<h3>📇 ${T().importContacts}</h3><p><strong>${pendingContacts.length}</strong> contacts found · <strong>${fresh.length}</strong> new will be added to Baki Khata. Duplicates will be skipped.</p>
  ${pendingContacts.slice(0,12).map(c=>`<div class="list-item"><span>${esc(c.name)}</span><span class="small muted">${esc(c.phone)}</span></div>`).join('')}
  ${pendingContacts.length>12?`<p class="small muted">…and ${pendingContacts.length-12} more</p>`:''}
  <p><button class="btn gold block" onclick="BBApp.confirmImportContacts()">Add ${fresh.length} customers</button></p>`);
}
function confirmImportContacts(){
  const existing=new Set(S().customers.map(c=>BBCore.cleanPhone(c.phone)||BBCore.norm(c.name)));
  let added=0;
  pendingContacts.forEach(c=>{ const key=c.phone||BBCore.norm(c.name); if(existing.has(key)) return; existing.add(key); ensureCustomer(c.name,c.phone); added++; });
  pendingContacts=[]; log('Import contacts',added+' customers'); closeModal(); save(added+' customers added ✓');
}
function renderCustomers(q){
  const t=T(); q=BBCore.norm(q||'');
  const list=S().customers.filter(c=>!q||BBCore.norm(c.name+' '+c.phone).includes(q));
  document.getElementById('custList').innerHTML=list.length?list.map(c=>`<div class="list-item"><span><strong>${esc(c.name)}</strong> ${esc(c.phone)}<br><span class="small muted">${t.loyaltyStamps}: ${c.stamps||0}/5 ${c.stamps>=5?'🎁':''} · 🪙 ${c.coins||0} coins</span></span><span class="right"><span class="badge ${c.due>0?'bad':'ok'}">${fmt(c.due||0)}</span><br><button class="btn ok small" onclick="BBApp.receiveForm('${c.id}')">${t.receivePayment}</button> <button class="btn light small" onclick="BBApp.remindDue('${c.id}')">WhatsApp</button> <button class="btn light small" onclick="BBApp.customerHistory('${c.id}')">${t.history}</button></span></div>`).join(''):'<p class="muted">—</p>';
}
function customerForm(){
  const t=T();
  modal(`<h3>${t.addCustomer}</h3><label>${t.name}</label><input id="cuName"><label>${t.customerPhone}</label><input id="cuPhone" inputmode="tel"><label>${t.balance} (₹)</label><input id="cuDue" type="number" value="0"><p><button class="btn gold block" onclick="BBApp.saveCustomer()">${t.save}</button></p>`);
}
function saveCustomer(){ const name=document.getElementById('cuName').value.trim(); if(!name){toast('Name required');return;} const c=ensureCustomer(name,document.getElementById('cuPhone').value.trim()); c.due=BBCore.num(document.getElementById('cuDue').value); log('Add customer',name); closeModal(); save('Saved ✓'); }
function receiveForm(id){ const c=S().customers.find(x=>x.id===id), t=T(); modal(`<h3>${t.receivePayment} — ${esc(c.name)}</h3><p>${t.balance}: <strong>${fmt(c.due||0)}</strong></p><label>${t.amount}</label><input id="recAmt" type="number"><p><button class="btn gold block" onclick="BBApp.doReceive('${id}')">${t.save}</button></p>`); }
function doReceive(id){ const c=S().customers.find(x=>x.id===id); const amt=BBCore.num(document.getElementById('recAmt').value); c.due=Math.max(0,(c.due||0)-amt); c.history.unshift({at:new Date().toISOString(),text:`Payment received ${fmt(amt)}`}); log('Baki payment',c.name+' '+fmt(amt)); closeModal(); save('Saved ✓'); }
function remindDue(id){ const c=S().customers.find(x=>x.id===id); const msg=T().dueReminder(c.name,Number(c.due||0).toLocaleString('en-IN'),S().settings.shopName); const phone=(c.phone||'').replace(/\D/g,''); window.open(`https://wa.me/${phone.length===10?'91'+phone:phone}?text=${encodeURIComponent(msg)}`,'_blank'); }
function customerHistory(id){ const c=S().customers.find(x=>x.id===id), t=T(); modal(`<h3>${esc(c.name)} — ${t.history}</h3><p>${t.balance}: <strong>${fmt(c.due||0)}</strong> · ${t.loyaltyStamps}: ${[1,2,3,4,5].map(i=>`<span class="stamp ${c.stamps>=i?'on':''}">${c.stamps>=i?'★':i}</span>`).join('')} ${c.stamps>=5?'🎁 '+t.giftReady:''}</p>${(c.history||[]).map(h=>`<div class="list-item"><span>${esc(h.text)}</span><span class="small muted">${new Date(h.at).toLocaleDateString('en-IN')}</span></div>`).join('')||'<p class="muted">—</p>'}<p><button class="btn light block" onclick="BBApp.closeModal()">${t.close}</button></p>`); }

/* ---------- PURCHASES / SUPPLIERS / EXPENSES ---------- */
function purchases(){
  const t=T(), s=S();
  main.innerHTML=`<h2 class="page">${t.purchases}</h2><div class="card"><button class="btn gold" onclick="BBApp.purchaseForm()">${t.addPurchase}</button>
  ${s.purchases.slice().reverse().map(p=>`<div class="list-item"><span><strong>${esc(p.supplier)}</strong> · ${esc(p.productName)} × ${p.qty}<br><span class="small muted">${p.date} · ${fmt(p.amount)} · Due ${fmt(p.due||0)}</span></span><span>${p.due>0?`<button class="btn ok small" onclick="BBApp.paySupplier('${p.id}')">${t.paid}</button>`:''}</span></div>`).join('')||'<p class="muted">—</p>'}</div>`;
}
function purchaseForm(){
  const t=T();
  modal(`<h3>${t.addPurchase}</h3><label>${t.suppliers}</label><input id="puSup" list="supList"><datalist id="supList">${S().suppliers.map(s=>`<option value="${esc(s.name)}">`).join('')}</datalist>
  <label>${t.name}</label><input id="puName" list="prodList"><datalist id="prodList">${S().products.map(p=>`<option value="${esc(p.name)}">`).join('')}</datalist>
  <div class="row"><div><label>${t.qty}</label><input id="puQty" type="number" value="1"></div><div><label>${t.buyPrice}</label><input id="puPrice" type="number"></div><div><label>${t.paid} (₹)</label><input id="puPaid" type="number" value="0"></div></div>
  <p><button class="btn gold block" onclick="BBApp.savePurchase()">${t.save}</button></p>`);
}
function savePurchase(){
  const v=id=>document.getElementById(id).value.trim(), n=id=>BBCore.num(document.getElementById(id).value);
  const amount=n('puQty')*n('puPrice');
  const pur={id:BBCore.uid('pur'),date:todayStr(),supplier:v('puSup'),productName:v('puName'),qty:n('puQty'),buyPrice:n('puPrice'),amount,paid:n('puPaid'),due:Math.max(0,amount-n('puPaid'))};
  S().purchases.push(pur);
  if(pur.supplier&&!S().suppliers.find(s=>s.name===pur.supplier)) S().suppliers.push({id:BBCore.uid('sup'),name:pur.supplier});
  const p=S().products.find(x=>BBCore.norm(x.name)===BBCore.norm(pur.productName));
  if(p){ p.stock+=pur.qty; p.buyPrice=pur.buyPrice; }
  log('Purchase',pur.supplier+' '+fmt(amount)); closeModal(); save(p?'Saved ✓ Stock updated':'Saved ✓ (product not in list — add it in Products)');
}
function paySupplier(id){ const p=S().purchases.find(x=>x.id===id); const amt=prompt('Pay amount (due '+fmt(p.due)+')',p.due); if(amt===null)return; p.due=Math.max(0,p.due-BBCore.num(amt)); p.paid+=BBCore.num(amt); log('Supplier payment',p.supplier+' '+fmt(BBCore.num(amt))); save('Saved ✓'); }
function expenses(){
  const t=T(), s=S(); const today=todayStr();
  main.innerHTML=`<h2 class="page">${t.expenses}</h2><div class="card"><button class="btn gold" onclick="BBApp.expenseForm()">${t.addExpense}</button>
  <p>${t.today}: <strong>${fmt(s.expenses.filter(e=>e.date===today).reduce((a,e)=>a+e.amount,0))}</strong></p>
  ${s.expenses.slice().reverse().slice(0,40).map(e=>`<div class="list-item"><span>${esc(e.category)} ${esc(e.note||'')}<br><span class="small muted">${e.date}</span></span><strong>${fmt(e.amount)}</strong></div>`).join('')||'<p class="muted">—</p>'}</div>`;
}
function expenseForm(){ const t=T(); modal(`<h3>${t.addExpense}</h3><label>${t.category}</label><select id="exCat"><option>Rent</option><option>Electricity</option><option>Salary</option><option>Transport</option><option>Other</option></select><label>${t.amount}</label><input id="exAmt" type="number"><label>${t.note}</label><input id="exNote"><p><button class="btn gold block" onclick="BBApp.saveExpense()">${t.save}</button></p>`); }
function saveExpense(){ S().expenses.push({id:BBCore.uid('e'),date:todayStr(),category:document.getElementById('exCat').value,amount:BBCore.num(document.getElementById('exAmt').value),note:document.getElementById('exNote').value.trim()}); log('Expense',fmt(BBCore.num(document.getElementById('exAmt').value))); closeModal(); save('Saved ✓'); }

/* ---------- REPORTS ---------- */
function reports(){
  const t=T();
  if(!reportRange.from){ reportRange={from:todayStr(),to:todayStr()}; }
  main.innerHTML=`<h2 class="page">${t.reports}</h2><div class="card"><div class="row">
  <button class="chip fixed" onclick="BBApp.setRange('today')">${t.today}</button><button class="chip fixed" onclick="BBApp.setRange('week')">${t.week}</button><button class="chip fixed" onclick="BBApp.setRange('month')">${t.month}</button>
  <div><label>${t.from}</label><input type="date" id="rFrom" value="${reportRange.from}"></div><div><label>${t.to}</label><input type="date" id="rTo" value="${reportRange.to}"></div>
  <button class="btn gold fixed" onclick="BBApp.applyRange()">${t.search}</button></div><div id="repBox"></div>
  <div class="row"><button class="btn light" onclick="BBApp.exportReport()">${t.exportExcel}</button><button class="btn light" onclick="BBApp.printReport()">${t.exportPdf}</button></div></div>`;
  renderReport();
}
function setRange(kind){ const now=new Date(); let from=todayStr(); if(kind==='week'){ const d=new Date(now); d.setDate(d.getDate()-6); from=d.toISOString().slice(0,10);} if(kind==='month'){ from=todayStr().slice(0,8)+'01'; } reportRange={from,to:todayStr()}; render(); }
function applyRange(){ reportRange={from:document.getElementById('rFrom').value,to:document.getElementById('rTo').value}; renderReport(); }
function renderReport(){
  const t=T(), r=BBCore.reportSummary(S().bills,reportRange.from,reportRange.to);
  const exp=S().expenses.filter(e=>e.date>=reportRange.from&&e.date<=reportRange.to).reduce((a,e)=>a+e.amount,0);
  document.getElementById('repBox').innerHTML=`<div class="grid grid2" style="margin-top:12px">
  <div class="stat"><div class="v">${fmt(r.sales)}</div><div class="l">${t.todaySales} (${r.billCount})</div></div>
  ${ownerOnly()?`<div class="stat"><div class="v">${fmt(r.profit-exp)}</div><div class="l">${t.todayProfit} (− ${t.expenses})</div></div>`:''}
  <div class="stat"><div class="v">${fmt(r.cash)}</div><div class="l">${t.cash}</div></div><div class="stat"><div class="v">${fmt(r.upi)}</div><div class="l">UPI</div></div>
  <div class="stat"><div class="v">${fmt(r.card)}</div><div class="l">${t.card}</div></div><div class="stat"><div class="v">${fmt(r.due)}</div><div class="l">${t.due}</div></div></div>
  <div class="grid grid3"><div><h4>${t.topSelling}</h4>${r.top.map(x=>`<div class="list-item"><span>${esc(x.name)}</span><strong>${x.qty}</strong></div>`).join('')||'—'}</div>
  <div><h4>${t.slowSelling}</h4>${r.slow.map(x=>`<div class="list-item"><span>${esc(x.name)}</span><strong>${x.qty}</strong></div>`).join('')||'—'}</div></div>`;
}
function exportReport(){
  const r=BBCore.reportSummary(S().bills,reportRange.from,reportRange.to);
  const rows=r.bills.map(b=>({'Bill No':b.billNo,'Date':b.date.slice(0,10),'Customer':b.customerName,'Phone':b.customerPhone,'Total':b.grandTotal,'Profit':ownerOnly()?b.profit:'','Cash':b.payments.cash,'UPI':b.payments.upi,'Card':b.payments.card,'Due':b.payments.due}));
  if(window.XLSX){ const ws=XLSX.utils.json_to_sheet(rows); const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Report'); XLSX.writeFile(wb,'dokanly-report.xlsx'); } else downloadText(JSON.stringify(rows,null,2),'dokanly-report.json');
  toast('Exported ✓');
}
function printReport(){ const pa=document.getElementById('printArea'); pa.innerHTML=`<div class="billA4"><h2>${esc(S().settings.shopName)} — ${T().reports} ${reportRange.from} → ${reportRange.to}</h2>${document.getElementById('repBox').innerHTML}</div>`; setTimeout(()=>window.print(),150); }

/* ---------- ONLINE STORE (Shopify-style website builder) ---------- */
function storeSettings(){ const s=S().settings; if(!s.store) s.store={enabled:true,title:s.shopName,tagline:'New collection is here!',whatsapp:s.phone,deliveryCharge:60,freeAbove:999,cod:true,theme:'classic',announcement:'Delivery all over India · Cash on Delivery available'}; return s.store; }

const STORE_THEMES={
 classic:{layout:'grid',name:'Classic Blue',desc:'Professional blue — best for every shop',head:'linear-gradient(135deg,#1557c7,#1d6ff2)',accent:'#f97316',bg:'#f4f8ff',card:'#ffffff',ink:'#1f2937',btn:'#1557c7',radius:'14px',font:'system-ui'},
 fashion:{layout:'hero',name:'Fashion Pink',desc:'Pink & purple — saree, dress, beauty',head:'linear-gradient(135deg,#db2777,#9333ea)',accent:'#db2777',bg:'#fdf2f8',card:'#ffffff',ink:'#3b1030',btn:'#db2777',radius:'18px',font:'Georgia,serif'},
 minimal:{layout:'list',name:'Minimal White',desc:'Clean white — premium, simple look',head:'linear-gradient(135deg,#111827,#374151)',accent:'#111827',bg:'#ffffff',card:'#ffffff',ink:'#111827',btn:'#111827',radius:'6px',font:'system-ui'},
 luxury:{layout:'luxury',name:'Dark Luxury',desc:'Black & gold — premium, rich feel',head:'linear-gradient(135deg,#111111,#2a2118)',accent:'#c9a227',bg:'#141414',card:'#1f1f1f',ink:'#f5ead2',btn:'#c9a227',radius:'12px',font:'Georgia,serif'},
 fresh:{layout:'compact',name:'Fresh Green',desc:'Green & fresh — grocery, daily needs',head:'linear-gradient(135deg,#047857,#10b981)',accent:'#f59e0b',bg:'#ecfdf5',card:'#ffffff',ink:'#123527',btn:'#059669',radius:'16px',font:'system-ui'},
 royal:{layout:'royal',name:'Royal Maroon',desc:'Maroon & gold — traditional, festive',head:'linear-gradient(135deg,#6b1220,#8a1f31)',accent:'#c9a227',bg:'#fdf8f2',card:'#ffffff',ink:'#2b1a1a',btn:'#6b1220',radius:'14px',font:'Georgia,serif'}
};
function pickTheme(k){ const st=storeSettings(); st.theme=k; log('Store theme',k); save('Theme: '+STORE_THEMES[k].name+' ✓'); }

function onlineStore(){
  const t=T(), st=storeSettings(), s=S();
  main.innerHTML=`<h2 class="page">🌐 Online Store — Website</h2>
  <div class="card"><p>Your products automatically become a professional online shop website, like Shopify. Customers browse, add to cart, and order on WhatsApp / UPI. Orders come to your WhatsApp; confirm them here as bills and stock updates.</p>
  <label>Store title</label><input id="stTitle" value="${esc(st.title)}">
  <label>Tagline</label><input id="stTag" value="${esc(st.tagline)}">
  <label>Announcement bar</label><input id="stAnn" value="${esc(st.announcement)}">
  <div class="row"><div><label>WhatsApp order number</label><input id="stWa" value="${esc(st.whatsapp)}"></div><div><label>Delivery charge ₹</label><input id="stDel" type="number" value="${st.deliveryCharge}"></div><div><label>Free delivery above ₹</label><input id="stFree" type="number" value="${st.freeAbove}"></div></div>
  <label>Cash on Delivery</label><select id="stCod"><option value="on" ${st.cod?'selected':''}>ON</option><option value="off" ${!st.cod?'selected':''}>OFF</option></select>
  <p><button class="btn gold block" onclick="BBApp.saveStore()">Save Store Settings</button></p></div>
  <div class="card"><h3>🎨 Store Theme — Shopify-style professional themes</h3><p class="small muted">Pick a theme. Your website design changes instantly — tap Preview to see it.</p>
  <div class="theme-grid">${Object.entries(STORE_THEMES).map(([k,th])=>`<button class="theme-card ${(st.theme||'classic')===k?'sel':''}" onclick="BBApp.pickTheme('${k}')"><span class="theme-head" style="background:${th.head}"></span><strong>${th.name}</strong><small>${th.desc}</small>${(st.theme||'classic')===k?'<em>✓ Selected</em>':''}</button>`).join('')}</div></div>
  <div class="card"><h3>Publish your website</h3>
  <div class="row"><button class="btn gold" onclick="BBApp.previewStore()">👁 Preview Website</button><button class="btn light" onclick="BBApp.downloadStore()">⬇ Download Website File</button><button class="btn ok" onclick="BBApp.shareStoreLink()">Share on WhatsApp</button></div>
  <p class="small muted">Professional publishing (free): 1) Download the website file. 2) Go to Firebase Hosting or Netlify Drop (app.netlify.com/drop) and upload it — you get a live link like yourshop.web.app in 1 minute. 3) Share the link on WhatsApp / Facebook. With Firebase connected, the live website reads your latest products and stock automatically. Full steps are in the setup guide.</p>
  <p>${t.products}: <strong>${s.products.length}</strong> · In stock: <strong>${s.products.filter(p=>p.stock>0).length}</strong></p></div>`;
}
function saveStore(){ const st=storeSettings(); st.title=document.getElementById('stTitle').value.trim(); st.tagline=document.getElementById('stTag').value.trim(); st.announcement=document.getElementById('stAnn').value.trim(); st.whatsapp=document.getElementById('stWa').value.trim(); st.deliveryCharge=BBCore.num(document.getElementById('stDel').value); st.freeAbove=BBCore.num(document.getElementById('stFree').value); st.cod=document.getElementById('stCod').value==='on'; st.seoDescription=document.getElementById('stSeo').value.trim(); st.seoKeywords=document.getElementById('stSeoKw').value.trim(); log('Store settings',''); save('Store saved ✓'); }
function storeDataJSON(){ const st=storeSettings(), s=S(); const ph10=v=>String(v||'').replace(/\D/g,'').slice(-10);
  const customers=s.customers.map(c=>({phone:ph10(c.phone),name:c.name,coins:c.coins||0,due:c.due||0,stamps:c.stamps||0}));
  const orders=s.bills.filter(b=>!b.deleted).slice(-100).map(b=>({phone:ph10(b.customerPhone),billNo:b.billNo,date:b.date,total:b.grandTotal,items:(b.lines||[]).map(l=>l.name+' x'+l.qty),coinsEarned:b.coinsEarned||0}));
  return {shop:s.settings.shopName,phone:s.settings.phone,upiId:s.settings.upiId,store:st,coinCfg:s.settings.coins||{},customers,orders,products:s.products.filter(p=>p.stock>0).map(p=>({name:p.name,category:p.category,size:p.size,colour:p.colour,price:p.sellPrice,mrp:p.mrp,stock:p.stock,barcode:p.barcode,coins:Math.floor(p.sellPrice/100)*(((s.settings.coins||{}).perHundred)||0)+(p.coinBonus||0)}))}; }
function buildStoreHTML(){
  const data=JSON.stringify(storeDataJSON());
  const st2=storeSettings(), d2=storeDataJSON();
  const TH=STORE_THEMES[st2.theme]||STORE_THEMES.classic;
  const seoDesc=esc(st2.seoDescription||(st2.title+' — '+(st2.tagline||'Online shop')+'. Order clothes and daily needs online with home delivery and Cash on Delivery. Call/WhatsApp '+st2.whatsapp));
  const ld={ '@context':'https://schema.org','@type':'Store',name:st2.title,description:st2.seoDescription||st2.tagline,telephone:st2.whatsapp,priceRange:'₹',makesOffer:d2.products.slice(0,20).map(p=>({'@type':'Offer',itemOffered:{'@type':'Product',name:p.name},price:p.price,priceCurrency:'INR',availability:p.stock>0?'https://schema.org/InStock':'https://schema.org/OutOfStock'})) };
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(st2.title)} — Online Shop | Buy Online, Home Delivery, COD</title>
<meta name="description" content="${seoDesc}">
<meta name="keywords" content="${esc(st2.seoKeywords||'online shop, buy online, home delivery, cash on delivery, clothes shop, West Bengal')}">
<meta name="robots" content="index, follow">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(st2.title)} — Online Shop"><meta property="og:description" content="${seoDesc}">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(st2.title)} — Online Shop"><meta name="twitter:description" content="${seoDesc}">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>
body{margin:0;font-family:${TH.font},system-ui,"Noto Sans Bengali",sans-serif;background:${TH.bg};color:${TH.ink};padding-bottom:86px}
header{background:${TH.head};color:#fff;padding:20px 16px;text-align:center;position:relative}
header h1{margin:0;font-size:27px;letter-spacing:.3px}header p{margin:5px 0 0;opacity:.92}
.ann{background:${TH.accent};color:#fff;text-align:center;padding:9px;font-weight:700}
.topbar{position:sticky;top:0;background:${TH.card};z-index:20;padding:10px 14px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
.topbar input{width:100%;box-sizing:border-box;padding:12px 14px;border:1.5px solid #ddd;border-radius:12px;font-size:16px}
.chips{display:flex;gap:8px;overflow-x:auto;padding:12px 14px 4px;max-width:1100px;margin:auto}
.chip{border:1.5px solid ${TH.btn};background:transparent;color:${TH.btn};border-radius:20px;padding:7px 14px;font-weight:700;cursor:pointer;white-space:nowrap}
.chip.on{background:${TH.btn};color:#fff}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:14px;padding:14px 16px;max-width:1100px;margin:auto}
.card{background:${TH.card};border:1px solid rgba(0,0,0,.08);border-radius:${TH.radius};padding:14px;box-shadow:0 2px 10px rgba(0,0,0,.06);position:relative}
.card h3{margin:6px 0;font-size:16px}.price{color:${TH.btn};font-weight:800;font-size:18px}.mrp{text-decoration:line-through;color:#999;font-size:13px}
.off{display:inline-block;background:${TH.accent};color:#fff;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:800}
.coin{font-size:12px;color:#8a6d00;font-weight:700}
button{background:${TH.btn};color:#fff;border:0;border-radius:10px;padding:11px 14px;font-weight:700;cursor:pointer;width:100%;margin-top:8px}
button.gold{background:${TH.accent};color:#fff}button.ghost{background:transparent;color:${TH.btn};border:1.5px solid ${TH.btn}}
.heart{position:absolute;top:10px;right:10px;background:#fff;border:1px solid #eee;width:36px;height:36px;border-radius:50%;font-size:17px;padding:0;margin:0;color:#999}
.heart.on{color:#e11d48;border-color:#fda4af}
.bottomnav{position:fixed;left:0;right:0;bottom:0;background:${TH.card};border-top:2px solid ${TH.accent};display:flex;z-index:30;box-shadow:0 -3px 14px rgba(0,0,0,.1)}
.bottomnav button{flex:1;background:none;color:#666;border:0;border-radius:0;margin:0;padding:9px 2px 8px;font-size:12px}
.bottomnav button .ic{display:block;font-size:21px}.bottomnav button.on{color:${TH.btn};font-weight:800}
dialog{border:0;border-radius:16px;max-width:540px;width:92vw;max-height:88vh;overflow:auto}
dialog input,dialog textarea{width:100%;box-sizing:border-box;padding:11px;margin:6px 0;border:1.5px solid #d9c8b4;border-radius:10px;font-size:15px}
.x{float:right;background:#f6ead6;color:#333;width:36px;height:36px;border-radius:50%;margin:0;padding:0}
.rowline{display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid #eee}
.qty button{width:34px;height:34px;padding:0;margin:0 3px;border-radius:50%}
.statgrid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin:12px 0}
.stat{background:${TH.bg};border-radius:12px;padding:12px;text-align:center}.stat strong{display:block;font-size:21px;color:${TH.btn}}
.section{display:none;max-width:1100px;margin:auto;padding:6px 16px}.section.on{display:block}
.empty{text-align:center;color:#888;padding:26px 10px}
.foot{text-align:center;color:#888;font-size:13px;padding:18px}
/* Theme layouts — each theme has its own style */
body.lay-hero header{padding:44px 16px 34px}body.lay-hero header h1{font-size:34px}
body.lay-hero .grid{grid-template-columns:repeat(auto-fill,minmax(170px,1fr))}
body.lay-hero .card{border-radius:22px;text-align:center}body.lay-hero .card .pimg{font-size:54px;background:linear-gradient(150deg,#fdf2f8,#fae8ff);border-radius:16px;padding:16px 0}
body.lay-list .grid{grid-template-columns:1fr;max-width:760px}
body.lay-list .card{display:flex;gap:14px;align-items:center;text-align:left;box-shadow:none;border:1px solid #e5e7eb}
body.lay-list .card .pimg{font-size:40px;background:#f9fafb;border-radius:10px;padding:14px}
body.lay-list .card .pinfo{flex:1}body.lay-list .card button{width:auto;padding:9px 18px}
body.lay-luxury .card{border:1.5px solid #c9a227;background:linear-gradient(170deg,#222,#181410);text-align:center}
body.lay-luxury .card .pimg{font-size:50px;padding:12px 0}body.lay-luxury header h1{letter-spacing:2px;text-transform:uppercase}
body.lay-luxury .price{color:#e8c766}body.lay-luxury .bottomnav{background:#181410}body.lay-luxury .topbar{background:#1f1f1f}
body.lay-compact .grid{grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:9px}
body.lay-compact .card{padding:10px}body.lay-compact .card .pimg{font-size:30px}body.lay-compact .card h3{font-size:14px}
body.lay-compact header{padding:14px 16px}body.lay-compact .chip{border-radius:10px}
body.lay-royal header{background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.06) 0 12px,transparent 12px 24px),${'${TH.head}'}}
body.lay-royal .card{border:3px double #c9a227;text-align:center}body.lay-royal .card .pimg{font-size:46px}
body.lay-royal header h1{font-family:Georgia,serif}
.pimg{font-size:38px;text-align:center}

</style></head><body class="lay-${TH.layout}">
<div class="ann" id="ann"></div>
<header><h1 id="title"></h1><p id="tag"></p></header>
<div class="topbar"><input id="q" placeholder="🔍 Search products" oninput="render(this.value)"></div>
<div class="chips" id="chips"></div>

<div class="section on" id="sec-home"><div class="grid" id="grid"></div></div>

<div class="section" id="sec-cart"><h2>🛒 My Cart</h2><div id="cartItems"></div><div id="cartTot"></div>
<input id="nm" placeholder="Your name"><input id="ph" placeholder="Mobile number (10 digit)"><textarea id="ad" placeholder="Full address with PIN"></textarea>
<button class="gold" onclick="order()">Order on WhatsApp</button><p style="font-size:12px;color:#777" id="codNote"></p></div>

<div class="section" id="sec-orders"><h2>📦 My Orders</h2><div id="ordersList"></div></div>

<div class="section" id="sec-account"><h2>👤 My Account</h2><div id="accountBox"></div>
<h3>❤️ My Wishlist</h3><div id="wishList"></div>
<h3>🎁 Offers & Coins</h3><div id="offerBox"></div>
<h3>📞 Help & Support</h3><p>Call / WhatsApp: <a id="helpPhone" href="#"></a></p>
<button class="ghost" onclick="shareShop()">📤 Share this shop with friends</button></div>

<div class="foot" id="foot"></div>
<dialog id="dlg"><button class="x" onclick="dlg.close()">✕</button><div id="dlgBody"></div></dialog>
<nav class="bottomnav">
<button id="nav-home" class="on" onclick="show('home')"><span class="ic">🏠</span>Home</button>
<button id="nav-cart" onclick="show('cart')"><span class="ic">🛒</span>Cart <span id="cc"></span></button>
<button id="nav-orders" onclick="show('orders')"><span class="ic">📦</span>My Orders</button>
<button id="nav-account" onclick="show('account')"><span class="ic">👤</span>Account</button>
</nav>
<script>const D=${data};
let cart=JSON.parse(localStorage.getItem('store_cart')||'{}');
let wish=JSON.parse(localStorage.getItem('store_wish')||'[]');
let myOrders=JSON.parse(localStorage.getItem('store_myorders')||'[]');
let acct=JSON.parse(localStorage.getItem('store_acct')||'null');
let cat='All';
function fmt(n){return '₹'+Number(n||0).toLocaleString('en-IN')}
function ph10(v){return String(v||'').replace(/\\D/g,'').slice(-10)}
document.getElementById('title').textContent=D.store.title;
document.getElementById('tag').textContent=D.store.tagline;
document.getElementById('ann').textContent=D.store.announcement;
document.getElementById('foot').textContent=D.shop+' · '+D.phone+' · Powered by Dokanly';
const hp=document.getElementById('helpPhone'); hp.textContent=D.store.whatsapp; hp.href='https://wa.me/91'+ph10(D.store.whatsapp);
function cats(){const c=['All'];D.products.forEach(p=>{if(p.category&&!c.includes(p.category))c.push(p.category)});return c}
function renderChips(){document.getElementById('chips').innerHTML=cats().map(c=>'<button class="chip '+(c===cat?'on':'')+'" onclick="setCat(\\''+c.replace(/'/g,'')+'\\')">'+c+'</button>').join('')}
function setCat(c){cat=c;renderChips();render(document.getElementById('q').value)}
function offPct(p){return p.mrp>p.price?Math.round((1-p.price/p.mrp)*100):0}
function cardHTML(p,i){const off=offPct(p);return '<div class="card"><button class="heart '+(wish.includes(i)?'on':'')+'" onclick="toggleWish('+i+')">'+(wish.includes(i)?'❤️':'🤍')+'</button><div class="pimg" onclick="detail('+i+')">👕</div><div class="pinfo"><h3 onclick="detail('+i+')">'+p.name+'</h3><div>'+(p.size||'')+' '+(p.colour||'')+'</div>'+(off?'<span class="off">'+off+'% OFF</span> ':'')+'<div class="price">'+fmt(p.price)+' '+(p.mrp>p.price?'<span class="mrp">'+fmt(p.mrp)+'</span>':'')+'</div>'+(p.coins?'<div class="coin">🪙 Earn +'+p.coins+' coins</div>':'')+'<button onclick="add('+i+')">Add to Cart</button></div></div>'}
function render(q){q=(q||'').toLowerCase();document.getElementById('grid').innerHTML=D.products.map((p,i)=>({p,i})).filter(x=>(cat==='All'||x.p.category===cat)&&(!q||(x.p.name+' '+x.p.category+' '+(x.p.colour||'')).toLowerCase().includes(q))).map(x=>cardHTML(x.p,x.i)).join('')||'<p class="empty">No products found.</p>'}
function detail(i){const p=D.products[i];document.getElementById('dlgBody').innerHTML='<div style="font-size:56px;text-align:center">👕</div><h3>'+p.name+'</h3><p>'+(p.category||'')+' '+(p.size||'')+' '+(p.colour||'')+'</p><div class="price">'+fmt(p.price)+' '+(p.mrp>p.price?'<span class="mrp">'+fmt(p.mrp)+'</span>':'')+'</div>'+(p.coins?'<p class="coin">🪙 Earn +'+p.coins+' coins on this item</p>':'')+'<p>Stock: '+(p.stock>0?'In stock ('+p.stock+')':'Out of stock')+'</p><button onclick="add('+i+');dlg.close()">Add to Cart</button><button class="ghost" onclick="toggleWish('+i+');dlg.close()">'+(wish.includes(i)?'Remove from Wishlist':'Add to Wishlist')+'</button>';dlg.showModal()}
function toggleWish(i){wish=wish.includes(i)?wish.filter(x=>x!==i):wish.concat(i);localStorage.setItem('store_wish',JSON.stringify(wish));render(document.getElementById('q').value);renderAccount()}
function add(i){cart[i]=(cart[i]||0)+1;saveCart()}
function setQty(i,d){cart[i]=(cart[i]||0)+d;if(cart[i]<=0)delete cart[i];saveCart()}
function saveCart(){localStorage.setItem('store_cart',JSON.stringify(cart));upd();renderCart()}
function totals(){let c=0,t=0,cn=0;for(const i in cart){c+=cart[i];t+=D.products[i].price*cart[i];cn+=(D.products[i].coins||0)*cart[i]}const del=t===0?0:(t>=D.store.freeAbove?0:D.store.deliveryCharge);return{c,t,del,cn,grand:t+del}}
function upd(){const x=totals();document.getElementById('cc').textContent=x.c?'('+x.c+')':''}
function renderCart(){const x=totals();const el=document.getElementById('cartItems');if(!x.c){el.innerHTML='<p class="empty">🛒 Your cart is empty. Add products from Home.</p>';document.getElementById('cartTot').innerHTML='';return}
el.innerHTML=Object.keys(cart).map(i=>{const p=D.products[i];return '<div class="rowline"><span><strong>'+p.name+'</strong><br>'+fmt(p.price)+' × '+cart[i]+'</span><span class="qty"><button onclick="setQty('+i+',-1)">−</button>'+cart[i]+'<button onclick="setQty('+i+',1)">+</button></span><strong>'+fmt(p.price*cart[i])+'</strong></div>'}).join('');
document.getElementById('cartTot').innerHTML='<div class="rowline"><span>Subtotal</span><span>'+fmt(x.t)+'</span></div><div class="rowline"><span>Delivery</span><span>'+(x.del?fmt(x.del):'FREE')+'</span></div>'+(x.cn?'<div class="rowline"><span>Coins you will earn</span><span>🪙 +'+x.cn+'</span></div>':'')+'<div class="rowline"><strong>Total</strong><strong>'+fmt(x.grand)+'</strong></div>';
document.getElementById('codNote').textContent=D.store.cod?'Cash on Delivery available. UPI: '+(D.upiId||''):'Please pay by UPI: '+(D.upiId||'');
if(acct){document.getElementById('nm').value=acct.name||'';document.getElementById('ph').value=acct.phone||'';document.getElementById('ad').value=acct.address||''}}
function order(){const x=totals();if(!x.c){alert('Cart is empty');return}const name=document.getElementById('nm').value.trim(),phone=ph10(document.getElementById('ph').value),addr=document.getElementById('ad').value.trim();if(!name||phone.length<10||!addr){alert('Please fill name, 10-digit mobile and full address.');return}
const lines=Object.keys(cart).map(i=>D.products[i].name+' x'+cart[i]+' = '+fmt(D.products[i].price*cart[i]));
const ord={date:new Date().toISOString(),total:x.grand,items:lines,coins:x.cn,status:'Order placed — shop will confirm on WhatsApp'};
myOrders.unshift(ord);localStorage.setItem('store_myorders',JSON.stringify(myOrders));
acct={name,phone,address:addr};localStorage.setItem('store_acct',JSON.stringify(acct));
const msg='New Order — '+D.shop+'\\n'+lines.join('\\n')+'\\nDelivery: '+(x.del?fmt(x.del):'FREE')+'\\nTotal: '+fmt(x.grand)+(x.cn?'\\nCoins to earn: +'+x.cn:'')+'\\nName: '+name+'\\nPhone: '+phone+'\\nAddress: '+addr;
cart={};saveCart();show('orders');
window.open('https://wa.me/91'+ph10(D.store.whatsapp)+'?text='+encodeURIComponent(msg),'_blank')}
function shopCustomer(){if(!acct)return null;return (D.customers||[]).find(c=>c.phone===acct.phone)||null}
function renderOrders(){const el=document.getElementById('ordersList');let h='';
if(acct){const shop=(D.orders||[]).filter(o=>o.phone===acct.phone);if(shop.length){h+='<h3>From shop records</h3>'+shop.slice().reverse().map(o=>'<div class="rowline"><span><strong>Bill #'+o.billNo+'</strong><br><small>'+new Date(o.date).toLocaleDateString('en-IN')+' · '+(o.items||[]).join(', ')+'</small>'+(o.coinsEarned?'<br><span class="coin">🪙 +'+o.coinsEarned+' coins</span>':'')+'</span><strong>'+fmt(o.total)+'</strong></div>').join('')}}
if(myOrders.length){h+='<h3>Orders from this phone</h3>'+myOrders.map(o=>'<div class="rowline"><span><strong>'+new Date(o.date).toLocaleDateString('en-IN')+'</strong><br><small>'+o.items.join(', ')+'</small><br><small>'+o.status+'</small></span><strong>'+fmt(o.total)+'</strong></div>').join('')}
el.innerHTML=h||'<p class="empty">📦 No orders yet. Login in Account with your mobile number to see shop orders.</p>'}
function login(){const phone=ph10(document.getElementById('acPhone').value);const name=document.getElementById('acName').value.trim();if(phone.length<10){alert('Enter your 10-digit mobile number');return}acct={phone,name:name||((D.customers||[]).find(c=>c.phone===phone)||{}).name||'Customer',address:(acct&&acct.address)||''};localStorage.setItem('store_acct',JSON.stringify(acct));renderAccount();renderOrders();renderCart()}
function logout(){acct=null;localStorage.removeItem('store_acct');renderAccount();renderOrders()}
function renderAccount(){const el=document.getElementById('accountBox');const cust=shopCustomer();
if(!acct){el.innerHTML='<p>Login with your mobile number to see your coins, dues and orders.</p><input id="acName" placeholder="Your name"><input id="acPhone" placeholder="Mobile number (10 digit)"><button onclick="login()">Login / Register</button>'}
else{const coins=cust?cust.coins:0,due=cust?cust.due:0,stamps=cust?cust.stamps:0;const cv=(D.coinCfg&&D.coinCfg.valuePerCoin)||0.5;
el.innerHTML='<p>👋 <strong>'+acct.name+'</strong> · '+acct.phone+'</p><div class="statgrid"><div class="stat"><strong>🪙 '+coins+'</strong>My Coins<br><small>= '+fmt(coins*cv)+'</small></div><div class="stat"><strong>'+fmt(due)+'</strong>My Due (Baki)</div><div class="stat"><strong>⭐ '+stamps+'/5</strong>Loyalty Stamps</div></div>'+(due>0?'<button class="gold" onclick="payDue()">Pay Due on UPI / WhatsApp</button>':'')+'<button class="ghost" onclick="logout()">Logout</button>'}
document.getElementById('wishList').innerHTML=wish.length?wish.map(i=>'<div class="rowline"><span>'+D.products[i].name+'</span><span><strong>'+fmt(D.products[i].price)+'</strong> <button style="width:auto;padding:7px 12px" onclick="add('+i+')">Add</button></span></div>').join(''):'<p class="empty">No wishlist items yet. Tap 🤍 on any product.</p>';
const cfg=D.coinCfg||{};document.getElementById('offerBox').innerHTML='<div class="rowline"><span>🪙 Earn coins</span><span>'+(cfg.perHundred||5)+' coins per ₹100</span></div><div class="rowline"><span>🎁 Loyalty gift</span><span>Gift on 6th purchase</span></div><div class="rowline"><span>🚚 Free delivery</span><span>Orders above '+fmt(D.store.freeAbove)+'</span></div>'+(D.store.cod?'<div class="rowline"><span>💵 Cash on Delivery</span><span>Available</span></div>':'')}
function payDue(){const cust=shopCustomer();const msg='Hello '+D.shop+', I want to pay my due '+fmt(cust?cust.due:0)+'. My number: '+(acct?acct.phone:'');window.open('https://wa.me/91'+ph10(D.store.whatsapp)+'?text='+encodeURIComponent(msg),'_blank')}
function shareShop(){const msg='🛍️ Shop online at '+D.shop+' — '+D.store.tagline+' Order here: '+location.href;if(navigator.share){navigator.share({title:D.shop,text:msg,url:location.href})}else{window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank')}}
function show(sec){['home','cart','orders','account'].forEach(x=>{document.getElementById('sec-'+x).classList.toggle('on',x===sec);document.getElementById('nav-'+x).classList.toggle('on',x===sec)});if(sec==='cart')renderCart();if(sec==='orders')renderOrders();if(sec==='account')renderAccount();window.scrollTo(0,0)}
renderChips();render('');upd();renderCart();renderOrders();renderAccount();
<\/script></body></html>`;
}
function previewStore(){ const w=window.open('','_blank'); w.document.write(buildStoreHTML()); w.document.close(); }
function downloadStore(){ downloadText(buildStoreHTML(),'index.html'); log('Store website downloaded',''); BBStore.save(); toast('Website file downloaded ✓ Upload it to Firebase Hosting / Netlify Drop to go live'); }
function shareStoreLink(){ const msg=`${storeSettings().title} — online shop is open! Order from home, delivery available. ${storeSettings().tagline}`; window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank'); }

/* ---------- SETTINGS / USERS / BACKUP / MORE ---------- */
function settings(){
  const t=T(), s=S().settings;
  main.innerHTML=`<h2 class="page">${t.settings}</h2><div class="card">
  <label>${t.shopName}</label><input id="seShop" value="${esc(s.shopName)}">
  <div class="row"><div><label>${t.phone}</label><input id="sePhone" value="${esc(s.phone)}"></div><div><label>${t.upiId}</label><input id="seUpi" value="${esc(s.upiId)}" placeholder="yourname@upi"></div><div><label>${t.gstin}</label><input id="seGstin" value="${esc(s.gstin)}"></div></div>
  <label>${t.address}</label><textarea id="seAddr">${esc(s.address)}</textarea>
  <label>${t.billFooter}</label><input id="seFooter" value="${esc(s.footer)}">
  <label>${t.logo}</label><input type="file" accept="image/*" onchange="BBApp.setLogo(this)">${s.logo?`<img src="${s.logo}" style="max-height:56px;margin-top:8px">`:''}
  <div class="row"><div><label>Print size</label><select id="sePrint"><option value="58" ${s.printSize==='58'?'selected':''}>58mm</option><option value="80" ${s.printSize==='80'?'selected':''}>80mm</option><option value="A4" ${s.printSize==='A4'?'selected':''}>A4</option></select></div>
  <div><label>${t.pinLock} (4 digit, blank = off)</label><input id="sePin" maxlength="4" inputmode="numeric" value="${esc(s.pin||'')}"></div></div>
  <h3>🪙 Customer Coin System</h3>
  <div class="row"><div><label>Coins ON/OFF</label><select id="seCoinOn"><option value="on" ${(s.coins||{}).enabled!==false?'selected':''}>ON</option><option value="off" ${(s.coins||{}).enabled===false?'selected':''}>OFF</option></select></div>
  <div><label>Coins per ₹100 spent</label><input id="seCoinPer" type="number" value="${(s.coins||{}).perHundred==null?5:s.coins.perHundred}"></div>
  <div><label>Value of 1 coin (₹)</label><input id="seCoinVal" type="number" step="0.1" value="${(s.coins||{}).valuePerCoin==null?0.5:s.coins.valuePerCoin}"></div></div>
  <div class="row"><div><label>Max redeem (% of bill)</label><input id="seCoinMax" type="number" value="${(s.coins||{}).maxRedeemPct==null?50:s.coins.maxRedeemPct}"></div>
  <div><label>Minimum coins to redeem</label><input id="seCoinMin" type="number" value="${(s.coins||{}).minRedeem==null?20:s.coins.minRedeem}"></div></div>
  <p class="small muted">Example: 5 coins per ₹100, 1 coin = ₹0.50 → customer spending ₹1,000 earns 50 coins = ₹25 off next time. You can also set a per-product coin bonus in the product form.</p>
  <p><button class="btn gold block" onclick="BBApp.saveSettings()">${t.save}</button></p>
  <h3>🎨 Theme / রঙ</h3><div class="row"><div><label>Main colour</label><input type="color" id="seThemeP" value="${(s.theme||{}).primary||'#6b1220'}"></div><div><label>Accent colour</label><input type="color" id="seThemeA" value="${(s.theme||{}).accent||'#c9a227'}"></div></div>
  <h3>☕ Donate / Buy Me a Coffee</h3>
  <label>Buy Me a Coffee link</label><input id="seDonateUrl" value="${esc(s.donateUrl||'')}" placeholder="https://www.buymeacoffee.com/yourname">
  <label>Donate UPI ID (blank = use shop UPI ID)</label><input id="seDonateUpi" value="${esc(s.donateUpiId||'')}" placeholder="yourname@upi">
  <div class="row"><div><label>Crypto network</label><input id="seCryptoNetwork" value="${esc(s.cryptoNetwork||'USDT (TRC20)')}" placeholder="USDT (TRC20)"></div><div><label>Crypto wallet address</label><input id="seCryptoWallet" value="${esc(s.cryptoWallet||'')}" placeholder="Paste wallet address"></div></div>
  <p class="small muted">GitHub donate button points to your public donate page. Paste your Buy Me a Coffee link here after creating it, and the Admin Panel donate buttons will use it. For crypto, paste only your public wallet address — never paste seed phrase/private key.</p>
  <h3>🔄 App Update</h3><p class="small muted">Current version: <strong>${APP_VERSION}</strong></p>
  <label>Update check URL (version.json link)</label><input id="seUpdateUrl" value="${esc(s.updateUrl||'')}" placeholder="https://your-site.web.app/version.json">
  <p><button class="btn light block" onclick="BBApp.checkUpdate()">Check for Update</button></p><div id="updateBox"></div>
  <p class="small muted">${BBStore.firebaseReady?'✅ Firebase connected — data syncs in real time, daily backup on.':'Local mode. Paste your Firebase config in js/firebase-config.js for real-time sync + daily cloud backup (setup guide).'}</p></div>`;
}
function setLogo(input){ const f=input.files[0]; if(!f)return; const r=new FileReader(); r.onload=e=>{ S().settings.logo=e.target.result; BBStore.save(); render(); }; r.readAsDataURL(f); }
function saveSettings(){ const v=id=>document.getElementById(id).value.trim(); Object.assign(S().settings,{shopName:v('seShop'),phone:v('sePhone'),upiId:v('seUpi'),gstin:v('seGstin'),address:v('seAddr'),footer:v('seFooter'),printSize:document.getElementById('sePrint').value,pin:v('sePin'),theme:{primary:document.getElementById('seThemeP').value,accent:document.getElementById('seThemeA').value},updateUrl:v('seUpdateUrl'),donateUrl:v('seDonateUrl'),donateUpiId:v('seDonateUpi'),cryptoNetwork:v('seCryptoNetwork'),cryptoWallet:v('seCryptoWallet'),coins:{enabled:document.getElementById('seCoinOn').value==='on',perHundred:BBCore.num(document.getElementById('seCoinPer').value),valuePerCoin:BBCore.num(document.getElementById('seCoinVal').value),maxRedeemPct:BBCore.num(document.getElementById('seCoinMax').value),minRedeem:BBCore.num(document.getElementById('seCoinMin').value)}}); log('Settings updated',''); save('Saved ✓'); }
function users(){
  const t=T();
  main.innerHTML=`<h2 class="page">${t.users}</h2><div class="card">${S().users.map(u=>`<div class="list-item"><span><strong>${esc(u.name)}</strong> ${esc(u.mobile||u.googleEmail||'')}</span><span class="badge">${u.role==='owner'?t.owner:t.staff}</span></div>`).join('')}
  ${ownerOnly()?`<h3>${t.add} ${t.staff}</h3><label>${t.name}</label><input id="nuName"><label>${t.mobile}</label><input id="nuMobile"><label>${t.password}</label><input id="nuPass" type="password"><p><button class="btn gold block" onclick="BBApp.addUser()">${t.add}</button></p><p class="small muted">Staff cannot delete bills, change prices, or see profit.</p>`:''}</div>`;
}
async function addUser(){ const name=document.getElementById('nuName').value.trim(), mobile=document.getElementById('nuMobile').value.trim(), pass=document.getElementById('nuPass').value; if(!name||!mobile||!pass){toast('All fields required');return;} S().users.push({id:BBCore.uid('u'),name,mobile,passHash:await BBStore.sha256(pass),role:'staff'}); log('Add staff',name); save('Staff added ✓'); }
function activity(){ const t=T(); main.innerHTML=`<h2 class="page">${t.activity}</h2><div class="card">${S().activity.slice(0,80).map(a=>`<div class="list-item"><span><strong>${esc(a.action)}</strong> ${esc(a.detail)}<br><span class="small muted">${esc(a.user)}</span></span><span class="small muted">${new Date(a.at).toLocaleString('en-IN')}</span></div>`).join('')||'<p class="muted">—</p>'}</div>`; }
function backup(){
  const t=T();
  main.innerHTML=`<h2 class="page">${t.backup}</h2><div class="card">
  <p>${BBStore.firebaseReady?'✅ Automatic daily backup to Firebase is ON. Last: '+esc(S().settings.lastBackup||'-'):'Firebase not connected yet — take manual backups regularly, or connect Firebase for automatic daily backup.'}</p>
  <div class="row"><button class="btn gold" onclick="BBApp.doBackup()">${t.backupNow}</button></div>
  <label>${t.restore} (backup file)</label><input type="file" accept=".json" onchange="BBApp.doRestore(this)"></div>`;
}
function doBackup(){ downloadText(JSON.stringify(S(),null,2),'dokanly-backup-'+todayStr()+'.json'); S().settings.lastBackup=todayStr(); log('Manual backup',''); BBStore.save(); toast('Backup downloaded ✓'); }
function doRestore(input){ const f=input.files[0]; if(!f)return; const r=new FileReader(); r.onload=e=>{ try{ const data=JSON.parse(e.target.result); if(!data.settings) throw new Error('Invalid backup file'); BBStore.state=data; log('Restore backup',''); save('Restored ✓'); }catch(err){ toast(err.message); } }; r.readAsText(f); }
function adminPanel(){
  const t=T(), s=S(), today=todayStr();
  if(!ownerOnly()){
    main.innerHTML=`<h2 class="page">🛡️ ${t.adminPanel}</h2><div class="card"><p><strong>${t.ownerOnly}</strong></p><p class="muted">This panel is only for the shop owner. Staff cannot open admin controls.</p><p><button class="btn gold block" onclick="BBApp.go('dashboard')">${t.home}</button></p></div>`;
    return;
  }
  const rep=BBCore.reportSummary(s.bills,today,today);
  const low=BBCore.lowStock(s.products);
  const totalDue=s.customers.reduce((a,c)=>a+(c.due||0),0);
  const stockVal=BBCore.stockValue(s.products);
  const owner=(s.users||[]).find(u=>u.role==='owner')||{};
  main.innerHTML=`<h2 class="page">🛡️ ${t.adminPanel}</h2>
  <div class="card"><h3>${esc(s.settings.shopName)}</h3><p class="small muted">${t.ownerOnly} · ${esc(owner.name||BBStore.session.name||'')} · Dokanly v${APP_VERSION}</p>
  <div class="glance-grid">
    <div><span>${t.todaysSale}</span><strong>${fmt(rep.sales)}</strong></div>
    <div><span>${t.profit}</span><strong>${fmt(rep.profit)}</strong></div>
    <div><span>${t.toCollect}</span><strong>${fmt(totalDue)}</strong></div>
    <div><span>${t.stockValue}</span><strong>${fmt(stockVal)}</strong></div>
    <div><span>${t.products}</span><strong>${s.products.length}</strong></div>
    <div><span>${t.lowStock}</span><strong>${low.length} ${t.items}</strong></div>
    <div><span>${t.customers}</span><strong>${s.customers.length}</strong></div>
    <div><span>${t.users}</span><strong>${s.users.length}</strong></div>
  </div>
  <p class="small muted">${BBStore.firebaseReady?'✅ Firebase connected — phone + computer sync is ON.':'⚠️ Local mode — Firebase sync is not connected yet.'} Last backup: ${esc(s.settings.lastBackup||'-')}</p></div>
  <div class="card"><h3>Owner Controls</h3><div class="options-grid">
    <button onclick="BBApp.go('settings')"><span>⚙️</span>${t.settings}</button>
    <button onclick="BBApp.go('users')"><span>👥</span>${t.users}</button>
    <button onclick="BBApp.go('store')"><span>🌐</span>${t.onlineStore||'Online Store'}</button>
    <button onclick="BBApp.go('extensions')"><span>🧩</span>${t.extensions||'Extensions'}</button>
    <button onclick="BBApp.go('reports')"><span>📊</span>${t.reports}</button>
    <button onclick="BBApp.go('products')"><span>📦</span>${t.products}</button>
    <button onclick="BBApp.go('bills')"><span>🕐</span>${t.history}</button>
    <button onclick="BBApp.go('backup')"><span>💾</span>${t.backup}</button>
    <button onclick="BBApp.go('activity')"><span>📋</span>${t.activity}</button>
    <button onclick="BBApp.go('bills')"><span>🕐</span>${t.history}</button>
    <button onclick="BBApp.go('purchases')"><span>🚚</span>${t.purchases}</button>
    <button onclick="BBApp.go('expenses')"><span>💸</span>${t.expenses}</button>
    <button onclick="BBApp.go('help')"><span>❓</span>${t.help||'Help'}</button>
    <button onclick="BBApp.go('dashboard')"><span>🏠</span>${t.home}</button>
  </div></div>
  <div class="card"><h3>☕ ${t.supportDokanly}</h3>
  <p class="small muted">GitHub donate button and public donate page are ready. Add your Buy Me a Coffee link or UPI ID in Settings to receive donations.</p>
  <p class="small"><strong>Donate page:</strong> ${esc(donatePageUrl())}</p>
  <p class="small"><strong>Buy Me a Coffee:</strong> ${s.settings.donateUrl?esc(s.settings.donateUrl):'Not set yet — add it in Settings'}</p>
  <p class="small"><strong>UPI:</strong> ${donateUpiId()?esc(donateUpiId()):'Not set yet — add UPI ID in Settings'}</p>
  <p class="small"><strong>Crypto:</strong> ${s.settings.cryptoWallet?esc((s.settings.cryptoNetwork||'Crypto')+' · '+s.settings.cryptoWallet):'Not set yet — add wallet address in Settings'}</p>
  <div class="row"><button class="btn gold" onclick="window.open('${esc(donatePageUrl())}','_blank')">Open Donate Page</button><button class="btn light" onclick="BBApp.copyDonateLink()">Copy Donate Link</button></div>
  <div class="row" style="margin-top:10px"><button class="btn light" onclick="BBApp.openUpiDonate(50)">Donate ₹50 via UPI</button><button class="btn light" onclick="BBApp.copyCryptoWallet()">Copy Crypto Wallet</button></div>
  <div class="row" style="margin-top:10px"><button class="btn light" onclick="BBApp.go('settings')">Set Donate / Crypto</button></div></div>
  <div class="card"><h3>Staff Safety</h3><p class="small muted">Staff can bill and receive payments, but staff cannot see profit, delete bills, change prices, or open this Admin Panel.</p></div>`;
}
function donatePageUrl(){ return (S().settings.donateUrl||'').trim() || 'https://bagbul696.github.io/Dokanly/#donate'; }
function donateUpiId(){ return (S().settings.donateUpiId||S().settings.upiId||'').trim(); }
function copyDonateLink(){
  const url=donatePageUrl();
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(url).then(()=>toast('Donate link copied ✓')).catch(()=>toast(url)); }
  else toast(url);
}
function openUpiDonate(amount){
  const upi=donateUpiId();
  if(!upi){ toast('Add your UPI ID in Settings first'); go('settings'); return; }
  const url=`upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(S().settings.shopName)}&am=${Number(amount||50).toFixed(2)}&cu=INR&tn=${encodeURIComponent('Donate to Dokanly')}`;
  window.location.href=url;
}
function copyCryptoWallet(){
  const w=(S().settings.cryptoWallet||'').trim();
  if(!w){ toast('Add crypto wallet address in Settings first'); go('settings'); return; }
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(w).then(()=>toast('Crypto wallet copied ✓')).catch(()=>toast(w)); }
  else toast(w);
}
function account(){
  const t=T(), s=S(), u=BBStore.session||{};
  const menuBtn=(icon,label,route,gold)=>`<button class="menu-row ${gold?'gold-row':''}" onclick="BBApp.go('${route}')"><span>${icon} ${label}</span><span>›</span></button>`;
  const big3 = ownerOnly()
    ? `<button class="big-opt gold" onclick="BBApp.go('admin')"><span>🛡️</span>${t.adminPanel}</button><button class="big-opt blue" onclick="BBApp.go('users')"><span>👥</span>${t.userManage}</button><button class="big-opt green" onclick="BBApp.go('tools')"><span>🧰</span>${t.tools}</button>`
    : `<button class="big-opt green" onclick="BBApp.go('tools')"><span>🧰</span>${t.tools}</button><button class="big-opt blue" onclick="BBApp.go('settings')"><span>⚙️</span>${t.settings}</button><button class="big-opt gold" onclick="BBApp.go('help')"><span>❓</span>${t.help||'Help'}</button>`;
  main.innerHTML=`<h2 class="page">👤 ${t.account}</h2>
  <div class="card profile-card"><div class="avatar">${esc((u.name||'D').slice(0,1).toUpperCase())}</div>
  <div><strong>${esc(u.name||'')}</strong><br><span class="small muted">${esc(s.settings.shopName)} · ${esc(s.settings.phone)}</span><br><span class="badge ${ownerOnly()?'ok':''}">${ownerOnly()?'👑 Owner':'Staff'}</span> <span class="small muted">v${APP_VERSION}</span></div></div>
  <div class="big3">${big3}</div>
  <div class="card"><h3>${t.controlCenter}</h3>
  ${menuBtn('📦',t.products,'products')}
  ${menuBtn('📒',t.baki,'baki')}
  ${menuBtn('🕐',t.history,'bills')}
  ${menuBtn('⚙️',t.settings,'settings')}
  ${menuBtn('🌐',t.onlineStore||'Online Store','store')}
  ${menuBtn('📊',t.reports,'reports')}
  ${menuBtn('💾',t.backup,'backup')}
  ${menuBtn('📋',t.activity,'activity')}
  ${menuBtn('❓',t.help||'Help','help')}
  <button class="menu-row" onclick="document.getElementById('logoutBtn').click()"><span>🚪 Logout</span><span>›</span></button></div>`;
}
function tools(){
  const t=T();
  main.innerHTML=`<h2 class="page">🧰 ${t.tools}</h2>
  <div class="card"><div class="options-grid">
    <button onclick="BBApp.go('billing')"><span>🧾</span>${t.newBill}</button>
    <button onclick="BBApp.go('baki')"><span>📒</span>${t.baki}</button>
    <button onclick="BBApp.go('products')"><span>📦</span>${t.products}</button>
    <button onclick="BBApp.go('purchases')"><span>🚚</span>${t.purchases}</button>
    <button onclick="BBApp.go('expenses')"><span>💸</span>${t.expenses}</button>
    <button onclick="BBApp.go('reports')"><span>📊</span>${t.reports}</button>
    <button onclick="BBApp.go('store')"><span>🌐</span>${t.onlineStore||'Online Store'}</button>
    <button onclick="BBApp.go('extensions')"><span>🧩</span>${t.extensions||'Extensions'}</button>
    <button onclick="BBApp.go('users')"><span>👥</span>${t.userManage}</button>
    <button onclick="BBApp.go('backup')"><span>💾</span>${t.backup}</button>
    <button onclick="BBApp.go('activity')"><span>📋</span>${t.activity}</button>
    <button onclick="BBApp.go('settings')"><span>⚙️</span>${t.settings}</button>
    <button onclick="BBApp.go('help')"><span>❓</span>${t.help||'Help'}</button>
    ${ownerOnly()?`<button onclick="BBApp.go('admin')"><span>🛡️</span>${t.adminPanel}</button>`:''}
    ${customExts().filter(e=>e.enabled!==false&&e.type==='link').map(e=>`<button onclick="window.open('${esc(e.url)}','_blank')"><span>🧩</span>${esc(e.name)}</button>`).join('')}
  </div></div>`;
}
function more(){ account(); }

/* ---------- EXTENSIONS ---------- */
function extensionsScreen(){
  const t=T();
  if(!S().settings.extensions) S().settings.extensions={};
  const builtins=DokanlyExtensions.BUILTINS;
  main.innerHTML=`<h2 class="page">🧩 Extensions</h2>
  <div class="card"><p>Turn features on/off, and add your own extensions — no coding needed. Extensions can add menu links, extra product fields, automatic discounts, and webhooks that send bill/product events to your other systems.</p>
  <h3>Built-in extensions</h3>
  ${builtins.map(e=>`<div class="list-item"><span>${e.icon} <strong>${esc(e.name)}</strong><br><span class="small muted">${esc(e.desc)}</span></span><button class="btn ${extOn(e.id)?'ok':'light'} small fixed" onclick="BBApp.toggleExt('${e.id}')">${extOn(e.id)?'ON':'OFF'}</button></div>`).join('')}</div>
  <div class="card"><h3>Your extensions (${customExts().length})</h3>
  ${customExts().map(e=>`<div class="list-item"><span>🧩 <strong>${esc(e.name)}</strong> <span class="badge">${esc(e.type)}</span><br><span class="small muted">${esc(e.url||e.fieldLabel||((e.pct||0)+'% above ₹'+(e.minAmount||0)))}</span></span><span><button class="btn ${e.enabled!==false?'ok':'light'} small" onclick="BBApp.toggleCustomExt('${e.id}')">${e.enabled!==false?'ON':'OFF'}</button> <button class="btn danger small" onclick="BBApp.deleteCustomExt('${e.id}')">${t.delete}</button></span></div>`).join('')||'<p class="muted">No custom extensions yet.</p>'}
  <div class="row"><button class="btn gold" onclick="BBApp.extForm()">+ Add Extension</button><button class="btn light" onclick="BBApp.exportExts()">Export</button></div>
  <label>Import extensions (JSON file)</label><input type="file" accept=".json" onchange="BBApp.importExts(this)">
  <p class="small muted">Developer guide: docs/EXTENSIONS.md in your source package. Code extensions can also be registered in source with DokanlyExtensions.register().</p></div>`;
}
function toggleExt(id){ if(!S().settings.extensions) S().settings.extensions={}; S().settings.extensions[id]=!extOn(id); if(id==='coin-system'&&S().settings.coins) S().settings.coins.enabled=S().settings.extensions[id]; log('Extension '+(S().settings.extensions[id]?'ON':'OFF'),id); save(); }
function toggleCustomExt(id){ const e=customExts().find(x=>x.id===id); if(e){ e.enabled=e.enabled===false?true:false; log('Custom extension '+(e.enabled?'ON':'OFF'),e.name); save(); } }
function deleteCustomExt(id){ if(!confirm('Delete this extension?'))return; S().settings.customExtensions=customExts().filter(x=>x.id!==id); log('Delete extension',id); save('Deleted'); }
function extForm(){
  modal(`<h3>Add Extension</h3><label>Name</label><input id="exName" placeholder="e.g. Festival Offer">
  <label>Type</label><select id="exType" onchange="BBApp.extTypeChange()"><option value="autoDiscount">Auto Discount (bill reaches amount → % off)</option><option value="customField">Custom Product Field</option><option value="link">Menu Link (open a website)</option><option value="webhook">Webhook (send events to a URL)</option></select>
  <div id="exFields"></div>
  <p><button class="btn gold block" onclick="BBApp.saveExt()">Add Extension</button></p>`);
  extTypeChange();
}
function extTypeChange(){
  const ty=document.getElementById('exType').value; const box=document.getElementById('exFields');
  if(ty==='autoDiscount') box.innerHTML=`<div class="row"><div><label>Minimum bill ₹</label><input id="exMin" type="number" value="1000"></div><div><label>Discount %</label><input id="exPct" type="number" value="5"></div></div>`;
  else if(ty==='customField') box.innerHTML=`<label>Field label</label><input id="exField" placeholder="e.g. Fabric / Brand / Batch">`;
  else if(ty==='link') box.innerHTML=`<label>Website URL</label><input id="exUrl" placeholder="https://...">`;
  else box.innerHTML=`<label>Webhook URL</label><input id="exUrl" placeholder="https://..."><label>Event</label><select id="exEvent"><option value="billSaved">Bill saved</option><option value="productAdded">Product added</option><option value="lowStock">Low stock</option><option value="all">All events</option></select>`;
}
function saveExt(){
  const ty=document.getElementById('exType').value;
  const ext={id:BBCore.uid('ext'),name:document.getElementById('exName').value.trim(),type:ty,enabled:true};
  if(ty==='autoDiscount'){ ext.minAmount=BBCore.num(document.getElementById('exMin').value); ext.pct=BBCore.num(document.getElementById('exPct').value); }
  if(ty==='customField') ext.fieldLabel=document.getElementById('exField').value.trim();
  if(ty==='link'||ty==='webhook') ext.url=document.getElementById('exUrl').value.trim();
  if(ty==='webhook') ext.event=document.getElementById('exEvent').value;
  const errors=BBCore.validateExtension(ext);
  if(errors.length){ toast(errors.join(' · ')); return; }
  customExts().push(ext); log('Add extension',ext.name+' ('+ty+')'); closeModal(); save('Extension added ✓');
}
function exportExts(){ downloadText(JSON.stringify(customExts(),null,2),'dokanly-extensions.json'); toast('Exported ✓'); }
function importExts(input){ const f=input.files[0]; if(!f)return; const r=new FileReader(); r.onload=e=>{ try{ const list=JSON.parse(e.target.result); if(!Array.isArray(list)) throw new Error('JSON must be a list of extensions'); let added=0; list.forEach(ext=>{ if(!BBCore.validateExtension(ext).length){ ext.id=ext.id||BBCore.uid('ext'); ext.enabled=ext.enabled!==false; customExts().push(ext); added++; } }); log('Import extensions',added+' added'); save('Imported '+added+' extensions ✓'); }catch(err){ toast(err.message); } }; r.readAsText(f); }

/* ---------- HELP / UPDATE ---------- */
function help(){
  const bn=S().settings.lang==='bn'; // default language: English
  const items=bn?[
   ['পণ্য যোগ করা','Products → Add Product → নাম, দাম, মজুদ দিন → Save. Excel থাকলে Products → Import from Excel.'],
   ['দাম বদলানো','Products → পণ্যের পাশে Edit → নতুন দাম → Save. (শুধু মালিক পারবেন)'],
   ['বিল করা','Billing → পণ্য খুঁজুন/স্ক্যান করুন → Add → টাকা নিন → Save Bill → Print/WhatsApp.'],
   ['বাকি খাতা','Baki Khata → ক্রেতা দেখুন → টাকা পেলে Receive Payment. WhatsApp বোতামে বাকির মেসেজ যাবে।'],
   ['কয়েন সেট করা','Settings → Coin System → ₹100-তে কত কয়েন, 1 কয়েন = কত টাকা সেট করুন → Save.'],
   ['অনলাইন দোকান','More → Online Store → নাম/ডেলিভারি চার্জ সেট করুন → Download Website File → Firebase Hosting বা Netlify Drop-এ আপলোড করুন।'],
   ['নতুন ফিচার যোগ','More → Extensions → Add Extension → অফার/নতুন ফিল্ড/লিংক/ওয়েবহুক যোগ করুন, কোড লাগবে না।'],
   ['ব্যাকআপ','More → Backup → Backup Now. সপ্তাহে একবার Google Drive-এ রাখুন।'],
   ['অ্যাপ আপডেট','নতুন APK পেলে ফোনে ইনস্টল করুন (ডেটা থাকবে)। ওয়েব অ্যাপ হলে নতুন www ফোল্ডার আবার আপলোড করুন। GitHub-এ কোড তুললে Actions নিজে APK বানিয়ে দেবে।'],
   ['রঙ বদলানো','Settings → Theme → পছন্দের রঙ বেছে Save করুন।']
  ]:[
   ['Add products','Products → Add Product → name, price, stock → Save. Or Products → Import from Excel.'],
   ['Change prices','Products → Edit next to the product → new price → Save. (Owner only)'],
   ['Make a bill','Billing → search/scan → Add → take payment → Save Bill → Print/WhatsApp.'],
   ['Baki khata','Baki Khata → see customers → Receive Payment when paid. WhatsApp button sends the due reminder.'],
   ['Set coins','Settings → Coin System → set coins per ₹100 and value of 1 coin → Save.'],
   ['Online store','More → Online Store → set title/delivery → Download Website File → upload to Firebase Hosting or Netlify Drop.'],
   ['Add features','More → Extensions → Add Extension → offers, new fields, links, webhooks — no code needed.'],
   ['Backup','More → Backup → Backup Now. Keep a copy in Google Drive every week.'],
   ['Update the app','Install the new APK on the phone (your data stays). For web, re-upload the new www folder. On GitHub, Actions builds the APK for you.'],
   ['Change colours','Settings → Theme → pick colours → Save.']
  ];
  main.innerHTML=`<h2 class="page">❓ ${bn?'সাহায্য — নিজে নিজে সব বদলান':'Help — change everything yourself'}</h2>
  ${items.map(([h,b])=>`<div class="card"><h3>${h}</h3><p>${b}</p></div>`).join('')}
  <div class="card"><p>Dokanly v${APP_VERSION} · ${esc(S().settings.shopName)} · ${esc(S().settings.phone)}</p></div>`;
}
async function checkUpdate(){
  const box=document.getElementById('updateBox'); const url=(document.getElementById('seUpdateUrl').value||'').trim()||S().settings.updateUrl;
  if(!url){ box.innerHTML='<p class="small muted">Paste your version.json URL first (see setup guide).</p>'; return; }
  box.innerHTML='<p>Checking…</p>';
  try{ const r=await fetch(url); const j=await r.json();
    if(j.version && j.version!==APP_VERSION){ box.innerHTML=`<p>🎉 New version <strong>${esc(j.version)}</strong> available. ${esc(j.notes||'')}</p>${j.apkUrl?`<p><a class="btn gold block" href="${esc(j.apkUrl)}">Download New APK</a></p>`:''}`; }
    else box.innerHTML='<p>✅ You are on the latest version ('+APP_VERSION+').</p>';
  }catch(e){ box.innerHTML='<p class="small muted">Could not check update. Check internet and the URL.</p>'; }
}

/* ---------- RENDER / INIT ---------- */
function applyTheme(){ const th=S().settings.theme||{}; if(th.primary) document.documentElement.style.setProperty('--maroon',th.primary); if(th.accent) document.documentElement.style.setProperty('--gold',th.accent); }
function render(){
  applyTheme();
  document.getElementById('brandShop').textContent=S().settings.shopName;
  document.getElementById('langBtn').textContent=(S().settings.lang==='bn'?'EN':'BN');
  if(!BBStore.session || locked){ renderAuth(); return; }
  document.getElementById('logoutBtn').style.display=''; document.getElementById('lockBtn').style.display=S().settings.pin?'':'none';
  renderNav();
  ({dashboard,billing,products,baki,bills,more,account,tools,purchases,expenses,reports,settings,users,activity,backup,admin:adminPanel,store:onlineStore,extensions:extensionsScreen,help}[route]||dashboard)();
}
document.getElementById('langBtn').onclick=()=>{ S().settings.lang=(S().settings.lang==='bn'?'en':'bn'); BBStore.save(); render(); };
document.getElementById('logoutBtn').onclick=()=>{ log('Logout',''); BBStore.setSession(null); BBStore.save(); render(); };
document.getElementById('lockBtn').onclick=()=>{ if(S().settings.pin){ locked=true; render(); } };
BBStore.initFirebase(()=>{ checkGoogleRedirect(); const m=document.getElementById('modal'); if(!m || m.classList.contains('hidden') || !m.innerHTML) render(); });
render();

window.BBApp={go,closeModal,pickTheme,setup,login,googleLogin,emailLogin,copyDonateLink,openUpiDonate,copyCryptoWallet,importContacts,contactsFile,confirmImportContacts,pinKey,productForm,saveProduct,deleteProduct,adjustForm,saveAdjust,categoriesForm,addCat,renameCat,deleteCat,printLabels,downloadTemplate,exportProducts,importForm,readImportFile,previewImport,doImport,renderProductList,posResults,posEnter,addToCart,setQty,removeCart,setCustomer,setDiscount,setCoinRedeem,setGst,setPayMode,setSplit,saveBill,holdBill,resumeHold,deleteHold,scanBarcode,manualBarcode,voiceSearch,printBill,shareBill,renderBillList,viewBill,deleteBill,returnForm,doReturn,renderCustomers,customerForm,saveCustomer,receiveForm,doReceive,remindDue,customerHistory,purchaseForm,savePurchase,paySupplier,expenseForm,saveExpense,setRange,applyRange,exportReport,printReport,saveStore,previewStore,downloadStore,shareStoreLink,setLogo,saveSettings,addUser,doBackup,doRestore,toggleExt,toggleCustomExt,deleteCustomExt,extForm,extTypeChange,saveExt,exportExts,importExts,checkUpdate};
})();
