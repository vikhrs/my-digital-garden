// Paymento-сервер для ArevChat. Node.js 18+  ·  запуск: node paymento-server.js
// Ключи НЕ хранятся в коде: задайте переменные окружения
//   PAYMENTO_API_KEY     — Ключ API
//   PAYMENTO_SECRET_KEY  — Секретный ключ (для проверки подписи IPN)
//   ALLOWED_ORIGIN       — адрес вашего ArevChat, например https://arevchat.netlify.app (по умолчанию *)
//   PORT                 — порт (по умолчанию 8080)
// В кабинете Paymento укажите IPN URL = https://ВАШ-СЕРВЕР/ipn, метод POST.
const http = require('http'), crypto = require('crypto'), fs = require('fs');
const API_KEY = process.env.PAYMENTO_API_KEY, SECRET = process.env.PAYMENTO_SECRET_KEY;
const ORIGIN = process.env.ALLOWED_ORIGIN || '*', PORT = +process.env.PORT || 8080, DBF = process.env.DB_FILE || 'payments.json';
if (!API_KEY || !SECRET) { console.error('Задайте PAYMENTO_API_KEY и PAYMENTO_SECRET_KEY'); process.exit(1); }
const API = 'https://api.paymento.io/v1';
let db = { orders: {} }; try { db = JSON.parse(fs.readFileSync(DBF, 'utf8')); } catch (e) {}
const save = () => fs.writeFileSync(DBF, JSON.stringify(db));
const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const send = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(o)); };
const body = req => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const AMOUNTS = [5, 10, 25, 50, 100, 500];
async function pm(path, payload) {
  const r = await fetch(API + path, { method: 'POST', headers: { 'Api-key': API_KEY, 'Content-Type': 'application/json', 'Accept': 'text/plain' }, body: JSON.stringify(payload) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { success: false, raw: t }; }
}
async function settle(order) { // Verify вызываем только из обработки IPN
  const j = await pm('/payment/verify', { token: order.token });
  if (j && j.success) { order.status = 'paid'; order.verified = Date.now(); save(); return true; }
  return false;
}
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  try {
    if (req.method === 'POST' && url.pathname === '/create') {
      const b = JSON.parse((await body(req)).toString() || '{}');
      const amount = +b.amount, user = String(b.user || '');
      if (!AMOUNTS.includes(amount) || !/^[a-z0-9_]{3,20}$/.test(user)) return send(res, 400, { error: 'bad request' });
      const orderId = 'ac-' + user + '-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');
      const j = await pm('/payment/request', { fiatAmount: amount.toFixed(2), fiatCurrency: 'USD', ReturnUrl: String(b.ret || ''), orderId, RiskSpeed: 1, additionalData: [{ key: 'user', value: user }, { key: 'rays', value: String(amount) }] });
      const token = j && j.success && String(j.body || '').trim();
      if (!token) return send(res, 502, { error: 'paymento', detail: j });
      db.orders[orderId] = { user, amount, token, status: 'pending', created: Date.now() }; save();
      return send(res, 200, { order: orderId, url: 'https://app.paymento.io/gateway?token=' + token });
    }
    if ((req.method === 'POST' || req.method === 'PUT') && url.pathname === '/ipn') {
      const raw = await body(req);
      const sig = String(req.headers['x-hmac-sha256-signature'] || '').toUpperCase();
      const calc = crypto.createHmac('sha256', SECRET).update(raw).digest('hex').toUpperCase();
      if (sig.length !== calc.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(calc))) return send(res, 401, { error: 'bad signature' });
      const e = JSON.parse(raw.toString()), o = db.orders[e.OrderId];
      if (!o || o.token !== e.Token) return send(res, 200, { ok: true });
      o.last = e.OrderStatus; save();
      send(res, 200, { ok: true });
      if (e.OrderStatus === 7 && o.status !== 'paid') await settle(o);
      else if ([4, 5, 9].includes(e.OrderStatus) && o.status === 'pending') { o.status = 'failed'; save(); }
      return;
    }
    if (req.method === 'GET' && url.pathname === '/status') {
      const o = db.orders[url.searchParams.get('order')];
      return send(res, 200, o ? { status: o.status, amount: o.amount } : { status: 'unknown' });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, 500, { error: String(e.message || e) }); }
}).listen(PORT, () => console.log('Paymento server on :' + PORT));
