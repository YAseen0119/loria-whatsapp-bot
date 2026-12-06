// bot.js — Conversation logic (state machine) for the LORIA WhatsApp shop bot.
// All customer-facing text is Arabic (Sudanese-friendly, short and polite).
//
// States:
//   MAIN_MENU, BROWSE_CATALOG, CATEGORY_PRODUCTS, PRODUCT_DETAIL,
//   ORDER_QTY, ORDER_NAME, ORDER_PHONE, ORDER_ADDRESS, CONFIRM_ORDER,
//   DONE, HANDOVER
// Sessions persist in sessions.json, completed orders in orders.json.
//
// Global commands (work in any state):
//   "موظف" / "بشر" / "انسان"  -> HANDOVER to a human
//   "القائمة" / "رجوع" / "إلغاء" / "0" -> back to the main menu (cancels an open order)

const fs = require('fs');
const path = require('path');
const send = require('./send');
const catalog = require('./catalog.json');
const config = require('./config');

const SESSIONS_FILE = path.join(__dirname, 'sessions.json');
const ORDERS_FILE = path.join(__dirname, 'orders.json');

// ---------- JSON persistence ----------
function loadJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return fallback;
  }
}
function saveJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// ---------- session helpers ----------
function newSession() {
  return { state: 'MAIN_MENU', category: null, productId: null, cart: [], order: {} };
}
function getSession(waId) {
  const all = loadJson(SESSIONS_FILE, {});
  if (!all[waId]) {
    all[waId] = newSession();
    saveJson(SESSIONS_FILE, all);
  }
  return all[waId];
}
function saveSession(waId, session) {
  const all = loadJson(SESSIONS_FILE, {});
  all[waId] = session;
  saveJson(SESSIONS_FILE, all);
}
function resetToMenu(waId, session) {
  session.state = 'MAIN_MENU';
  session.category = null;
  session.productId = null;
  saveSession(waId, session);
}

// ---------- catalog helpers ----------
const categoryById = (id) => catalog.categories.find((c) => c.id === id);
const productById = (id) => catalog.products.find((p) => p.id === id);
const productsInCategory = (catId) => catalog.products.filter((p) => p.category === catId);

function priceText(p) {
  if (p.price == null) return 'السعر: يحدد قريباً 💬';
  return `السعر: ${p.price} ${p.currency || 'SDG'}`;
}
// Returns null when any cart item has no price yet (total is TBD then).
function cartTotal(cart) {
  let total = 0;
  for (const item of cart) {
    const p = productById(item.productId);
    if (!p || p.price == null) return null;
    total += p.price * item.qty;
  }
  return total;
}
function cartSummaryText(cart) {
  return cart
    .map((item) => {
      const p = productById(item.productId);
      const line =
        p.price == null
          ? 'السعر يحدد لاحقاً'
          : `${p.price * item.qty} ${p.currency || 'SDG'}`;
      return `• ${p.name_ar} × ${item.qty} — ${line}`;
    })
    .join('\n');
}
function asIndex(text, max) {
  const n = parseInt(text, 10);
  if (!Number.isNaN(n) && n >= 1 && n <= max) return n - 1;
  return -1;
}

// ---------- message senders ----------
async function showMainMenu(to) {
  const body =
    `أهلاً بيك في ${config.businessName} 💄✨\n` +
    `متجر مستحضرات التجميل\n\n` +
    `اختار من القائمة 👇\n` +
    `1️⃣ تصفح المنتجات\n` +
    `2️⃣ أوقات العمل\n` +
    `3️⃣ موقع المحل\n` +
    `4️⃣ التحدث مع موظف`;
  await send.sendButtons(to, body, [
    { id: 'menu_browse', title: 'تصفح المنتجات' },
    { id: 'menu_hours', title: 'أوقات العمل' },
    { id: 'menu_location', title: 'موقع المحل' },
  ]);
}

async function showCategories(to) {
  const numbered = catalog.categories
    .map((c, i) => `${i + 1}️⃣ ${c.name_ar}`)
    .join('\n');
  const sections = [
    {
      title: 'الفئات',
      rows: catalog.categories.map((c) => ({
        id: `cat_${c.id}`,
        title: c.name_ar,
        description: '',
      })),
    },
  ];
  await send.sendList(to, `اختار الفئة 👇\n${numbered}`, 'الفئات', sections);
}

async function showProducts(to, catId) {
  const cat = categoryById(catId);
  const items = productsInCategory(catId);
  const numbered = items
    .map((p, i) => `${i + 1}️⃣ ${p.name_ar} — ${priceText(p)}`)
    .join('\n');
  const sections = [
    {
      title: cat.name_ar,
      rows: items.map((p) => ({
        id: `prod_${p.id}`,
        title: p.name_ar.slice(0, 24), // WhatsApp list titles max 24 chars
        description: priceText(p).slice(0, 72),
      })),
    },
  ];
  await send.sendList(
    to,
    `${cat.name_ar} 💄\n${numbered}\n\nاكتب (القائمة) للرجوع الرئيسية`,
    'المنتجات',
    sections
  );
}

async function showProductDetail(to, productId) {
  const p = productById(productId);
  const colours =
    p.colours && p.colours.length ? `\n🎨 الألوان: ${p.colours.join('، ')}` : '';
  const body =
    `${p.name_ar}\n${p.name}\n\n${p.description || ''}${colours}\n\n${priceText(p)}`;
  await send.sendButtons(to, body, [
    { id: `add_${p.id}`, title: 'أضف للطلب 🛒' },
    { id: 'back_products', title: 'رجوع للمنتجات' },
  ]);
}

async function sendHours(to) {
  await send.sendText(
    to,
    `🕐 أوقات العمل:\n${config.workingHours}\n\nللاستفسار اكتب (موظف) 👤`
  );
}

async function sendLocation(to) {
  await send.sendText(
    to,
    `📍 موقع المحل:\n${config.location}\n\n🚚 التوصيل: ${config.deliveryInfo}`
  );
}

async function showConfirmation(from, session) {
  const total = cartTotal(session.cart);
  const totalText =
    total == null ? 'الإجمالي: يحدد عند التأكيد من المحل' : `الإجمالي: ${total} SDG`;
  const body =
    `🧾 ملخص طلبك:\n${cartSummaryText(session.cart)}\n\n` +
    `👤 الاسم: ${session.order.name}\n` +
    `📞 التلفون: ${session.order.phone}\n` +
    `📍 العنوان: ${session.order.address}\n\n` +
    `💰 ${totalText}\n` +
    `🚚 التوصيل: ${config.deliveryInfo}\n` +
    `💳 الدفع: ${config.paymentMethods}\n\n` +
    `أكد الطلب؟`;
  await send.sendButtons(from, body, [
    { id: 'confirm_yes', title: 'تأكيد الطلب ✅' },
    { id: 'confirm_no', title: 'إلغاء الطلب ❌' },
  ]);
}

// ---------- order placement ----------
async function placeOrder(from, session) {
  const orders = loadJson(ORDERS_FILE, []);
  const n = orders.length + 1;
  const now = new Date();
  const pad = (x) => String(x).padStart(2, '0');
  const orderNo = `LOR-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
    now.getDate()
  )}-${String(n).padStart(3, '0')}`;
  const total = cartTotal(session.cart);

  const order = {
    id: orderNo,
    waId: from,
    items: session.cart.map((item) => {
      const p = productById(item.productId);
      return {
        productId: item.productId,
        name_ar: p.name_ar,
        qty: item.qty,
        unitPrice: p.price,
        lineTotal: p.price == null ? null : p.price * item.qty,
      };
    }),
    name: session.order.name,
    phone: session.order.phone,
    address: session.order.address,
    total,
    currency: 'SDG',
    status: 'new',
    createdAt: now.toISOString(),
  };
  orders.push(order);
  saveJson(ORDERS_FILE, orders);

  // Notify the shop owner on WhatsApp
  const totalText = total == null ? 'يحدد عند التأكيد' : `${total} SDG`;
  const ownerMsg =
    `🛍️ طلب جديد ${orderNo}\n\n${cartSummaryText(session.cart)}\n\n` +
    `👤 ${order.name}\n📞 ${order.phone}\n📍 ${order.address}\n💰 الإجمالي: ${totalText}`;
  if (config.ownerPhone) {
    await send.sendText(config.ownerPhone, ownerMsg);
  } else {
    console.log(
      '[BOT] OWNER_PHONE_NUMBER is not set — order saved locally only, owner not notified.'
    );
  }

  session.cart = [];
  session.order = {};
  session.state = 'DONE';
  saveSession(from, session);

  await send.sendText(
    from,
    `تم استلام طلبك ✅\nرقم الطلب: ${orderNo}\n\nشكراً لثقتك في ${config.businessName} 💄\nسيتم التواصل معك قريباً للتأكيد.`
  );
  return showMainMenu(from);
}

// ---------- human handover ----------
async function handover(from, session) {
  session.state = 'HANDOVER';
  saveSession(from, session);
  await send.sendText(
    from,
    'تمام 👤 حولتك لأحد موظفينا، وسيرد عليك قريباً إن شاء الله.\nلو حابب ترجع للقائمة اكتب (القائمة).'
  );
  if (config.ownerPhone) {
    await send.sendText(config.ownerPhone, `👤 عميل طلب التحدث مع موظف: ${from}`);
  }
}

// ---------- per-state handlers ----------
async function handleMainMenu(from, session, input) {
  if (input === 'menu_browse' || input === '1') {
    session.state = 'BROWSE_CATALOG';
    saveSession(from, session);
    return showCategories(from);
  }
  if (input === 'menu_hours' || input === '2') return sendHours(from);
  if (input === 'menu_location' || input === '3') return sendLocation(from);
  if (input === '4') return handover(from, session);
  await send.sendText(from, 'عذراً، لم أفهم طلبك 😊 اختار من القائمة 👇');
  return showMainMenu(from);
}

async function handleBrowseCatalog(from, session, input) {
  if (input === 'more_browse') return showCategories(from);
  if (input === 'checkout') {
    if (session.cart.length === 0) {
      await send.sendText(from, 'سلتك فارغة حالياً 🙂 اختار منتج أولاً 👇');
      return showCategories(from);
    }
    session.state = 'ORDER_NAME';
    saveSession(from, session);
    return send.sendText(from, 'تمام 👌 عشان نكمل طلبك، اكتب اسمك الكامل:');
  }
  let catId = null;
  if (input.startsWith('cat_')) {
    catId = input.slice(4);
  } else {
    const idx = asIndex(input, catalog.categories.length);
    if (idx >= 0) catId = catalog.categories[idx].id;
  }
  if (catId && categoryById(catId)) {
    session.category = catId;
    session.state = 'CATEGORY_PRODUCTS';
    saveSession(from, session);
    return showProducts(from, catId);
  }
  await send.sendText(from, 'اختار فئة من القائمة 👇 أو اكتب (القائمة) للرجوع.');
  return showCategories(from);
}

async function handleCategoryProducts(from, session, input) {
  const items = productsInCategory(session.category);
  let prodId = null;
  if (input.startsWith('prod_')) {
    prodId = input.slice(5);
  } else {
    const idx = asIndex(input, items.length);
    if (idx >= 0) prodId = items[idx].id;
  }
  if (prodId && productById(prodId)) {
    session.productId = prodId;
    session.state = 'PRODUCT_DETAIL';
    saveSession(from, session);
    return showProductDetail(from, prodId);
  }
  await send.sendText(from, 'اختار منتج من القائمة 👇');
  return showProducts(from, session.category);
}

async function handleProductDetail(from, session, input) {
  if (input.startsWith('add_') || input === '1') {
    const pid = input.startsWith('add_') ? input.slice(4) : session.productId;
    session.productId = pid;
    session.state = 'ORDER_QTY';
    saveSession(from, session);
    const p = productById(pid);
    return send.sendText(from, `كم الكمية من ${p.name_ar}؟\nاكتب رقم، مثلاً: 2`);
  }
  if (input === 'back_products' || input === '2') {
    session.state = 'CATEGORY_PRODUCTS';
    saveSession(from, session);
    return showProducts(from, session.category);
  }
  return showProductDetail(from, session.productId);
}

async function handleOrderQty(from, session, input) {
  const qty = parseInt(input, 10);
  if (Number.isNaN(qty) || qty < 1 || qty > 99) {
    return send.sendText(from, 'اكتب كمية صحيحة (رقم من 1 إلى 99) 🙂');
  }
  const existing = session.cart.find((i) => i.productId === session.productId);
  if (existing) existing.qty += qty;
  else session.cart.push({ productId: session.productId, qty });
  session.state = 'BROWSE_CATALOG';
  saveSession(from, session);
  const p = productById(session.productId);
  await send.sendButtons(
    from,
    `تمت الإضافة ✅\n${p.name_ar} × ${qty}\n\nتحب تضيف حاجة تانية ولا نكمل الطلب؟`,
    [
      { id: 'checkout', title: 'إتمام الطلب ✅' },
      { id: 'more_browse', title: 'متابعة التصفح' },
    ]
  );
}

async function handleOrderName(from, session, input) {
  if (input.length < 2) {
    return send.sendText(from, 'اكتب اسمك الكامل لو سمحت 🙂');
  }
  session.order.name = input;
  session.state = 'ORDER_PHONE';
  saveSession(from, session);
  return send.sendText(
    from,
    `تشرفنا بيك يا ${input} 🌸\nرقم تلفونك للتواصل؟ (مثال: 0912345678)`
  );
}

async function handleOrderPhone(from, session, input) {
  const digits = input.replace(/[\s-]/g, '');
  if (!/^\+?\d{9,15}$/.test(digits)) {
    return send.sendText(
      from,
      'رقم التلفون ما واضح 😊 اكتب رقم صحيح (9 أرقام أو أكثر)، مثال: 0912345678'
    );
  }
  session.order.phone = digits;
  session.state = 'ORDER_ADDRESS';
  saveSession(from, session);
  return send.sendText(from, 'تمام 👌\nعنوان التوصيل؟ (المدينة + الحي + أقرب معلم)');
}

async function handleOrderAddress(from, session, input) {
  if (input.length < 3) {
    return send.sendText(from, 'اكتب عنوان أوضح شوية لو سمحت 🙂');
  }
  session.order.address = input;
  session.state = 'CONFIRM_ORDER';
  saveSession(from, session);
  return showConfirmation(from, session);
}

async function handleConfirmOrder(from, session, input) {
  if (input === 'confirm_yes' || input === '1') return placeOrder(from, session);
  if (input === 'confirm_no' || input === '2') {
    session.cart = [];
    session.order = {};
    resetToMenu(from, session);
    await send.sendText(from, 'تم إلغاء الطلب ❌');
    return showMainMenu(from);
  }
  return showConfirmation(from, session);
}

// ---------- main entry point ----------
async function handleIncoming({ from, text = '', buttonId = null }) {
  const session = getSession(from);
  const input = (buttonId || text || '').trim();
  const lower = input.toLowerCase();

  // ----- global: ask for a human anytime -----
  if (
    lower === 'menu_human' ||
    lower.includes('موظف') ||
    lower.includes('بشر') ||
    lower.includes('انسان') ||
    lower.includes('إنسان') ||
    lower.includes('خدمة العملاء')
  ) {
    return handover(from, session);
  }

  // ----- global: back to main menu / cancel -----
  if (
    ['القائمة', 'رجوع', 'إلغاء', 'cancel', 'back_menu', '0'].includes(lower)
  ) {
    if (session.state === 'CONFIRM_ORDER' || session.state.startsWith('ORDER_')) {
      session.cart = [];
      session.order = {};
      await send.sendText(from, 'تم إلغاء الطلب ❌\nرجعنا للقائمة الرئيسية 👇');
    }
    resetToMenu(from, session);
    return showMainMenu(from);
  }

  // ----- global: greeting -----
  if (
    lower.includes('سلام') ||
    lower.includes('مرحبا') ||
    lower === 'hi' ||
    lower === 'hello' ||
    lower.includes('هاي')
  ) {
    if (['MAIN_MENU', 'DONE', 'HANDOVER'].includes(session.state)) {
      resetToMenu(from, session);
      return showMainMenu(from);
    }
  }

  switch (session.state) {
    case 'MAIN_MENU':
      return handleMainMenu(from, session, input);
    case 'BROWSE_CATALOG':
      return handleBrowseCatalog(from, session, input);
    case 'CATEGORY_PRODUCTS':
      return handleCategoryProducts(from, session, input);
    case 'PRODUCT_DETAIL':
      return handleProductDetail(from, session, input);
    case 'ORDER_QTY':
      return handleOrderQty(from, session, input);
    case 'ORDER_NAME':
      return handleOrderName(from, session, input);
    case 'ORDER_PHONE':
      return handleOrderPhone(from, session, input);
    case 'ORDER_ADDRESS':
      return handleOrderAddress(from, session, input);
    case 'CONFIRM_ORDER':
      return handleConfirmOrder(from, session, input);
    case 'DONE':
      resetToMenu(from, session);
      return showMainMenu(from);
    case 'HANDOVER':
      await send.sendText(
        from,
        'طلبك وصل للموظف 👤 وسيرد عليك قريباً.\nلو حابب ترجع للقائمة اكتب (القائمة).'
      );
      return;
    default:
      resetToMenu(from, session);
      return showMainMenu(from);
  }
}

module.exports = { handleIncoming };
