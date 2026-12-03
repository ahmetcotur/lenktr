import nodemailer from "nodemailer";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { pool, transaction } from "./db.js";

export const siteUrl = (process.env.APP_URL || "https://lenk.tr").replace(
  /\/$/,
  "",
);
const escape = (value) =>
  String(value || "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
const brand = {
  canvas: "#08090D",
  surface: "#111419",
  primary: "#3B82F6",
  primaryDark: "#2563EB",
  accent: "#A3E635",
  text: "#172036",
  muted: "#64748B",
  page: "#EEF2F7",
  font: "'Plus Jakarta Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif",
};
export function renderMail({ title, intro, button, url, details = "" }) {
  const logoUrl = `${siteUrl}/logo-lenk.png`;
  const year = new Date().getUTCFullYear();
  const cta = url
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:32px 0 8px"><tr><td style="border-radius:12px;background:${brand.primaryDark};background-image:linear-gradient(135deg,${brand.primaryDark},${brand.primary})"><a href="${escape(url)}" target="_blank" style="display:inline-block;padding:15px 30px;font-family:${brand.font};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">${escape(button)} &rarr;</a></td></tr></table><p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:${brand.muted}">Buton çalışmıyorsa bu bağlantıyı tarayıcınıza yapıştırın:<br><a href="${escape(url)}" style="color:${brand.primaryDark};text-decoration:underline;word-break:break-all">${escape(url)}</a></p>`
    : "";
  const detailBlock = details
    ? `<div style="margin:24px 0 0;padding:16px 18px;background:#F5F7FB;border-left:4px solid ${brand.primary};border-radius:8px;font-size:15px;line-height:1.7;color:${brand.text};white-space:pre-wrap">${escape(details)}</div>`
    : "";
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${escape(title)}</title></head><body style="margin:0;padding:0;background:${brand.page};-webkit-text-size-adjust:100%"><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escape(intro)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${brand.page}"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;font-family:${brand.font};color:${brand.text}">`
    + `<tr><td style="background:${brand.canvas};background-image:radial-gradient(circle at 85% 0%,rgba(59,130,246,0.35),transparent 60%);border-radius:20px 20px 0 0;padding:28px 32px"><a href="${siteUrl}" target="_blank" style="text-decoration:none"><img src="${logoUrl}" width="138" height="40" alt="LENK.TR" style="display:block;border:0;height:40px;width:138px;color:#ffffff;font-size:24px;font-weight:800;font-family:${brand.font}"></a></td></tr>`
    + `<tr><td style="height:4px;line-height:4px;font-size:0;background:${brand.primary};background-image:linear-gradient(90deg,${brand.primary},${brand.accent})">&nbsp;</td></tr>`
    + `<tr><td style="background:#ffffff;border-radius:0 0 20px 20px;padding:36px 32px 32px"><h1 style="margin:0 0 16px;font-size:26px;line-height:1.3;font-weight:800;color:${brand.canvas}">${escape(title)}</h1><p style="margin:0;font-size:16px;line-height:1.7;color:#334155">${escape(intro)}</p>${detailBlock}${cta}<p style="margin:32px 0 0;padding-top:20px;border-top:1px solid #E2E8F0;font-size:13px;line-height:1.6;color:${brand.muted}">Bu mesaj LENK.TR hesabınız veya talebiniz hakkında gönderildi. Şifrenizi asla e-postayla istemeyiz.</p></td></tr>`
    + `<tr><td align="center" style="padding:24px 16px 0;font-size:12px;line-height:1.7;color:${brand.muted}"><a href="${siteUrl}" target="_blank" style="color:${brand.text};font-weight:700;text-decoration:none">LENK.TR</a> &middot; Bağlantılarını tek bir yerde düzenle, paylaş ve takip et.<br>&copy; ${year} LENK.TR</td></tr>`
    + `</table></td></tr></table></body></html>`;
  return {
    html,
    text: `${title}\n\n${intro}\n\n${details}\n\n${url ? `${button}: ${url}\n\n` : ""}LENK.TR — ${siteUrl}`,
  };
}
export async function enqueueMail(
  connection,
  {
    userId = null,
    to,
    kind,
    subject,
    content,
    replyTo = null,
    expiresAt = null,
  },
) {
  const id = randomUUID(),
    message = renderMail(content);
  await connection.execute(
    "INSERT INTO mail_outbox(id,user_id,recipient,kind,subject,html_body,text_body,reply_to,expires_at) VALUES(?,?,?,?,?,?,?,?,?)",
    [
      id,
      userId,
      to,
      kind,
      subject,
      message.html,
      message.text,
      replyTo,
      expiresAt,
    ],
  );
  return id;
}
// Resend HTTPS API transport (https://resend.com/docs/api-reference/emails/send-email).
// Uses port 443, so it works on hosts that block outbound SMTP ports.
export function createResendTransport(
  apiKey = process.env.RESEND_API_KEY,
  fetchImpl = globalThis.fetch,
) {
  return {
    async sendMail({ from, to, subject, html, text, replyTo, messageId }) {
      const response = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          ...(messageId
            ? { "Idempotency-Key": messageId.replace(/[<>]/g, "") }
            : {}),
        },
        body: JSON.stringify({
          from: from.name ? `${from.name} <${from.address}>` : from.address,
          to: [to],
          subject,
          html,
          text,
          ...(replyTo ? { reply_to: replyTo } : {}),
          ...(messageId ? { headers: { "Message-ID": messageId } } : {}),
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const code = `RESEND_${response.status}${body.name ? `_${body.name}` : ""}`;
        console.error("Resend:", code, body.message || "");
        throw Object.assign(new Error(body.message || "Resend error"), {
          code,
        });
      }
      const body = await response.json().catch(() => ({}));
      return { messageId: body.id, rejected: [] };
    },
    close() {},
  };
}
export function createMailTransport() {
  if (process.env.RESEND_API_KEY && process.env.MAIL_FROM_ADDRESS)
    return createResendTransport();
  if (
    !process.env.SMTP_HOST ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASSWORD ||
    !process.env.MAIL_FROM_ADDRESS
  )
    return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: Number(process.env.SMTP_PORT || 465) === 465,
    requireTLS: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    tls: {
      servername: process.env.SMTP_SERVERNAME || process.env.SMTP_HOST,
      ...(process.env.SMTP_CA_FILE
        ? { ca: readFileSync(process.env.SMTP_CA_FILE) }
        : {}),
      rejectUnauthorized: true,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
export async function deliverMailBatch(transport, batchSize = 10) {
  if (!transport) return 0;
  let delivered = 0;
  for (let index = 0; index < batchSize; index++) {
    const mail = await transaction(async (connection) => {
      await connection.execute(
        "UPDATE mail_outbox SET status='failed',html_body=NULL,text_body=NULL,last_error='expired' WHERE status IN ('pending','sending') AND expires_at IS NOT NULL AND expires_at<UTC_TIMESTAMP()",
      );
      await connection.execute(
        "UPDATE mail_outbox SET status=IF(attempts>=5,'failed','pending'),html_body=IF(attempts>=5,NULL,html_body),text_body=IF(attempts>=5,NULL,text_body) WHERE status='sending' AND locked_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 MINUTE)",
      );
      const [rows] = await connection.execute(
        "SELECT * FROM mail_outbox WHERE status='pending' AND next_attempt_at<=UTC_TIMESTAMP() ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED",
      );
      if (!rows[0]) return null;
      await connection.execute(
        "UPDATE mail_outbox SET status='sending',attempts=attempts+1,locked_at=UTC_TIMESTAMP() WHERE id=?",
        [rows[0].id],
      );
      return rows[0];
    });
    if (!mail) break;
    try {
      const result = await transport.sendMail({
        from: {
          name: process.env.MAIL_FROM_NAME || "LENK.TR",
          address: process.env.MAIL_FROM_ADDRESS,
        },
        to: mail.recipient,
        subject: mail.subject,
        html: mail.html_body,
        text: mail.text_body,
        ...(mail.reply_to ? { replyTo: mail.reply_to } : {}),
        messageId: `<${mail.id}@${process.env.MAIL_FROM_ADDRESS.split("@")[1]}>`,
      });
      if (result.rejected?.length)
        throw Object.assign(new Error("Recipient rejected"), {
          code: "RECIPIENT_REJECTED",
        });
      await pool.execute(
        "UPDATE mail_outbox SET status='sent',sent_at=UTC_TIMESTAMP(),html_body=NULL,text_body=NULL,last_error=NULL WHERE id=?",
        [mail.id],
      );
      delivered++;
    } catch (error) {
      const attempts = mail.attempts + 1;
      await pool.execute(
        "UPDATE mail_outbox SET status=?,next_attempt_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? SECOND),last_error=?,html_body=IF(? >=5,NULL,html_body),text_body=IF(? >=5,NULL,text_body) WHERE id=?",
        [
          attempts >= 5 ? "failed" : "pending",
          Math.min(3600, 30 * 2 ** attempts),
          String(error.code || "SMTP_ERROR").slice(0, 100),
          attempts,
          attempts,
          mail.id,
        ],
      );
    }
  }
  return delivered;
}
export function startMailWorker() {
  const transport = createMailTransport();
  if (!transport) {
    console.warn(
      "Mail is not configured (set RESEND_API_KEY or SMTP_*, plus MAIL_FROM_ADDRESS); mail remains in the delivery queue.",
    );
    return () => {};
  }
  let active = false;
  const tick = async () => {
    if (active) return;
    active = true;
    try {
      await deliverMailBatch(transport);
    } catch (error) {
      console.error("Mail worker:", error.code || "WORKER_ERROR");
    } finally {
      active = false;
    }
  };
  const timer = setInterval(tick, 15000);
  timer.unref();
  void tick();
  return () => {
    clearInterval(timer);
    transport.close();
  };
}
