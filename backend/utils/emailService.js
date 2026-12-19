import nodemailer from 'nodemailer';

let customTransporter = null;

/**
 * Allows automated tests to inject a mock Nodemailer transporter.
 */
export const setEmailTransporter = (transporter) => {
  customTransporter = transporter;
};

export const isSmtpConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);

const getTransporter = () => {
  if (customTransporter) {
    return customTransporter;
  }

  if (isSmtpConfigured()) {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;

    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
      },
    });
  }

  // Safe local fallback when SMTP is not configured (does not send external emails or log OTP)
  return nodemailer.createTransport({ jsonTransport: true });
};

export const sendOtpEmail = async ({ to, name, otp }) => {
  const transporter = getTransporter();
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER || 'TaskFlow <no-reply@taskflow.local>';

  const subject = 'Verify your TaskFlow account';
  const text = [
    `Hello ${name || 'there'},`,
    '',
    `Your TaskFlow email verification code is: ${otp}`,
    '',
    'This code will expire in 5 minutes.',
    'Security notice: Never share this verification code with anyone. TaskFlow will never ask you for this code.',
  ].join('\n');

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="margin: 0 0 12px; color: #4f46e5;">TaskFlow Email Verification</h2>
      <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6;">Hello ${name || 'there'},</p>
      <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6;">Use the 6-digit verification code below to verify your email address:</p>
      <div style="margin: 20px 0; padding: 16px; text-align: center; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px;">
        <span style="font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #0f172a;">${otp}</span>
      </div>
      <p style="margin: 0 0 12px; font-size: 13px; color: #475569;">This verification code expires in <strong>5 minutes</strong>.</p>
      <p style="margin: 0; font-size: 12px; color: #b91c1c; background: #fef2f2; padding: 10px 12px; border-radius: 8px;">
        <strong>Security Warning:</strong> Do not share this OTP with anyone. Our team will never ask for your verification code.
      </p>
    </div>
  `;

  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });

  // Expose OTP only in explicit development demo mode when SMTP is not configured
  const isDevDemo = process.env.NODE_ENV === 'development' && !isSmtpConfigured() && !customTransporter;
  return { devDemoOtp: isDevDemo ? otp : null };
};
