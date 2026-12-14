import { config } from "../config.js";

let transport; // created on first use
async function getTransport() {
  if (transport !== undefined) return transport;
  transport = null;
  if (config.smtpUrl) {
    try {
      const nodemailer = (await import("nodemailer")).default; // optional dependency: npm i nodemailer
      transport = nodemailer.createTransport(config.smtpUrl);
    } catch {
      console.error("SMTP_URL is set but the 'nodemailer' package is not installed. Run: npm i nodemailer");
    }
  }
  return transport;
}

// Without SMTP the message is printed to the console, which is enough for local development.
export async function sendMail({ to, subject, text, replyTo }) {
  const t = await getTransport();
  if (!t) {
    console.log(`\n--- email (not sent: no SMTP configured) ---\nTo: ${to}\nSubject: ${subject}\n${text}\n---`);
    return;
  }
  await t.sendMail({ from: config.mailFrom, to, subject, text, replyTo });
}
