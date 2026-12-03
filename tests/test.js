/* Dokanly tests — run: npm test (needs: npm install xlsx) */
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const Core=require('../www/js/core.js');
let passed=0, failed=0;
function test(name,fn){ try{ fn(); console.log('PASS',name); passed++; }catch(e){ console.log('FAIL',name,'—',e.message); failed++; } }

/* --- Excel import with a real sample .xlsx file --- */
const XLSX=require('xlsx');
const samplePath=path.join(__dirname,'sample-products.xlsx');
if(!fs.existsSync(samplePath)){ /* generate the sample (CI has no binary file) */
  const headers=["Product Name","Category","Size","Colour","Barcode","IMEI/Serial","Buying Price","Selling Price","MRP","Stock Qty","Unit","Warranty (months)","GST %"];
  const data=[headers,
   ["Cotton Saree","Saree","","Red","8901001","",350,499,699,20,"pc",0,5],
   ["Georgette Saree","Saree","","Purple","8901002","",280,399,599,15,"pc",0,5],
   ["Mens Kurta","Kurta","L","White","8901003","",420,650,899,12,"pc",0,5],
   ["No Price Item","Kurta","M","Blue","8901004","",200,"",399,5,"pc",0,5],
   ["Duplicate Barcode Item","Saree","","Green","8901001","",300,450,599,8,"pc",0,5],
   ["Auto Barcode Blouse","Blouse","32","Black","","",120,199,299,30,"pc",0,5],
   ["Smart Watch","Electronics","","Black","8901007","IMEI123456789012",900,1499,1999,6,"pc",12,18]];
  const ws=XLSX.utils.aoa_to_sheet(data); const wb2=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb2,ws,'Products'); XLSX.writeFile(wb2,samplePath);
}
test('sample xlsx exists',()=>assert.ok(fs.existsSync(samplePath),'sample generation failed'));
const wb=XLSX.readFile(samplePath);
const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''});
const headers=Object.keys(rows[0]);
test('auto column matching',()=>{ const m=Core.autoMatchColumns(headers); assert.strictEqual(m.name,'Product Name'); assert.strictEqual(m.sellPrice,'Selling Price'); assert.strictEqual(m.barcode,'Barcode'); });
const mapping=Core.autoMatchColumns(headers);
const validated=Core.validateRows(Core.mapRows(rows,mapping),[]);
test('preview highlights errors (missing price, duplicate barcode)',()=>{
  assert.ok(validated.some(r=>r._errors.join(' ').includes('Missing selling price')),'expected a missing-price error');
  assert.ok(validated.some(r=>r._errors.join(' ').includes('Duplicate barcode')),'expected a duplicate-barcode error');
});
test('import: skip duplicates, auto barcode, auto categories',()=>{
  const res=Core.applyImport(validated,[],'skip',0);
  assert.ok(res.added>=3,'added='+res.added);
  assert.ok(res.errors>=2,'errors='+res.errors);
  assert.ok(res.products.every(p=>p.barcode),'every product has a barcode');
  assert.ok(res.categories.length>=2,'categories auto-created: '+res.categories);
});
test('import: update-stock strategy adds stock',()=>{
  const first=Core.applyImport(validated,[],'skip',0);
  const again=Core.applyImport(validated,first.products,'updateStock',100);
  assert.ok(again.updated>=1,'updated='+again.updated);
});
test('CSV import parsing',()=>{
  const csv='Product Name,Selling Price,Stock Qty\nTest Saree,499,10\n';
  const parsed=Core.parseCSV(csv); assert.strictEqual(parsed.rows[0]['Product Name'],'Test Saree');
});

/* --- Billing --- */
test('bill totals with discount % and GST',()=>{
  const c=Core.computeBill([{name:'Saree',sellPrice:500,buyPrice:300,gstPct:5,qty:2}],{gstOn:true,discountType:'pct',discountValue:10});
  assert.strictEqual(c.subtotal,1000); assert.strictEqual(c.discount,100); assert.strictEqual(c.gstTotal,50); assert.strictEqual(c.grandTotal,950); assert.strictEqual(c.profit,300);
});
test('bill with GST off and ₹ discount',()=>{
  const c=Core.computeBill([{name:'Kurti',sellPrice:300,buyPrice:200,gstPct:5,qty:1}],{gstOn:false,discountType:'amt',discountValue:50});
  assert.strictEqual(c.gstTotal,0); assert.strictEqual(c.grandTotal,250);
});
test('warranty end date',()=>assert.strictEqual(Core.addMonths('2026-12-03',12),'2027-12-03'));

/* --- Reports / stock --- */
test('report summary',()=>{
  const bills=[{date:'2026-12-03T10:00:00',grandTotal:950,profit:300,payments:{cash:950,upi:0,card:0,due:0},lines:[{name:'Saree',qty:2}]},
               {date:'2026-12-03T12:00:00',grandTotal:250,profit:50,payments:{cash:0,upi:250,card:0,due:0},lines:[{name:'Kurti',qty:1}]}];
  const r=Core.reportSummary(bills,'2026-12-03','2026-12-03');
  assert.strictEqual(r.sales,1200); assert.strictEqual(r.billCount,2); assert.strictEqual(r.top[0].name,'Saree');
});
test('stock value and low stock',()=>{
  const ps=[{buyPrice:100,stock:10,lowStockAt:5},{buyPrice:50,stock:3,lowStockAt:5}];
  assert.strictEqual(Core.stockValue(ps),1150); assert.strictEqual(Core.lowStock(ps).length,1);
});
test('coin system: earn per ₹100 + product bonus',()=>{
  const cfg={enabled:true,perHundred:5,valuePerCoin:0.5,maxRedeemPct:50,minRedeem:20};
  assert.strictEqual(Core.coinsEarned([{qty:2,coinBonus:10}],1000,cfg), 50+20);
});
test('coin system: redeem capped at % of bill',()=>{
  const cfg={enabled:true,perHundred:5,valuePerCoin:0.5,maxRedeemPct:50,minRedeem:20};
  assert.strictEqual(Core.coinRedeemValue(1000,cfg,400), 200);
  const c=Core.computeBill([{name:'Saree',sellPrice:400,buyPrice:200,gstPct:0,qty:1}],{gstOn:false,coinRedeemValue:200});
  assert.strictEqual(c.grandTotal,200); assert.strictEqual(c.coinDiscount,200);
});
test('extensions: auto discount picks best rule',()=>{
  const exts=[{type:'autoDiscount',minAmount:1000,pct:5,enabled:true},{type:'autoDiscount',minAmount:2000,pct:10,enabled:true},{type:'autoDiscount',minAmount:500,pct:50,enabled:false}];
  assert.strictEqual(Core.extensionDiscount(2500,exts).amount,250);
  assert.strictEqual(Core.extensionDiscount(900,exts).amount,0);
});
test('extensions: custom fields + validation',()=>{
  assert.deepStrictEqual(Core.collectCustomFields([{id:'e1',type:'customField',fieldLabel:'Fabric',enabled:true}]),[{key:'e1',label:'Fabric'}]);
  assert.ok(Core.validateExtension({name:'x',type:'link',url:'notaurl'}).length>0);
  assert.strictEqual(Core.validateExtension({name:'x',type:'link',url:'https://example.com'}).length,0);
});
test('contacts import: vCard and CSV parsing',()=>{
  const vcf='BEGIN:VCARD\nVERSION:3.0\nFN:Rahim Uddin\nTEL;TYPE=CELL:+91 98765 43210\nEND:VCARD\nBEGIN:VCARD\nFN:Karim\nTEL:9123456780\nEND:VCARD';
  const v=Core.parseContacts(vcf);
  assert.strictEqual(v.length,2); assert.strictEqual(v[0].name,'Rahim Uddin'); assert.strictEqual(v[0].phone,'9876543210');
  const csv='Name,Phone\nSita Devi,9000011111\nSita Devi,9000011111\n';
  const c=Core.parseContacts(csv);
  assert.strictEqual(c.length,1); assert.strictEqual(c[0].phone,'9000011111');
});
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed?1:0);
