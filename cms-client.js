// Applies page edits made in the admin panel
window.zpApply = function (sel, c) {
  const el = document.querySelector(sel);
  if (!el) return;
  if (c.texts) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n, i = 0;
    while ((n = w.nextNode())) if (n.nodeValue.trim()) { if (c.texts[i] !== undefined) n.nodeValue = c.texts[i]; i++; }
  }
  if (c.image) el.tagName === 'IMG' ? (el.src = c.image) : (el.style.backgroundImage = `url("${c.image}")`);
  if (c.href && /^(?!\s*javascript:)/i.test(c.href)) el.setAttribute('href', c.href);
  el.style.display = c.hidden ? 'none' : '';
};
// Custom sections, shop filter chips and product gallery
function zpExtras(blocks) {
  const main = document.querySelector('main');
  (blocks || []).forEach((b) => {
    const s = document.createElement('section'), h = document.createElement('h2'), p = document.createElement('p');
    s.className = 'container zp-block'; h.className = 'section-title'; h.textContent = b.title; p.textContent = b.text;
    s.append(h, p); main?.append(s);
  });
  const grid = document.getElementById('productGrid');
  if (grid && window.ZP_FILTERS?.length) {
    const bar = document.createElement('div');
    bar.className = 'zp-chips';
    ['All', ...window.ZP_FILTERS].forEach((f) => {
      const a = document.createElement('a');
      a.textContent = f; a.href = f === 'All' ? 'shop.html' : 'shop.html?filter=' + encodeURIComponent(f);
      bar.append(a);
    });
    grid.before(bar);
  }
}
document.addEventListener('click', (e) => {
  const card = e.target.closest('.product-card, .wishlist-image, .wishlist-title');
  if (!card || e.target.closest('button, .wishlist-remove') || window !== window.top) return;
  const id = (card.closest('.product-card, .wishlist-card')).dataset.id;
  location.href = 'product.html?id=' + encodeURIComponent(id);
});
(async function () {
  if (window !== window.top) return; // the editor applies edits itself
  try {
    const res = await fetch('/api/content/' + (location.pathname.split('/').pop() || 'index.html'));
    const all = res.ok ? await res.json() : {};
    const { __blocks, ...edits } = all;
    Object.entries(edits).forEach(([s, c]) => window.zpApply(s, c));
    zpExtras(__blocks);
  } catch { zpExtras(); }
})();
