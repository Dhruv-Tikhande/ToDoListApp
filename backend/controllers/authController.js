import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { setAuthCookie, clearAuthCookie } from '../utils/generateToken.js';
import { sendOtpEmail } from '../utils/emailService.js';

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_RESENDS_PER_HOUR = 5;
const OTP_WINDOW_MS = 60 * 60 * 1000;

const formatUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  isEmailVerified: user.isEmailVerified !== false,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const generateNumericOtp = () => crypto.randomInt(100000, 1000000).toString();

const issueOtpForUser = async (user) => {
  const otp = generateNumericOtp();
  const otpHash = await bcrypt.hash(otp, 10);
  const now = new Date();

  user.emailVerificationOtpHash = otpHash;
  user.emailVerificationExpiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);
  user.emailVerificationAttempts = 0;
  user.lastOtpSentAt = now;

  if (!user.otpResendWindowStart || now.getTime() - user.otpResendWindowStart.getTime() > OTP_WINDOW_MS) {
    user.otpResendWindowStart = now;
    user.otpResendCount = 1;
  } else {
    user.otpResendCount = (user.otpResendCount || 0) + 1;
  }

  await user.save();
  const mailResult = await sendOtpEmail({ to: user.email, name: user.name, otp });
  return { devOtp: mailResult?.devDemoOtp || null };
};

export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    if (!name?.trim() || !email?.trim() || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    const user = new User({
      name: name.trim(),
      email: normalizedEmail,
      password,
      isEmailVerified: false,
    });

    const { devOtp } = await issueOtpForUser(user);

    return res.status(201).json({
      message: 'Account created. Please verify your email with the 6-digit OTP sent to your inbox.',
      requiresVerification: true,
      email: user.email,
      ...(devOtp && process.env.NODE_ENV === 'development' ? { devOtp } : {}),
    });
  } catch (error) {
    return next(error);
  }
};

export const verifyOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    if (!email?.trim() || !otp || !/^\d{6}$/.test(String(otp).trim())) {
      return res.status(400).json({ message: 'Valid email and 6-digit OTP are required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+emailVerificationOtpHash');

    if (!user || user.isEmailVerified !== false) {
      return res.status(400).json({ message: 'Invalid or expired verification request' });
    }

    if ((user.emailVerificationAttempts || 0) >= OTP_MAX_ATTEMPTS) {
      return res.status(429).json({
        message: 'Maximum verification attempts exceeded. Please request a new OTP.',
      });
    }

    if (
      !user.emailVerificationOtpHash ||
      !user.emailVerificationExpiresAt ||
      user.emailVerificationExpiresAt < new Date()
    ) {
      return res.status(400).json({
        message: 'Verification code has expired. Please request a new OTP.',
      });
    }

    const isOtpValid = await bcrypt.compare(String(otp).trim(), user.emailVerificationOtpHash);
    if (!isOtpValid) {
      user.emailVerificationAttempts = (user.emailVerificationAttempts || 0) + 1;
      await user.save();
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - user.emailVerificationAttempts);
      return res.status(400).json({
        message:
          remaining > 0
            ? `Invalid verification code. ${remaining} attempt(s) remaining.`
            : 'Maximum verification attempts exceeded. Please request a new OTP.',
      });
    }

    user.isEmailVerified = true;
    user.emailVerificationOtpHash = null;
    user.emailVerificationExpiresAt = null;
    user.emailVerificationAttempts = 0;
    await user.save();

    setAuthCookie(res, user);

    return res.status(200).json({
      message: 'Email verified successfully',
      user: formatUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

export const resendOtp = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email?.trim()) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    // Generic safe response to avoid leaking account existence/verification status
    if (!user || user.isEmailVerified !== false) {
      return res.status(200).json({
        message: 'If an unverified account exists for this email, a new verification code has been sent.',
      });
    }

    const now = Date.now();
    if (user.lastOtpSentAt && now - user.lastOtpSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - (now - user.lastOtpSentAt.getTime())) / 1000
      );
      return res.status(429).json({
        message: `Please wait ${retryAfterSeconds} seconds before requesting another OTP.`,
        retryAfterSeconds,
      });
    }

    if (
      user.otpResendWindowStart &&
      now - user.otpResendWindowStart.getTime() <= OTP_WINDOW_MS &&
      (user.otpResendCount || 0) >= OTP_MAX_RESENDS_PER_HOUR
    ) {
      return res.status(429).json({
        message: 'Too many OTP requests. Please try again later.',
      });
    }

    const { devOtp } = await issueOtpForUser(user);

    return res.status(200).json({
      message: 'A new 6-digit verification code has been sent to your email.',
      ...(devOtp && process.env.NODE_ENV === 'development' ? { devOtp } : {}),
    });
  } catch (error) {
    return next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email?.trim() || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user || !(await user.matchPassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    // Existing users without isEmailVerified (undefined) or with true are treated as verified
    if (user.isEmailVerified === false) {
      return res.status(403).json({
        message: 'Please verify your email address before logging in.',
        requiresVerification: true,
        email: user.email,
      });
    }

    setAuthCookie(res, user);

    return res.status(200).json({
      message: 'Logged in successfully',
      user: formatUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

export const logout = (req, res) => {
  clearAuthCookie(res);
  return res.status(200).json({ message: 'Logged out successfully' });
};

export const getMe = async (req, res) => {
  return res.status(200).json({ user: formatUser(req.user) });
};
