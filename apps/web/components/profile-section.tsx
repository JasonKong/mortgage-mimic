'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { dollarsToCents, formatMoney } from '@mimic/shared';
import { api } from '@/lib/api';
import { label } from '@/lib/labels';
import { PROFILE_CONFIG, type Field, type ProfileKind } from '@/lib/profile-config';

type Item = { id: string } & Record<string, unknown>;

function renderCell(field: Field, value: unknown) {
  switch (field.input) {
    case 'money': return formatMoney(value as number | null);
    case 'checkbox': return value ? '是' : '否';
    case 'select': return label(value as string);
    case 'date': return value ? String(value).slice(0, 10) : '—';
    default: return String(value ?? '—');
  }
}

// 把表单控件的值转成 API 需要的形状：金额「元」→「分」，空的可选字段不传
function buildPayload(fields: Field[], data: FormData) {
  const payload: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = data.get(f.key);
    if (f.input === 'checkbox') payload[f.key] = raw === 'on';
    else if (raw === null || String(raw).trim() === '') continue;
    else if (f.input === 'money') payload[f.key] = dollarsToCents(Number(raw));
    else payload[f.key] = String(raw).trim();
  }
  return payload;
}

export function ProfileSection({
  clientId, kind, items, canEdit,
}: { clientId: string; kind: ProfileKind; items: Item[]; canEdit: boolean }) {
  const router = useRouter();
  const cfg = PROFILE_CONFIG[kind];
  const [error, setError] = useState<string | null>(null);

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const payload = buildPayload(cfg.fields, new FormData(form));
    const parsed = cfg.schema.safeParse(payload);
    if (!parsed.success) return setError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('；'));
    const res = await api('POST', `/clients/${clientId}/profile/${kind}`, parsed.data);
    if (!res.ok) return setError(res.error);
    setError(null);
    form.reset();
    router.refresh();
  }

  async function onDelete(id: string) {
    const res = await api('DELETE', `/clients/${clientId}/profile/${kind}/${id}`);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  return (
    <section className="card">
      <h2>{cfg.title}</h2>
      {items.length === 0 ? (
        <p className="muted">暂无</p>
      ) : (
        <table>
          <thead>
            <tr>{cfg.fields.map((f) => <th key={f.key}>{f.label}</th>)}<th /></tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                {cfg.fields.map((f) => <td key={f.key}>{renderCell(f, it[f.key])}</td>)}
                <td className="actions">{canEdit && <button onClick={() => onDelete(it.id)}>删除</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {canEdit && (
        <form onSubmit={onAdd} onChange={() => error && setError(null)} className="row top-gap">
          {cfg.fields.map((f) => {
            if (f.input === 'select') {
              return (
                <select key={f.key} name={f.key} defaultValue="" required={!f.optional} aria-label={f.label}>
                  <option value="" disabled>{f.label}</option>
                  {f.options!.map((o) => <option key={o} value={o}>{label(o)}</option>)}
                </select>
              );
            }
            if (f.input === 'checkbox') {
              return <label key={f.key}><input type="checkbox" name={f.key} /> {f.label}</label>;
            }
            return (
              <input
                key={f.key}
                name={f.key}
                type={f.input === 'money' ? 'number' : f.input === 'date' ? 'date' : 'text'}
                {...(f.input === 'money' ? { step: '0.01', min: '0' } : {})}
                placeholder={f.input === 'money' ? `${f.label}（元）` : f.label}
                title={f.label}
                required={!f.optional}
              />
            );
          })}
          <button>添加</button>
          {error && <span className="error">{error}</span>}
        </form>
      )}
      {!canEdit && error && <span className="error">{error}</span>}
    </section>
  );
}
