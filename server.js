/* ===== Melt & Mail — website + admin server =====
 * No external packages needed. Run:  node server.js
 * Website:      http://localhost:8000
 * Admin portal: http://localhost:8000/admin/
 *
 * Reset the admin password:  node server.js --reset-password
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 8000;
const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const UPLOADS = path.join(ROOT, "assets", "uploads");
const SESSION_HOURS = 8;
const MAX_BODY = 6 * 1024 * 1024; // 6 MB (images are sent as base64)

fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

/* ---------- tiny JSON "database" ---------- */
const file = (name) => path.join(DATA, name + ".json");
function load(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), "utf8")); } catch { return fallback; }
}
function save(name, value) {
  const tmp = file(name) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file(name));
}

const DEFAULT_PRODUCTS = [
  { id: "classic-milk", name: "Classic Milk Chocolate", size: "80g bar", price: 249, mrp: 299, img: "assets/box-cut.png", box: true, badge: "BESTSELLER", cat: "bars", featured: true, visible: true,
    desc: "Smooth, creamy milk chocolate with a QR stamp to carry your message." },
  { id: "dark-70", name: "Dark 70% Cocoa", size: "80g bar", price: 279, mrp: 329, img: "assets/box-cut.png", box: true, badge: "NEW", cat: "bars", featured: true, visible: true,
    desc: "Bold single-origin dark chocolate for the grown-up love letters." },
  { id: "hazelnut", name: "Hazelnut Crunch", size: "80g bar", price: 299, mrp: 349, img: "assets/choc.png", badge: "", cat: "bars", featured: true, visible: true,
    desc: "Roasted hazelnut pieces folded into silky milk chocolate." },
  { id: "salted-caramel", name: "Salted Caramel", size: "80g bar", price: 299, mrp: 349, img: "assets/choc.png", badge: "", cat: "bars", featured: true, visible: true,
    desc: "Golden caramel with a pinch of sea salt. Sweet words, sweeter bites." },
  { id: "love-letter", name: "Love Letter Gift Box", size: "3 × 80g bars", price: 749, mrp: 897, img: "assets/box-cut.png", box: true, badge: "GIFT", cat: "gifts", featured: false, visible: true,
    desc: "Three bars, three messages. A box full of things you never said out loud." },
  { id: "celebration", name: "Celebration Pack", size: "6 × 80g bars", price: 1399, mrp: 1794, img: "assets/choc.png", badge: "SAVE 22%", cat: "gifts", featured: false, visible: true,
    desc: "Birthdays, weddings, farewells. Six bars ready for six people." },
];
const DEFAULT_SETTINGS = {
  announcements: ["FREE DELIVERY ON ORDERS ABOVE ₹499", "EVERY BAR CARRIES A MESSAGE", "SCAN · UPLOAD · SHARE A MEMORY", "PIN-PROTECTED PRIVATE MESSAGES"],
  freeDeliveryAbove: 499,
  deliveryFee: 49,
  email: "hello@meltandmail.com",
  phone: "+91 00000 00000",
  instagram: "@meltandmail",
};
if (!fs.existsSync(file("products"))) save("products", DEFAULT_PRODUCTS);
if (!fs.existsSync(file("settings"))) save("settings", DEFAULT_SETTINGS);
if (!fs.existsSync(file("orders"))) save("orders", []);

/* ---------- admin account ---------- */
function hashPassword(pw, salt = crypto.randomBytes(16).toString("hex")) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString("hex") };
}
function checkPassword(pw, acct) {
  const h = crypto.scryptSync(String(pw), acct.salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(acct.hash, "hex"));
}
function createAdmin(username = "admin") {
  const password = crypto.randomBytes(9).toString("base64").replace(/[+/=]/g, "x");
  save("admin", { username, ...hashPassword(password) });
  console.log("\n================ ADMIN LOGIN ================");
  console.log("  Username: " + username);
  console.log("  Password: " + password);
  console.log("  Save this now. Only a scrambled version is stored.");
  console.log("=============================================\n");
}
if (process.argv.includes("--reset-password")) {
  createAdmin(load("admin", {}).username || "admin");
  process.exit(0);
}
if (!fs.existsSync(file("admin"))) createAdmin();

/* ---------- sessions & login rate limit ---------- */
const sessions = new Map(); // token -> expires
const attempts = new Map(); // ip -> {count, until}
function newSession() {
  const t = crypto.randomBytes(32).toString("hex");
  sessions.set(t, Date.now() + SESSION_HOURS * 3600e3);
  return t;
}
function getCookie(req, name) {
  const m = (req.headers.cookie || "").match(new RegExp("(?:^|; )" + name + "=([^;]+)"));
  return m ? m[1] : null;
}
function isAdmin(req) {
  const t = getCookie(req, "mm_admin");
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}

/* ---------- helpers ---------- */
function send(res, status, body, headers = {}) {
  const isObj = typeof body === "object";
  res.writeHead(status, { "Content-Type": isObj ? "application/json; charset=utf-8" : "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error("File too large (max 4 MB image)."), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); }
      catch { reject(Object.assign(new Error("Invalid JSON"), { status: 400 })); }
    });
    req.on("error", reject);
  });
}
const str = (v, max = 300) => String(v ?? "").trim().slice(0, max);
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN; };
const slug = (s) => str(s, 80).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "product";

function cleanProduct(input, existingIds, keepId) {
  const p = {
    name: str(input.name, 80),
    size: str(input.size, 40),
    price: num(input.price),
    mrp: input.mrp === "" || input.mrp == null ? null : num(input.mrp),
    cat: ["bars", "gifts"].includes(input.cat) ? input.cat : "bars",
    badge: str(input.badge, 20).toUpperCase(),
    desc: str(input.desc, 400),
    img: str(input.img, 200),
    box: !!input.box,
    featured: !!input.featured,
    visible: input.visible !== false,
  };
  if (!p.name) throw Object.assign(new Error("Product name is required."), { status: 400 });
  if (!Number.isFinite(p.price) || p.price <= 0) throw Object.assign(new Error("Enter a valid price."), { status: 400 });
  if (p.mrp !== null && !Number.isFinite(p.mrp)) throw Object.assign(new Error("Enter a valid MRP, or leave it empty."), { status: 400 });
  if (!/^assets\/[\w\-./]+\.(png|jpe?g|webp|gif|svg)$/i.test(p.img) || p.img.includes("..")) p.img = "assets/box-cut.png";
  if (keepId) p.id = keepId;
  else {
    let id = slug(p.name), n = 2;
    while (existingIds.includes(id)) id = slug(p.name) + "-" + n++;
    p.id = id;
  }
  return p;
}

/* ---------- API ---------- */
async function api(req, res, url) {
  const route = req.method + " " + url.pathname;
  const ip = req.socket.remoteAddress;

  /* public */
  if (route === "GET /api/products") return send(res, 200, load("products", []).filter((p) => p.visible !== false));
  if (route === "GET /api/settings") return send(res, 200, load("settings", DEFAULT_SETTINGS));

  if (route === "POST /api/orders") {
    const b = await readBody(req);
    const products = load("products", []);
    const settings = load("settings", DEFAULT_SETTINGS);
    const items = (Array.isArray(b.items) ? b.items : []).map((i) => {
      const p = products.find((x) => x.id === i.id && x.visible !== false);
      const qty = Math.min(99, Math.max(0, parseInt(i.qty, 10) || 0));
      return p && qty ? { id: p.id, name: p.name, price: p.price, qty } : null;
    }).filter(Boolean);
    if (!items.length) return send(res, 400, { error: "Your cart is empty." });
    const c = b.customer || {};
    const customer = { name: str(c.name, 80), phone: str(c.phone, 20), email: str(c.email, 120), address: str(c.address, 400), city: str(c.city, 60), zip: str(c.zip, 10) };
    if (!customer.name || !customer.address || !customer.city || customer.phone.replace(/\D/g, "").length < 10 || !/^\d{6}$/.test(customer.zip))
      return send(res, 400, { error: "Please complete your delivery details." });
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    const delivery = subtotal >= settings.freeDeliveryAbove ? 0 : settings.deliveryFee;
    const order = { id: "MM" + Date.now().toString().slice(-8) + crypto.randomBytes(1).toString("hex").toUpperCase(), items, subtotal, delivery, total: subtotal + delivery,
      pay: b.pay === "COD" ? "COD" : "UPI", customer, status: "New", createdAt: new Date().toISOString() };
    const orders = load("orders", []);
    orders.unshift(order);
    save("orders", orders);
    return send(res, 201, { id: order.id, total: order.total });
  }

  /* auth */
  if (route === "POST /api/admin/login") {
    const a = attempts.get(ip);
    if (a && a.until > Date.now() && a.count >= 5) return send(res, 429, { error: "Too many attempts. Try again in 15 minutes." });
    const b = await readBody(req);
    const acct = load("admin", null);
    const ok = acct && str(b.username, 60) === acct.username && checkPassword(b.password || "", acct);
    if (!ok) {
      const cur = a && a.until > Date.now() ? a : { count: 0, until: Date.now() + 15 * 60e3 };
      cur.count++; attempts.set(ip, cur);
      return send(res, 401, { error: "Wrong username or password." });
    }
    attempts.delete(ip);
    const token = newSession();
    return send(res, 200, { ok: true }, { "Set-Cookie": `mm_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}` });
  }
  if (route === "POST /api/admin/logout") {
    sessions.delete(getCookie(req, "mm_admin"));
    return send(res, 200, { ok: true }, { "Set-Cookie": "mm_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
  }
  if (route === "GET /api/admin/me") return send(res, isAdmin(req) ? 200 : 401, { ok: isAdmin(req), username: load("admin", {}).username });

  /* everything below needs login */
  if (!url.pathname.startsWith("/api/admin/")) return send(res, 404, { error: "Not found" });
  if (!isAdmin(req)) return send(res, 401, { error: "Please log in." });

  if (route === "GET /api/admin/products") return send(res, 200, load("products", []));

  if (route === "POST /api/admin/products") {
    const products = load("products", []);
    const p = cleanProduct(await readBody(req), products.map((x) => x.id));
    products.unshift(p);
    save("products", products);
    return send(res, 201, p);
  }

  const pm = url.pathname.match(/^\/api\/admin\/products\/([\w-]+)$/);
  if (pm && req.method === "PUT") {
    const products = load("products", []);
    const i = products.findIndex((x) => x.id === pm[1]);
    if (i < 0) return send(res, 404, { error: "Product not found." });
    products[i] = cleanProduct(await readBody(req), [], pm[1]);
    save("products", products);
    return send(res, 200, products[i]);
  }
  if (pm && req.method === "DELETE") {
    const products = load("products", []);
    const next = products.filter((x) => x.id !== pm[1]);
    if (next.length === products.length) return send(res, 404, { error: "Product not found." });
    save("products", next);
    return send(res, 200, { ok: true });
  }
  if (route === "POST /api/admin/products/reorder") {
    const b = await readBody(req);
    const products = load("products", []);
    const order = Array.isArray(b.ids) ? b.ids : [];
    products.sort((a, z) => (order.indexOf(a.id) + 1 || 1e9) - (order.indexOf(z.id) + 1 || 1e9));
    save("products", products);
    return send(res, 200, { ok: true });
  }

  if (route === "POST /api/admin/upload") {
    const b = await readBody(req);
    const m = String(b.data || "").match(/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return send(res, 400, { error: "Please upload a PNG, JPG, WEBP or GIF image." });
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > 4 * 1024 * 1024) return send(res, 413, { error: "Image too large (max 4 MB)." });
    const name = crypto.randomBytes(8).toString("hex") + "." + (m[1] === "jpeg" ? "jpg" : m[1]);
    fs.writeFileSync(path.join(UPLOADS, name), buf);
    return send(res, 201, { path: "assets/uploads/" + name });
  }

  if (route === "GET /api/admin/orders") return send(res, 200, load("orders", []));
  const om = url.pathname.match(/^\/api\/admin\/orders\/([\w-]+)$/);
  if (om && req.method === "PATCH") {
    const b = await readBody(req);
    const orders = load("orders", []);
    const o = orders.find((x) => x.id === om[1]);
    if (!o) return send(res, 404, { error: "Order not found." });
    if (["New", "Packed", "Shipped", "Delivered", "Cancelled"].includes(b.status)) o.status = b.status;
    save("orders", orders);
    return send(res, 200, o);
  }

  if (route === "PUT /api/admin/settings") {
    const b = await readBody(req);
    const s = {
      announcements: (Array.isArray(b.announcements) ? b.announcements : []).map((x) => str(x, 80)).filter(Boolean).slice(0, 8),
      freeDeliveryAbove: num(b.freeDeliveryAbove),
      deliveryFee: num(b.deliveryFee),
      email: str(b.email, 120), phone: str(b.phone, 30), instagram: str(b.instagram, 60),
    };
    if (!Number.isFinite(s.freeDeliveryAbove) || !Number.isFinite(s.deliveryFee)) return send(res, 400, { error: "Delivery amounts must be numbers." });
    save("settings", s);
    return send(res, 200, s);
  }

  if (route === "POST /api/admin/password") {
    const b = await readBody(req);
    const acct = load("admin", null);
    if (!checkPassword(b.current || "", acct)) return send(res, 400, { error: "Current password is wrong." });
    const pw = String(b.next || "");
    if (pw.length < 8) return send(res, 400, { error: "New password must be at least 8 characters." });
    save("admin", { username: str(b.username, 40) || acct.username, ...hashPassword(pw) });
    sessions.clear();
    return send(res, 200, { ok: true }, { "Set-Cookie": "mm_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
  }

  return send(res, 404, { error: "Not found" });
}

/* ---------- static files ---------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".json": "application/json" };
const BLOCKED = /^\/(data|node_modules|server\.js|package(-lock)?\.json|README\.md|\.)/i;

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (BLOCKED.test(p)) return send(res, 404, "Not found");
  if (p.endsWith("/")) p += "index.html";
  const full = path.normalize(path.join(ROOT, p));
  if (!full.startsWith(ROOT + path.sep)) return send(res, 403, "Forbidden");
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, "Not found");
    res.writeHead(200, { "Content-Type": TYPES[path.extname(full).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
    fs.createReadStream(full).pipe(res);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/admin") { res.writeHead(301, { Location: "/admin/" }); return res.end(); }
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    serveStatic(req, res, url);
  } catch (e) {
    send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong." });
    if (!e.status) console.error(e);
  }
}).listen(PORT, () => {
  console.log(`Melt & Mail running:  http://localhost:${PORT}`);
  console.log(`Admin portal:         http://localhost:${PORT}/admin/`);
});
