import mongoose from 'mongoose';
import { env } from './env.ts';

export type DatabaseStatus = 'connected' | 'connecting' | 'pending_configuration' | 'error';

let dbStatus: DatabaseStatus = env.mongodbUri ? 'connecting' : 'pending_configuration';
let lastDbError: string | null = null;
let lastConnectedAt: Date | null = null;

mongoose.set('strictQuery', true);

mongoose.connection.on('connected', () => {
  dbStatus = 'connected';
  lastDbError = null;
  lastConnectedAt = new Date();
  console.log('[MongoDB] Connected to MongoDB Atlas successfully.');
});

mongoose.connection.on('disconnected', () => {
  if (env.mongodbUri) {
    dbStatus = 'error';
  }
  console.warn('[MongoDB] Disconnected from MongoDB Atlas.');
});

mongoose.connection.on('error', (err) => {
  dbStatus = 'error';
  lastDbError = err instanceof Error ? err.message : 'Database connection error';
  console.error('[MongoDB] Connection error:', lastDbError);
});

export async function connectDatabase(): Promise<boolean> {
  if (!env.mongodbUri) {
    dbStatus = 'pending_configuration';
    lastDbError = null;
    console.warn(
      '[MongoDB] MONGODB_URI is not configured. Database-backed features are pending MongoDB Atlas configuration.'
    );
    return false;
  }

  if (mongoose.connection.readyState === 1) {
    dbStatus = 'connected';
    return true;
  }

  try {
    dbStatus = 'connecting';
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 20000,
      maxPoolSize: 10,
    });
    dbStatus = 'connected';
    lastDbError = null;
    lastConnectedAt = new Date();
    return true;
  } catch (err) {
    dbStatus = 'error';
    lastDbError =
      err instanceof Error
        ? err.message.replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://***:***@')
        : 'Unable to reach MongoDB Atlas.';
    console.error('[MongoDB] Initial connection failed:', lastDbError);
    return false;
  }
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export function getDatabaseHealth() {
  const readyState = mongoose.connection.readyState;
  const connected = readyState === 1;
  return {
    configured: Boolean(env.mongodbUri),
    connected,
    status: connected ? ('connected' as const) : dbStatus,
    lastConnectedAt: lastConnectedAt ? lastConnectedAt.toISOString() : null,
    error: connected ? null : lastDbError,
  };
}
