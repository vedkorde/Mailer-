# Standalone Mailer

Send email from your own account through any SMTP server (Hostinger, Gmail, Yahoo, Outlook, Zoho, custom).
No database, no external backend. Everything runs on your computer.

## Setup
1. Install Node.js 18+ from https://nodejs.org
2. Windows: double-click `start.bat`. Mac/Linux: run `./start.sh`
   (or run `npm install` then `npm start`, and open http://localhost:3000)

## SMTP details
- Hostinger: smtp.hostinger.com, port 465, full mailbox address + its password
- Gmail: smtp.gmail.com, port 465, app password (needs 2-step verification)
- Yahoo: smtp.mail.yahoo.com, port 465, app password
- Outlook: smtp-mail.outlook.com, port 587

## Personalisation
Use {{name}}, {{email}} or any CSV column in subject and body. Fallback: {{name|there}}.
CSV must have an `email` header (see sample.csv).

## Notes
- Emails are normal, replyable emails. Replies go to the Reply-To address (defaults to your sender address).
- The sender email should match the SMTP account, or your provider may rewrite or reject it.
- Passwords are never saved. Only non-secret fields are remembered in your browser.
- For good deliverability, set up SPF, DKIM and DMARC on your domain (Hostinger does this by default).
