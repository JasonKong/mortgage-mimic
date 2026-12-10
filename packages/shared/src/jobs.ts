// 异步任务的名字与载荷。API（生产者）和 worker（消费者）共用，保证两边对得上。
import type { ApplicationStatus } from './enums';

export const QUEUE_NAME = 'mimic';

export const JOBS = {
  applicationStatusChanged: 'application-status-changed',
  processDocument: 'process-document',
  sendInvitation: 'send-invitation',
  remindDueTasks: 'remind-due-tasks', // 定时任务，无载荷
} as const;

export interface ApplicationStatusChangedJob {
  applicationId: string;
  from: ApplicationStatus;
  to: ApplicationStatus;
  note: string | null;
  actorId: string;
}
export interface ProcessDocumentJob { documentId: string }
export interface SendInvitationJob { to: string; clientName: string; link: string }
