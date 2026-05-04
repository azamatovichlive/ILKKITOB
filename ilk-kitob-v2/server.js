require('dotenv').config();
const express = require('express');
const TelegramBot = require('node-telegram-bot-api');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'ilkkitob_secret';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);
app.use('/uploads', express.static(uploadsDir));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => cb(null, `pay_${Date.now()}${path.extname(file.originalname)}`)
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (['image/jpeg','image/jpg','image/png','image/webp'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Faqat rasm!'));
  }
});

// ── DB ────────────────────────────────────────────────────────────
const DB_FILE = path.join(__dirname, 'db.json');

function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    const init = { users: [], orders: [], reviews: [], books: defaultBooks() };
    fs.writeFileSync(DB_FILE, JSON.stringify(init, null, 2));
    return init;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function writeDB(d) { fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2)); }

function defaultBooks() {
  const cats = [
    { id:'1', title:"O'tkan kunlar", author:'Abdulla Qodiriy', price:45000, category:'Badiiy', description:"O'zbek adabiyotining eng mashhur romani. Sevgi, sadoqat va hayot haqida.", stock:15, rating:4.9, reviews:128, color:'#7B2D8B' },
    { id:'2', title:'Mehrobdan chayon', author:'Abdulla Qodiriy', price:42000, category:'Badiiy', description:'Qodiriyning ikkinchi mashhur romani.', stock:8, rating:4.8, reviews:95, color:'#1A6B5A' },
    { id:'3', title:'Atomik Odatlar', author:'James Clear', price:85000, category:"O'z-o'zini rivojlantirish", description:'Yaxshi odatlarni shakllantirish haqida.', stock:20, rating:4.9, reviews:312, color:'#C0392B' },
    { id:'4', title:"Boy dad, Kambag'al dad", author:'Robert Kiyosaki', price:78000, category:'Biznes', description:'Moliyaviy savodxonlik haqida.', stock:18, rating:4.8, reviews:245, color:'#D4A017' },
    { id:'5', title:'1984', author:'George Orwell', price:62000, category:'Badiiy', description:'Totalitar jamiyat haqida klassik.', stock:10, rating:4.9, reviews:189, color:'#2C3E50' },
    { id:'6', title:'Sariq devni minib', author:"Xurshid Do'stmuhammad", price:55000, category:'Badiiy', description:'Zamonaviy o\'zbek prozasi.', stock:12, rating:4.7, reviews:67, color:'#8B4513' },
    { id:'7', title:'Python dasturlash', author:'Eric Matthes', price:95000, category:'Texnologiya', description:'Pythonni noldan o\'rganish.', stock:7, rating:4.8, reviews:156, color:'#1565C0' },
    { id:'8', title:'Bolalar psixologiyasi', author:'Aziza Umurova', price:68000, category:'Psixologiya', description:'Ota-onalar uchun qo\'llanma.', stock:14, rating:4.6, reviews:78, color:'#2E7D32' },
    { id:'9', title:"Nutq san'ati", author:'Dale Carnegie', price:72000, category:"O'z-o'zini rivojlantirish", description:"Odamlar bilan muloqot qilish san'ati.", stock:16, rating:4.7, reviews:203, color:'#AD1457' },
    { id:'10', title:'Alchemist', author:'Paulo Coelho', price:58000, category:'Badiiy', description:'Orzu va qismat haqida falsafiy roman.', stock:22, rating:4.8, reviews:421, color:'#E65100' },
  ];
  return cats;
}

// ── Telegram Bot ────────────────────────────────────────────────────
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID;
let bot = null;

if (BOT_TOKEN && BOT_TOKEN !== 'your_bot_token_here') {
  try {
    bot = new TelegramBot(BOT_TOKEN, { polling: true });
    console.log('✅ @ilkkitobbot ishga tushdi');

    bot.on('message', async (msg) => {
      const chatId = msg.chat.id;
      const text = msg.text || '';
      const name = msg.from.first_name || 'Foydalanuvchi';
      const uname = msg.from.username ? `@${msg.from.username}` : '—';

      if (text === '/start') {
        return bot.sendMessage(chatId,
          `📚 *Ilk Kitob Botiga Xush Kelibsiz!*\n\n` +
          `Salom, ${name}! 👋\n\n` +
          `Bu bot orqali:\n` +
          `✅ Buyurtma holatingizni bilishingiz\n` +
          `✅ Muammolaringizni yuborishingiz mumkin\n\n` +
          `🌐 Sayt: https://ilkkitob.onrender.com\n\n` +
          `Savolingizni yozing — tez javob beramiz! 🚀`,
          { parse_mode: 'Markdown' }
        );
      }

      if (text === '/orders') {
        return bot.sendMessage(chatId, '📦 Buyurtma raqamingizni yuboring (masalan: `ABC12345`)', { parse_mode: 'Markdown' });
      }

      // Admin komandalar
      if (chatId.toString() === ADMIN_CHAT_ID?.toString()) {
        if (text === '/stats') {
          const db = readDB();
          const total = db.orders.length;
          const pending = db.orders.filter(o => o.status === 'pending').length;
          const done = db.orders.filter(o => o.status === 'completed').length;
          const revenue = db.orders.filter(o => o.status === 'completed').reduce((s, o) => s + o.totalPrice, 0);
          return bot.sendMessage(chatId,
            `📊 *Statistika*\n\n📦 Jami: ${total}\n⏳ Kutmoqda: ${pending}\n✅ Bajarilgan: ${done}\n💰 Daromad: ${revenue.toLocaleString()} so'm`,
            { parse_mode: 'Markdown' }
          );
        }
        if (text.startsWith('/reply ')) {
          const parts = text.split(' ');
          const targetId = parts[1];
          const reply = parts.slice(2).join(' ');
          try {
            await bot.sendMessage(targetId, `📨 *Ilk Kitob javobi:*\n\n${reply}`, { parse_mode: 'Markdown' });
            return bot.sendMessage(chatId, '✅ Yuborildi!');
          } catch(e) {
            return bot.sendMessage(chatId, '❌ Xato: ' + e.message);
          }
        }
        return; // admin o'z xabarini adminga yo'naltirmaydi
      }

      // Oddiy foydalanuvchi xabari → adminga
      if (ADMIN_CHAT_ID) {
        bot.sendMessage(ADMIN_CHAT_ID,
          `📩 *Yangi xabar*\n\n👤 ${name} (${uname})\n🆔 \`${chatId}\`\n\n💬 ${text}\n\n📱 Javob: \`/reply ${chatId} xabaringiz\``,
          { parse_mode: 'Markdown' }
        );
        bot.sendMessage(chatId, '✅ Xabaringiz qabul qilindi! Tez orada javob beramiz 🕐');
      }
    });
  } catch(e) {
    console.error('Bot xatosi:', e.message);
  }
} else {
  console.warn('⚠️  TELEGRAM_BOT_TOKEN sozlanmagan');
}

async function notifyAdmin(text, photoPath = null) {
  if (!bot || !ADMIN_CHAT_ID) return;
  try {
    if (photoPath && fs.existsSync(photoPath)) {
      await bot.sendPhoto(ADMIN_CHAT_ID, fs.createReadStream(photoPath), { caption: text, parse_mode: 'Markdown' });
    } else {
      await bot.sendMessage(ADMIN_CHAT_ID, text, { parse_mode: 'Markdown' });
    }
  } catch(e) { console.error('Telegram xato:', e.message); }
}

// ── Auth Middleware ───────────────────────────────────────────────
function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, message: 'Token kerak' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ success: false, message: 'Token noto\'g\'ri' });
  }
}

// ── Auth Routes ───────────────────────────────────────────────────
app.post('/api/auth/register', async (req, res) => {
  const { name, phone, password } = req.body;
  if (!name || !phone || !password) return res.status(400).json({ success: false, message: 'Barcha maydonlar kerak' });
  if (password.length < 6) return res.status(400).json({ success: false, message: 'Parol kamida 6 ta belgi' });

  const db = readDB();
  if (db.users.find(u => u.phone === phone)) {
    return res.status(400).json({ success: false, message: 'Bu telefon raqam ro\'yxatdan o\'tgan' });
  }

  const hashed = await bcrypt.hash(password, 10);
  const user = { id: uuidv4(), name, phone, password: hashed, createdAt: new Date().toISOString() };
  db.users.push(user);
  writeDB(db);

  const token = jwt.sign({ id: user.id, name: user.name, phone: user.phone }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ success: true, token, user: { id: user.id, name: user.name, phone: user.phone } });
});

app.post('/api/auth/login', async (req, res) => {
  const { phone, password } = req.body;
  if (!phone || !password) return res.status(400).json({ success: false, message: 'Telefon va parol kiriting' });

  const db = readDB();
  const user = db.users.find(u => u.phone === phone);
  if (!user) return res.status(400).json({ success: false, message: 'Foydalanuvchi topilmadi' });

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(400).json({ success: false, message: 'Parol noto\'g\'ri' });

  const token = jwt.sign({ id: user.id, name: user.name, phone: user.phone }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ success: true, token, user: { id: user.id, name: user.name, phone: user.phone } });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json({ success: true, user: req.user });
});

// ── Books ─────────────────────────────────────────────────────────
app.get('/api/books', (req, res) => {
  const db = readDB();
  let books = [...db.books];
  const { category, search, sort } = req.query;
  if (category && category !== 'all') books = books.filter(b => b.category === category);
  if (search) { const q = search.toLowerCase(); books = books.filter(b => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q)); }
  if (sort === 'price_asc') books.sort((a,b) => a.price - b.price);
  if (sort === 'price_desc') books.sort((a,b) => b.price - a.price);
  if (sort === 'rating') books.sort((a,b) => b.rating - a.rating);
  res.json({ success: true, books });
});

app.get('/api/books/:id', (req, res) => {
  const db = readDB();
  const book = db.books.find(b => b.id === req.params.id);
  if (!book) return res.status(404).json({ success: false, message: 'Topilmadi' });
  const reviews = db.reviews.filter(r => r.bookId === req.params.id);
  res.json({ success: true, book: { ...book, reviewsList: reviews } });
});

// ── Orders ────────────────────────────────────────────────────────
app.post('/api/orders', upload.single('paymentScreenshot'), async (req, res) => {
  try {
    const { customerName, phone, region, city, address, items, totalPrice } = req.body;
    if (!customerName || !phone || !region || !address || !items) {
      return res.status(400).json({ success: false, message: 'Barcha maydonlarni to\'ldiring' });
    }
    if (!req.file) return res.status(400).json({ success: false, message: 'To\'lov skrinshoti kerak' });

    const db = readDB();
    const orderId = uuidv4().slice(0,8).toUpperCase();
    const parsedItems = JSON.parse(items);

    const order = {
      id: orderId, customerName, phone, region, city: city||'', address,
      items: parsedItems, totalPrice: parseFloat(totalPrice),
      paymentScreenshot: req.file.filename,
      status: 'pending', createdAt: new Date().toISOString()
    };
    db.orders.push(order);
    writeDB(db);

    const list = parsedItems.map(i => `   📖 ${i.title} ×${i.quantity} = ${(i.price*i.quantity).toLocaleString()} so'm`).join('\n');
    await notifyAdmin(
      `🛍️ *YANGI BUYURTMA!*\n━━━━━━━━━━━━━━━\n🆔 №: \`${orderId}\`\n👤 ${customerName}\n📞 ${phone}\n📍 ${region}, ${city||''}, ${address}\n\n📚 Tarkib:\n${list}\n\n💰 *Jami: ${parseFloat(totalPrice).toLocaleString()} so'm*\n📸 Skrinshot ↓`,
      path.join(uploadsDir, req.file.filename)
    );

    res.json({ success: true, orderId, message: 'Buyurtma qabul qilindi!' });
  } catch(e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

app.get('/api/orders/:id', (req, res) => {
  const db = readDB();
  const order = db.orders.find(o => o.id === req.params.id.toUpperCase());
  if (!order) return res.status(404).json({ success: false, message: 'Topilmadi' });
  const { paymentScreenshot, ...safe } = order;
  res.json({ success: true, order: safe });
});

// ── Reviews ───────────────────────────────────────────────────────
app.post('/api/reviews', (req, res) => {
  const { bookId, customerName, rating, comment } = req.body;
  if (!bookId || !customerName || !rating || !comment) return res.status(400).json({ success: false, message: 'To\'ldiring' });
  const db = readDB();
  const review = { id: uuidv4().slice(0,8), bookId, customerName, rating: parseInt(rating), comment, createdAt: new Date().toISOString() };
  db.reviews.push(review);
  const bookRevs = db.reviews.filter(r => r.bookId === bookId);
  const book = db.books.find(b => b.id === bookId);
  if (book) { book.rating = Math.round(bookRevs.reduce((s,r)=>s+r.rating,0)/bookRevs.length*10)/10; book.reviews = bookRevs.length; }
  writeDB(db);
  res.json({ success: true });
});

app.get('/api/reviews/:bookId', (req, res) => {
  const db = readDB();
  res.json({ success: true, reviews: db.reviews.filter(r => r.bookId === req.params.bookId).sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt)) });
});

// ── Admin ─────────────────────────────────────────────────────────
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  const secret = process.env.ADMIN_SECRET || 'admin2024';
  if (password !== secret) return res.status(403).json({ success: false, message: 'Noto\'g\'ri parol' });
  const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ success: true, token });
});

function adminAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false });
  try {
    const d = jwt.verify(token, JWT_SECRET);
    if (d.role !== 'admin') return res.status(403).json({ success: false });
    next();
  } catch { res.status(401).json({ success: false }); }
}

app.get('/api/admin/orders', adminAuth, (req, res) => {
  const db = readDB();
  res.json({ success: true, orders: db.orders.sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt)) });
});

app.patch('/api/admin/orders/:id', adminAuth, (req, res) => {
  const db = readDB();
  const order = db.orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ success: false });
  order.status = req.body.status;
  writeDB(db);

  // Foydalanuvchi telefon bo'yicha izlash va bot xabari
  const statusText = { pending: '⏳ Kutilmoqda', processing: '🔄 Tayyorlanmoqda', shipped: '🚚 Jo\'natildi', completed: '✅ Yetkazildi', cancelled: '❌ Bekor qilindi' };
  notifyAdmin(`📦 Buyurtma №${order.id} holati: *${statusText[order.status] || order.status}*`, null);

  res.json({ success: true });
});

app.get('/api/admin/stats', adminAuth, (req, res) => {
  const db = readDB();
  const orders = db.orders;
  res.json({
    success: true,
    stats: {
      total: orders.length,
      pending: orders.filter(o => o.status === 'pending').length,
      processing: orders.filter(o => o.status === 'processing').length,
      shipped: orders.filter(o => o.status === 'shipped').length,
      completed: orders.filter(o => o.status === 'completed').length,
      cancelled: orders.filter(o => o.status === 'cancelled').length,
      revenue: orders.filter(o => o.status === 'completed').reduce((s,o) => s+o.totalPrice, 0),
      users: db.users.length,
      books: db.books.length
    }
  });
});

app.get('/api/admin/books', adminAuth, (req, res) => {
  const db = readDB();
  res.json({ success: true, books: db.books });
});

app.post('/api/admin/books', adminAuth, (req, res) => {
  const db = readDB();
  const book = { id: uuidv4().slice(0,8), ...req.body, rating: 0, reviews: 0 };
  db.books.push(book);
  writeDB(db);
  res.json({ success: true, book });
});

app.put('/api/admin/books/:id', adminAuth, (req, res) => {
  const db = readDB();
  const i = db.books.findIndex(b => b.id === req.params.id);
  if (i === -1) return res.status(404).json({ success: false });
  db.books[i] = { ...db.books[i], ...req.body };
  writeDB(db);
  res.json({ success: true });
});

app.delete('/api/admin/books/:id', adminAuth, (req, res) => {
  const db = readDB();
  db.books = db.books.filter(b => b.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

app.listen(PORT, () => {
  console.log(`\n🚀 Ilk Kitob v2 ishga tushdi!`);
  console.log(`📡 http://localhost:${PORT}\n`);
});
