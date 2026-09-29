import nodemailer from "nodemailer";
import {
  RESET_TTL_SECONDS,
  SMTP_FROM,
  SMTP_HOST,
  SMTP_PASS,
  SMTP_PORT,
  SMTP_USER,
} from "./config.js";
import { logger } from "./logger.js";

function createTransport() {
  if (!SMTP_HOST) {
    return nodemailer.createTransport({ jsonTransport: true });
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  });
}

export async function sendPasswordReset({ to, resetUrl }) {
  const minutes = Math.max(1, Math.round(RESET_TTL_SECONDS / 60));
  const subject = "Восстановление доступа к книжной полке";
  const text = [
    "Здравствуйте!",
    "",
    `Чтобы задать новый пароль, перейдите по ссылке (она действует ${minutes} мин.):`,
    resetUrl,
    "",
    "Если вы не запрашивали восстановление, проигнорируйте это письмо.",
    "После смены пароля все текущие сессии будут завершены.",
  ].join("\n");

  const info = await createTransport().sendMail({
    from: SMTP_FROM,
    to,
    subject,
    text,
  });

  const preview = SMTP_HOST ? null : { to, subject, text, resetUrl };
  logger.info(
    {
      to,
      subject,
      messageId: info.messageId,
      transport: SMTP_HOST ? "smtp" : "json",
      ...(preview ? { body: text } : {}),
    },
    "email_sent",
  );

  return { preview };
}
