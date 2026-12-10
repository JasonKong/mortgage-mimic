import { describe, expect, it } from 'vitest';
import { canWriteProfile, clientScope } from './access';

describe('clientScope', () => {
  it('admin sees everything', () => {
    expect(clientScope({ id: 'a', role: 'ADMIN' })).toEqual({});
  });
  it('broker is limited to own clients', () => {
    expect(clientScope({ id: 'b1', role: 'BROKER' })).toEqual({ brokerId: 'b1' });
  });
  it('client is limited to own profile', () => {
    expect(clientScope({ id: 'u1', role: 'CLIENT' })).toEqual({ userId: 'u1' });
  });
});

describe('canWriteProfile', () => {
  it('client role is read-only', () => {
    expect(canWriteProfile({ role: 'CLIENT' })).toBe(false);
    expect(canWriteProfile({ role: 'BROKER' })).toBe(true);
    expect(canWriteProfile({ role: 'ADMIN' })).toBe(true);
  });
});
