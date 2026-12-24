import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { postJson } from './http';
import type { ESignProvider, KycProvider, LenderGateway } from './ports';

// 三个适配器各自对接一套（模拟的）外部 API，字段风格故意不一致——真实世界就是这样。
const base = () => process.env.PROVIDERS_URL ?? 'http://localhost:4010';
const s = z.string().min(1).max(200);

const kycEvent = z.object({ event_id: s, check_id: s, client_reference: s, result: z.enum(['clear', 'consider']) });
const lenderEvent = z.object({ eventId: s, caseId: s, externalRef: s, outcome: z.enum(['COND_APPROVE', 'APPROVE', 'DECLINE']) });
const esignEvent = z.object({ id: s, envelope_id: s, custom_id: s, event: z.enum(['completed', 'declined']) });

@Injectable()
export class HttpKycProvider implements KycProvider {
  async startCheck(i: { reference: string; fullName: string; email: string }) {
    const r = z.object({ check_id: s }).parse(await postJson(`${base()}/kyc/checks`,
      { client_reference: i.reference, full_name: i.fullName, email: i.email }, { idempotencyKey: i.reference }));
    return { providerRef: r.check_id };
  }
  parseEvent(body: unknown) {
    const e = kycEvent.parse(body);
    return { eventId: e.event_id, requestRef: e.client_reference, providerRef: e.check_id, outcome: e.result === 'clear' ? 'passed' as const : 'failed' as const };
  }
}

@Injectable()
export class HttpLenderGateway implements LenderGateway {
  async submit(i: Parameters<LenderGateway['submit']>[0]) {
    const r = z.object({ caseId: s }).parse(await postJson(`${base()}/lender/cases`, {
      externalRef: i.reference, lender: i.lenderName, product: i.productName, applicant: i.applicantName,
      loanAmount: (i.loanCents / 100).toFixed(2), securityValue: (i.propertyValueCents / 100).toFixed(2), termMonths: i.termYears * 12,
    }, { idempotencyKey: i.reference }));
    return { providerRef: r.caseId };
  }
  parseEvent(body: unknown) {
    const e = lenderEvent.parse(body);
    const outcome = ({ COND_APPROVE: 'conditionally_approved', APPROVE: 'approved', DECLINE: 'declined' } as const)[e.outcome];
    return { eventId: e.eventId, requestRef: e.externalRef, providerRef: e.caseId, outcome };
  }
}

@Injectable()
export class HttpESignProvider implements ESignProvider {
  async sendForSignature(i: { reference: string; signerName: string; signerEmail: string }) {
    const r = z.object({ envelope_id: s }).parse(await postJson(`${base()}/esign/envelopes`,
      { custom_id: i.reference, signer_name: i.signerName, signer_email: i.signerEmail }, { idempotencyKey: i.reference }));
    return { providerRef: r.envelope_id };
  }
  parseEvent(body: unknown) {
    const e = esignEvent.parse(body);
    return { eventId: e.id, requestRef: e.custom_id, providerRef: e.envelope_id, outcome: e.event === 'completed' ? 'signed' as const : 'declined' as const };
  }
}
