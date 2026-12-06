// server.js — Express webhook server for the LORIA WhatsApp shop bot.
//   GET  /webhook  — Meta webhook verification (hub.mode / hub.verify_token / hub.challenge)
//   POST /webhook  — incoming WhatsApp messages (text + interactive button/list replies)
//   GET  /         — health check
//
// Signature verification: if APP_SECRET is set in .env, Meta's
// X-Hub-Signature-256 header is checked (HMAC-SHA256 over the raw body).
// Without APP_SECRET the check is skipped — set it in production.
// (Limitation: without the secret, anyone who knows the URL could POST fake
// events; the verify token + signature are Meta's recommended protections.)

const express = require('express');
const crypto = require('crypto');
const config = require('./config');
const bot = require('./bot');
const send = require('./send');

const app = express();
// Keep the raw body so we can verify Meta's signature.
app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));

app.get('/', (_req, res) => res.send('LORIA WhatsApp bot is running 💄'));

app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === config.verifyToken) {
    console.log('Webhook verified ✅');
    return res.status(200).send(challenge);
  }
  console.warn('Webhook verification failed: wrong verify token');
  return res.sendStatus(403);
});

function signatureValid(req) {
  if (!config.appSecret) return true; // skipped when no secret is configured
  const sig = req.headers['x-hub-signature-256'];
  if (!sig || !req.rawBody) return false;
  const expected =
    'sha256=' +
    crypto.createHmac('sha256', config.appSecret).update(req.rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch (_) {
    return false;
  }
}

app.post('/webhook', async (req, res) => {
  if (!signatureValid(req)) {
    console.warn('Rejected webhook: invalid signature');
    return res.sendStatus(403);
  }
  const body = req.body;
  if (body.object !== 'whatsapp_business_account') return res.sendStatus(404);

  try {
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        for (const msg of value.messages || []) {
          await send.markRead(msg.id).catch(() => {});
          const from = msg.from;
          if (msg.type === 'text') {
            await bot.handleIncoming({ from, text: msg.text.body });
          } else if (msg.type === 'interactive') {
            const rep = msg.interactive.button_reply || msg.interactive.list_reply;
            if (rep) await bot.handleIncoming({ from, buttonId: rep.id });
          } else {
            // Voice notes, images, etc. — politely ask for text for now.
            await send.sendText(
              from,
              'عذراً، أستقبل الرسائل النصية فقط حالياً 💬\nاكتب (القائمة) لعرض الخيارات.'
            );
          }
        }
      }
    }
  } catch (err) {
    console.error('Webhook error:', err);
  }
  res.status(200).send('EVENT_RECEIVED');
});

app.listen(config.port, () => {
  console.log(`LORIA bot listening on port ${config.port}`);
  if (!config.token) {
    console.log('DRY-RUN mode: WHATSAPP_TOKEN not set — outgoing messages are logged, not sent.');
  }
});
