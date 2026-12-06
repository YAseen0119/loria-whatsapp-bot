// config.js — All settings come from environment variables (and a local .env file).
// Never commit real tokens: copy .env.example to .env and fill it in locally.

const fs = require('fs');
const path = require('path');

// Minimal .env loader (no dependency): KEY=VALUE lines, ignores comments/blank lines.
// Existing environment variables always win over .env.
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
    }
  }
}

module.exports = {
  // WhatsApp Cloud API credentials (from Meta Developers / WhatsApp Manager)
  token: process.env.WHATSAPP_TOKEN || '',
  phoneNumberId: process.env.PHONE_NUMBER_ID || '',
  verifyToken: process.env.VERIFY_TOKEN || 'loria_verify_token',
  appSecret: process.env.APP_SECRET || '', // optional; enables webhook signature check

  // Shop owner number (international format, no +, e.g. 249912345678).
  // New orders and human-handover requests are sent here via WhatsApp.
  ownerPhone: process.env.OWNER_PHONE_NUMBER || '249119979201',

  // Shop info shown to customers
  businessName: process.env.BUSINESS_NAME || 'LORIA',
  workingHours: process.env.WORKING_HOURS || 'يومياً من 9 صباحاً حتى 9 مساءً، والجمعة من 3 عصراً حتى 9 مساءً',
  location: process.env.STORE_LOCATION || 'الجريف غرب — بعد لفة كارثة وقبل محطة سبعة، مربع 78',
  deliveryInfo: process.env.DELIVERY_INFO || 'التوصيل حالياً داخل الجريف فقط',
  paymentMethods: process.env.PAYMENT_METHODS || 'كاش أو تحويل بنكي عند الاستلام',

  port: Number(process.env.PORT || 3000),
};
