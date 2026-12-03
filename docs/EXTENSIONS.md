# Dokanly Extensions — Developer & Owner Guide

Yes — Dokanly has a full extension option. Open **More → Extensions** in the app.

## Built-in extensions (ON/OFF)
Online Store Website · Customer Coin System · Barcode Scanner · Voice Search ·
Excel Import/Export · WhatsApp Tools · Thermal Printer · Loyalty Stamps · GST & Reports.
Turning one OFF hides/disables that feature everywhere (e.g. OFF Barcode Scanner removes the scan button).

## Custom extensions (no coding)
Tap **+ Add Extension** and choose a type:

| Type | What it does | Example |
|---|---|---|
| Auto Discount | Bill reaches a minimum amount → automatic % off | ₹1000+ → 5% off (Festival Offer) |
| Custom Product Field | Adds an extra field to every product | Fabric, Brand, Batch No, Rack No |
| Menu Link | Adds a button in More that opens a website | Courier tracking, GST portal, your Facebook page |
| Webhook | Sends JSON events to your URL | New bill → your Google Sheet / Telegram / another system |

Webhook events: `billSaved`, `productAdded`, `lowStock`, or all. Payload:
```json
{ "event":"billSaved", "shop":"BAGBUL BASTRALAY", "at":"2026-12-03T10:00:00Z", "data":{ "...bill..." } }
```

Export/import extensions as JSON from the Extensions screen — share an extension file with another shop and they import it in one tap.

### Extension JSON format
```json
[
  {"name":"Festival Offer","type":"autoDiscount","minAmount":1000,"pct":5,"enabled":true},
  {"name":"Fabric Field","type":"customField","fieldLabel":"Fabric","enabled":true},
  {"name":"Courier Tracking","type":"link","url":"https://example.com/track","enabled":true},
  {"name":"Bill to Sheet","type":"webhook","url":"https://example.com/hook","event":"billSaved","enabled":true}
]
```

## Code extensions (for developers editing the source)
Register in any JS file loaded after `js/extensions.js`:
```js
DokanlyExtensions.register({
  id: 'my-extension',
  name: 'My Extension',
  onBillSaved(bill) { /* runs after every saved bill */ },
  onProductAdded(product) { },
  onLowStock(info) { }
});
```
Core logic helpers live in `www/js/core.js` (`extensionDiscount`, `collectCustomFields`, `validateExtension`) and are covered by `tests/test.js`.

## Safety
Custom extensions are declarative data, not arbitrary code — a shared extension file cannot run scripts or steal data. Webhooks only send the event you selected, to the URL you entered.
