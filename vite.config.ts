/// <reference types="vitest/config" />
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleAuthRequest, type ServerAuthEnv } from './functions/_lib/amygdalaHandler.ts';

function readIncomingBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function createAuthMiddleware(env: ServerAuthEnv) {
  return async (
    req: IncomingMessage & { originalUrl?: string },
    res: ServerResponse,
    next: (err?: unknown) => void,
  ) => {
    try {
      const host = req.headers.host ?? 'localhost:5173';
      const urlPath = req.originalUrl ?? req.url ?? '/api/auth';
      const fullUrl = new URL(urlPath, `http://${host}`);

      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (typeof value === 'string') {
          headers.set(key, value);
        } else if (Array.isArray(value)) {
          for (const item of value) {
            headers.append(key, item);
          }
        }
      }

      const method = (req.method ?? 'GET').toUpperCase();
      const body = method === 'GET' || method === 'HEAD' ? undefined : await readIncomingBody(req);
      const webRequest = new Request(fullUrl.toString(), {
        method,
        headers,
        body: body && body.byteLength > 0 ? new Uint8Array(body) : undefined,
      });

      const webResponse = await handleAuthRequest(webRequest, env);
      res.statusCode = webResponse.status;

      const setCookies =
        typeof webResponse.headers.getSetCookie === 'function'
          ? webResponse.headers.getSetCookie()
          : [];
      if (setCookies.length > 0) {
        res.setHeader('set-cookie', setCookies);
      }

      webResponse.headers.forEach((value, key) => {
        if (key.toLowerCase() !== 'set-cookie') {
          res.setHeader(key, value);
        }
      });

      const arrayBuf = await webResponse.arrayBuffer();
      res.end(Buffer.from(arrayBuf));
    } catch (err) {
      next(err);
    }
  };
}

function amygdalaDevProxyPlugin(env: ServerAuthEnv): Plugin {
  return {
    name: 'amygdala-auth-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/auth', createAuthMiddleware(env));
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/auth', createAuthMiddleware(env));
    },
  };
}

export default defineConfig(({ mode }) => {
  const loaded = loadEnv(mode, process.cwd(), '');
  const serverEnv: ServerAuthEnv = {
    AMYGDALA_BASE_URL: loaded.AMYGDALA_BASE_URL,
    AMYGDALA_PROJECT_ID: loaded.AMYGDALA_PROJECT_ID,
    AMYGDALA_API_KEY: loaded.AMYGDALA_API_KEY,
    VITE_SUPABASE_URL: loaded.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: loaded.VITE_SUPABASE_ANON_KEY,
    SUPABASE_SECRET_KEY: loaded.SUPABASE_SECRET_KEY,
    SUPABASE_SERVICE_ROLE_KEY: loaded.SUPABASE_SERVICE_ROLE_KEY,
  };

  return {
    plugins: [react(), tailwindcss(), amygdalaDevProxyPlugin(serverEnv)],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
              { name: 'vendor-supabase', test: /node_modules[\\/]@supabase[\\/]/ },
              { name: 'vendor-pdfjs', test: /node_modules[\\/]pdfjs-dist[\\/]/ },
              { name: 'vendor-ocr', test: /node_modules[\\/]tesseract\.js[\\/]/ },
              { name: 'vendor-flip', test: /node_modules[\\/]@openpageflip[\\/]/ },
              { name: 'vendor-icons', test: /node_modules[\\/]lucide-react[\\/]/ },
            ],
          },
        },
      },
    },
    test: {
      globals: true,
      environment: 'happy-dom',
      setupFiles: './src/test/setup.ts',
      css: true,
    },
  };
});
