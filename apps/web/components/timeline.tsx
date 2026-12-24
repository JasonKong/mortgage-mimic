import type { AuditEventDto } from '@mimic/shared';
import { label } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';

const ACTIONS: Record<string, string> = {
  'application.create': '创建申请', 'application.save_draft': '保存草稿', 'application.submit': '提交申请',
  'application.transition': '变更状态', 'application.delete': '删除草稿',
  'document.create': '登记文档', 'document.complete': '文档上传完成', 'document.process': '文档校验完成',
  'document.delete': '删除文档', 'document.reject': '拒收文档',
  'note.create': '添加备注', 'task.create': '创建待办', 'task.complete': '完成待办', 'task.reopen': '重开待办',
  'task.update': '修改待办', 'task.delete': '删除待办',
  'application.select_product': '选定产品',
  'integration.request': '发起外部请求', 'integration.sent': '外部系统已受理', 'integration.callback': '收到外部回调',
  'integration.failed': '外部请求失败', 'integration.event_ignored': '忽略过期回调',
  'commission.accrue': '计提佣金', 'commission.payable': '佣金转应付', 'commission.cancel': '佣金取消', 'commission.pay': '佣金已付',
  'client.set_tax_number': '登记税号', 'client.clear_tax_number': '清除税号', 'client.reveal_tax_number': '查看税号',
  'client.create': '创建客户', 'client.update': '修改客户', 'client.invite': '发出邀请', 'invitation.accept': '客户接受邀请',
  'profile.create': '新增档案条目', 'profile.update': '修改档案条目', 'profile.delete': '删除档案条目',
};

function detail(e: AuditEventDto) {
  const b = (e.before as { status?: string } | null)?.status;
  const a = (e.after as { status?: string } | null)?.status;
  const note = (e.meta as { note?: string } | null)?.note;
  const parts: string[] = [];
  if (e.action.startsWith('application.') && a && b !== a) parts.push(`${b ? label(b) : '—'} → ${label(a)}`);
  if (note) parts.push(`备注：${note}`);
  return parts.join('　');
}

// 服务端组件：纯展示。审计 API 返回新→旧。
export function Timeline({ events }: { events: AuditEventDto[] }) {
  if (events.length === 0) return <p className="muted">暂无记录</p>;
  return (
    <ul className="timeline">
      {events.map((e) => (
        <li key={e.id}>
          <div><strong>{ACTIONS[e.action] ?? e.action}</strong> {detail(e)}</div>
          <div className="when">{formatDateTime(e.at)} · {e.actorName ?? '系统'}</div>
        </li>
      ))}
    </ul>
  );
}
