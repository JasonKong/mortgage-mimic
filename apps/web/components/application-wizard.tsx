'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type MutableRefObject } from 'react';
import { useForm, type FieldErrors, type Resolver } from 'react-hook-form';
import {
  APPLICATION_PURPOSES, applicationDraftSchema, applicationSubmitSchema, dollarsToCents, formatMoney,
  type ApplicationDto,
} from '@mimic/shared';
import { api } from '@/lib/api';
import { label } from '@/lib/labels';

// 表单里的金额以「元」的字符串输入；API 与共享 schema 用「分」的整数。转换只发生在这里。
type Values = {
  purpose: string; propertyAddress: string; propertyValue: string;
  deposit: string; loanAmount: string; termYears: string; notes: string;
};
type Mode = 'draft' | 'submit';

const FIELD_OF: Record<string, keyof Values> = {
  purpose: 'purpose', propertyAddress: 'propertyAddress', propertyValueCents: 'propertyValue',
  depositCents: 'deposit', loanAmountCents: 'loanAmount', termYears: 'termYears', notes: 'notes',
};
const FIELD_LABEL: Record<keyof Values, string> = {
  purpose: '贷款用途', propertyAddress: '物业地址', propertyValue: '物业价值', deposit: '首付',
  loanAmount: '贷款金额', termYears: '贷款年限', notes: '备注',
};
const STEP_FIELDS: Array<Array<keyof Values>> = [
  ['purpose', 'propertyAddress', 'propertyValue'],
  ['deposit', 'loanAmount', 'termYears', 'notes'],
  [],
];
const STEP_TITLES = ['用途与物业', '贷款详情', '确认并提交'];

const toCents = (s: string) => (s.trim() === '' ? null : dollarsToCents(Number(s)));
const toDollars = (c: number | null) => (c == null ? '' : String(c / 100));

function fromApplication(a: ApplicationDto): Values {
  return {
    purpose: a.purpose ?? '', propertyAddress: a.propertyAddress ?? '',
    propertyValue: toDollars(a.propertyValueCents), deposit: toDollars(a.depositCents),
    loanAmount: toDollars(a.loanAmountCents), termYears: a.termYears == null ? '' : String(a.termYears),
    notes: a.notes ?? '',
  };
}

function toPayload(v: Values) {
  return {
    purpose: v.purpose || null,
    propertyAddress: v.propertyAddress.trim() || null,
    propertyValueCents: toCents(v.propertyValue),
    depositCents: toCents(v.deposit),
    loanAmountCents: toCents(v.loanAmount),
    termYears: v.termYears.trim() === '' ? null : Number(v.termYears),
    notes: v.notes.trim() || null,
  };
}

// 自定义 resolver：把表单值转成 API 形状，再交给「与后端同一份」的 zod schema 校验。
// 草稿用宽松规则（applicationDraftSchema），提交用严格规则（applicationSubmitSchema）。
function makeResolver(mode: MutableRefObject<Mode>): Resolver<Values> {
  return async (values) => {
    const payload = toPayload(values);
    const submit = mode.current === 'submit';
    const input = submit ? Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== null)) : payload;
    const result = (submit ? applicationSubmitSchema : applicationDraftSchema).safeParse(input);
    if (result.success) return { values, errors: {} };

    const errors: FieldErrors<Values> = {};
    for (const issue of result.error.issues) {
      const apiKey = String(issue.path[0]);
      const key = FIELD_OF[apiKey];
      if (!key || errors[key]) continue;
      const missing = submit && !(apiKey in input);
      errors[key] = { type: 'validation', message: missing ? '必填' : issue.message };
    }
    return { values: {} as Record<string, never>, errors };
  };
}

export function ApplicationWizard({ clientId, application }: { clientId: string; application: ApplicationDto }) {
  const router = useRouter();
  const mode = useRef<Mode>('draft');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const { register, getValues, trigger, formState: { errors } } = useForm<Values>({
    defaultValues: fromApplication(application),
    resolver: makeResolver(mode),
  });

  async function save(): Promise<boolean> {
    const res = await api('PATCH', `/applications/${application.id}`, toPayload(getValues()));
    if (!res.ok) { setServerError(res.error); return false; }
    setServerError(null);
    setSavedAt(new Date().toLocaleTimeString());
    return true;
  }

  async function guarded(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  }

  const next = () => guarded(async () => {
    mode.current = 'draft';
    if (!(await trigger(STEP_FIELDS[step]))) return;
    if (await save()) setStep(step + 1); // 每进入下一步就自动保存草稿
  });

  const saveDraft = () => guarded(async () => {
    mode.current = 'draft';
    if (await trigger()) await save();
  });

  const submit = () => guarded(async () => {
    mode.current = 'submit';
    if (!(await trigger())) return;
    if (!(await save())) return;
    const res = await api('POST', `/applications/${application.id}/submit`);
    if (!res.ok) return setServerError(res.error);
    router.push(`/clients/${clientId}`);
    router.refresh();
  });

  const back = () => { mode.current = 'draft'; setStep(step - 1); };
  const v = getValues();
  const err = (k: keyof Values) => errors[k]?.message && <span className="error">{errors[k]?.message}</span>;
  const errorEntries = Object.entries(errors) as Array<[keyof Values, { message?: string }]>;

  return (
    <div className="card">
      <ol className="steps">
        {STEP_TITLES.map((t, i) => (
          <li key={t} className={i === step ? 'current' : i < step ? 'done' : ''}>{i + 1}. {t}</li>
        ))}
      </ol>

      {step === 0 && (
        <div className="stack">
          <label>贷款用途
            <select {...register('purpose')}>
              <option value="">请选择</option>
              {APPLICATION_PURPOSES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
            </select>{err('purpose')}
          </label>
          <label>物业地址<input {...register('propertyAddress')} />{err('propertyAddress')}</label>
          <label>物业价值（元）<input type="number" step="0.01" min="0" {...register('propertyValue')} />{err('propertyValue')}</label>
        </div>
      )}

      {step === 1 && (
        <div className="stack">
          <label>首付（元，可选）<input type="number" step="0.01" min="0" {...register('deposit')} />{err('deposit')}</label>
          <label>贷款金额（元）<input type="number" step="0.01" min="0" {...register('loanAmount')} />{err('loanAmount')}</label>
          <label>贷款年限（1–40）<input type="number" step="1" min="1" max="40" {...register('termYears')} />{err('termYears')}</label>
          <label>备注<textarea rows={3} {...register('notes')} />{err('notes')}</label>
        </div>
      )}

      {step === 2 && (
        <div className="stack">
          <dl className="summary">
            <dt>贷款用途</dt><dd>{label(v.purpose)}</dd>
            <dt>物业地址</dt><dd>{v.propertyAddress || '—'}</dd>
            <dt>物业价值</dt><dd>{formatMoney(toCents(v.propertyValue))}</dd>
            <dt>首付</dt><dd>{formatMoney(toCents(v.deposit))}</dd>
            <dt>贷款金额</dt><dd>{formatMoney(toCents(v.loanAmount))}</dd>
            <dt>贷款年限</dt><dd>{v.termYears || '—'}</dd>
            <dt>备注</dt><dd>{v.notes || '—'}</dd>
          </dl>
          {errorEntries.length > 0 && (
            <ul className="error">
              {errorEntries.map(([k, e]) => <li key={k}>{FIELD_LABEL[k]}：{e.message}（请返回上一步修改）</li>)}
            </ul>
          )}
          <p className="muted">提交后申请将不能再修改。</p>
        </div>
      )}

      <div className="row top-gap">
        {step > 0 && <button onClick={back} disabled={busy}>上一步</button>}
        {step < 2 && <button onClick={next} disabled={busy}>下一步</button>}
        {step === 2 && <button onClick={submit} disabled={busy}>提交申请</button>}
        {step < 2 && <button onClick={saveDraft} disabled={busy}>保存草稿</button>}
        {savedAt && <span className="muted">已保存 {savedAt}</span>}
        {serverError && <span className="error">{serverError}</span>}
      </div>
    </div>
  );
}
