// Standalone SMTP mailer. Runs only on your computer. No database, no external backend.
// SMTP credentials are used per request and never written to disk.
const express = require('express');
const nodemailer = require('nodemailer');
const path = require('path');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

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

app.post('/api/send', async (req, res) => {
  const { smtp, message } = req.body;
  try {
    const info = await makeTransport(smtp).sendMail({
      from: message.fromName ? { name: message.fromName, address: message.from } : message.from,
      replyTo: message.replyTo || message.from,   // replies go to a real inbox
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text
    });
    res.json({ ok: true, id: info.messageId });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '127.0.0.1', () => console.log(`Mailer running at http://localhost:${PORT}`));
