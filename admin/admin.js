/* ===== Melt & Mail — admin portal ===== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rupee = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const img = (p) => "../" + p; // product images are stored relative to the site root

let products = [];
let orders = [];
let editingId = null;

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2600);
}
function showAlert(el, msg) { el.textContent = msg || ""; el.classList.toggle("show", !!msg); }

async function api(path, opts = {}) {
  const r = await fetch("/api/admin" + path, {
    ...opts,
    headers: opts.body ? { "Content-Type": "application/json" } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== "/login") { showLogin(); throw new Error("Please log in again."); }
  if (!r.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

/* ---------- login ---------- */
function showLogin() { $("#appView").classList.add("hidden"); $("#loginView").classList.remove("hidden"); $("#u").focus(); }
async function showApp() {
  $("#loginView").classList.add("hidden");
  $("#appView").classList.remove("hidden");
  api("/me").then((d) => ($("#pwForm").username.value = d.username || "")).catch(() => {});
  await Promise.all([loadProducts(), loadOrders(), loadSettings()]);
  renderDashboard();
}

$("#loginForm").onsubmit = async (e) => {
  e.preventDefault();
  showAlert($("#loginErr"), "");
  try {
    await api("/login", { method: "POST", body: { username: $("#u").value.trim(), password: $("#p").value } });
    $("#p").value = "";
    showApp();
  } catch (ex) { showAlert($("#loginErr"), ex.message); }
};
$("#logoutBtn").onclick = async () => { await api("/logout", { method: "POST" }).catch(() => {}); showLogin(); };

/* ---------- tabs ---------- */
function openTab(name) {
  $$("#sideNav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  $$(".pane").forEach((t) => t.classList.toggle("hidden", t.id !== "tab-" + name));
  if (name === "dashboard") renderDashboard();
  if (name === "orders") loadOrders();
  window.scrollTo(0, 0);
}
$$("#sideNav button").forEach((b) => (b.onclick = () => openTab(b.dataset.tab)));
$$("[data-go]").forEach((b) => (b.onclick = () => (b.dataset.go === "new-product" ? (openTab("products"), openEditor()) : openTab(b.dataset.go))));

/* ---------- dashboard ---------- */
function renderDashboard() {
  const live = orders.filter((o) => o.status !== "Cancelled");
  const stats = [
    ["Products live", products.filter((p) => p.visible !== false).length + " / " + products.length],
    ["New orders", orders.filter((o) => o.status === "New").length],
    ["Total orders", orders.length],
    ["Revenue", rupee(live.reduce((s, o) => s + o.total, 0))],
  ];
  $("#stats").innerHTML = stats.map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join("");
  $("#dashOrders").innerHTML = orders.length
    ? `<table class="tbl" style="min-width:0"><tbody>${orders.slice(0, 5).map((o) => `<tr><td><b>${esc(o.id)}</b><br><small class="muted">${new Date(o.createdAt).toLocaleString()}</small></td><td>${esc(o.customer.name)}</td><td>${rupee(o.total)}</td><td><span class="tag ${o.status === "New" ? "tag--feat" : "tag--on"}">${esc(o.status)}</span></td></tr>`).join("")}</tbody></table>`
    : `<p class="muted">No orders yet. They'll show up here as soon as customers check out.</p>`;
  $("#newDot").classList.toggle("hidden", !orders.some((o) => o.status === "New"));
}

/* ---------- products ---------- */
async function loadProducts() { products = await api("/products"); renderProducts(); }

function renderProducts() {
  const q = $("#prodSearch").value.trim().toLowerCase();
  const f = $("#prodFilter").value;
  const filtering = q || f !== "all";
  const list = products.filter((p) => (f === "all" || p.cat === f) && (!q || (p.name + " " + p.desc + " " + p.size).toLowerCase().includes(q)));
  $("#prodTable tbody").innerHTML = list.length ? list.map((p) => {
    const i = products.indexOf(p);
    return `<tr class="${p.visible === false ? "dim" : ""}">
      <td><div class="move"><button data-up="${p.id}" ${i === 0 || filtering ? "disabled" : ""} title="Move up">▲</button><button data-down="${p.id}" ${i === products.length - 1 || filtering ? "disabled" : ""} title="Move down">▼</button></div></td>
      <td><div class="prod"><img src="${esc(img(p.img))}" alt=""><div><b>${esc(p.name)}</b><small>${esc(p.size)}</small></div></div></td>
      <td>${p.cat === "gifts" ? "Gift Boxes" : "Bars"}</td>
      <td><b>${rupee(p.price)}</b>${p.mrp && p.mrp > p.price ? `<br><s class="muted small">${rupee(p.mrp)}</s>` : ""}</td>
      <td>
        <span class="tag ${p.visible === false ? "tag--off" : "tag--on"}">${p.visible === false ? "Hidden" : "Live"}</span>
        ${p.featured ? `<span class="tag tag--feat">Home page</span>` : ""}
        ${p.badge ? `<span class="tag tag--badge">${esc(p.badge)}</span>` : ""}
      </td>
      <td><div class="acts">
        <button class="mini" data-edit="${p.id}">✎ Edit</button>
        <button class="mini" data-toggle="${p.id}">${p.visible === false ? "Show" : "Hide"}</button>
        <button class="mini mini--danger" data-del="${p.id}">Delete</button>
      </div></td>
    </tr>`;
  }).join("") : `<tr><td colspan="6" class="empty-row">No products found.</td></tr>`;

  $$("[data-edit]").forEach((b) => (b.onclick = () => openEditor(products.find((p) => p.id === b.dataset.edit))));
  $$("[data-toggle]").forEach((b) => (b.onclick = () => toggleVisible(b.dataset.toggle)));
  $$("[data-del]").forEach((b) => (b.onclick = () => deleteProduct(b.dataset.del)));
  $$("[data-up]").forEach((b) => (b.onclick = () => move(b.dataset.up, -1)));
  $$("[data-down]").forEach((b) => (b.onclick = () => move(b.dataset.down, 1)));
}
$("#prodSearch").oninput = renderProducts;
$("#prodFilter").onchange = renderProducts;
$("#addProductBtn").onclick = () => openEditor();

async function toggleVisible(id) {
  const p = products.find((x) => x.id === id);
  try {
    await api("/products/" + id, { method: "PUT", body: { ...p, visible: p.visible === false } });
    await loadProducts();
    toast(p.visible === false ? `${p.name} is now live` : `${p.name} is hidden from the shop`);
  } catch (ex) { toast(ex.message); }
}

async function move(id, dir) {
  const i = products.findIndex((p) => p.id === id);
  const j = i + dir;
  if (j < 0 || j >= products.length) return;
  [products[i], products[j]] = [products[j], products[i]];
  renderProducts();
  try { await api("/products/reorder", { method: "POST", body: { ids: products.map((p) => p.id) } }); }
  catch (ex) { toast(ex.message); loadProducts(); }
}

function confirmBox(title, text) {
  return new Promise((resolve) => {
    $("#cfTitle").textContent = title;
    $("#cfText").textContent = text;
    $("#confirm").classList.remove("hidden");
    const done = (v) => { $("#confirm").classList.add("hidden"); resolve(v); };
    $("#cfYes").onclick = () => done(true);
    $("#cfNo").onclick = () => done(false);
  });
}
async function deleteProduct(id) {
  const p = products.find((x) => x.id === id);
  if (!(await confirmBox(`Delete "${p.name}"?`, "This removes it from the website for good. To take it off the shop for a while, use Hide instead."))) return;
  try { await api("/products/" + id, { method: "DELETE" }); await loadProducts(); toast("Product deleted"); }
  catch (ex) { toast(ex.message); }
}

/* ---------- product editor ---------- */
const form = $("#prodForm");
let edImgPath = "assets/box-cut.png";

function openEditor(p) {
  editingId = p ? p.id : null;
  $("#edTitle").textContent = p ? "Edit product" : "Launch a new product";
  form.reset();
  showAlert($("#edErr"), "");
  const d = p || { name: "", size: "80g bar", price: "", mrp: "", cat: "bars", badge: "NEW", desc: "", img: "assets/box-cut.png", box: true, featured: true, visible: true };
  for (const k of ["name", "size", "price", "mrp", "cat", "badge", "desc"]) form[k].value = d[k] ?? "";
  form.box.checked = !!d.box;
  form.featured.checked = !!d.featured;
  form.visible.checked = d.visible !== false;
  setImg(d.img);
  $("#editor").classList.remove("hidden");
  form.name.focus();
}
function closeEditor() { $("#editor").classList.add("hidden"); }
$("#edClose").onclick = $("#edCancel").onclick = closeEditor;
$("#editor").addEventListener("click", (e) => e.target.id === "editor" && closeEditor());
document.addEventListener("keydown", (e) => e.key === "Escape" && closeEditor());

function setImg(path) { edImgPath = path; $("#edImg").src = img(path); updatePreview(); }
$$("[data-img]").forEach((b) => (b.onclick = () => { setImg(b.dataset.img); form.box.checked = b.dataset.img.includes("box"); updatePreview(); }));

function formData() {
  return {
    name: form.name.value.trim(), size: form.size.value.trim(), price: form.price.value, mrp: form.mrp.value,
    cat: form.cat.value, badge: form.badge.value.trim(), desc: form.desc.value.trim(), img: edImgPath,
    box: form.box.checked, featured: form.featured.checked, visible: form.visible.checked,
  };
}
function updatePreview() {
  const p = formData();
  const price = Number(p.price) || 0, mrp = Number(p.mrp) || 0;
  $("#edPreview").innerHTML = `<article class="card">
    <div class="card__img ${p.box ? "boximg" : ""}">
      ${p.badge ? `<span class="badge ${p.cat === "gifts" ? "badge--gold" : ""}">${esc(p.badge.toUpperCase())}</span>` : ""}
      <img src="${esc(img(p.img))}" alt="">
    </div>
    <div class="card__body">
      <h3>${esc(p.name) || "<span class='muted'>Product name</span>"}</h3>
      <div class="card__meta">${esc(p.size)}${p.size ? " · " : ""}QR message stamp included</div>
      <p class="card__desc">${esc(p.desc) || "Description goes here."}</p>
      <div class="price"><b>${rupee(price)}</b>${mrp > price ? `<s>${rupee(mrp)}</s>` : ""}</div>
      <div class="card__actions"><div class="qty"><button>−</button><span>1</span><button>+</button></div><button class="btn btn--red">Add to Cart</button></div>
    </div></article>
    ${!p.visible ? `<p class="muted small" style="text-align:center;margin-top:8px">Hidden: customers won't see this yet.</p>` : ""}`;
}
form.addEventListener("input", updatePreview);
form.addEventListener("change", updatePreview);

$("#edFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return showAlert($("#edErr"), "Please choose a PNG, JPG or WEBP image.");
  showAlert($("#edErr"), "");
  try {
    const data = await shrink(file, 1200);
    const r = await api("/upload", { method: "POST", body: { data } });
    setImg(r.path);
    toast("Photo uploaded");
  } catch (ex) { showAlert($("#edErr"), ex.message); }
};
function shrink(file, max) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => {
      const s = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement("canvas");
      c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(im.src);
      resolve(c.toDataURL("image/webp", 0.88)); // keeps transparency, small file
    };
    im.onerror = () => reject(new Error("Couldn't read that image."));
    im.src = URL.createObjectURL(file);
  });
}

$("#edSave").onclick = async () => {
  const d = formData();
  if (!d.name) return showAlert($("#edErr"), "Please enter a product name.");
  if (!(Number(d.price) > 0)) return showAlert($("#edErr"), "Please enter a selling price.");
  if (d.mrp && Number(d.mrp) < Number(d.price)) return showAlert($("#edErr"), "MRP should be higher than the selling price (or leave it empty).");
  const btn = $("#edSave");
  btn.disabled = true;
  try {
    if (editingId) await api("/products/" + editingId, { method: "PUT", body: d });
    else await api("/products", { method: "POST", body: d });
    closeEditor();
    await loadProducts();
    toast(editingId ? "Product updated" : `🎉 ${d.name} launched!`);
  } catch (ex) { showAlert($("#edErr"), ex.message); }
  btn.disabled = false;
};

/* ---------- orders ---------- */
const STATUSES = ["New", "Packed", "Shipped", "Delivered", "Cancelled"];
let openOrder = null;
async function loadOrders() { orders = await api("/orders"); renderOrders(); renderDashboard(); }

function renderOrders() {
  const q = $("#orderSearch").value.trim().toLowerCase();
  const f = $("#orderFilter").value;
  const list = orders.filter((o) => (f === "all" || o.status === f) &&
    (!q || [o.id, o.customer.name, o.customer.phone, o.customer.city].join(" ").toLowerCase().includes(q)));
  $("#orderTable tbody").innerHTML = list.length ? list.map((o) => `
    <tr class="clickable" data-open="${o.id}">
      <td><b>${esc(o.id)}</b><br><small class="muted">${o.pay === "COD" ? "Cash on delivery" : "UPI / Card"}</small></td>
      <td>${new Date(o.createdAt).toLocaleString()}</td>
      <td>${esc(o.customer.name)}<br><small class="muted">${esc(o.customer.city)}</small></td>
      <td>${o.items.reduce((s, i) => s + i.qty, 0)} item(s)</td>
      <td><b>${rupee(o.total)}</b></td>
      <td><select class="status" data-status="${o.id}" data-s="${o.status}">${STATUSES.map((s) => `<option ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}</select></td>
    </tr>
    ${openOrder === o.id ? `<tr class="order-detail"><td colspan="6">
      <div class="grid2" style="margin:0">
        <div><b>Deliver to</b><br>${esc(o.customer.name)} · ${esc(o.customer.phone)}${o.customer.email ? " · " + esc(o.customer.email) : ""}<br>${esc(o.customer.address)}, ${esc(o.customer.city)} - ${esc(o.customer.zip)}</div>
        <div><b>Items</b><ul>${o.items.map((i) => `<li>${esc(i.name)} × ${i.qty} = ${rupee(i.price * i.qty)}</li>`).join("")}</ul>
        <small class="muted">Subtotal ${rupee(o.subtotal)} · Delivery ${o.delivery ? rupee(o.delivery) : "Free"}</small></div>
      </div></td></tr>` : ""}
  `).join("") : `<tr><td colspan="6" class="empty-row">${orders.length ? "No orders match." : "No orders yet."}</td></tr>`;

  $$("[data-open]").forEach((tr) => (tr.onclick = (e) => {
    if (e.target.closest("select")) return;
    openOrder = openOrder === tr.dataset.open ? null : tr.dataset.open;
    renderOrders();
  }));
  $$("[data-status]").forEach((sel) => (sel.onchange = async () => {
    try {
      await api("/orders/" + sel.dataset.status, { method: "PATCH", body: { status: sel.value } });
      orders.find((o) => o.id === sel.dataset.status).status = sel.value;
      sel.dataset.s = sel.value;
      renderDashboard();
      toast(`Order ${sel.dataset.status} marked ${sel.value}`);
    } catch (ex) { toast(ex.message); }
  }));
}
$("#orderSearch").oninput = renderOrders;
$("#orderFilter").onchange = renderOrders;

/* ---------- settings ---------- */
async function loadSettings() {
  const s = await fetch("/api/settings").then((r) => r.json());
  const f = $("#settingsForm");
  f.announcements.value = (s.announcements || []).join("\n");
  for (const k of ["freeDeliveryAbove", "deliveryFee", "email", "phone", "instagram"]) f[k].value = s[k] ?? "";
}
$("#settingsForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await api("/settings", { method: "PUT", body: {
      announcements: f.announcements.value.split("\n").map((x) => x.trim()).filter(Boolean),
      freeDeliveryAbove: f.freeDeliveryAbove.value, deliveryFee: f.deliveryFee.value,
      email: f.email.value, phone: f.phone.value, instagram: f.instagram.value,
    } });
    toast("Settings saved. They're live on the website now.");
  } catch (ex) { toast(ex.message); }
};

/* ---------- account ---------- */
$("#pwForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  showAlert($("#pwErr"), "");
  if (f.next.value !== f.confirm.value) return showAlert($("#pwErr"), "The new passwords don't match.");
  if (f.next.value.length < 8) return showAlert($("#pwErr"), "New password must be at least 8 characters.");
  try {
    await api("/password", { method: "POST", body: { username: f.username.value.trim(), current: f.current.value, next: f.next.value } });
    f.reset();
    showLogin();
    showAlert($("#loginErr"), "");
    toast("Login updated. Please sign in with your new details.");
  } catch (ex) { showAlert($("#pwErr"), ex.message); }
};

/* ---------- start ---------- */
fetch("/api/admin/me", { credentials: "same-origin" })
  .then((r) => r.json())
  .then((d) => { if (d.ok) { $("#pwForm").username.value = d.username; showApp(); } else showLogin(); })
  .catch(showLogin);
