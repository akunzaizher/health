import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const PRIVATE_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1\]|::1)/i;

/**
 * 仅在 Vite 本地开发服务器生效的轻量 HTTPS 转发兜底：
 * 当手机/浏览器访问局域网开发地址直连大模型接口遭遇跨域或 VPN 拦截时报 Failed to fetch 时，
 * 由本地开发机代为转发 HTTPS 请求（仅允许公网 https:// 目标，生产构建不包含此逻辑）。
 */
function aiDevProxyPlugin(): Plugin {
  return {
    name: 'vitallite-ai-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/ai-proxy', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const targetRaw = String(req.headers['x-target-url'] ?? '').trim();
        let targetUrl: URL;
        try {
          targetUrl = new URL(targetRaw);
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Invalid target URL' }));
          return;
        }
        if (targetUrl.protocol !== 'https:' || PRIVATE_HOST_RE.test(targetUrl.hostname)) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: 'Target host not allowed' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const rawBody = Buffer.concat(chunks);

          const forwardHeaders: Record<string, string> = {
            'Content-Type': String(req.headers['content-type'] || 'application/json'),
          };
          for (const key of ['authorization', 'x-api-key', 'anthropic-version']) {
            const val = req.headers[key];
            if (typeof val === 'string' && val.trim()) {
              forwardHeaders[key] = val;
            }
          }

          const upstream = await fetch(targetUrl.toString(), {
            method: 'POST',
            headers: forwardHeaders,
            body: rawBody,
          });
          const text = await upstream.text();
          res.statusCode = upstream.status;
          res.setHeader(
            'Content-Type',
            upstream.headers.get('content-type') || 'application/json; charset=utf-8'
          );
          res.end(text);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Upstream request failed',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), aiDevProxyPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('src/data/catalog') ||
            id.includes('src/data/brandProducts') ||
            id.includes('src/data/worldFoodsExpanded') ||
            id.includes('src/data/globalMealsCatalog') ||
            id.includes('src/data/snackCatalog')
          ) {
            return 'food-catalog';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});
