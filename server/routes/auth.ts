import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { UserModel } from '../models/User.ts';
import {
  requireAuth,
  requireDatabase,
  signUserToken,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { authLimiter } from '../middleware/security.ts';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z.string().min(1, 'Password is required.').max(128),
});

const googleSignInSchema = z.object({
  googleAccessToken: z.string().min(10, 'Invalid Google token.').max(4096),
});

const preferencesSchema = z.object({
  theme: z.enum(['dark', 'light']).optional(),
  language: z.enum(['en', 'hi']).optional(),
  voiceEnabled: z.boolean().optional(),
  autoSpeak: z.boolean().optional(),
  voiceRate: z.number().min(0.6).max(1.6).optional(),
  assistantPersona: z.enum(['concise', 'balanced', 'detailed']).optional(),
});

function serializeUser(user: {
  _id: unknown;
  name: string;
  email: string;
  oauthIdentity?: { provider: string; email: string; picture?: string };
  preferences?: Record<string, unknown>;
  createdAt?: Date;
}) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    hasGoogleIdentity: Boolean(user.oauthIdentity?.provider === 'google'),
    picture: user.oauthIdentity?.picture || null,
    preferences: {
      theme: 'dark',
      language: 'en',
      voiceEnabled: true,
      autoSpeak: false,
      voiceRate: 1.0,
      assistantPersona: 'balanced',
      ...(user.preferences || {}),
    },
    createdAt: user.createdAt,
  };
}

router.post('/register', authLimiter, requireDatabase, async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await UserModel.findOne({ email }).lean();
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Try signing in.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await UserModel.create({
      name: parsed.data.name,
      email,
      passwordHash,
    });

    const token = signUserToken(String(user._id), user.email);
    res.status(201).json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, requireDatabase, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const user = await UserModel.findOne({ email }).select('+passwordHash');
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    const token = signUserToken(String(user._id), user.email);
    res.json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/google', authLimiter, requireDatabase, async (req, res, next) => {
  try {
    const parsed = googleSignInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing Google access token.' });
      return;
    }

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: {
        Authorization: `Bearer ${parsed.data.googleAccessToken}`,
      },
    });

    if (!userInfoRes.ok) {
      res.status(401).json({ error: 'Unable to verify Google account. Please sign in again.' });
      return;
    }

    const profile = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email || profile.email_verified === false) {
      res.status(401).json({ error: 'Google account email could not be verified.' });
      return;
    }

    const email = profile.email.toLowerCase();
    let user = await UserModel.findOne({
      $or: [{ 'oauthIdentity.providerUserId': profile.sub }, { email }],
    });

    if (!user) {
      user = await UserModel.create({
        name: profile.name || email.split('@')[0],
        email,
        oauthIdentity: {
          provider: 'google',
          providerUserId: profile.sub,
          email,
          picture: profile.picture,
        },
      });
    } else if (!user.oauthIdentity?.providerUserId) {
      user.oauthIdentity = {
        provider: 'google',
        providerUserId: profile.sub,
        email,
        picture: profile.picture,
      };
      await user.save();
    }

    const token = signUserToken(String(user._id), user.email);
    res.json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await UserModel.findById(req.userId).lean();
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

router.patch('/preferences', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid preferences.' });
      return;
    }

    const updateSet: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value !== undefined) {
        updateSet[`preferences.${key}`] = value;
      }
    }

    const user = await UserModel.findByIdAndUpdate(
      req.userId,
      { $set: updateSet },
      { new: true }
    ).lean();

    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({ user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

export default router;
