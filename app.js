const $ = (s) => document.querySelector(s);
const money = (n) => '₹' + Number(n).toLocaleString('en-IN');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let products = [], config = {}, category = 'All';
let cart = {}; // { productId: quantity }
try { cart = JSON.parse(localStorage.getItem('panda-cart')) || {}; } catch {}
let buyNowId = null; // set when "Buy Now" checks out a single item

async function api(url, body) {
  const r = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t.timer); t.timer = setTimeout(() => t.classList.remove('show'), 3500);
}

function card(p) {
  const off = Math.round((1 - p.price / p.original_price) * 100);
  const stars = p.rating > 0 ? `<span class="stars" style="--r:${Number(p.rating)}" aria-label="${p.rating} out of 5"></span> ${p.rating}` : 'New arrival';
  return `<article class="card">
    <div class="photo">${off > 0 ? `<span class="off">${off}% OFF</span>` : ''}<img src="${esc(p.image_url)}" alt="${esc(p.name)}" loading="lazy" onerror="this.onerror=null;this.src='/images/panda-1.svg'"></div>
    <div class="info"><small>${esc(p.category)}</small><h3>${esc(p.name)}</h3><div class="rating">${stars}</div><p>${esc(p.description)}</p>
    <div class="price"><b>${money(p.price)}</b>${off > 0 ? `<s>${money(p.original_price)}</s>` : ''}</div>
    <div class="actions"><button class="btn small ghost" data-add="${esc(p.id)}">Add to Cart</button><button class="btn small" data-buy="${esc(p.id)}">Buy Now</button></div></div></article>`;
}
function render() {
  const q = $('#search').value.toLowerCase(), sort = $('#sort').value;
  const list = products.filter((p) => (category === 'All' || p.category === category) && (p.name + p.description).toLowerCase().includes(q));
  if (sort !== 'new') list.sort((a, b) => (a.price - b.price) * (sort === 'low' ? 1 : -1));
  $('#grid').innerHTML = list.map(card).join('') || '<p>No pandas found here yet.</p>';
  $('#cats').innerHTML = ['All', ...config.categories].map((c) => `<button class="chip ${c === category ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
}

const lines = (source) => Object.entries(source).map(([id, qty]) => ({ p: products.find((x) => x.id === id), qty })).filter((l) => l.p);
function totals(list) {
  const sub = list.reduce((s, l) => s + l.p.price * l.qty, 0);
  const ship = !sub || sub >= config.freeShippingFrom ? 0 : config.shippingFee;
  return { sub, ship, total: sub + ship };
}
const totalHtml = (t) => `<div class="row"><span>Subtotal</span><span>${money(t.sub)}</span></div><div class="row"><span>Delivery</span><span>${t.ship ? money(t.ship) : 'Free'}</span></div><div class="row total"><span>Total</span><span>${money(t.total)}</span></div>`;

function saveCart() {
  try { localStorage.setItem('panda-cart', JSON.stringify(cart)); } catch {}
  const list = lines(cart);
  $('#count').textContent = list.reduce((s, l) => s + l.qty, 0);
  $('#cartItems').innerHTML = list.map(({ p, qty }) => `<div class="item"><img src="${esc(p.image_url)}" alt=""><div><b>${esc(p.name)}</b><div>${money(p.price)} × ${qty}</div>
    <div class="qty"><button data-qty="-1" data-id="${esc(p.id)}" aria-label="Decrease">−</button><span>${qty}</span><button data-qty="1" data-id="${esc(p.id)}" aria-label="Increase">+</button><button class="link" data-remove="${esc(p.id)}">Remove</button></div></div></div>`).join('') || '<p class="empty">🐼 Your cart is empty.</p>';
  $('#cartSummary').innerHTML = list.length ? totalHtml(totals(list)) : '';
  $('#checkoutBtn').disabled = !list.length;
}
const openCart = (open) => { $('#cart').classList.toggle('open', open); $('#shade').hidden = !open; };
const orderSource = () => buyNowId ? { [buyNowId]: 1 } : cart;
function openCheckout() {
  const list = lines(orderSource());
  $('#summary').innerHTML = '<b>Order summary</b>' + list.map((l) => `<div class="row"><span>${esc(l.p.name)} × ${l.qty}</span><span>${money(l.p.price * l.qty)}</span></div>`).join('') + totalHtml(totals(list));
  $('#formError').textContent = '';
  openCart(false); $('#checkout').showModal();
}
function done(id, message) {
  if (!buyNowId) cart = {};
  saveCart(); $('#orderForm').reset(); $('#checkout').close();
  toast(`${message} Order ID: ${id.slice(0, 8)}`);
}
function loadScript(src) {
  return new Promise((ok, no) => {
    if (window.Razorpay) return ok();
    const s = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => no(new Error('Could not load the payment window.')) });
    document.body.append(s);
  });
}

$('#orderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#placeBtn'); btn.disabled = true;
  try {
    const form = Object.fromEntries(new FormData(e.target));
    if (form.payment === 'online') await loadScript('https://checkout.razorpay.com/v1/checkout.js');
    const items = lines(orderSource()).map((l) => ({ id: l.p.id, qty: l.qty }));
    const order = await api('/api/orders', { ...form, items });
    if (!order.razorpay) return done(order.id, 'Order placed! 🎉');
    $('#checkout').close(); // the payment window must sit above the page
    new Razorpay({
      key: order.razorpay.key, order_id: order.razorpay.order_id, amount: order.razorpay.amount, currency: 'INR',
      name: 'Panda Paradise', prefill: { name: form.name, contact: form.phone }, theme: { color: '#d9627f' },
      handler: async (res) => {
        try { await api(`/api/orders/${order.id}/verify`, res); done(order.id, 'Payment received! 🎉'); }
        catch (err) { toast(`${err.message} Contact us with order ID ${order.id.slice(0, 8)}.`); }
      }
    }).open();
  } catch (err) { $('#formError').textContent = err.message; }
  finally { btn.disabled = false; }
});

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, a'); if (!t) { if (e.target.id === 'shade') openCart(false); return; }
  const d = t.dataset;
  if (d.add) { cart[d.add] = Math.min((cart[d.add] || 0) + 1, 20); saveCart(); toast('Added to cart 🐼'); }
  if (d.buy) { buyNowId = d.buy; openCheckout(); }
  if (d.qty) { cart[d.id] = Math.min(cart[d.id] + Number(d.qty), 20); if (cart[d.id] < 1) delete cart[d.id]; saveCart(); }
  if (d.remove) { delete cart[d.remove]; saveCart(); }
  if (d.cat) { category = d.cat; render(); }
  if (t.id === 'cartBtn') openCart(true);
  if (d.close !== undefined) openCart(false);
  if (t.id === 'checkoutBtn') { buyNowId = null; openCheckout(); }
  if (t.id === 'closeCheckout') $('#checkout').close();
  if (t.id === 'menuBtn') $('#links').classList.toggle('open');
  else if (t.closest('#links')) $('#links').classList.remove('open');
});
$('#search').addEventListener('input', render);
$('#sort').addEventListener('change', render);

(async () => {
  try {
    [config, products] = await Promise.all([api('/api/config'), api('/api/products')]);
    const featured = products.filter((p) => p.featured);
    $('#featured').hidden = !featured.length;
    $('#featuredGrid').innerHTML = featured.slice(0, 4).map(card).join('');
    if (!config.online) { $('#onlineOpt').disabled = true; $('#onlineText').textContent = 'Online payment (coming soon)'; }
    render(); saveCart();
  } catch { $('#grid').innerHTML = '<p>Could not load products. Please refresh.</p>'; }
})();
