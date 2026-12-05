import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.ts';
import { getDatabaseHealth, isDatabaseConnected } from '../config/database.ts';
import { UserModel } from '../models/User.ts';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
  userName?: string;
}

interface JwtPayload {
  sub: string;
  email: string;
}

export function signUserToken(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email }, env.jwtSecret, {
    expiresIn: '7d',
    algorithm: 'HS256',
  });
}

export function requireDatabase(_req: Request, res: Response, next: NextFunction): void {
  if (!isDatabaseConnected()) {
    const health = getDatabaseHealth();
    res.status(503).json({
      code: health.configured ? 'DATABASE_UNAVAILABLE' : 'DATABASE_NOT_CONFIGURED',
      error: health.configured
        ? 'Unable to connect to MongoDB Atlas right now. Please verify your connection string and network access list.'
        : 'MongoDB Atlas is pending configuration. Add MONGODB_URI in Settings > Secrets to enable persistent accounts and storage.',
    });
    return;
  }
  next();
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isDatabaseConnected()) {
    requireDatabase(req, res, next);
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret, {
      algorithms: ['HS256'],
    }) as JwtPayload;

    if (!decoded.sub || !mongoose.Types.ObjectId.isValid(decoded.sub)) {
      res.status(401).json({ error: 'Invalid authentication session.' });
      return;
    }

    const user = await UserModel.findById(decoded.sub).select('_id email name').lean();
    if (!user) {
      res.status(401).json({ error: 'Account session is no longer valid. Please sign in again.' });
      return;
    }

    req.userId = String(user._id);
    req.userEmail = user.email;
    req.userName = user.name;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}
