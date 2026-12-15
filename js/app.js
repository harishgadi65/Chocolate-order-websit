/* ===== Melt & Mail — shared site script (header, footer, cart, products) =====
 * Products and settings come from the server (edited in the admin portal).
 * Pages run their own code with onSiteReady(() => { ... }).
 */

let PRODUCTS = [];
let SETTINGS = {
  announcements: ["EVERY BAR CARRIES A MESSAGE"],
  freeDeliveryAbove: 499,
  deliveryFee: 49,
  email: "", phone: "", instagram: "",
};

const rupee = (n) => "₹" + Number(n).toLocaleString("en-IN");
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function safeGet(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function safeSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage unavailable */ }
}

/* ---------- Load data from the server ---------- */
const siteReady = Promise.all([
  fetch("/api/products").then((r) => (r.ok ? r.json() : [])).then((d) => (PRODUCTS = d)).catch(() => {}),
  fetch("/api/settings").then((r) => (r.ok ? r.json() : null)).then((d) => d && (SETTINGS = { ...SETTINGS, ...d })).catch(() => {}),
]);
const domReady = new Promise((r) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", r) : r()));
const ready = Promise.all([siteReady, domReady]).then(() => {
  renderChrome();
  updateCartUI();
  observeReveal();
});
function onSiteReady(fn) { ready.then(fn); }

/* ---------- Header / footer ---------- */
function renderChrome() {
  const page = document.body.dataset.page || "";
  const link = (href, label, key) => `<a href="${href}" class="${page === key ? "active" : ""}">${label}</a>`;
  const ticker = SETTINGS.announcements.map((a) => `<span>${esc(a)}</span>`).join("");

  document.body.insertAdjacentHTML("afterbegin", `
    <div class="ticker"><div class="ticker__track">${ticker}${ticker}${ticker}${ticker}</div></div>
    <header class="header"><div class="container header__inner">
      <nav class="nav" id="nav">
        ${link("index.html", "Home", "home")}
        ${link("shop.html", "Shop", "shop")}
        ${link("how-it-works.html", "How it works", "how")}
        ${link("story.html", "Our Story", "story")}
      </nav>
      <a class="logo" href="index.html" aria-label="Melt & Mail home"><img src="assets/logo-t.png" alt="Melt & Mail Chocolate"></a>
      <div class="header__actions">
        <button class="icon-btn" id="cartBtn">🛒 <span class="label">Cart</span> <span class="count" id="cartCount">0</span></button>
        <button class="icon-btn menu-toggle" id="menuBtn" aria-label="Menu">☰</button>
      </div>
    </div></header>
    <div class="overlay" id="overlay"></div>
    <aside class="drawer" id="drawer" aria-label="Cart">
      <div class="drawer__head"><h3>Your Cart</h3><button class="drawer__close" id="closeCart">×</button></div>
      <div class="drawer__items" id="cartItems"></div>
      <div class="drawer__foot">
        <div class="drawer__total"><span>Subtotal</span><span id="cartTotal">₹0</span></div>
        <a href="checkout.html" class="btn btn--red btn--block">Checkout</a>
      </div>
    </aside>
    <div class="toast" id="toast"></div>
  `);

  document.body.insertAdjacentHTML("beforeend", `
    <footer class="footer"><div class="container">
      <div class="footer__grid">
        <div>
          <img src="assets/logo-t.png" alt="Melt & Mail">
          <p>Chocolate with a message inside. Scan the stamp on every bar to send words, photos and memories to someone you love.</p>
        </div>
        <div><h4>Shop</h4><ul>
          <li><a href="shop.html">All chocolates</a></li>
          <li><a href="shop.html#gifts">Gift boxes</a></li>
          <li><a href="checkout.html">Checkout</a></li>
        </ul></div>
        <div><h4>Melt &amp; Mail</h4><ul>
          <li><a href="how-it-works.html">What is the QR stamp?</a></li>
          <li><a href="how-it-works.html#fill">How to fill your message</a></li>
          <li><a href="how-it-works.html#receive">How to read a message</a></li>
          <li><a href="story.html">Our story</a></li>
        </ul></div>
        <div><h4>Contact</h4><ul>
          ${SETTINGS.email ? `<li><a href="mailto:${esc(SETTINGS.email)}">${esc(SETTINGS.email)}</a></li>` : ""}
          ${SETTINGS.phone ? `<li>${esc(SETTINGS.phone)}</li>` : ""}
          ${SETTINGS.instagram ? `<li>Instagram ${esc(SETTINGS.instagram)}</li>` : ""}
        </ul></div>
      </div>
      <div class="footer__bottom"><span>© ${new Date().getFullYear()} Melt & Mail Chocolate. All rights reserved.</span><span>Privacy · Refunds · Terms</span></div>
    </div></footer>
  `);

  $("#menuBtn").onclick = () => $("#nav").classList.toggle("open");
  $("#cartBtn").onclick = openCart;
  $("#closeCart").onclick = closeCart;
  $("#overlay").onclick = closeCart;
}

/* ---------- Cart ---------- */
const Cart = {
  // drop items that no longer exist (e.g. product removed in admin)
  get items() { return safeGet("mm_cart", []).filter((i) => !PRODUCTS.length || PRODUCTS.some((p) => p.id === i.id)); },
  save(items) { safeSet("mm_cart", items); updateCartUI(); },
  add(id, qty = 1) {
    const items = this.items;
    const line = items.find((i) => i.id === id);
    line ? (line.qty += qty) : items.push({ id, qty });
    this.save(items);
  },
  set(id, qty) {
    this.save(this.items.map((i) => (i.id === id ? { ...i, qty } : i)).filter((i) => i.qty > 0));
  },
  clear() { this.save([]); },
  total() { return this.items.reduce((s, i) => s + (PRODUCTS.find((p) => p.id === i.id)?.price || 0) * i.qty, 0); },
  count() { return this.items.reduce((s, i) => s + i.qty, 0); },
};

function updateCartUI() {
  const countEl = $("#cartCount");
  if (!countEl) return;
  countEl.textContent = Cart.count();
  $("#cartTotal").textContent = rupee(Cart.total());
  const items = Cart.items;
  $("#cartItems").innerHTML = items.length
    ? items.map((i) => {
        const p = PRODUCTS.find((x) => x.id === i.id);
        if (!p) return "";
        return `<div class="line">
          <img src="${esc(p.img)}" alt="">
          <div><h4>${esc(p.name)}</h4><small>${esc(p.size)} · ${rupee(p.price)}</small></div>
          <div class="qty"><button data-dec="${p.id}">−</button><span>${i.qty}</span><button data-inc="${p.id}">+</button></div>
        </div>`;
      }).join("")
    : `<div class="empty"><p style="font-size:2.4rem">✉</p><p>Your cart is empty.<br>Every bar carries a message, pick one!</p></div>`;
  $$("#cartItems [data-inc]").forEach((b) => (b.onclick = () => Cart.set(b.dataset.inc, Cart.items.find((i) => i.id === b.dataset.inc).qty + 1)));
  $$("#cartItems [data-dec]").forEach((b) => (b.onclick = () => Cart.set(b.dataset.dec, Cart.items.find((i) => i.id === b.dataset.dec).qty - 1)));
  document.dispatchEvent(new Event("cart:change"));
}
function openCart() { $("#drawer").classList.add("open"); $("#overlay").classList.add("open"); }
function closeCart() { $("#drawer").classList.remove("open"); $("#overlay").classList.remove("open"); }

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2400);
}

/* ---------- Product cards ---------- */
function productCard(p) {
  return `<article class="card reveal">
    <div class="card__img ${p.box ? "boximg" : ""}">
      ${p.badge ? `<span class="badge ${p.cat === "gifts" ? "badge--gold" : ""}">${esc(p.badge)}</span>` : ""}
      <img src="${esc(p.img)}" alt="${esc(p.name)}" loading="lazy">
    </div>
    <div class="card__body">
      <h3>${esc(p.name)}</h3>
      <div class="card__meta">${esc(p.size)}${p.size ? " · " : ""}QR message stamp included</div>
      <p class="card__desc">${esc(p.desc)}</p>
      <div class="price"><b>${rupee(p.price)}</b>${p.mrp && p.mrp > p.price ? `<s>${rupee(p.mrp)}</s>` : ""}</div>
      <div class="card__actions">
        <div class="qty"><button data-q="-1">−</button><span>1</span><button data-q="1">+</button></div>
        <button class="btn btn--red" data-add="${p.id}">Add to Cart</button>
      </div>
    </div>
  </article>`;
}

function renderProducts(container, list) {
  container.innerHTML = list.length ? list.map(productCard).join("") : `<p class="empty" style="grid-column:1/-1">New chocolates are on their way. Check back soon!</p>`;
  $$(".card", container).forEach((card) => {
    const span = $(".qty span", card);
    $$("[data-q]", card).forEach((b) => (b.onclick = () => (span.textContent = Math.max(1, +span.textContent + +b.dataset.q))));
    $("[data-add]", card).onclick = (e) => {
      const p = PRODUCTS.find((x) => x.id === e.currentTarget.dataset.add);
      Cart.add(p.id, +span.textContent);
      span.textContent = 1;
      toast(`Added ${p.name} to cart`);
    };
  });
  observeReveal();
}

/* ---------- Scroll reveal ---------- */
let revealObserver;
function observeReveal() {
  if (!("IntersectionObserver" in window)) { $$(".reveal").forEach((el) => el.classList.add("in")); return; }
  revealObserver ||= new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); revealObserver.unobserve(e.target); }
  }), { threshold: 0.12 });
  $$(".reveal:not(.in)").forEach((el) => revealObserver.observe(el));
}
