// MongoDB storage: whole shop data is one document, uploads are stored in 1 MB chunks
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { MongoClient } = require('mongodb');

let connecting, store = null, pending = null;

function database() {
  if (!process.env.MONGODB_URI) return Promise.reject(new Error('MONGODB_URI is not set'));
  connecting = connecting || new MongoClient(process.env.MONGODB_URI).connect()
    .then((c) => c.db('zeropoint'))
    .catch((e) => { connecting = null; throw e; });
  return connecting;
}

const hashPassword = (p, salt = crypto.randomBytes(16).toString('hex')) =>
  salt + ':' + crypto.scryptSync(String(p), salt, 32).toString('hex');
const checkPassword = (p, saved) => hashPassword(p, saved.split(':')[0]) === saved;

// Very first run: copy data/db.json and create the admin account
function seed() {
  let data = {};
  try { data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'db.json'), 'utf8')); } catch {}
  return {
    pages: {}, products: [], orders: [], wishlists: {}, ...data,
    users: [{ id: 'u-admin-1', name: 'Admin', email: 'admin', role: 'admin',
      password: hashPassword(process.env.ADMIN_PASSWORD || 'admin123') }]
  };
}

// Loads fresh data before every request and saves it before the response is sent
async function middleware(req, res, next) {
  try {
    const col = (await database()).collection('store');
    let doc = await col.findOne({ _id: 'main' });
    if (!doc) {
      await col.updateOne({ _id: 'main' }, { $setOnInsert: { v: 1, data: seed() } }, { upsert: true });
      doc = await col.findOne({ _id: 'main' });
    }
    store = doc;
    pending = null;
    const json = res.json.bind(res);
    res.json = (body) => {
      const save = pending;
      pending = null;
      if (!save) return json(body);
      col.updateOne({ _id: 'main', v: save.v }, { $set: { data: save.data }, $inc: { v: 1 } })
        .then((r) => {
          if (!r.matchedCount) res.status(409);
          json(r.matchedCount ? body : { error: 'Data changed, please try again' });
        })
        .catch(() => { res.status(500); json({ error: 'Could not save' }); });
      return res;
    };
    next();
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Database connection failed' });
  }
}
const readDb = () => structuredClone(store.data);
const writeDb = (data) => { pending = { v: store.v, data }; };

const SIZE = 1024 * 1024;
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', mp4: 'video/mp4', webm: 'video/webm' };

async function saveChunk(file, n, total, size, buffer) {
  const col = (await database()).collection('media');
  await col.updateOne({ _id: file + ':' + n }, { $set: { file, n, total, size, data: buffer } }, { upsert: true });
}

// Sends an uploaded file; videos are sent in ranges so they can play and seek
async function sendMedia(req, res, next) {
  try {
    const col = (await database()).collection('media');
    const file = 'uploads/' + req.params.file;
    const first = await col.findOne({ _id: file + ':0' });
    if (!first) return next();
    const size = first.size;
    let start = 0, end = size - 1;
    const range = /^bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (range) {
      start = Number(range[1]);
      end = Math.min(range[2] ? Number(range[2]) : end, start + 2 * SIZE - 1, size - 1);
      if (start > end) return res.status(416).end();
      res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`);
    }
    res.set({ 'Content-Type': TYPES[file.split('.').pop()], 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'X-Content-Type-Options': 'nosniff' });
    for (let n = Math.floor(start / SIZE); n <= Math.floor(end / SIZE); n++) {
      const chunk = n === 0 ? first : await col.findOne({ _id: file + ':' + n });
      const buf = Buffer.from(chunk.data.buffer);
      res.write(buf.subarray(Math.max(0, start - n * SIZE), Math.min(buf.length, end - n * SIZE + 1)));
    }
    res.end();
  } catch (err) { next(err); }
}

module.exports = { middleware, readDb, writeDb, saveChunk, sendMedia, hashPassword, checkPassword, TYPES, SIZE };
