import { describe, expect, it } from 'vitest';
import { matchesContentType } from './magic';

const bytes = (...b: number[]) => Uint8Array.from(b);

describe('matchesContentType', () => {
  it('accepts real signatures', () => {
    expect(matchesContentType(Buffer.from('%PDF-1.7 ...'), 'application/pdf')).toBe(true);
    expect(matchesContentType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0), 'image/png')).toBe(true);
    expect(matchesContentType(bytes(0xff, 0xd8, 0xff, 0xe0), 'image/jpeg')).toBe(true);
  });
  it('rejects a mismatch between declared type and content', () => {
    expect(matchesContentType(Buffer.from('MZ\x90 not a pdf'), 'application/pdf')).toBe(false);
    expect(matchesContentType(Buffer.from('%PDF-1.7'), 'image/png')).toBe(false);
  });
  it('rejects short input and unknown types', () => {
    expect(matchesContentType(bytes(0xff), 'image/jpeg')).toBe(false);
    expect(matchesContentType(Buffer.from('%PDF-'), 'text/plain')).toBe(false);
  });
});
