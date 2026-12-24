// 模拟的外部系统（KYC / 放款机构 / 电子签名），独立进程。刻意不复用业务代码里的适配器和签名函数：
// 它扮演「别人家的系统」，只按协议办事。行为：随机延迟、随机 503、按幂等键去重、异步发签名回调。
// /_control 仅供开发和测试调整行为。
import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

const defaults = () => ({
  latencyMinMs: 100,
  latencyMaxMs: 800,
  failureRate: Number(process.env.MOCK_FAILURE_RATE ?? 0.2),
  failNext: 0, // 接下来 N 个请求返回 503
  autoCallback: true,
  callbackDelayMs: 1500,
  lenderOutcomes: ['COND_APPROVE', 'APPROVE'] as string[],
});
let config = defaults();
let requests = 0;
const seen = new Map<string, object>(); // 幂等键 → 之前的应答

const secret = (name: string) => process.env[`WEBHOOK_SECRET_${name}`] ?? '';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const callbackBase = () => process.env.CALLBACK_BASE ?? 'http://api:3001';

async function callback(provider: 'kyc' | 'lender' | 'esign', payload: object) {
  const body = JSON.stringify(payload);
  for (let attempt = 0; attempt < 5; attempt++) {
    const ts = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', secret(provider.toUpperCase())).update(`${ts}.${body}`).digest('hex');
    try {
      const res = await fetch(`${callbackBase()}/webhooks/${provider}`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-timestamp': String(ts), 'x-signature': signature }, body,
      });
      if (res.ok) return;
      console.warn(`callback ${provider} → ${res.status}`);
    } catch (e) {
      console.warn(`callback ${provider} failed: ${(e as Error).message}`);
    }
    await sleep(1000 * 2 ** attempt);
  }
}

type Body = Record<string, string>;
const routes: Record<string, (b: Body) => { reply: object; events: () => Promise<void> }> = {
  '/kyc/checks': (b) => {
    const check_id = `chk_${randomUUID()}`;
    return {
      reply: { check_id },
      events: () => callback('kyc', {
        event_id: randomUUID(), check_id, client_reference: b.client_reference,
        result: b.full_name?.includes('KYCFAIL') ? 'consider' : 'clear',
      }),
    };
  },
  '/lender/cases': (b) => {
    const caseId = `case_${randomUUID()}`;
    const outcomes = [...config.lenderOutcomes];
    return {
      reply: { caseId },
      events: async () => {
        for (const outcome of outcomes) {
          await callback('lender', { eventId: randomUUID(), caseId, externalRef: b.externalRef, outcome });
          await sleep(config.callbackDelayMs);
        }
      },
    };
  },
  '/esign/envelopes': (b) => {
    const envelope_id = `env_${randomUUID()}`;
    return {
      reply: { envelope_id },
      events: () => callback('esign', { id: randomUUID(), envelope_id, custom_id: b.custom_id, event: 'completed' }),
    };
  },
};

function send(res: ServerResponse, status: number, body: object) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}
async function readJson(req: IncomingMessage) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new Error('body too large');
  }
  return JSON.parse(raw || '{}');
}

createServer(async (req, res) => {
  try {
    if (req.url === '/_control') {
      if (req.method === 'PUT') config = { ...defaults(), ...(await readJson(req)) };
      return send(res, 200, { ...config, requests });
    }
    const route = req.method === 'POST' ? routes[req.url ?? ''] : undefined;
    if (!route) return send(res, 404, { error: 'not found' });
    const body = await readJson(req);
    requests++;
    await sleep(config.latencyMinMs + Math.random() * Math.max(0, config.latencyMaxMs - config.latencyMinMs));
    if (config.failNext > 0 || Math.random() < config.failureRate) {
      if (config.failNext > 0) config.failNext--;
      return send(res, 503, { error: 'temporarily unavailable' });
    }
    const key = String(req.headers['idempotency-key'] ?? '');
    const previous = seen.get(`${req.url}:${key}`);
    if (key && previous) return send(res, 200, previous);
    const { reply, events } = route(body);
    if (key) seen.set(`${req.url}:${key}`, reply);
    send(res, 200, reply);
    if (config.autoCallback) void sleep(config.callbackDelayMs).then(events);
  } catch (e) {
    send(res, 400, { error: (e as Error).message });
  }
}).listen(4010, '0.0.0.0', () => console.log('mock providers listening on :4010'));
