try { process.loadEnvFile(); } catch { /* Vercel sets env variables itself */ }
const express = require('express');
const { middleware, readDb, writeDb, saveChunk, sendMedia, hashPassword, checkPassword, TYPES, SIZE } = require('./db');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT_DIR = __dirname;

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));


// Signed login token (works on serverless; changing the password cancels it)
const SECRET = process.env.JWT_SECRET || process.env.MONGODB_URI || 'local-dev';
const sign = (user, exp) => crypto.createHmac('sha256', SECRET).update(`${user.id}.${exp}.${user.password}`).digest('hex');
const makeToken = (user) => { const exp = Date.now() + 7 * 864e5; return `${user.id}.${exp}.${sign(user, exp)}`; };

function getAuthUser(req) {
  const [id, exp, sig] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (!sig || Number(exp) < Date.now()) return null;
  const user = readDb().users.find((u) => u.id === id);
  return user && sig === sign(user, exp) ? user : null;
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Login required' });
    }
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: `Access denied for role: ${user.role}` });
    }
    req.user = user;
    next();
  };
}

app.get('/uploads/:file', sendMedia);
app.use(['/api', '/catalog.js'], middleware);

// --- AUTH ROUTES ---
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email, and password are required' });
  }

  const cleanRole = 'user';
  const db = readDb();

  if (db.users.some((u) => u.email.toLowerCase() === String(email).toLowerCase())) {
    return res.status(409).json({ error: 'Email already exists' });
  }

  const newUser = {
    id: 'u-' + crypto.randomBytes(4).toString('hex'),
    name: String(name).trim(),
    email: String(email).trim(),
    password: hashPassword(password),
    role: cleanRole
  };

  db.users.push(newUser);
  writeDb(db);

  const token = makeToken(newUser);

  res.status(201).json({
    token,
    user: { id: newUser.id, name: newUser.name, email: newUser.email, role: newUser.role }
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const db = readDb();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === String(email || '').toLowerCase() && checkPassword(password || '', u.password)
  );

  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = makeToken(user);

  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

// --- PAGE & SECTION CMS ROUTES ---
app.get('/api/pages', (req, res) => {
  const db = readDb();
  res.json(db.pages);
});

app.get('/api/pages/:pageName', (req, res) => {
  const db = readDb();
  const pageName = req.params.pageName;
  const pageData = db.pages[pageName];
  if (!pageData) {
    return res.status(404).json({ error: 'Page not found in CMS' });
  }
  res.json(pageData);
});

// Admin can edit ANY page and ANY section (add/update/delete sections or fields)
app.put('/api/admin/pages/:pageName', requireRole('admin'), (req, res) => {
  const db = readDb();
  const pageName = req.params.pageName;
  const { pageTitle, sections } = req.body;

  if (!db.pages[pageName]) {
    db.pages[pageName] = { pageTitle: pageName, sections: {} };
  }

  if (typeof pageTitle === 'string') {
    db.pages[pageName].pageTitle = pageTitle;
  }
  if (sections && typeof sections === 'object') {
    db.pages[pageName].sections = sections;
  }

  writeDb(db);
  res.json({ message: 'Page updated successfully', page: db.pages[pageName] });
});

app.patch('/api/admin/pages/:pageName/sections/:sectionKey', requireRole('admin'), (req, res) => {
  const db = readDb();
  const { pageName, sectionKey } = req.params;

  if (!db.pages[pageName]) {
    db.pages[pageName] = { pageTitle: pageName, sections: {} };
  }

  db.pages[pageName].sections[sectionKey] = {
    ...(db.pages[pageName].sections[sectionKey] || {}),
    ...req.body
  };

  writeDb(db);
  res.json({ message: 'Section updated', section: db.pages[pageName].sections[sectionKey] });
});

// --- PRODUCT ROUTES (Public view, Admin create & update) ---
app.get('/api/products', (req, res) => {
  const db = readDb();
  const { category, sellerId } = req.query;
  let list = db.products;
  if (category) list = list.filter((p) => p.category === category);
  if (sellerId) list = list.filter((p) => p.sellerId === sellerId);
  res.json(list);
});

app.post('/api/products', requireRole('admin'), (req, res) => {
  const { title, price, category, image, stock } = req.body;
  if (!title || price === undefined) {
    return res.status(400).json({ error: 'title and price are required' });
  }

  const db = readDb();
  const product = {
    id: 'p-' + crypto.randomBytes(4).toString('hex'),
    title: String(title).trim(),
    price: Number(price),
    category: category || 'shop',
    image: image || 'oversized.webp',
    stock: Number(stock ?? 10),
    sellerId: req.user.id,
    sellerName: req.user.name
  };

  db.products.push(product);
  writeDb(db);
  res.status(201).json(product);
});

app.put('/api/products/:id', requireRole('admin'), (req, res) => {
  const db = readDb();
  const idx = db.products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Product not found' });

  const product = db.products[idx];
  if (req.user.role !== 'admin' && product.sellerId !== req.user.id) {
    return res.status(403).json({ error: 'You can only edit your own products' });
  }

  db.products[idx] = {
    ...product,
    ...req.body,
    id: product.id,
    sellerId: product.sellerId
  };

  writeDb(db);
  res.json(db.products[idx]);
});

app.delete('/api/products/:id', requireRole('admin'), (req, res) => {
  const db = readDb();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  if (req.user.role !== 'admin' && product.sellerId !== req.user.id) {
    return res.status(403).json({ error: 'You can only delete your own products' });
  }

  db.products = db.products.filter((p) => p.id !== req.params.id);
  writeDb(db);
  res.json({ message: 'Product deleted' });
});

// --- ORDER & WISHLIST ROUTES ---
app.get('/api/orders', requireRole('user', 'admin'), (req, res) => {
  const db = readDb();
  if (req.user.role === 'admin') {
    return res.json(db.orders);
  }
  return res.json(db.orders.filter((o) => o.userId === req.user.id));
});

app.post('/api/orders', requireRole('user', 'admin'), (req, res) => {
  const { items, address } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Order items are required' });
  }

  const db = readDb();
  const enrichedItems = items.map((item) => {
    const found = db.products.find((p) => p.id === item.productId) || {};
    const qty = Number(item.qty || 1);
    const price = Number(found.price ?? item.price ?? 0);
    return {
      productId: item.productId,
      title: found.title || item.title || 'Item',
      price,
      qty,
      sellerId: found.sellerId || null
    };
  });

  const total = enrichedItems.reduce((sum, i) => sum + i.price * i.qty, 0);

  const order = {
    id: 'ord-' + crypto.randomBytes(4).toString('hex'),
    userId: req.user.id,
    userName: req.user.name,
    address: address || 'Default Address',
    items: enrichedItems,
    total,
    status: 'pending',
    createdAt: new Date().toISOString()
  };

  db.orders.push(order);
  writeDb(db);
  res.status(201).json(order);
});

app.patch('/api/orders/:id/status', requireRole('admin'), (req, res) => {
  const { status } = req.body;
  const db = readDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  order.status = status || 'confirmed';
  writeDb(db);
  res.json(order);
});

app.get('/api/wishlist', requireRole('user', 'admin'), (req, res) => {
  const db = readDb();
  res.json(db.wishlists[req.user.id] || []);
});

app.post('/api/wishlist/toggle', requireRole('user', 'admin'), (req, res) => {
  const { productId } = req.body;
  if (!productId) return res.status(400).json({ error: 'productId is required' });

  const db = readDb();
  const list = db.wishlists[req.user.id] || [];
  const exists = list.includes(productId);
  const updated = exists ? list.filter((id) => id !== productId) : [...list, productId];

  db.wishlists[req.user.id] = updated;
  writeDb(db);
  res.json({ wishlist: updated });
});

// --- ADMIN USER MANAGEMENT ---
app.get('/api/admin/users', requireRole('admin'), (req, res) => {
  const db = readDb();
  res.json(db.users.map(({ password, ...safe }) => safe));
});

app.patch('/api/admin/users/:id/role', requireRole('admin'), (req, res) => {
  const { role } = req.body;
  if (!['user', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  const db = readDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });

  target.role = role;
  writeDb(db);
  res.json({ id: target.id, name: target.name, email: target.email, role: target.role });
});

// Serve static HTML/CSS/JS/Images from Zero-Point-main
// ---------- SHOP CATALOG, ORDER, CONTACT ----------
const clean = (v, n = 200) => String(v ?? '').replace(/[<>"'`\\]/g, '').trim().slice(0, n);

// Prothombar main.js er product list database-e copy hoy
function shopDb() {
  const db = readDb();
  if (!db.catalog) {
    const src = fs.readFileSync(path.join(ROOT_DIR, 'main.js'), 'utf8');
    const list = src.match(/\|\| (\[\s*\{ id: 1,[\s\S]*?\n\s*\]);/);
    db.catalog = list ? require('vm').runInNewContext(list[1]) : [];
    writeDb(db);
  }
  db.messages = db.messages || [];
  db.shopOrders = db.shopOrders || [];
  return db;
}

// Shop page: ?show=sale or ?filter=Summer narrows the product list
const FILTER_JS = `(function(){var q=new URLSearchParams(location.search),s=q.get('show'),f=q.get('filter');
if(!/shop/.test(location.pathname)||!(s||f))return;
window.ZP_PRODUCTS=window.ZP_PRODUCTS.filter(function(p){var t=p.tags||[];
return f?(p.filters||[]).indexOf(f)>-1:t.indexOf(s)>-1||(s==='limited'&&p.badge==='Limited')||(s==='sale'&&p.oldPrice>p.price);});})();`;

app.get('/catalog.js', (req, res) => {
  res.type('js').send('window.ZP_PRODUCTS = ' + JSON.stringify(shopDb().catalog) + ';window.ZP_FILTERS = ' + JSON.stringify(shopDb().filters || []) + ';' + FILTER_JS);
});

app.put('/api/admin/filters', requireRole('admin'), (req, res) => {
  const db = shopDb();
  db.filters = [...new Set((req.body.filters || []).map((f) => clean(f, 30)).filter(Boolean))];
  writeDb(db);
  res.json(db.filters);
});

function saveProduct(req, res) {
  const db = shopDb();
  const b = req.body;
  const id = Number(req.params.id) || Math.max(0, ...db.catalog.map((p) => p.id)) + 1;
  const old = db.catalog.find((p) => p.id === id);
  if (req.params.id && !old) return res.status(404).json({ error: 'Product not found' });
  const product = {
    badge: '', tags: [], ...old, id,
    ...(b.badge !== undefined && { badge: clean(b.badge, 20) }),
    ...(Array.isArray(b.tags) && { tags: b.tags.map((t) => clean(t, 20)) }),
    ...(Array.isArray(b.filters) && { filters: b.filters.map((f) => clean(f, 30)) }),
    ...(Array.isArray(b.media) && { media: b.media.filter((m) => /^[\w\- .\/]+$/.test(m)).slice(0, 10) }),
    ...(b.sizes !== undefined && { sizes: String(b.sizes).split(',').map((s) => clean(s, 10)).filter(Boolean).slice(0, 12) }),
    ...(b.stock !== undefined && { stock: b.stock === '' ? null : Math.max(0, parseInt(b.stock) || 0) }),
    description: String(b.description ?? '').slice(0, 1000),
    oldPrice: Number(b.oldPrice) || 0,
    name: clean(b.name), price: Number(b.price),
    category: clean(b.category), image: clean(b.image) || 'oversized.webp'
  };
  if (!product.name || !product.category || !(product.price >= 0)) {
    return res.status(400).json({ error: 'Name, price and category are required' });
  }
  if (old) Object.assign(old, product); else db.catalog.push(product);
  writeDb(db);
  res.json(product);
}
app.post('/api/admin/catalog', requireRole('admin'), saveProduct);
app.put('/api/admin/catalog/:id', requireRole('admin'), saveProduct);
app.delete('/api/admin/catalog/:id', requireRole('admin'), (req, res) => {
  const db = shopDb();
  db.catalog = db.catalog.filter((p) => p.id !== Number(req.params.id));
  writeDb(db);
  res.json({ ok: true });
});

const STATUS = ['received', 'confirmed', 'packed', 'shipped', 'on_the_way', 'delivered', 'cancelled'];
const note = (db, userId, text) => { db.notes = [{ userId, text, ts: Date.now() }, ...(db.notes || [])].slice(0, 500); };
function setStatus(db, o, status) {
  o.status = status;
  o.history = [...(o.history || []), { status, ts: Date.now() }];
  if (o.userId) note(db, o.userId, `Order #${o.id}: ${status.replace(/_/g, ' ')}`);
}
const signedIn = requireRole('user', 'admin');

app.post('/api/checkout', signedIn, (req, res) => {
  const db = shopDb();
  const phone = clean(req.body.phone, 20), address = clean(req.body.address, 300);
  if (!phone || !address) return res.status(400).json({ error: 'Phone and address are required' });
  const items = (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 50).map((i) => {
    const p = db.catalog.find((x) => x.id == i.id);
    return p && { id: p.id, name: i.size ? `${p.name} (${clean(i.size, 10)})` : p.name, price: p.price, image: p.image, qty: Math.max(1, parseInt(i.qty) || 1) };
  }).filter(Boolean);
  if (!items.length) return res.status(400).json({ error: 'Cart is empty' });
  const order = {
    id: 'ZP-' + crypto.randomBytes(4).toString('hex').toUpperCase(), otp: String(crypto.randomInt(100000, 1000000)),
    date: new Date().toISOString(), userId: req.user.id, customer: req.user.email, name: req.user.name, phone, address,
    items, total: items.reduce((s, i) => s + i.price * i.qty, 0)
  };
  setStatus(db, order, 'received');
  db.shopOrders.unshift(order);
  writeDb(db);
  res.json(order);
});
app.get('/api/my/orders', signedIn, (req, res) => res.json(shopDb().shopOrders.filter((o) => o.userId === req.user.id)));
app.post('/api/my/orders/:id/cancel', signedIn, (req, res) => {
  const db = shopDb();
  const o = db.shopOrders.find((x) => x.id === req.params.id && x.userId === req.user.id);
  if (!o || !['received', 'confirmed'].includes(o.status)) return res.status(400).json({ error: 'This order cannot be cancelled' });
  setStatus(db, o, 'cancelled');
  writeDb(db);
  res.json(o);
});
app.patch('/api/admin/shop-orders/:id', requireRole('admin'), (req, res) => {
  const db = shopDb();
  const o = db.shopOrders.find((x) => x.id === req.params.id);
  if (!o || !STATUS.includes(req.body.status)) return res.status(400).json({ error: 'Invalid order or status' });
  setStatus(db, o, req.body.status);
  writeDb(db);
  res.json(o);
});
app.get('/api/notifications', signedIn, (req, res) => res.json((readDb().notes || []).filter((n) => n.userId === req.user.id || n.userId === '*').slice(0, 30)));
app.post('/api/admin/notify', requireRole('admin'), (req, res) => {
  const text = clean(req.body.text, 300);
  if (!text) return res.status(400).json({ error: 'Write a message' });
  const db = shopDb();
  note(db, '*', text);
  writeDb(db);
  res.json({ ok: true });
});

app.post('/api/contact', (req, res) => {
  const { name, email, subject, message } = req.body;
  if (!name || !email || !message) return res.status(400).json({ error: 'Please fill in all fields' });
  const db = shopDb();
  db.messages.unshift({ date: new Date().toISOString(), name: clean(name), email: clean(email), subject: clean(subject), message: clean(message, 2000) });
  writeDb(db);
  res.json({ ok: true });
});

app.get('/api/admin/inbox', requireRole('admin'), (req, res) => {
  const { catalog, shopOrders, messages, filters = [] } = shopDb();
  res.json({ catalog, orders: shopOrders, messages, filters });
});

app.patch('/api/admin/users/:id/password', requireRole('admin'), (req, res) => {
  const password = String(req.body.password || '');
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  const db = readDb();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  user.password = hashPassword(password);
  writeDb(db);
  res.json({ ok: true });
});

app.get('/admin', (req, res) => res.sendFile(path.join(ROOT_DIR, 'admin', 'index.html')));

// ---------- IMAGE UPLOAD & PAGE CONTENT ----------
app.post('/api/admin/upload', requireRole('admin'), async (req, res) => {
  const { ext, id, n, total, size, data } = req.body;
  const buffer = Buffer.from(String(data || ''), 'base64');
  if (!TYPES[ext] || !/^[a-z0-9]{8,30}$/.test(id) || !(size > 0 && size <= 25 * SIZE) || total !== Math.ceil(size / SIZE) || !(n >= 0 && n < total) || buffer.length > SIZE) {
    return res.status(400).json({ error: 'Only images or MP4/WEBM videos up to 25MB' });
  }
  const file = `uploads/${id}.${ext}`;
  try {
    await saveChunk(file, n, total, size, buffer);
    res.json({ file });
  } catch { res.status(500).json({ error: 'Upload failed' }); }
});
app.get('/api/content/:page', (req, res) => res.json(readDb().content?.[req.params.page] || {}));
app.put('/api/admin/content/:page', requireRole('admin'), (req, res) => {
  const db = readDb();
  db.content = db.content || {};
  db.content[clean(req.params.page, 40)] = req.body;
  writeDb(db);
  res.json({ ok: true });
});

// Database ar server file browser theke block
app.use((req, res, next) => {
  let p;
  try { p = path.posix.normalize(decodeURIComponent(req.path)).toLowerCase(); } catch { return res.sendStatus(400); }
  if (/^\/(data|node_modules|server\.js|db\.js|package|vercel\.json)/.test(p) || p.endsWith('.env') || p.includes('/.')) return res.sendStatus(404);
  next();
});
app.use(express.static(ROOT_DIR));

if (require.main === module) {
  app.listen(PORT, () => console.log(`Zero-Point running at http://localhost:${PORT}  (admin: /admin)`));
}
module.exports = app;
