import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const fallbackJwtSecret = crypto.randomBytes(32).toString('hex');

if (!process.env.JWT_SECRET) {
  console.warn(
    '[Config] JWT_SECRET is not set. Using an ephemeral runtime secret; configure JWT_SECRET in Settings > Secrets for persistent sessions across restarts.'
  );
}

export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  jwtSecret: (process.env.JWT_SECRET || '').trim() || fallbackJwtSecret,
  hasJwtSecretEnv: Boolean((process.env.JWT_SECRET || '').trim()),
  appUrl: (process.env.APP_URL || '').trim(),
  hasGoogleOAuthClient: Boolean(
    (process.env.GOOGLE_CLIENT_ID || '').trim() &&
      (process.env.GOOGLE_CLIENT_SECRET || '').trim()
  ),
};
