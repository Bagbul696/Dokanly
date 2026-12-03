/* Dokanly — Extension system
   Built-in extensions can be enabled/disabled in More → Extensions.
   Custom extensions are safe, declarative (no arbitrary code):
     - link:        adds a menu button that opens a URL
     - webhook:     POSTs JSON events (billSaved, productAdded, lowStock) to your URL
     - customField: adds an extra field to the product form
     - autoDiscount:automatic % discount when the bill reaches a minimum amount
   Developers editing the source can also register code extensions:
     DokanlyExtensions.register({id:'my-ext', name:'My Extension', onBillSaved(bill){...}});
*/
(function(){
'use strict';
const BUILTINS=[
 {id:'online-store',icon:'🌐',name:'Online Store Website',desc:'Shopify-style storefront from your products, WhatsApp ordering.',builtIn:true},
 {id:'coin-system',icon:'🪙',name:'Customer Coin System',desc:'Customers earn coins on purchase and redeem them for discounts.',builtIn:true},
 {id:'barcode-scanner',icon:'📷',name:'Barcode Scanner',desc:'Scan barcodes with the phone camera during billing.',builtIn:true},
 {id:'voice-search',icon:'🎤',name:'Voice Search',desc:'Find products by speaking the name (Bangla / English).',builtIn:true},
 {id:'excel-import',icon:'📥',name:'Excel Import / Export',desc:'Import products from Excel/CSV with column matching and error preview.',builtIn:true},
 {id:'whatsapp-tools',icon:'💬',name:'WhatsApp Tools',desc:'Share bills and send Bangla due reminders on WhatsApp.',builtIn:true},
 {id:'thermal-printer',icon:'🖨️',name:'Thermal Printer (58/80mm)',desc:'Print bills and barcode labels on thermal / A4 printers.',builtIn:true},
 {id:'loyalty-stamps',icon:'🎁',name:'Loyalty Stamps',desc:'1 stamp per purchase; gift on the 6th purchase.',builtIn:true},
 {id:'gst-reports',icon:'📊',name:'GST & Reports',desc:'GST on bills, day/week/month reports, PDF & Excel export.',builtIn:true}
];
const codeExtensions=[];
function settings(){ return (window.BBStore && BBStore.state && BBStore.state.settings) || {}; }
function isEnabled(id){ const ex=settings().extensions||{}; if(id==='coin-system') return (settings().coins||{}).enabled!==false && ex[id]!==false; return ex[id]!==false; }
function customExtensions(){ return settings().customExtensions||[]; }
function emit(event,payload){
  /* code extensions */
  codeExtensions.forEach(ext=>{ try{ const fn=ext['on'+event.charAt(0).toUpperCase()+event.slice(1)]; if(typeof fn==='function') fn(payload); }catch(e){ console.warn('extension',ext.id,e); } });
  /* webhook extensions */
  customExtensions().filter(e=>e.enabled!==false && e.type==='webhook' && (e.event===event||e.event==='all')).forEach(ext=>{
    try{ fetch(ext.url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event,shop:settings().shopName,at:new Date().toISOString(),data:payload})}).catch(()=>{}); }catch(e){}
  });
}
window.DokanlyExtensions={ BUILTINS, isEnabled, customExtensions, emit,
  register(def){ if(def&&def.id) codeExtensions.push(def); },
  all(){ return BUILTINS.concat(customExtensions().map(e=>Object.assign({icon:'🧩'},e))); }
};
})();
