import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = Number(process.env.PORT || 4173);
const DEMO_HTML_PATH = path.resolve(import.meta.dirname, 'index.html');

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = reqUrl.pathname;

  if (pathname === '/' || pathname === '/index.html') {
    const html = fs.readFileSync(DEMO_HTML_PATH, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  if (pathname === '/api/jobs' && req.method === 'GET') {
    const nowSec = Math.floor(Date.now() / 1000);
    sendJson(res, 200, {
      code: 0,
      message: 'ok',
      data: {
        total: 3,
        list: [
          {
            id: 'job-101',
            title: '前端工程化与可视化实习生',
            company: '星云智联',
            city: '杭州',
            degree: '本科',
            salaryMin: 15000,
            salaryMax: 24000,
            publishedAt: nowSec - 2 * 3600,
            logoUrl: 'https://cdn.example.com/logos/nebula.png?size=64',
            tags: ['TypeScript', 'React', 'Chrome Extension'],
          },
          {
            id: 'job-102',
            title: 'Java / Spring Cloud 研发实习生',
            company: '云帆科技',
            city: '上海',
            degree: '硕士',
            salaryMin: 18000,
            salaryMax: 28000,
            publishedAt: nowSec - 45 * 60,
            logoUrl: 'https://cdn.example.com/logos/cloudsail.png?size=64',
            tags: ['Java 21', 'Spring Boot', 'Redis'],
          },
          {
            id: 'job-103',
            title: 'AI 应用全栈工程师（校招）',
            company: '深潜实验室',
            city: '北京',
            degree: '本科',
            salaryMin: 22000,
            salaryMax: 35000,
            publishedAt: nowSec - 3 * 86400,
            logoUrl: 'https://cdn.example.com/logos/deeplab.png?size=64',
            tags: ['Next.js', 'FastAPI', 'SSE'],
          },
        ],
      },
    });
    return;
  }

  if (pathname === '/api/stats' && req.method === 'GET') {
    sendJson(res, 200, {
      activeStudents: 12840,
      matchRate: 0.946,
      avgReplyHours: 4.5,
    });
    return;
  }

  if (pathname === '/api/user' && req.method === 'GET') {
    sendJson(res, 200, {
      uid: 'u_2026_09',
      name: '林同学',
      targetRole: '全栈 / AI 应用开发',
      balanceCents: 258000,
    });
    return;
  }

  if (pathname === '/graphql' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const opName = body.operationName || 'GetFeaturedTags';
    if (opName === 'GetFeaturedTags') {
      sendJson(res, 200, {
        data: {
          featuredTags: [
            { name: 'Chrome MV3', hot: true },
            { name: 'GraphQL 追踪', hot: true },
            { name: '弱网 Mock', hot: false },
          ],
        },
      });
      return;
    }
    sendJson(res, 200, { data: { ok: true, operationName: opName } });
    return;
  }

  if (pathname === '/api/error-html' && req.method === 'GET') {
    res.writeHead(502, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end('<html><body><h1>502 Bad Gateway</h1><p>upstream unavailable</p></body></html>');
    return;
  }

  if (pathname === '/api/auth-check' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, hasAuth: Boolean(req.headers.authorization) });
    return;
  }

  if (pathname === '/api/chat-stream' && (req.method === 'POST' || req.method === 'GET')) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const chunks = ['已定位 ', 'SSE 流式', '接口响应！'];
    for (let i = 0; i < chunks.length; i++) {
      res.write(`data: ${JSON.stringify({ id: 'chatcmpl-demo', choices: [{ index: 0, delta: { content: chunks[i] } }] })}\n\n`);
    }
    res.end('data: [DONE]\n\n');
    return;
  }

  if (pathname === '/api/iframe-metrics' && req.method === 'GET') {
    sendJson(res, 200, {
      revenueGrowth: 0.428,
      owner: '林工',
      region: '华东大区',
    });
    return;
  }

  if (pathname === '/iframe-widget.html' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><style>body{margin:0;padding:12px 16px;font-family:system-ui,sans-serif;display:flex;align-items:center;gap:14px;font-size:13px;color:#111827}.iframe-kpi{font-size:18px;font-weight:700;color:#2563EB;cursor:pointer}.iframe-owner{color:#4B5563;cursor:pointer}</style></head>
<body>
  <span>同源子页指标：</span>
  <span class="iframe-kpi" id="kpi">--</span>
  <span class="iframe-owner" id="owner">--</span>
  <script>
    fetch('/api/iframe-metrics').then(r => r.json()).then(d => {
      document.getElementById('kpi').textContent = (d.revenueGrowth * 100).toFixed(1) + '%';
      document.getElementById('owner').textContent = d.owner + ' · ' + d.region;
    });
  </script>
</body>
</html>`);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'Not Found', pathname }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[DOM2API Demo] Running at http://127.0.0.1:${PORT}`);
});
