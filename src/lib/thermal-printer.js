  /*
 * thermal-printer.js
 * Print bills from a web page to a 2-inch (58 mm) Caysn / AutoReplyPrint-family
 * thermal printer over Bluetooth Low Energy, no app or driver install needed.
 *
 * Works in: Chrome / Edge on Android, Windows, macOS, ChromeOS (HTTPS or localhost),
 * and in the BillQT Android app (through @capacitor-community/bluetooth-le).
 * Does NOT work in: Safari / iPhone / iPad, Firefox (no Web Bluetooth).
 *
 * BLE UUIDs and command bytes were taken from the vendor SDK
 * (autoreplyprint.aar -> NZBleIO / com.lvrenyang.io.Pos).
 */

// ---- Bluetooth ---------------------------------------------------------------

// From the SDK (NZBleIO.class): service + write/notify characteristic.
const CAYSN_SERVICE = 'e7810a71-73ae-499d-8c15-faa9aef0c3f2';
const CAYSN_CHAR    = 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f';

// Other services commonly used by cheap 58 mm BLE printers, tried as a fallback.
const FALLBACK_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
];

// The Android app (Capacitor): its WebView has no Web Bluetooth, so the same printer is reached through the
// @capacitor-community/bluetooth-le plugin (Android's own Bluetooth). Same services, characteristic and 20-byte chunks.
const isNativeApp = () => typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
let bleReady = null;
function nativeBle() {
  if (!bleReady) {
    bleReady = import('@capacitor-community/bluetooth-le')
      .then(async ({ BleClient }) => {
        // Android 12+: no location permission needed (AndroidManifest.xml says neverForLocation)
        await BleClient.initialize({ androidNeverForLocation: true });
        return BleClient;
      })
      .catch((err) => { bleReady = null; throw err; });   // e.g. permission refused: ask again next time
  }
  return bleReady;
}
const sameUuid = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
// Generic Access / Generic Attribute / Device Information: never the printer's data channel
const NOT_PRINTER_SERVICES = ['00001800', '00001801', '0000180a'];

export class ThermalPrinter {
  constructor({ chunkSize = 20, chunkDelayMs = 0 } = {}) {
    this.device = null;              // web: BluetoothDevice; app: { id, name, native: true }
    this.char = null;                // web: BluetoothRemoteGATTCharacteristic; app: { service, uuid, properties }
    this.chunkSize = chunkSize;      // SDK uses 20 bytes (safe for every phone)
    this.chunkDelayMs = chunkDelayMs;
    this.onDisconnect = null;
    this._linked = false;            // app only: the Bluetooth link is up
  }

  static isSupported() {
    if (isNativeApp()) return true;
    return typeof navigator !== 'undefined' && !!navigator.bluetooth;
  }

  static isNativeApp() { return isNativeApp(); }

  get connected() {
    if (this.device?.native) return !!(this._linked && this.char);
    return !!(this.device && this.device.gatt && this.device.gatt.connected && this.char);
  }

  /** App only: use a printer chosen earlier (its saved id) without showing the list again. */
  restore({ id, name } = {}) {
    if (!isNativeApp() || !id) return false;
    this.device = { id, name: name || 'Printer', native: true };
    return true;
  }

  /** Must be called from a click/tap handler. Shows the browser's (or the app's) device picker. */
  async connect({ showAllDevices = false } = {}) {
    if (!ThermalPrinter.isSupported()) {
      throw new Error('Web Bluetooth is not available. Use Chrome or Edge (not Safari/iPhone) over HTTPS.');
    }
    const services = [CAYSN_SERVICE, ...FALLBACK_SERVICES];

    if (isNativeApp()) {
      const ble = await nativeBle();
      if (!(await ble.isEnabled())) {
        try { await ble.requestEnable(); } catch (_) { /* refused */ }
        if (!(await ble.isEnabled())) throw new Error('Bluetooth is off');
      }
      const picked = await ble.requestDevice(showAllDevices ? { optionalServices: services } : { services, optionalServices: services });
      if (this.device?.native && this._linked && this.device.id !== picked.deviceId) await this.disconnect().catch(() => {});
      this.device = { id: picked.deviceId, name: picked.name || 'Printer', native: true };
      await this._attach();
      return this.device.name;
    }

    const options = showAllDevices
      ? { acceptAllDevices: true, optionalServices: services }
      : { filters: services.map(s => ({ services: [s] })), optionalServices: services };

    this.device = await navigator.bluetooth.requestDevice(options);
    this.device.addEventListener('gattserverdisconnected', () => {
      this.char = null;
      if (this.onDisconnect) this.onDisconnect();
    });
    await this._attach();
    return this.device.name || 'Printer';
  }

  /** Reconnect to the last picked printer without showing the picker again. */
  async reconnect() {
    if (!this.device) throw new Error('No printer selected yet.');
    if (!this.connected) await this._attach();
  }

  async disconnect() {
    if (this.device?.native) {
      const id = this.device.id;
      this._linked = false;
      this.char = null;
      const ble = await nativeBle();
      await ble.disconnect(id);
      return;
    }
    if (this.device && this.device.gatt.connected) this.device.gatt.disconnect();
    this.char = null;
  }

  async _attach() {
    if (this.device?.native) return this._attachNative();
    const server = await this.device.gatt.connect();

    // 1) Preferred: the exact service/characteristic from the vendor SDK.
    try {
      const svc = await server.getPrimaryService(CAYSN_SERVICE);
      this.char = await svc.getCharacteristic(CAYSN_CHAR);
      return;
    } catch (_) { /* fall through */ }

    // 2) Fallback: first writable characteristic on any known printer service.
    for (const uuid of FALLBACK_SERVICES) {
      try {
        const svc = await server.getPrimaryService(uuid);
        for (const c of await svc.getCharacteristics()) {
          if (c.properties.writeWithoutResponse || c.properties.write) {
            this.char = c;
            return;
          }
        }
      } catch (_) { /* try next */ }
    }
    throw new Error('Connected, but no printer write channel was found on this device.');
  }

  async _attachNative() {
    const ble = await nativeBle();
    const id = this.device.id;
    this.char = null;
    await ble.connect(id, () => {
      this._linked = false;
      this.char = null;
      if (this.onDisconnect) this.onDisconnect();
    }, { timeout: 12000 });
    this._linked = true;
    try { await ble.requestConnectionPriority(id, 1); } catch (_) { /* high priority = faster printing, optional */ }

    const list = await ble.getServices(id);
    const writable = (c) => c.properties.writeWithoutResponse || c.properties.write;
    const use = (svc, c) => { this.char = { service: svc.uuid, uuid: c.uuid, properties: c.properties }; };

    // 1) Preferred: the exact service/characteristic from the vendor SDK.
    const caysn = list.find(s => sameUuid(s.uuid, CAYSN_SERVICE));
    const caysnChar = caysn?.characteristics.find(c => sameUuid(c.uuid, CAYSN_CHAR));
    if (caysnChar) return use(caysn, caysnChar);
    // 2) The known printer services, then any other service with a writable characteristic.
    const known = FALLBACK_SERVICES.map(u => list.find(s => sameUuid(s.uuid, u))).filter(Boolean);
    const others = list.filter(s => !known.includes(s) && !NOT_PRINTER_SERVICES.some(p => String(s.uuid).toLowerCase().startsWith(p)));
    for (const svc of [...known, ...others]) {
      const c = svc.characteristics.find(writable);
      if (c) return use(svc, c);
    }
    await ble.disconnect(id).catch(() => {});
    this._linked = false;
    throw new Error('Connected, but no printer write channel was found on this device.');
  }

  /** Send raw bytes (Uint8Array) to the printer. */
  async write(bytes) {
    if (!this.connected) await this.reconnect();
    const c = this.char;
    const noResp = c.properties.writeWithoutResponse;
    const ble = this.device?.native ? await nativeBle() : null;
    for (let i = 0; i < bytes.length; i += this.chunkSize) {
      const part = bytes.slice(i, i + this.chunkSize);
      if (ble) {
        const view = new DataView(part.buffer, part.byteOffset, part.byteLength);
        if (noResp) await ble.writeWithoutResponse(this.device.id, c.service, c.uuid, view);
        else await ble.write(this.device.id, c.service, c.uuid, view);
      }
      else if (noResp && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(part);
      else if (c.writeValueWithResponse) await c.writeValueWithResponse(part);
      else await c.writeValue(part);
      if (this.chunkDelayMs) await new Promise(r => setTimeout(r, this.chunkDelayMs));
    }
  }

  async print(receiptOrBytes) {
    const bytes = receiptOrBytes instanceof Uint8Array ? receiptOrBytes : receiptOrBytes.build();
    await this.write(bytes);
  }
}

// ---- ESC/POS receipt builder ------------------------------------------------
// Byte sequences match what the vendor SDK (com.lvrenyang.io.Pos) emits.

const ESC = 0x1b, GS = 0x1d, FS = 0x1c, LF = 0x0a, CR = 0x0d;

export class Receipt {
  /**
   * @param {object} o
   * @param {number} o.width      characters per line (58 mm Font A = 32)
   * @param {number} o.dots       printable dots per line (58 mm = 384)
   * @param {boolean} o.utf8      switch the printer to UTF-8 mode (Caysn command)
   */
  constructor({ width = 32, dots = 384, utf8 = false } = {}) {
    this.width = width;
    this.dots = dots;
    this.utf8 = utf8;
    this.buf = [];
    this.init();
  }

  _push(...b) { for (const x of b) this.buf.push(x & 0xff); return this; }
  _bytes(arr) { for (const x of arr) this.buf.push(x & 0xff); return this; }
  _encode(text) {
    if (this.utf8) return new TextEncoder().encode(text);
    // Plain ASCII; replace anything else with '?'. Use Rs. instead of the rupee sign.
    const out = [];
    for (const ch of text.replace(/₹/g, 'Rs.')) {
      const code = ch.charCodeAt(0);
      out.push(code < 128 ? code : 0x3f);
    }
    return out;
  }

  init() {
    this._push(ESC, 0x40);                          // ESC @  reset
    if (this.utf8) this._push(FS, 0x26, ESC, 0x39, 0x01); // FS & + ESC 9 1 -> UTF-8 (from SDK)
    return this;
  }

  align(a = 'left') {                                // ESC a n
    return this._push(ESC, 0x61, { left: 0, center: 1, right: 2 }[a] ?? 0);
  }
  bold(on = true)       { return this._push(ESC, 0x45, on ? 1 : 0); }   // ESC E n
  underline(n = 1)      { return this._push(ESC, 0x2d, n); }            // ESC - n (0,1,2)
  invert(on = true)     { return this._push(GS, 0x42, on ? 1 : 0); }    // GS B n
  /** w,h: 1..8 multiplier */
  size(w = 1, h = 1)    { return this._push(GS, 0x21, ((w - 1) << 4) | (h - 1)); } // GS ! n
  font(small = false)   { return this._push(ESC, 0x4d, small ? 1 : 0); } // ESC M n
  density(n = 8)        { return this._push(GS, 0x7c, n); }             // GS | n (some models)

  text(str = '')        { return this._bytes(this._encode(str)); }
  line(str = '')        { return this.text(str)._push(CR, LF); }
  feed(n = 1)           { for (let i = 0; i < n; i++) this._push(CR, LF); return this; }
  /** Feed exactly n dots of paper (ESC J n; 8 dots = 1 mm on a 203 dpi printer), for gaps smaller than a line. */
  feedDots(n = 8)       { const d = Math.max(0, Math.min(255, Math.round(n))); return d ? this._push(ESC, 0x4a, d) : this; }

  /** Width in characters at the current text size (call with your size multiplier). */
  cols(mult = 1) { return Math.floor(this.width / mult); }

  /** Dashed separator line. */
  hr(ch = '-', mult = 1) { return this.line(ch.repeat(this.cols(mult))); }

  /** "Left ............ Right" on one line. */
  row(left, right, mult = 1) {
    const w = this.cols(mult);
    left = String(left); right = String(right);
    if (left.length + right.length + 1 > w) left = left.slice(0, Math.max(0, w - right.length - 1));
    return this.line(left + ' '.repeat(w - left.length - right.length) + right);
  }

  /**
   * Item table row: name | qty | amount. Long names wrap onto the next line.
   * Column widths default to 32-char paper: 18 | 5 | 9.
   */
  item(name, qty, amount, widths = [18, 5, 9]) {
    const [wn, wq, wa] = widths;
    const parts = wrapWords(String(name), wn, wn - 2);
    this.line(parts[0].padEnd(wn) + String(qty).padStart(wq) + String(amount).padStart(wa));
    for (const p of parts.slice(1)) this.line('  ' + p);
    return this;
  }

  /** Code128 barcode. Matches SDK: GS w, GS h, GS f, GS H, GS k 73 n data */
  barcode(data, { height = 60, unitWidth = 2, hri = 2 } = {}) {
    const d = this._encode(String(data));
    return this._push(GS, 0x77, unitWidth, GS, 0x68, height, GS, 0x66, 0x00, GS, 0x48, hri,
                      GS, 0x6b, 0x49, d.length)._bytes(d)._push(CR, LF);
  }

  /** QR code using standard Epson GS ( k commands (same bytes as SDK POS_EPSON_SetQRCode). */
  qr(data, { size = 6, ec = 'M' } = {}) {
    const d = new TextEncoder().encode(String(data));
    const ecl = { L: 0x30, M: 0x31, Q: 0x32, H: 0x33 }[ec] ?? 0x31;
    const len = d.length + 3;
    this._push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size);          // module size
    this._push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, ecl);           // error correction
    this._push(GS, 0x28, 0x6b, len & 0xff, len >> 8, 0x31, 0x50, 0x30)._bytes(d); // store
    this._push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);          // print
    return this._push(CR, LF);
  }

  /**
   * Print an image (logo, or text in any language rendered to a canvas).
   * Accepts a <canvas>, <img> (loaded), or ImageBitmap. Uses GS v 0 raster.
   */
  image(src, { maxWidth = this.dots, threshold = 160 } = {}) {
    const sw = src.width, sh = src.height;
    const w = Math.min(maxWidth, sw);
    const h = Math.round(sh * (w / sw));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const bw = Math.ceil(w / 8);
    this._push(GS, 0x76, 0x30, 0x00, bw & 0xff, bw >> 8, h & 0xff, h >> 8);
    for (let y = 0; y < h; y++) {
      for (let bx = 0; bx < bw; bx++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = bx * 8 + bit;
          if (x < w) {
            const i = (y * w + x) * 4;
            const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
            if (lum < threshold && px[i + 3] > 128) byte |= 0x80 >> bit;
          }
        }
        this.buf.push(byte);
      }
    }
    return this;
  }

  /** Render a line of any-language text (Hindi, Gujarati, ₹ ...) as an image. */
  textAsImage(str, { fontPx = 24, font = 'sans-serif', align = 'left', bold = false } = {}) {
    const cv = document.createElement('canvas');
    cv.width = this.dots; cv.height = Math.ceil(fontPx * 1.4);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#000';
    ctx.font = `${bold ? 'bold ' : ''}${fontPx}px ${font}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    const x = align === 'center' ? cv.width / 2 : align === 'right' ? cv.width : 0;
    ctx.fillText(str, x, cv.height / 2);
    return this.image(cv);
  }

  cut()                 { return this._push(GS, 0x56, 0x42, 0x00); }   // GS V 66 0 (SDK)
  beep(times = 1, t = 5){ return this._push(ESC, 0x42, times, t); }    // ESC B n t (SDK)
  drawer(pin = 0)       { return this._push(ESC, 0x70, pin, 0x64, 0x64); } // ESC p (SDK)

  build() { return Uint8Array.from(this.buf); }
}

/** Word-wrap: first line up to `first` chars, following lines up to `rest` chars. */
export function wrapWords(text, first, rest) {
  const lines = [];
  let cur = '', limit = first;
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > limit) {            // hard-split very long words
      if (cur) { lines.push(cur); cur = ''; limit = rest; }
      lines.push(word.slice(0, limit)); word = word.slice(limit); limit = rest;
    }
    if (!cur) cur = word;
    else if (cur.length + 1 + word.length <= limit) cur += ' ' + word;
    else { lines.push(cur); cur = word; limit = rest; }
  }
  if (cur || !lines.length) lines.push(cur);
  return lines;
}

// ---- Convenience: build a bill from plain data ------------------------------

/**
 * @param {object} bill
 *   { shop, address, phone, gstin, billNo, date, items:[{name, qty, price}],
 *     taxPercent, discount, paid, footer, qr }
 */
export function buildBill(bill, opts = {}) {
  const r = new Receipt(opts);
  const money = n => (Math.round(n * 100) / 100).toFixed(2);

  r.align('center').bold(true).size(2, 2).line(bill.shop || 'My Shop').size(1, 1).bold(false);
  if (bill.address) r.line(bill.address);
  if (bill.phone) r.line('Ph: ' + bill.phone);
  if (bill.gstin) r.line('GSTIN: ' + bill.gstin);
  r.align('left').hr();
  if (bill.billNo) r.row('Bill No: ' + bill.billNo, '');
  r.row('Date: ' + (bill.date || new Date().toLocaleString('en-IN')), '');
  r.hr();
  r.bold(true).item('Item', 'Qty', 'Amount').bold(false);
  r.hr();

  let subtotal = 0;
  for (const it of bill.items || []) {
    const amt = it.qty * it.price;
    subtotal += amt;
    r.item(it.name, it.qty, money(amt));
  }
  r.hr();
  r.row('Subtotal', money(subtotal));
  let total = subtotal;
  if (bill.discount) { r.row('Discount', '-' + money(bill.discount)); total -= bill.discount; }
  if (bill.taxPercent) {
    const tax = total * bill.taxPercent / 100;
    r.row(`Tax ${bill.taxPercent}%`, money(tax));
    total += tax;
  }
  r.bold(true).size(1, 2).row('TOTAL', 'Rs.' + money(total)).size(1, 1).bold(false);
  if (bill.paid != null) {
    r.row('Paid', money(bill.paid));
    r.row('Change', money(bill.paid - total));
  }
  r.hr();
  if (bill.qr) r.align('center').qr(bill.qr, { size: 5 });
  r.align('center').line(bill.footer || 'Thank you! Visit again.');
  r.feed(3).cut();
  return r;
}
