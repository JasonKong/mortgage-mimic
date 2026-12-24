import { describe, expect, it, vi } from 'vitest';
import { HttpESignProvider, HttpKycProvider, HttpLenderGateway } from './adapters';
import { ProviderError, postJson } from './http';
import { signWebhook, verifyWebhook } from './signature';

describe('webhook signature', () => {
  const body = Buffer.from('{"a":1}');
  const now = 1_800_000_000;
  const sig = signWebhook('secret', now, body);
  it('accepts a correct, fresh signature', () => {
    expect(verifyWebhook('secret', String(now), sig, body, now)).toBe(true);
  });
  it.each([
    ['wrong secret', 'other', String(now), sig, body, now],
    ['tampered body', 'secret', String(now), sig, Buffer.from('{"a":2}'), now],
    ['tampered timestamp', 'secret', String(now + 1), sig, body, now],
    ['expired', 'secret', String(now), sig, body, now + 301],
    ['from the future', 'secret', String(now), sig, body, now - 301],
    ['missing signature', 'secret', String(now), undefined, body, now],
    ['short signature', 'secret', String(now), 'abc', body, now],
    ['non-numeric timestamp', 'secret', 'soon', sig, body, now],
  ])('rejects %s', (_n, secret, ts, s, b, at) => {
    expect(verifyWebhook(secret, ts, s, b, at)).toBe(false);
  });
});

describe('postJson', () => {
  const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  const opts = (fetchImpl: typeof fetch) => ({ idempotencyKey: 'k1', fetchImpl, sleep: async () => {} });

  it('retries 5xx with the same idempotency key, then succeeds', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(429)).mockResolvedValueOnce(res(200, { ok: 1 }));
    await expect(postJson('http://x', {}, opts(f))).resolves.toEqual({ ok: 1 });
    expect(f).toHaveBeenCalledTimes(3);
    const keys = f.mock.calls.map((c) => (c[1]!.headers as Record<string, string>)['idempotency-key']);
    expect(keys).toEqual(['k1', 'k1', 'k1']);
  });
  it('gives up after the retry budget', async () => {
    const f = vi.fn<typeof fetch>().mockImplementation(async () => res(500));
    await expect(postJson('http://x', {}, opts(f))).rejects.toMatchObject({ retryable: true, status: 500 });
    expect(f).toHaveBeenCalledTimes(3);
  });
  it('does not retry a 4xx', async () => {
    const f = vi.fn<typeof fetch>().mockImplementation(async () => res(400));
    await expect(postJson('http://x', {}, opts(f))).rejects.toMatchObject({ retryable: false });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('treats a timeout as retryable', async () => {
    const hang: typeof fetch = (_u, init) => new Promise((_r, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('timed out'))));
    const err = await postJson('http://x', {}, { ...opts(hang), timeoutMs: 10, retries: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.retryable).toBe(true);
  });
});

describe('adapters translate provider vocabulary into domain events', () => {
  it('maps each provider format', () => {
    expect(new HttpKycProvider().parseEvent({ event_id: 'e', check_id: 'c', client_reference: 'r', result: 'consider' }))
      .toEqual({ eventId: 'e', requestRef: 'r', providerRef: 'c', outcome: 'failed' });
    expect(new HttpLenderGateway().parseEvent({ eventId: 'e', caseId: 'c', externalRef: 'r', outcome: 'COND_APPROVE' }).outcome)
      .toBe('conditionally_approved');
    expect(new HttpESignProvider().parseEvent({ id: 'e', envelope_id: 'c', custom_id: 'r', event: 'completed' }).outcome).toBe('signed');
  });
  it('rejects unknown outcomes instead of guessing', () => {
    expect(() => new HttpLenderGateway().parseEvent({ eventId: 'e', caseId: 'c', externalRef: 'r', outcome: 'MAYBE' })).toThrow();
  });
});
