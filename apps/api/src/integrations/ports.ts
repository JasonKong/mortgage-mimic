// 防腐层（anti-corruption layer）的「端口」：业务代码只认识这里的领域词汇。
// 每家外部系统的字段名、状态码只出现在各自的适配器里；换一家供应商只需换适配器。
export type KycOutcome = 'passed' | 'failed';
export type LenderOutcome = 'conditionally_approved' | 'approved' | 'declined';
export type ESignOutcome = 'signed' | 'declined';

export interface ProviderEvent<O> {
  eventId: string;
  /** 我们发出请求时给对方的引用（= IntegrationRequest.id） */
  requestRef: string;
  providerRef: string;
  outcome: O;
}

export interface Ack { providerRef: string }

export interface KycProvider {
  startCheck(input: { reference: string; fullName: string; email: string }): Promise<Ack>;
  parseEvent(body: unknown): ProviderEvent<KycOutcome>;
}
export interface LenderGateway {
  submit(input: {
    reference: string; lenderName: string; productName: string; applicantName: string;
    loanCents: number; propertyValueCents: number; termYears: number;
  }): Promise<Ack>;
  parseEvent(body: unknown): ProviderEvent<LenderOutcome>;
}
export interface ESignProvider {
  sendForSignature(input: { reference: string; signerName: string; signerEmail: string }): Promise<Ack>;
  parseEvent(body: unknown): ProviderEvent<ESignOutcome>;
}
