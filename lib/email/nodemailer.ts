import nodemailer from 'nodemailer';

import { emailVerificationTemplate } from './templates';

export const createTransporter = () => {
  return nodemailer.createTransport({
    host: process.env['SMTP_HOST'] || 'localhost',
    port: parseInt(process.env['SMTP_PORT'] || '587'),
    secure: false,
    auth: {
      user: process.env['SMTP_USER'],
      pass: process.env['SMTP_PASS'],
    },
  });
};

export const sendEmail = async (to: string, subject: string, html: string) => {
  const transporter = createTransporter();
  return await transporter.sendMail({
    from: process.env['SMTP_FROM'],
    to,
    subject,
    html,
  });
};

export const sendEmailVerification = async (email: string, token: string) => {
  const { cleanUrl } = await import('@/lib/utils');
  const baseUrl = cleanUrl(process.env['NEXT_PUBLIC_APP_URL'] || process.env['NEXT_PUBLIC_URL']);
  const verificationUrl = `${baseUrl}/verify-email?token=${token}`;
  const { subject, html } = emailVerificationTemplate(verificationUrl);
  return await sendEmail(email, subject, html);
};
