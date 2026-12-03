/* BAGBUL BASTRALAY — core business logic (shared by web app, Android app and tests) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BBCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TEMPLATE_COLUMNS = ['Product Name','Category','Size','Colour','Barcode','IMEI/Serial','Buying Price','Selling Price','MRP','Stock Qty','Unit','Warranty (months)','GST %'];

  const FIELD_MAP = [
    { key:'name', label:'Product Name', required:true, aliases:['product name','name','item name','product','item','পণ্যের নাম','নাম'] },
    { key:'category', label:'Category', aliases:['category','cat','group','type','ক্যাটাগরি','শ্রেণি'] },
    { key:'size', label:'Size', aliases:['size','সাইজ'] },
    { key:'colour', label:'Colour', aliases:['colour','color','রং','রঙ'] },
    { key:'barcode', label:'Barcode', aliases:['barcode','bar code','sku','code','বারকোড'] },
    { key:'imei', label:'IMEI/Serial', aliases:['imei/serial','imei','serial','serial no','imei no'] },
    { key:'buyPrice', label:'Buying Price', numeric:true, aliases:['buying price','buy price','purchase price','cost','cost price','ক্রয়মূল্য','কেনা দাম'] },
    { key:'sellPrice', label:'Selling Price', required:true, numeric:true, aliases:['selling price','sell price','sale price','price','বিক্রয়মূল্য','বিক্রির দাম','দাম'] },
    { key:'mrp', label:'MRP', numeric:true, aliases:['mrp','maximum retail price'] },
    { key:'stock', label:'Stock Qty', numeric:true, aliases:['stock qty','stock','qty','quantity','মজুদ','পরিমাণ'] },
    { key:'unit', label:'Unit', aliases:['unit','একক'] },
    { key:'warrantyMonths', label:'Warranty (months)', numeric:true, aliases:['warranty (months)','warranty','warranty months','ওয়ারেন্টি'] },
    { key:'gstPct', label:'GST %', numeric:true, aliases:['gst %','gst','gst%','tax %'] }
  ];

  function norm(s){ return String(s==null?'':s).trim().toLowerCase().replace(/\s+/g,' '); }
  function num(v){ const n = parseFloat(String(v==null?'':v).replace(/[₹,]/g,'')); return isNaN(n)?0:n; }
  function uid(prefix){ return (prefix||'id')+'_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8); }
  function genBarcode(seq){ return 'BB'+String(Date.now()).slice(-8)+String(seq||0).padStart(3,'0'); }

  function autoMatchColumns(headers){
    const mapping = {};
    FIELD_MAP.forEach(f=>{
      const idx = headers.findIndex(h=> f.aliases.includes(norm(h)) || norm(h)===norm(f.label));
      mapping[f.key] = idx>=0 ? headers[idx] : '';
    });
    return mapping;
  }

  function mapRows(rows, mapping){
    return rows.map((r,i)=>{
      const p = { _row:i+2 };
      FIELD_MAP.forEach(f=>{
        const col = mapping[f.key];
        const raw = col ? r[col] : '';
        p[f.key] = f.numeric ? num(raw) : String(raw==null?'':raw).trim();
      });
      if(!p.unit) p.unit='pc';
      return p;
    }).filter(p=> p.name || p.barcode);
  }

  function validateRows(products, existing){
    const existingBarcodes = new Set((existing||[]).map(p=>norm(p.barcode)).filter(Boolean));
    const seen = new Map();
    return products.map(p=>{
      const errors=[]; const warnings=[];
      if(!p.name) errors.push('Missing product name');
      if(!p.sellPrice || p.sellPrice<=0) errors.push('Missing selling price');
      if(p.buyPrice && p.sellPrice && p.buyPrice>p.sellPrice) warnings.push('Buying price higher than selling price');
      const bc = norm(p.barcode);
      if(bc){
        if(seen.has(bc)) errors.push('Duplicate barcode in sheet (row '+seen.get(bc)+')');
        else seen.set(bc,p._row);
        if(existingBarcodes.has(bc)) warnings.push('Barcode already exists in shop');
      }
      return Object.assign({}, p, { _errors:errors, _warnings:warnings, _duplicate: bc? existingBarcodes.has(bc):false });
    });
  }

  function applyImport(validated, existing, strategy, seqStart){
    let seq = seqStart||0;
    const result = { added:0, updated:0, replaced:0, skipped:0, errors:0, products:(existing||[]).slice(), categories:new Set((existing||[]).map(p=>p.category).filter(Boolean)) };
    const byBarcode = new Map(result.products.map(p=>[norm(p.barcode),p]));
    validated.forEach(row=>{
      if(row._errors && row._errors.length){ result.errors++; result.skipped++; return; }
      const p = { id:uid('p'), name:row.name, category:row.category||'', size:row.size||'', colour:row.colour||'', barcode:row.barcode||genBarcode(++seq), imei:row.imei||'', buyPrice:row.buyPrice||0, sellPrice:row.sellPrice, mrp:row.mrp||row.sellPrice, stock:row.stock||0, unit:row.unit||'pc', warrantyMonths:row.warrantyMonths||0, gstPct:row.gstPct||0, lowStockAt:5, createdAt:new Date().toISOString() };
      const dup = byBarcode.get(norm(p.barcode));
      if(dup){
        if(strategy==='skip'){ result.skipped++; return; }
        if(strategy==='updateStock'){ dup.stock = (dup.stock||0)+(p.stock||0); if(p.imei) dup.imei=p.imei; result.updated++; return; }
        if(strategy==='replace'){ Object.assign(dup,p,{id:dup.id}); result.replaced++; }
      } else { result.products.push(p); byBarcode.set(norm(p.barcode),p); result.added++; }
      if(p.category) result.categories.add(p.category);
    });
    result.categories = Array.from(result.categories);
    return result;
  }

  function parseCSV(text){
    const lines = text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim()!=='');
    if(!lines.length) return { headers:[], rows:[] };
    const split = (line)=>{ const out=[]; let cur='',q=false; for(let i=0;i<line.length;i++){ const c=line[i]; if(c==='"'){ if(q&&line[i+1]==='"'){cur+='"';i++;} else q=!q; } else if(c===','&&!q){ out.push(cur); cur=''; } else cur+=c; } out.push(cur); return out.map(s=>s.trim()); };
    const headers = split(lines[0]);
    const rows = lines.slice(1).map(l=>{ const cells=split(l); const o={}; headers.forEach((h,i)=>o[h]=cells[i]==null?'':cells[i]); return o; });
    return { headers, rows };
  }

  function computeBill(cart, opts){
    opts = opts||{};
    let subtotal=0, gstTotal=0, profit=0;
    const lines = cart.map(it=>{
      const lineTotal = it.sellPrice*it.qty;
      const gst = opts.gstOn ? lineTotal*(it.gstPct||0)/100 : 0;
      subtotal+=lineTotal; gstTotal+=gst; profit += (it.sellPrice-(it.buyPrice||0))*it.qty;
      return Object.assign({}, it, { lineTotal, gst });
    });
    let discount = 0;
    if(opts.discountType==='pct') discount = subtotal*(opts.discountValue||0)/100;
    else discount = opts.discountValue||0;
    if(discount>subtotal) discount=subtotal;
    const coinDiscount = Math.min(opts.coinRedeemValue||0, Math.max(0, subtotal - discount));
    const grand = Math.max(0, subtotal - discount - coinDiscount + gstTotal);
    return { lines, subtotal, discount, coinDiscount, gstTotal, grandTotal:grand, profit: profit - discount - coinDiscount };
  }

  function addMonths(dateStr, months){
    const d = new Date(dateStr); d.setMonth(d.getMonth()+(months||0));
    return d.toISOString().slice(0,10);
  }

  function inRange(dateStr, from, to){
    const t = new Date(dateStr).getTime();
    if(from && t < new Date(from+'T00:00:00').getTime()) return false;
    if(to && t > new Date(to+'T23:59:59').getTime()) return false;
    return true;
  }

  function reportSummary(bills, from, to){
    const list = (bills||[]).filter(b=> !b.deleted && inRange(b.date, from, to));
    let sales=0, profit=0, cash=0, upi=0, card=0, due=0, count=0;
    const itemQty = {};
    list.forEach(b=>{
      sales+=b.grandTotal||0; profit+=b.profit||0; count++;
      const pay=b.payments||{};
      cash+=pay.cash||0; upi+=pay.upi||0; card+=pay.card||0; due+=pay.due||0;
      (b.lines||[]).forEach(l=>{ const k=l.name; itemQty[k]=(itemQty[k]||0)+l.qty; });
    });
    const sorted = Object.entries(itemQty).map(([name,qty])=>({name,qty})).sort((a,b)=>b.qty-a.qty);
    return { sales, profit, cash, upi, card, due, billCount:count, top:sorted.slice(0,10), slow:sorted.slice(-10).reverse(), bills:list };
  }

  function stockValue(products){ return (products||[]).reduce((s,p)=> s+(p.buyPrice||0)*(p.stock||0),0); }
  function lowStock(products){ return (products||[]).filter(p=> (p.stock||0) <= (p.lowStockAt==null?5:p.lowStockAt)); }

  function coinsEarned(cart, grandTotal, coinCfg){
    if(!coinCfg || coinCfg.enabled===false) return 0;
    let coins = Math.floor((grandTotal||0) / 100) * (coinCfg.perHundred||0);
    (cart||[]).forEach(it=>{ coins += (it.coinBonus||0) * (it.qty||0); });
    return coins;
  }
  function coinRedeemValue(coins, coinCfg, grandTotal){
    if(!coinCfg || coinCfg.enabled===false || !coins) return 0;
    const maxByBill = (grandTotal||0) * ((coinCfg.maxRedeemPct==null?50:coinCfg.maxRedeemPct)/100);
    return Math.min(coins * (coinCfg.valuePerCoin||0), maxByBill);
  }
  function extensionDiscount(subtotal, extensions){
    let best=0, used=null;
    (extensions||[]).filter(e=>e && e.enabled!==false && e.type==='autoDiscount').forEach(e=>{
      if((subtotal||0) >= (e.minAmount||0)){ const d=(subtotal||0)*((e.pct||0)/100); if(d>best){best=d; used=e;} }
    });
    return { amount: Math.min(best, subtotal||0), extension: used };
  }
  function collectCustomFields(extensions){
    return (extensions||[]).filter(e=>e && e.enabled!==false && e.type==='customField' && e.fieldLabel).map(e=>({key:e.id,label:e.fieldLabel}));
  }
  function validateExtension(ext){
    const errors=[];
    if(!ext || !ext.name) errors.push('Extension name is required');
    if(ext && ext.type==='link' && !/^https?:\/\//.test(ext.url||'')) errors.push('Link extension needs an http(s) URL');
    if(ext && ext.type==='webhook' && !/^https?:\/\//.test(ext.url||'')) errors.push('Webhook extension needs an http(s) URL');
    if(ext && ext.type==='customField' && !ext.fieldLabel) errors.push('Custom field extension needs a field label');
    if(ext && ext.type==='autoDiscount' && (!(ext.pct>0) || ext.pct>100)) errors.push('Auto discount needs a percent between 1 and 100');
    return errors;
  }
  function cleanPhone(p){ const d=String(p||'').replace(/\D/g,''); return d.length>10? d.slice(-10): d; }
  function parseContacts(text){
    const out=[]; const seen=new Set();
    const push=(name,phone)=>{ name=String(name||'').trim(); phone=cleanPhone(phone); if(!name&&!phone) return; const key=(phone||norm(name)); if(seen.has(key)) return; seen.add(key); out.push({name:name||phone, phone}); };
    const raw=String(text||'');
    if(/BEGIN:VCARD/i.test(raw)){
      raw.split(/BEGIN:VCARD/i).slice(1).forEach(card=>{
        const fn=(card.match(/^FN[^:]*:(.+)$/im)||[])[1]||'';
        const n=(card.match(/^N[^:]*:(.+)$/im)||[])[1]||'';
        const tel=(card.match(/^TEL[^:]*:(.+)$/im)||[])[1]||'';
        const name=fn.trim() || n.split(';').filter(Boolean).reverse().join(' ').trim();
        push(name, tel);
      });
      return out;
    }
    const parsed=parseCSV(raw);
    const headers=parsed.headers||[];
    const head=headers.map(h=>norm(h));
    const hasHead=head.some(h=>/name|phone|mobile|contact|tel/.test(h));
    let nk=headers[head.findIndex(h=>/name/.test(h))], pk=headers[head.findIndex(h=>/phone|mobile|tel|contact/.test(h))];
    if(!nk) nk=headers[0]; if(!pk) pk=headers[1];
    (parsed.rows||[]).forEach(r=>{ push(r[nk], r[pk]); });
    if(!hasHead && headers.length>=2) push(headers[0], headers[1]);
    return out;
  }

  // ---- v1.1.0 additions ----
  function parseVoiceBill(text, products){
    const t=norm(text); if(!t) return null;
    const nums=(t.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    let qty=1, price=null;
    const qtyMatch=t.match(/(\d+)\s*(?:ta|ti|piece|pc|pcs|x|qty)/);
    if(qtyMatch) qty=Math.max(1,parseInt(qtyMatch[1],10)||1);
    const priceMatch=t.match(/(?:rs\.?|rupee|taka|₹)?\s*(\d+(?:\.\d+)?)\s*(?:taka|rupee|rs\.?|₹)/) || t.match(/(?:dam|price|rate)\s*(\d+(?:\.\d+)?)/);
    if(priceMatch) price=Number(priceMatch[1]);
    else if(nums.length>=2){ price=nums[nums.length-1]; if(!qtyMatch && nums[0]<=50) qty=nums[0]; }
    else if(nums.length===1 && !qtyMatch){ /* single number: could be qty if small */ if(nums[0]<=20) qty=nums[0]; }
    let best=null, bestScore=0;
    (products||[]).forEach(p=>{ const pn=norm(p.name); if(!pn) return; let score=0; pn.split(/\s+/).forEach(w=>{ if(w.length>=3 && t.includes(w)) score+=w.length; }); if(t.includes(pn)) score+=100; if(score>bestScore){ bestScore=score; best=p; } });
    if(!best) return { product:null, qty, price, heard:text };
    return { product:best, qty, price:(price!=null?price:num(best.sellPrice)), heard:text };
  }
  function emiSchedule(total, installments, startISO){
    total=num(total); installments=Math.max(1,parseInt(installments,10)||1);
    const base=Math.floor((total/installments)*100)/100; const out=[]; let left=total;
    const start=startISO? new Date(startISO): new Date();
    for(let i=0;i<installments;i++){ const amt=(i===installments-1)? Math.round(left*100)/100 : base; left-=amt; const d=new Date(start); d.setMonth(d.getMonth()+i+1); out.push({ n:i+1, amount:amt, dueDate:d.toISOString().slice(0,10), paid:false }); }
    return out;
  }
  function emiStatus(plan){
    const sched=(plan&&plan.schedule)||[]; const paid=sched.filter(s=>s.paid).reduce((a,s)=>a+num(s.amount),0);
    const total=num(plan&&plan.total); const today=new Date().toISOString().slice(0,10);
    const overdue=sched.filter(s=>!s.paid && s.dueDate<today).length;
    const next=sched.find(s=>!s.paid)||null;
    return { total, paid, remaining:Math.round((total-paid)*100)/100, overdue, next, done: !next };
  }
  function applyCoupon(coupon, subtotal){
    if(!coupon || coupon.enabled===false) return { amount:0, error:'Coupon not active' };
    subtotal=num(subtotal);
    if(coupon.expiry && coupon.expiry < new Date().toISOString().slice(0,10)) return { amount:0, error:'Coupon expired' };
    if(num(coupon.minBill)>0 && subtotal<num(coupon.minBill)) return { amount:0, error:'Minimum bill ₹'+num(coupon.minBill)+' needed' };
    let amt= coupon.type==='pct'? subtotal*num(coupon.value)/100 : num(coupon.value);
    if(num(coupon.maxOff)>0) amt=Math.min(amt, num(coupon.maxOff));
    amt=Math.min(Math.round(amt*100)/100, subtotal);
    return { amount:amt, error:null };
  }
  function findCoupon(coupons, code){ const c=norm(code); return (coupons||[]).find(x=>norm(x.code)===c)||null; }
  function dayCloseCalc(state, dateISO){
    const day=(dateISO||new Date().toISOString().slice(0,10));
    const sameDay=ts=> String(ts||'').slice(0,10)===day;
    let cashIn=0, upiIn=0, cardIn=0, dueGiven=0, cashOut=0, sales=0, bills=0;
    (state.bills||[]).filter(b=>sameDay(b.createdAt)).forEach(b=>{ bills++; sales+=num(b.grandTotal); dueGiven+=num(b.dueAmount); (b.payments||[]).forEach(p=>{ if(p.mode==='cash') cashIn+=num(p.amount); else if(p.mode==='upi') upiIn+=num(p.amount); else if(p.mode==='card') cardIn+=num(p.amount); }); });
    (state.expenses||[]).filter(e=>sameDay(e.date||e.createdAt)).forEach(e=>{ cashOut+=num(e.amount); });
    (state.purchases||[]).filter(p=>sameDay(p.createdAt)).forEach(p=>{ cashOut+=num(p.paid); });
    const customerCash=(state.customers||[]).reduce((a,c)=>a+((c.history||[]).filter(h=>h.type==='payment'&&h.mode==='cash'&&sameDay(h.at)).reduce((x,h)=>x+num(h.amount),0)),0);
    cashIn+=customerCash;
    return { date:day, bills, sales, cashIn, upiIn, cardIn, dueGiven, cashOut, expectedCash: cashIn-cashOut };
  }
  function sizeColourStock(products){
    const bySize={}, byColour={}, rows=[];
    (products||[]).forEach(p=>{ const s=String(p.size||'—').trim()||'—'; const c=String(p.colour||p.color||'—').trim()||'—'; const st=num(p.stock);
      bySize[s]=(bySize[s]||0)+st; byColour[c]=(byColour[c]||0)+st;
      rows.push({ id:p.id, name:p.name, size:s, colour:c, stock:st, low: st<=num(p.lowStockAt||5) }); });
    rows.sort((a,b)=>a.stock-b.stock);
    return { bySize, byColour, rows, lowRows: rows.filter(r=>r.low) };
  }
  function supplierOrderText(items, shopName){
    const lines=(items||[]).map((it,i)=> (i+1)+'. '+it.name+(it.size?' ('+it.size+')':'')+' — '+(it.orderQty||10)+' pcs');
    return 'Namaskar, '+(shopName||'amar dokan')+' theke order:\n'+lines.join('\n')+'\nDam ar delivery time janaben. Dhonnobad!';
  }
  function csvEscape(v){ v=String(v==null?'':v); return /[",\n]/.test(v)? '"'+v.replace(/"/g,'""')+'"' : v; }
  function toCSV(headers, rows){ return [headers.join(',')].concat(rows.map(r=>r.map(csvEscape).join(','))).join('\n'); }
  function caPackCSVs(state){
    const salesRows=(state.bills||[]).map(b=>[b.billNo||b.id, String(b.createdAt||'').slice(0,10), b.customerName||'', b.customerPhone||'', num(b.subtotal), num(b.discount), num(b.gstTotal), num(b.grandTotal), num(b.dueAmount), (b.payments||[]).map(p=>p.mode+':'+num(p.amount)).join(' ')]);
    const purchaseRows=(state.purchases||[]).map(p=>[p.id, String(p.createdAt||'').slice(0,10), p.supplierName||'', num(p.total), num(p.paid), num(p.total)-num(p.paid)]);
    const stockRows=(state.products||[]).map(p=>[p.name, p.category||'', p.size||'', p.colour||'', p.barcode||'', num(p.buyPrice), num(p.sellPrice), num(p.stock), num(p.buyPrice)*num(p.stock)]);
    const expenseRows=(state.expenses||[]).map(e=>[String(e.date||e.createdAt||'').slice(0,10), e.category||'', e.note||'', num(e.amount)]);
    const gstTotal=(state.bills||[]).reduce((a,b)=>a+num(b.gstTotal),0);
    const summaryRows=[['Total sales', (state.bills||[]).reduce((a,b)=>a+num(b.grandTotal),0)],['Total GST collected', gstTotal],['Total purchases', (state.purchases||[]).reduce((a,p)=>a+num(p.total),0)],['Total expenses', (state.expenses||[]).reduce((a,e)=>a+num(e.amount),0)],['Stock value at cost', stockRows.reduce((a,r)=>a+r[8],0)],['Total due to collect', (state.customers||[]).reduce((a,c)=>a+num(c.due),0)]];
    return {
      'sales-register.csv': toCSV(['Bill No','Date','Customer','Phone','Subtotal','Discount','GST','Total','Due','Payments'], salesRows),
      'purchases.csv': toCSV(['ID','Date','Supplier','Total','Paid','Due'], purchaseRows),
      'stock.csv': toCSV(['Product','Category','Size','Colour','Barcode','Buy Price','Sell Price','Stock','Stock Value'], stockRows),
      'expenses.csv': toCSV(['Date','Category','Note','Amount'], expenseRows),
      'summary.csv': toCSV(['Item','Amount (INR)'], summaryRows)
    };
  }
  function attendanceSummary(attendance, userId, monthISO){
    const month=String(monthISO||new Date().toISOString().slice(0,7));
    let present=0, absent=0, half=0;
    Object.keys(attendance||{}).forEach(day=>{ if(!day.startsWith(month)) return; const v=(attendance[day]||{})[userId]; if(v==='present') present++; else if(v==='absent') absent++; else if(v==='half') half++; });
    return { present, absent, half, payableDays: present + half*0.5 };
  }
  function shopSlug(name, phone){ return norm(name).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') + '-' + cleanPhone(phone).slice(-4); }

  return { TEMPLATE_COLUMNS, FIELD_MAP, norm, num, uid, genBarcode, autoMatchColumns, mapRows, validateRows, applyImport, parseCSV, computeBill, addMonths, reportSummary, stockValue, lowStock, coinsEarned, coinRedeemValue, extensionDiscount, collectCustomFields, validateExtension, parseContacts, cleanPhone, parseVoiceBill, emiSchedule, emiStatus, applyCoupon, findCoupon, dayCloseCalc, sizeColourStock, supplierOrderText, caPackCSVs, attendanceSummary, shopSlug };
});
