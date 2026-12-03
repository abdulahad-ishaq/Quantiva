import dotenv from 'dotenv';

dotenv.config();

export const serverConfig = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
  fredApiKey: process.env.FRED_API_KEY || '',
  gnewsApiKey: process.env.GNEWS_API_KEY || '',
  quantivaModelUrl:
    process.env.QUANTIVA_MODEL_URL || process.env.SGEAIA_MODEL_URL || '',
  quantivaModelApiKey:
    process.env.QUANTIVA_MODEL_API_KEY || process.env.SGEAIA_MODEL_API_KEY || '',
} as const;
