import { beforeAll, describe, expect, it } from 'vitest';
import { decryptField, encryptField } from './field-crypto';

describe('field encryption', () => {
  beforeAll(() => { process.env.FIELD_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64'); });

  it('round-trips and never repeats ciphertext', () => {
    const a = encryptField('123456789', 't:c');
    expect(decryptField(a, 't:c')).toBe('123456789');
    expect(encryptField('123456789', 't:c')).not.toBe(a);
    expect(a).not.toContain('123456789');
  });
  it('rejects ciphertext moved to another record', () => {
    expect(() => decryptField(encryptField('123456789', 't:c1'), 't:c2')).toThrow();
  });
  it('rejects tampering and truncated tags', () => {
    const [v, iv, tag, data] = encryptField('123456789', 't:c').split('.');
    expect(() => decryptField([v, iv, tag, data.slice(0, -2) + 'AA'].join('.'), 't:c')).toThrow();
    expect(() => decryptField([v, iv, tag.slice(0, 8), data].join('.'), 't:c')).toThrow();
  });
  it('refuses a key of the wrong size', () => {
    const good = process.env.FIELD_ENCRYPTION_KEY;
    process.env.FIELD_ENCRYPTION_KEY = 'c2hvcnQ=';
    expect(() => encryptField('x', 't')).toThrow(/32 bytes/);
    process.env.FIELD_ENCRYPTION_KEY = good;
  });
});
