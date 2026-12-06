// test-client.js — Local end-to-end test of the LORIA WhatsApp bot.
// Simulates Meta's webhook calls against the local server (dry-run mode:
// nothing is sent to Meta; outgoing messages land in sent_messages.json).
// Run:  DRY_RUN=true VERIFY_TOKEN=test123 node server.js   (in one terminal)
//       node test-client.js                                  (in another)
// Or simply: npm test  (starts the server, runs the scenario, stops it — see test.sh)

const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const FROM = '249912345678'; // fake customer number
let n = 0;

function envelope(message) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA_TEST',
        changes: [
          {
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '249000000000',
                phone_number_id: 'TEST',
              },
              messages: [message],
            },
            field: 'messages',
          },
        ],
      },
    ],
  };
}

async function post(payload) {
  const res = await fetch(`${BASE}/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  console.log(`  -> HTTP ${res.status} ${await res.text()}`);
}

let sentCount = 0;
function showNewSent() {
  let log = [];
  try {
    log = JSON.parse(fs.readFileSync('sent_messages.json', 'utf8'));
  } catch (_) {
    log = [];
  }
  const fresh = log.slice(sentCount);
  sentCount = log.length;
  for (const entry of fresh) {
    const p = entry.payload;
    const kind = p.type || p.status || 'payload';
    const text =
      p.text?.body ||
      p.interactive?.body?.text ||
      p.interactive?.header?.text ||
      JSON.stringify(p).slice(0, 200);
    console.log(`  [BOT -> ${p.to || 'meta'}] (${kind}) ${String(text).replace(/\n/g, ' | ')}`);
  }
  if (fresh.length === 0) console.log('  [BOT] (no outgoing message)');
}

async function text(body) {
  console.log(`\n[USER] ${body}`);
  await post(
    envelope({
      from: FROM,
      id: `wamid.${++n}`,
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: 'text',
      text: { body },
    })
  );
  await new Promise((r) => setTimeout(r, 200));
  showNewSent();
}

async function button(id, title) {
  console.log(`\n[USER taps] ${title} (${id})`);
  await post(
    envelope({
      from: FROM,
      id: `wamid.${++n}`,
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: 'interactive',
      interactive: { type: 'button_reply', button_reply: { id, title } },
    })
  );
  await new Promise((r) => setTimeout(r, 200));
  showNewSent();
}

async function main() {
  console.log('== 1. Webhook verification (correct token) ==');
  const v = await fetch(
    `${BASE}/webhook?hub.mode=subscribe&hub.verify_token=test123&hub.challenge=CHALLENGE_OK`
  );
  console.log(`  -> HTTP ${v.status} body: ${await v.text()}`);

  console.log('== 2. Webhook verification (wrong token, expect 403) ==');
  const v2 = await fetch(
    `${BASE}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=X`
  );
  console.log(`  -> HTTP ${v2.status}`);

  console.log('\n== 3. Full order flow ==');
  await text('السلام عليكم');
  await button('menu_browse', 'تصفح المنتجات');
  await button('cat_mascara', 'ماسكارا');
  await button('prod_flormar-mascara-m2360', 'ماسكارا فلورمار');
  await button('add_flormar-mascara-m2360', 'أضف للطلب');
  await text('2');
  await button('checkout', 'إتمام الطلب');
  await text('أحمد محمد');
  await text('0912345678');
  await text('الخرطوم، حي الرياض، شارع المشتل');
  await button('confirm_yes', 'تأكيد الطلب');

  console.log('\n== 4. Human handover ==');
  await text('موظف');

  console.log('\n== 5. Working hours (numbered fallback) ==');
  await text('القائمة');
  await text('2');

  console.log('\nDone. Inspect orders.json / sessions.json / sent_messages.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
