(function () {
  const root = document.getElementById('pd');
  const all = window.ZP_PRODUCTS || [];
  const id = new URLSearchParams(location.search).get('id');
  const p = all.find(x => x.id == id);
  if (!p) { root.innerHTML = '<p class="pd-empty">Product not found. <a href="shop.html">Back to shop</a></p>'; return; }
  document.title = p.name + ' · ZERO POINT';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const media = p.media?.length ? p.media : [p.image];
  const defaults = { Hoodie: ['S','M','L','XL'], 'T-shirt': ['S','M','L','XL'], Jacket: ['S','M','L','XL'], Pants: ['30','32','34','36'], Shoes: ['40','41','42','43','44'] };
  const sizes = p.sizes?.length ? p.sizes : defaults[p.category] || [];
  const stock = p.stock ?? null, out = stock === 0;
  const off = p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  const wished = JSON.parse(localStorage.getItem('zp_wishlist') || '[]').some(w => w.id == p.id);
  const slide = m => /\.(mp4|webm)$/.test(m) ? `<video src="${esc(m)}" controls playsinline></video>` : `<img src="${esc(m)}" alt="${esc(p.name)}">`;
  const many = media.length > 1;
  const related = all.filter(x => x.id != p.id).sort((a, b) => (b.category === p.category) - (a.category === p.category)).slice(0, 4);

  root.innerHTML = `
  <nav class="pd-crumb"><a href="index.html">Home</a> / <a href="shop.html">Shop</a> / ${esc(p.name)}</nav>
  <div class="pd-wrap">
    <div>
      <div class="pd-stage">
        <div class="pd-track">${media.map(m => `<div>${slide(m)}</div>`).join('')}</div>
        ${many ? '<button class="pd-nav prev" aria-label="Previous">‹</button><button class="pd-nav next" aria-label="Next">›</button><span class="pd-count"></span>' : ''}
      </div>
      ${many ? `<div class="pd-thumbs">${media.map((m, i) => `<button data-i="${i}">${/\.(mp4|webm)$/.test(m) ? '▶' : `<img src="${esc(m)}" alt="">`}</button>`).join('')}</div>` : ''}
    </div>
    <div class="pd-info">
      <small>${esc(p.category)}${p.badge ? ' · ' + esc(p.badge) : ''}</small>
      <h1>${esc(p.name)}</h1>
      <p class="pd-price">$${p.price}${off ? ` <s>$${p.oldPrice}</s> <em>${off}% off</em>` : ''}</p>
      <p>${out ? 'Out of stock' : stock && stock <= 5 ? `Only ${stock} left` : 'In stock'}</p>
      ${sizes.length ? `<div class="pd-row"><b>Size</b><a href="size-guide.html">Size guide</a></div><div class="pd-sizes">${sizes.map(s => `<button>${esc(s)}</button>`).join('')}</div>` : ''}
      <div class="pd-qty"><button data-q="-1" aria-label="Less">−</button><span>1</span><button data-q="1" aria-label="More">+</button></div>
      <div class="pd-actions">
        <button class="btn btn-outline" id="pdCart" ${out ? 'disabled' : ''}>Add to cart</button>
        <button class="btn btn-gold" id="pdBuy" ${out ? 'disabled' : ''}>Buy now</button>
      </div>
      <div class="pd-row">
        <button class="heart pd-wish ${wished ? 'on' : ''}" data-id="${esc(p.id)}" aria-label="Toggle wishlist"><i class="${wished ? 'fas' : 'far'} fa-heart"></i></button>
        <button class="pd-share"><i class="fas fa-share-alt"></i> Share</button>
      </div>
      <details open><summary>Description</summary><p class="pd-desc"></p></details>
      <details><summary>Shipping</summary><p><a href="shipping.html">See shipping information</a></p></details>
      <details><summary>Returns</summary><p><a href="returns.html">See our return policy</a></p></details>
    </div>
  </div>
  <h2 class="section-title">You may also like</h2>
  <div class="product-grid">${related.map(r => `<div class="product-card" data-id="${r.id}" data-name="${esc(r.name)}" data-price="${r.price}">
    <div class="card-image" style="background-image:url('${esc(r.image)}')"><button class="quick-add">Add to bag</button></div>
    <div class="card-info"><div class="card-title">${esc(r.name)}</div><div class="card-price">$${r.price}</div></div></div>`).join('')}</div>`;
  root.querySelector('.pd-desc').textContent = p.description || `${p.name} from our ${p.category} collection.`;

  // slider: swipe is native scroll-snap
  const track = root.querySelector('.pd-track');
  const current = () => Math.round(track.scrollLeft / (track.clientWidth || 1));
  const go = i => track.scrollTo({ left: ((i + media.length) % media.length) * track.clientWidth, behavior: 'smooth' });
  const mark = () => {
    const c = root.querySelector('.pd-count'); if (c) c.textContent = `${current() + 1} / ${media.length}`;
    root.querySelectorAll('.pd-thumbs button').forEach((b, i) => b.classList.toggle('on', i === current()));
    track.querySelectorAll('video').forEach(v => v.pause());
  };
  track.addEventListener('scroll', mark, { passive: true }); mark();
  document.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(current() - 1); if (e.key === 'ArrowRight') go(current() + 1); });

  let size = '', qty = 1;
  const add = () => {
    if (sizes.length && !size) { alert('Please select a size'); return false; }
    window.addToCart({ id: p.id, name: p.name, price: p.price, image: p.image, size, qty });
    return true;
  };
  root.addEventListener('click', async e => {
    const t = e.target.closest('button, img'); if (!t) return;
    if (t.matches('.prev')) go(current() - 1);
    else if (t.matches('.next')) go(current() + 1);
    else if (t.dataset.i) go(+t.dataset.i);
    else if (t.matches('.pd-track img')) { const d = document.createElement('dialog'); d.className = 'pd-zoom'; d.innerHTML = `<img src="${esc(t.getAttribute('src'))}" alt="">`; d.onclick = () => d.close(); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); }
    else if (t.closest('.pd-sizes')) { size = t.textContent; t.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); }
    else if (t.dataset.q) { qty = Math.max(1, Math.min(stock || 10, qty + +t.dataset.q)); root.querySelector('.pd-qty span').textContent = qty; }
    else if (t.id === 'pdCart') add();
    else if (t.id === 'pdBuy') { if (add()) document.getElementById('cartIcon').click(); }
    else if (t.matches('.pd-share')) {
      try { if (navigator.share) await navigator.share({ title: p.name, url: location.href }); else { await navigator.clipboard.writeText(location.href); alert('Link copied'); } } catch {}
    }
  });
})();
