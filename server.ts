import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface OtpRecord {
  hash: string;
  salt: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

const otpStore = new Map<string, OtpRecord>();
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_OTP_ATTEMPTS = 5;

function hashOtp(otp: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

function isValidEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length >= 5 && trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function getSmtpConfig(): { user: string; pass: string } | null {
  const user = (process.env.SMTP_EMAIL || '').trim();
  const pass = (process.env.SMTP_APP_PASSWORD || '').trim();
  if (!user || !pass) return null;
  return { user, pass };
}

// Periodic cleanup of expired OTPs
setInterval(() => {
  const now = Date.now();
  for (const [key, rec] of otpStore.entries()) {
    if (now > rec.expiresAt) {
      otpStore.delete(key);
    }
  }
}, 60 * 1000).unref();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/otp/status', (_req, res) => {
    const smtp = getSmtpConfig();
    res.json({ emailOtpAvailable: Boolean(smtp) });
  });

  app.post('/api/otp/send', async (req, res) => {
    try {
      const rawEmail = req.body?.email;
      if (!isValidEmail(rawEmail)) {
        res.status(400).json({ ok: false, error: 'Valid Gmail address is required.' });
        return;
      }

      const email = rawEmail.trim().toLowerCase();
      const smtp = getSmtpConfig();
      if (!smtp) {
        res.json({
          ok: false,
          mode: 'unconfigured',
          error: 'Email OTP service is not configured on the server yet.'
        });
        return;
      }

      const now = Date.now();
      const existing = otpStore.get(email);
      if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
        res.status(429).json({
          ok: false,
          error: `Please wait ${waitSec} seconds before requesting another OTP.`,
          retryAfter: waitSec
        });
        return;
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashOtp(otp, salt);

      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: smtp.user,
          pass: smtp.pass
        }
      });

      await transporter.sendMail({
        from: `"Embroidery Machine" <${smtp.user}>`,
        to: email,
        subject: 'Embroidery Machine — Password Reset Verification Code',
        text: `Your password reset verification code is: ${otp}\n\nThis code is valid for 10 minutes. If you did not request a password reset, please ignore this email.`,
        html: `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 14px; background: #ffffff;">
            <div style="text-align: center; margin-bottom: 20px;">
              <div style="display: inline-block; width: 44px; height: 44px; line-height: 44px; border-radius: 12px; background: #0f172a; color: #ffffff; font-weight: 800; font-size: 16px;">EM</div>
              <h2 style="margin: 10px 0 4px; color: #0f172a;">Embroidery Machine</h2>
              <p style="margin: 0; color: #64748b; font-size: 13px;">Password Recovery Verification Code</p>
            </div>
            <p style="color: #334155; font-size: 14px; line-height: 1.5;">Use the verification code below to reset your account password:</p>
            <div style="margin: 20px 0; padding: 16px; text-align: center; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px;">
              <span style="font-size: 30px; font-weight: 800; letter-spacing: 6px; color: #0f172a;">${otp}</span>
            </div>
            <p style="color: #64748b; font-size: 12.5px; line-height: 1.5;">This code expires in <strong>10 minutes</strong>. Do not share this code with anyone.</p>
          </div>
        `
      });

      otpStore.set(email, {
        hash,
        salt,
        expiresAt: now + OTP_TTL_MS,
        lastSentAt: now,
        attempts: 0
      });

      res.json({ ok: true, mode: 'email' });
    } catch (err) {
      console.error('OTP send error:', err);
      res.status(500).json({
        ok: false,
        error: 'Failed to send verification email. Please verify SMTP settings or use Google account verification.'
      });
    }
  });

  app.post('/api/otp/verify', (req, res) => {
    const rawEmail = req.body?.email;
    const rawOtp = req.body?.otp;

    if (!isValidEmail(rawEmail) || typeof rawOtp !== 'string') {
      res.status(400).json({ ok: false, error: 'Email and 6-digit verification code are required.' });
      return;
    }

    const email = rawEmail.trim().toLowerCase();
    const otp = rawOtp.trim();
    if (!/^\d{6}$/.test(otp)) {
      res.status(400).json({ ok: false, error: 'Verification code must be 6 digits.' });
      return;
    }

    const record = otpStore.get(email);
    if (!record) {
      res.status(400).json({ ok: false, error: 'No active verification code found. Please request a new code.' });
      return;
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(email);
      res.status(400).json({ ok: false, error: 'Verification code has expired. Please request a new code.' });
      return;
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      otpStore.delete(email);
      res.status(429).json({ ok: false, error: 'Too many incorrect attempts. Please request a new code.' });
      return;
    }

    const expectedBuf = Buffer.from(record.hash, 'hex');
    const actualBuf = Buffer.from(hashOtp(otp, record.salt), 'hex');
    const isMatch = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!isMatch) {
      record.attempts += 1;
      const remainingAttempts = MAX_OTP_ATTEMPTS - record.attempts;
      if (remainingAttempts <= 0) {
        otpStore.delete(email);
      }
      res.status(400).json({
        ok: false,
        error: remainingAttempts > 0
          ? `Incorrect verification code. ${remainingAttempts} attempts remaining.`
          : 'Too many incorrect attempts. Please request a new code.'
      });
      return;
    }

    otpStore.delete(email);
    res.json({ ok: true, verified: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
