// Standalone SMTP mailer. Runs only on your computer. No database, no external backend.
// SMTP credentials are used per request and never written to disk.
const express = require('express');
const nodemailer = require('nodemailer');
const path = require('path');

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: res => res.setHeader('Cache-Control', 'no-store')
}));

function makeTransport(s) {
  const port = Number(s.port);
  return nodemailer.createTransport({
    host: s.host,
    port,
    secure: port === 465,           // 465 = SSL, 587/25 = STARTTLS
    requireTLS: port !== 465 && s.starttls !== false,
    auth: { user: s.user, pass: s.pass },
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 30000
  });
}

app.post('/api/verify', async (req, res) => {
  try {
    await makeTransport(req.body.smtp).verify();
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
function extractEmail(v) {
  const s = String(v || '').trim();
  const m = s.match(/<([^<>]+)>/);
  return (m ? m[1] : s).trim();
}

app.post('/api/send', async (req, res) => {
  const { smtp, message } = req.body;
  const fromAddr = extractEmail(message && message.from);
  if (!EMAIL_RE.test(fromAddr)) {
    return res.status(400).json({ ok: false, error: 'Invalid Sender email (From): must be a full address with a domain (e.g. you@yourdomain.com).' });
  }
  const replyToAddr = message.replyTo ? extractEmail(message.replyTo) : fromAddr;
  if (!EMAIL_RE.test(replyToAddr)) {
    return res.status(400).json({ ok: false, error: 'Invalid Reply-to email address.' });
  }
  const attachments = Array.isArray(message && message.attachments)
    ? message.attachments
        .filter(a => a && a.filename && a.contentBase64)
        .map(a => ({
          filename: String(a.filename),
          content: Buffer.from(String(a.contentBase64), 'base64'),
          contentType: a.contentType ? String(a.contentType) : undefined,
          cid: a.cid ? String(a.cid) : undefined
        }))
    : undefined;
  try {
    const mail = {
      from: message.fromName ? { name: message.fromName, address: fromAddr } : fromAddr,
      replyTo: replyToAddr,   // replies go to a real inbox
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text
    };
    if (attachments && attachments.length) mail.attachments = attachments;
    const info = await makeTransport(smtp).sendMail(mail);
    res.json({ ok: true, id: info.messageId });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '127.0.0.1', () => console.log(`Mailer running at http://localhost:${PORT}`));
