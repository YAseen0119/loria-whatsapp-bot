// send.js — Helper for sending messages through the WhatsApp Cloud API.
// Uses the built-in fetch (Node 18+), no extra dependency.
//
// DRY-RUN MODE: if WHATSAPP_TOKEN is missing / "TEST", or DRY_RUN=true,
// nothing is sent to Meta. Outgoing messages are printed to the console
// and appended to sent_messages.json so local tests can inspect them.

const fs = require('fs');
const path = require('path');
const config = require('./config');

const GRAPH_BASE = 'https://graph.facebook.com/v19.0';
const SENT_LOG = path.join(__dirname, 'sent_messages.json');

function isDryRun() {
  return !config.token || config.token === 'TEST' || process.env.DRY_RUN === 'true';
}

async function sendPayload(payload) {
  if (isDryRun()) {
    console.log('[DRY-RUN] would send:', JSON.stringify(payload));
    let log = [];
    try {
      log = JSON.parse(fs.readFileSync(SENT_LOG, 'utf8'));
    } catch (_) {
      log = [];
    }
    log.push({ at: new Date().toISOString(), payload });
    fs.writeFileSync(SENT_LOG, JSON.stringify(log, null, 2));
    return { dryRun: true };
  }

  const url = `${GRAPH_BASE}/${config.phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('WhatsApp API error:', res.status, JSON.stringify(data));
  }
  return data;
}

// Plain text message
async function sendText(to, body) {
  return sendPayload({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { body, preview_url: false },
  });
}

// Interactive reply buttons (max 3, title max 20 chars each).
// buttons: [{ id, title }]
async function sendButtons(to, bodyText, buttons) {
  return sendPayload({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: bodyText },
      action: {
        buttons: buttons.map((b) => ({
          type: 'reply',
          reply: { id: b.id, title: b.title },
        })),
      },
    },
  });
}

// Interactive list message (up to 10 rows per section).
// sections: [{ title, rows: [{ id, title, description }] }]
async function sendList(to, bodyText, buttonText, sections) {
  return sendPayload({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: bodyText },
      action: { button: buttonText, sections },
    },
  });
}

// Mark an incoming message as read (blue ticks)
async function markRead(messageId) {
  return sendPayload({
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: messageId,
  });
}

module.exports = { sendText, sendButtons, sendList, markRead };
