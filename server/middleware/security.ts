import type { Express, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { serverConfig } from '../config/env.ts';

export function applySecurityMiddleware(app: Express): void {
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Vite dev & Google Fonts / Firebase popup compatibility
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );

  const allowedOrigins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    serverConfig.appUrl,
    ...serverConfig.allowedOrigins,
  ]);

  const apiCors = cors((req, callback) => {
    const origin = req.headers.origin;
    if (!origin) {
      callback(null, { origin: true, credentials: true });
      return;
    }

    let parsedOrigin: URL | null = null;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      callback(new Error('Origin not allowed by CORS policy'));
      return;
    }

    const forwardedHostHeader = req.headers['x-forwarded-host'];
    const rawForwardedHost = Array.isArray(forwardedHostHeader)
      ? forwardedHostHeader[0]
      : forwardedHostHeader;
    const requestHosts = [
      rawForwardedHost?.split(',')[0]?.trim(),
      req.headers.host?.trim(),
    ].filter((h): h is string => Boolean(h));

    const isSameOrigin = requestHosts.some((host) => host === parsedOrigin.host);
    const hostname = parsedOrigin.hostname.toLowerCase();
    const isAllowedDomain =
      allowedOrigins.has(origin) ||
      hostname === 'ai.studio' ||
      hostname.endsWith('.ai.studio') ||
      hostname.endsWith('.run.app') ||
      hostname.endsWith('.web.app') ||
      hostname.endsWith('.firebaseapp.com') ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1';

    if (isSameOrigin || isAllowedDomain) {
      callback(null, {
        origin: true,
        credentials: true,
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      });
      return;
    }

    callback(new Error('Origin not allowed by CORS policy'));
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Rate limit exceeded. Please wait briefly before making more requests.',
    },
  });

  const agentLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Agent investigation rate limit exceeded. Please wait a minute before starting another deep investigation.',
    },
  });

  app.use('/api', apiCors);
  app.use('/api/agent/investigate', agentLimiter);
  app.use('/api', apiLimiter);
}

export function sanitizedErrorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  console.error('API request error:', err.message);
  if (res.headersSent) {
    return;
  }
  const status = err.message.includes('CORS') ? 403 : 500;
  res.status(status).json({
    error:
      status === 403
        ? 'Request origin rejected by security policy.'
        : 'An unexpected server error occurred. Please retry.',
  });
}
