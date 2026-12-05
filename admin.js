const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '₹' + Number(n).toLocaleString('en-IN');
const STATUSES = ['payment pending', 'placed', 'paid', 'shipped', 'delivered', 'cancelled'];
let token = sessionStorage.getItem('panda-admin'), products = [], editing = null;
const form = $('#productForm');

async function api(url, options = {}) {
  const headers = { ...(token && { Authorization: `Bearer ${token}` }) };
  if (typeof options.body === 'string') headers['Content-Type'] = 'application/json';
  const r = await fetch(url, { ...options, headers });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && token) logout();
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function show(inside) { $('#login').hidden = inside; $('#dash').hidden = !inside; $('#logout').hidden = !inside; }
function logout() { token = null; sessionStorage.removeItem('panda-admin'); show(false); }
function reset() {
  editing = null; form.reset(); $('#preview').hidden = true; $('#productError').textContent = '';
  $('#formTitle').textContent = 'Add a panda doll';
}
async function load() {
  const [config, list, orders] = await Promise.all([api('/api/config'), api('/api/products'), api('/api/orders')]);
  products = list;
  $('#catSelect').innerHTML = config.categories.map((c) => `<option>${esc(c)}</option>`).join('');
  $('#list').innerHTML = list.map((p) => `<div class="item"><img src="${esc(p.image_url)}" alt=""><div><b>${esc(p.name)}</b><div>${money(p.price)} · ${esc(p.category)}</div>
    <div class="qty"><button class="link" data-edit="${esc(p.id)}">Edit</button><button class="link" data-delete="${esc(p.id)}">Delete</button></div></div></div>`).join('') || '<p>No products yet.</p>';
  $('#orders').innerHTML = orders.map((o) => `<div class="order"><div class="row"><b>${esc(o.id.slice(0, 8))} · ${money(o.total)} · ${o.payment === 'cod' ? 'COD' : 'Online'}</b>
    <select data-order="${esc(o.id)}">${STATUSES.map((s) => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <div>${esc(o.customer_name)} · ${esc(o.phone)} · ${esc(new Date(o.created_at).toLocaleString('en-IN'))}</div><div>${esc(o.address)}</div>
    <div>${o.items.map((i) => `${esc(i.name)} × ${Number(i.qty)}`).join(', ')}</div></div>`).join('') || '<p>No orders yet.</p>';
}

$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    token = null;
    token = (await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: e.target.password.value }) })).token;
    sessionStorage.setItem('panda-admin', token); e.target.reset(); $('#loginError').textContent = ''; show(true); await load();
  } catch (err) { $('#loginError').textContent = err.message; }
});
form.addEventListener('submit', async (e) => {
  e.preventDefault(); $('#saveBtn').disabled = true; $('#productError').textContent = '';
  try {
    await api(editing ? `/api/products/${editing}` : '/api/products', { method: editing ? 'PUT' : 'POST', body: new FormData(form) });
    reset(); await load();
  } catch (err) { $('#productError').textContent = err.message; }
  finally { $('#saveBtn').disabled = false; }
});
const preview = (src) => { $('#preview').src = src; $('#preview').hidden = !src; };
form.elements.image.addEventListener('change', (e) => preview(e.target.files[0] ? URL.createObjectURL(e.target.files[0]) : ''));
form.elements.image_url.addEventListener('change', (e) => preview(e.target.value));
$('#resetBtn').addEventListener('click', reset);
$('#logout').addEventListener('click', logout);
document.addEventListener('click', async (e) => {
  const { edit, delete: del } = e.target.dataset;
  if (edit) {
    reset(); editing = edit;
    const p = products.find((x) => x.id === edit);
    for (const k of ['name', 'description', 'category', 'price', 'original_price', 'rating']) form.elements[k].value = p[k];
    form.elements.featured.checked = p.featured; preview(p.image_url);
    if (Number(p.original_price) === Number(p.price)) form.elements.original_price.value = ''; // no discount
    $('#formTitle').textContent = 'Edit product'; form.scrollIntoView({ behavior: 'smooth' });
  }
  if (del && confirm('Delete this product?')) {
    try { await api(`/api/products/${del}`, { method: 'DELETE' }); reset(); await load(); } catch (err) { alert(err.message); }
  }
});
document.addEventListener('change', async (e) => {
  const id = e.target.dataset.order;
  if (id) try { await api(`/api/orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) }); } catch (err) { alert(err.message); }
});
show(Boolean(token));
if (token) load().catch(logout);
