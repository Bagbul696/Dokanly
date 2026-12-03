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

  return { TEMPLATE_COLUMNS, FIELD_MAP, norm, num, uid, genBarcode, autoMatchColumns, mapRows, validateRows, applyImport, parseCSV, computeBill, addMonths, reportSummary, stockValue, lowStock, coinsEarned, coinRedeemValue, extensionDiscount, collectCustomFields, validateExtension, parseContacts, cleanPhone };
});
