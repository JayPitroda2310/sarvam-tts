/**
 * Sarvam TTS — Node.js dev server
 * - Serves static files from this directory
 * - Proxies /proxy/tts and /proxy/translate to api.sarvam.ai
 *   so the browser never hits the external API directly (avoids CORS)
 *
 * Usage: node server.js
 * Then open: http://localhost:8080
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 8080;
const STATIC = __dirname;

/* ── MIME types ─────────────────────────────────────── */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

/* ── Proxy helper ───────────────────────────────────── */
function proxyToSarvam(req, res, targetPath) {
  const chunks = [];
  req.on('error', err => {
    console.error('[client req error]', err.message);
    if (!res.headersSent) {
      res.writeHead(500);
      res.end('Client Request Error');
    }
  });
  req.on('data', chunk => { chunks.push(chunk); });
  req.on('end', () => {
    const bodyBuffer = Buffer.concat(chunks);
    const options = {
      hostname: 'api.sarvam.ai',
      port: 443,
      path: targetPath,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': bodyBuffer.length,
        'api-subscription-key': req.headers['api-subscription-key'] || '',
      },
    };

    const proxyReq = https.request(options, proxyRes => {
      let data = '';
      proxyRes.setEncoding('utf8');

      proxyRes.on('error', err => {
        console.error('[proxyRes error]', err.message);
      });

      proxyRes.on('data', chunk => { data += chunk; });
      proxyRes.on('end', () => {
        if (res.headersSent) return;
        res.writeHead(proxyRes.statusCode, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(data);
      });
    });

    proxyReq.on('error', err => {
      console.error('[proxy error]', err.message);
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: `Proxy error: ${err.message}` }));
    });

    proxyReq.write(bodyBuffer);
    proxyReq.end();
  });
}

/* ── Static file helper ─────────────────────────────── */
function serveStatic(req, res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(data);
  });
}

/* ── Main request handler ───────────────────────────── */
const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url);
  const pathname = parsed.pathname;

  /* CORS preflight */
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, api-subscription-key',
    });
    res.end();
    return;
  }

  /* Proxy routes */
  if (req.method === 'POST' && pathname === '/proxy/tts') {
    console.log('[proxy] → api.sarvam.ai/text-to-speech');
    return proxyToSarvam(req, res, '/text-to-speech');
  }



  /* Static files */
  let filePath = path.join(STATIC, pathname === '/' ? 'sarvam.html' : pathname);

  /* Security: block path traversal */
  if (!filePath.startsWith(STATIC)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  /* Directory → index */
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'sarvam.html');
  }

  console.log(`[static] ${req.method} ${pathname}`);
  serveStatic(req, res, filePath);
});

server.listen(PORT, () => {
  console.log(`\n  ✓ Sarvam TTS server running`);
  console.log(`  → http://localhost:${PORT}/sarvam.html\n`);
});
