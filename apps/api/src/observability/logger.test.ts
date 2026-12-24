import { describe, expect, it } from 'vitest';
import { requestContext } from '../prisma/tenant-context';
import { createLogger } from './logger';

describe('logger', () => {
  it('adds request context and redacts secrets', () => {
    const lines: string[] = [];
    const log = createLogger({ write: (l: string) => void lines.push(l) });
    requestContext.run({ requestId: 'req-1', tenantId: 'ten-1' }, () =>
      log.info({ password: 'hunter2', user: { accessToken: 'abc', taxNumber: '123456789' } }, 'hi'));
    const entry = JSON.parse(lines[0]);
    expect(entry).toMatchObject({ requestId: 'req-1', tenantId: 'ten-1', msg: 'hi', password: '[redacted]' });
    expect(lines[0]).not.toMatch(/hunter2|abc"|123456789/);
  });
});
