import { describe, expect, it } from 'vitest';
import {
  APPLICATION_STATUSES, TRANSITIONS, canTransition, isTerminal, manualTransitions, transitionSchema,
  type ApplicationStatus,
} from '../src';

describe('application workflow', () => {
  it('defines transitions for every status, and only to known statuses', () => {
    for (const s of APPLICATION_STATUSES) {
      expect(TRANSITIONS[s], s).toBeDefined();
      for (const t of TRANSITIONS[s]) expect(APPLICATION_STATUSES).toContain(t);
    }
  });

  it('never allows going back to DRAFT', () => {
    for (const s of APPLICATION_STATUSES) expect(canTransition(s, 'DRAFT')).toBe(false);
  });

  it('never allows a status to transition to itself', () => {
    for (const s of APPLICATION_STATUSES) expect(canTransition(s, s)).toBe(false);
  });

  it('DECLINED and SETTLED are terminal', () => {
    expect(isTerminal('DECLINED')).toBe(true);
    expect(isTerminal('SETTLED')).toBe(true);
    expect(isTerminal('APPROVED')).toBe(false);
    expect(manualTransitions('DECLINED')).toEqual([]);
  });

  it('every status is reachable from DRAFT (no orphaned states)', () => {
    const seen = new Set<ApplicationStatus>(['DRAFT']);
    const queue: ApplicationStatus[] = ['DRAFT'];
    while (queue.length) {
      for (const next of TRANSITIONS[queue.shift()!]) if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
    expect([...seen].sort()).toEqual([...APPLICATION_STATUSES].sort());
  });

  it('every non-terminal status can eventually reach a terminal one (no dead ends)', () => {
    for (const s of APPLICATION_STATUSES) {
      const seen = new Set<ApplicationStatus>([s]);
      const queue: ApplicationStatus[] = [s];
      let reachesTerminal = isTerminal(s);
      while (queue.length) {
        const cur = queue.shift()!;
        if (isTerminal(cur)) reachesTerminal = true;
        for (const next of TRANSITIONS[cur]) if (!seen.has(next)) { seen.add(next); queue.push(next); }
      }
      expect(reachesTerminal, s).toBe(true);
    }
  });

  it('spot-checks real business paths', () => {
    expect(canTransition('SUBMITTED', 'DOCUMENT_REVIEW')).toBe(true);
    expect(canTransition('DOCUMENT_REVIEW', 'SUBMITTED')).toBe(true); // 要求补材料
    expect(canTransition('SUBMITTED', 'APPROVED')).toBe(false); // 不能跳过放款机构审批
    expect(canTransition('SETTLED', 'APPROVED')).toBe(false);
    expect(canTransition('CONDITIONALLY_APPROVED', 'SETTLED')).toBe(false); // 必须先 APPROVED
  });

  it('DRAFT has no manual transitions (submit goes through validation)', () => {
    expect(manualTransitions('DRAFT')).toEqual([]);
    expect(manualTransitions('SUBMITTED')).toEqual(['DOCUMENT_REVIEW', 'DECLINED']);
  });

  it('transition request schema rejects DRAFT and unknown targets', () => {
    expect(transitionSchema.safeParse({ to: 'DRAFT' }).success).toBe(false);
    expect(transitionSchema.safeParse({ to: 'NOPE' }).success).toBe(false);
    expect(transitionSchema.safeParse({ to: 'APPROVED', note: 'ok' }).success).toBe(true);
  });
});
