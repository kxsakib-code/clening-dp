import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { handleWorkerRequest } from './workers/index';
import { renderDynamicSeoHtml } from './workers/seoHtml';
import type { WorkerEnv } from './workers/supabaseAuth';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

function buildServerWorkerEnv(): WorkerEnv {
  const resolvedEnv =
    process.env.ENVIRONMENT ||
    (process.env.NODE_ENV === 'production' ? 'production' : 'development');
  const isProd =
    resolvedEnv.toLowerCase() === 'production' || process.env.NODE_ENV === 'production';

  return {
    ENVIRONMENT: isProd ? 'production' : resolvedEnv,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    SUPABASE_URL: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    META_PIXEL_ID: process.env.META_PIXEL_ID || process.env.VITE_META_PIXEL_ID,
    META_CAPI_ACCESS_TOKEN: process.env.META_CAPI_ACCESS_TOKEN,
    META_TEST_EVENT_CODE: process.env.META_TEST_EVENT_CODE,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    APP_URL: process.env.APP_URL,
    GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    SSLCZ_STORE_ID: process.env.SSLCZ_STORE_ID,
    SSLCZ_STORE_PASSWD: process.env.SSLCZ_STORE_PASSWD,
    SSLCZ_SANDBOX: process.env.SSLCZ_SANDBOX,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    POSTMARK_SERVER_TOKEN: process.env.POSTMARK_SERVER_TOKEN,
    EMAIL_WEBHOOK_URL: process.env.EMAIL_WEBHOOK_URL,
    EMAIL_FROM: process.env.EMAIL_FROM,
    EMAIL_SENDER_NAME: process.env.EMAIL_SENDER_NAME,
    INITIAL_SUPER_ADMIN_EMAIL: process.env.INITIAL_SUPER_ADMIN_EMAIL,
    APPROVED_PREVIEW_HOSTS: process.env.APPROVED_PREVIEW_HOSTS,
    STAGING_HOSTNAMES: process.env.STAGING_HOSTNAMES || process.env.VITE_STAGING_HOSTNAMES,
    // TODO: REMOVE BEFORE PRODUCTION
    ENABLE_MOCK_FALLBACK: isProd ? 'false' : process.env.ENABLE_MOCK_FALLBACK || 'true',
  };
}

function buildWebRequestFromExpress(req: express.Request): Request {
  const protocol = req.protocol || 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  const url = `${protocol}://${host}${req.originalUrl}`;
  const headers = new Headers();
  for (const [key, val] of Object.entries(req.headers)) {
    if (key.toLowerCase() === 'content-length') continue;
    if (typeof val === 'string') headers.set(key, val);
    else if (Array.isArray(val)) headers.set(key, val.join(', '));
  }

  const init: RequestInit = {
    method: req.method,
    headers,
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    if (Buffer.isBuffer(req.body) && req.body.length > 0) {
      init.body = new Uint8Array(req.body) as unknown as BodyInit;
    } else if (typeof req.body === 'string' && req.body.length > 0) {
      init.body = req.body;
    } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
      init.body = JSON.stringify(req.body);
    }
  }
  return new Request(url, init);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Preserve raw bytes on /api/* so JSON, SSLCommerz form-urlencoded callbacks, and multipart image uploads all work cleanly
  app.use('/api/*', express.raw({ type: '*/*', limit: '6mb' }));

  // Proxy /api/*, /robots.txt, and /sitemap.xml requests through the unified Cloudflare Worker fetch handler
  app.all(['/api/*', '/robots.txt', '/sitemap.xml'], async (req, res) => {
    try {
      const webReq = buildWebRequestFromExpress(req);
      const webRes = await handleWorkerRequest(webReq, buildServerWorkerEnv());

      res.status(webRes.status);
      webRes.headers.forEach((value, key) => {
        if (key.toLowerCase() === 'transfer-encoding') return;
        res.setHeader(key, value);
      });
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.send(buf);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Local worker bridge error.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/@') ||
        req.path.startsWith('/src/') ||
        req.path.startsWith('/node_modules/') ||
        /\.[a-z0-9]{1,8}$/i.test(req.path)
      ) {
        return next();
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const { html, statusCode } = await renderDynamicSeoHtml({
          request: buildWebRequestFromExpress(req),
          templateHtml: transformed,
          env: buildServerWorkerEnv(),
        });
        res.status(statusCode).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req, res) => {
      const indexHtmlPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(404).send('Build output not found.');
        return;
      }
      const rawTemplate = fs.readFileSync(indexHtmlPath, 'utf-8');
      const { html, statusCode } = await renderDynamicSeoHtml({
        request: buildWebRequestFromExpress(req),
        templateHtml: rawTemplate,
        env: buildServerWorkerEnv(),
      });
      res.status(statusCode).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DP Fashion SPA + Worker Bridge running at http://localhost:${PORT}`);
  });
}

void startServer();

