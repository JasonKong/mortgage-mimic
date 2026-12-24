// 出站调用的统一韧性策略：超时、有限次重试（指数退避 + 抖动）、幂等键。
export class ProviderError extends Error {
  constructor(message: string, readonly retryable: boolean, readonly status?: number) {
    super(message);
  }
}

export interface CallOptions {
  idempotencyKey: string;
  timeoutMs?: number;
  retries?: number;
  baseDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<unknown>;
}

export async function postJson(url: string, body: unknown, o: CallOptions): Promise<unknown> {
  const {
    idempotencyKey, timeoutMs = Number(process.env.PROVIDER_TIMEOUT_MS ?? 3000), retries = 2, baseDelayMs = 200,
    fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = o;
  let last = new ProviderError('not attempted', true);
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(baseDelayMs * 2 ** (attempt - 1) * (0.5 + Math.random()));
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        // 每次重试带同一个幂等键：对方收到过就返回同一结果，不会重复建单
        headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return await res.json();
      // 4xx（429 除外）是「请求本身有问题」，重试没有意义
      const retryable = res.status >= 500 || res.status === 429;
      last = new ProviderError(`Provider responded ${res.status}`, retryable, res.status);
    } catch (e) {
      // 超时 / 连接失败：不知道对方有没有处理过，靠幂等键保证重试安全
      last = new ProviderError(`Provider unreachable: ${(e as Error).message}`, true);
    }
    if (!last.retryable) break;
  }
  throw last;
}
