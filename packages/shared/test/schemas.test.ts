import { describe, expect, it } from 'vitest';
import {
  applicationDraftSchema, applicationSubmitSchema, clientCreateSchema, dollarsToCents,
  documentCreateSchema, formatMoney, incomeSchema, MAX_UPLOAD_BYTES, registerSchema,
} from '../src';

const validApp = {
  purpose: 'PURCHASE', propertyAddress: '1 Test St', propertyValueCents: 80_000_000,
  loanAmountCents: 60_000_000, termYears: 30,
} as const;

describe('applicationSubmitSchema', () => {
  it('accepts a complete application', () => {
    expect(applicationSubmitSchema.safeParse(validApp).success).toBe(true);
  });
  it('rejects missing required fields', () => {
    expect(applicationSubmitSchema.safeParse({ purpose: 'PURCHASE' }).success).toBe(false);
  });
  it('rejects loan larger than property value', () => {
    const r = applicationSubmitSchema.safeParse({ ...validApp, loanAmountCents: 90_000_000 });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path).toEqual(['loanAmountCents']);
  });
  it('rejects term outside 1-40 years', () => {
    expect(applicationSubmitSchema.safeParse({ ...validApp, termYears: 41 }).success).toBe(false);
  });
});

describe('applicationDraftSchema', () => {
  it('accepts an empty draft and null (saved) values', () => {
    expect(applicationDraftSchema.safeParse({}).success).toBe(true);
    expect(applicationDraftSchema.safeParse({ purpose: null, termYears: null }).success).toBe(true);
  });
  it('still rejects invalid values in a draft', () => {
    expect(applicationDraftSchema.safeParse({ termYears: 0 }).success).toBe(false);
    expect(applicationDraftSchema.safeParse({ propertyValueCents: 1.5 }).success).toBe(false);
  });
});

describe('money', () => {
  it('rejects floats and negatives for cents fields', () => {
    const base = { type: 'SALARY', description: 'Job', frequency: 'MONTHLY' };
    expect(incomeSchema.safeParse({ ...base, amountCents: 100.5 }).success).toBe(false);
    expect(incomeSchema.safeParse({ ...base, amountCents: -1 }).success).toBe(false);
    expect(incomeSchema.safeParse({ ...base, amountCents: 500_000 }).success).toBe(true);
  });
  it('converts dollars to cents without float drift', () => {
    expect(dollarsToCents(19.99)).toBe(1999);
    expect(dollarsToCents(0.1 + 0.2)).toBe(30);
    expect(formatMoney(123456)).toBe('$1,234.56');
    expect(formatMoney(null)).toBe('—');
  });
});

describe('auth / client / document schemas', () => {
  it('requires a valid email and password length', () => {
    expect(registerSchema.safeParse({ name: 'A', email: 'nope', password: 'longenough' }).success).toBe(false);
    expect(registerSchema.safeParse({ name: 'A', email: 'a@x.test', password: 'short' }).success).toBe(false);
    expect(registerSchema.safeParse({ name: 'A', email: 'a@x.test', password: 'longenough' }).success).toBe(true);
  });
  it('trims names and rejects blank ones', () => {
    expect(clientCreateSchema.safeParse({ name: '   ', email: 'a@x.test' }).success).toBe(false);
  });
  it('restricts upload type and size', () => {
    const ok = { kind: 'ID', filename: 'id.pdf', contentType: 'application/pdf', sizeBytes: 1000 };
    expect(documentCreateSchema.safeParse(ok).success).toBe(true);
    expect(documentCreateSchema.safeParse({ ...ok, contentType: 'application/zip' }).success).toBe(false);
    expect(documentCreateSchema.safeParse({ ...ok, sizeBytes: MAX_UPLOAD_BYTES + 1 }).success).toBe(false);
  });
});
