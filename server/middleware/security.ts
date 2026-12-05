import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';

export const securityHeaders = helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  frameguard: false,
});

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' },
});

export const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Message rate limit reached. Please pause for a moment before sending another prompt.' },
});

export function isValidObjectId(id: string): boolean {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const message =
    err instanceof Error ? err.message : 'An unexpected server error occurred.';
  // Never leak stack traces or connection strings in responses or logs
  const safeMessage = message.replace(
    /mongodb(\+srv)?:\/\/[^\s@]+@/gi,
    'mongodb$1://***:***@'
  );
  console.error('[API Error]', safeMessage);

  if (res.headersSent) return;

  if (message.includes('File too large')) {
    res.status(413).json({ error: 'File exceeds the 10 MB upload limit.' });
    return;
  }

  res.status(500).json({
    error: 'Something went wrong while processing your request. Please try again.',
  });
}
