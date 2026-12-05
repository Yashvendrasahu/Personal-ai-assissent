import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.ts';

// Internal model constant — never exposed to frontend clients
export const ASSISTANT_MODEL = 'gemini-4-hydrogen';

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  return Boolean(env.geminiApiKey && env.geminiApiKey !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error(
      'AI service is pending configuration. Set GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: env.geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  return cachedClient;
}

export function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 503,
      message:
        'AI service credentials are invalid or missing permissions. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'AI service is temporarily busy due to rate limits. Please wait a moment and try again.',
    };
  }
  if (raw.includes('pending configuration')) {
    return {
      status: 503,
      message: raw,
    };
  }
  return {
    status: 502,
    message: 'Unable to reach the AI assistant right now. Please try again in a moment.',
  };
}
