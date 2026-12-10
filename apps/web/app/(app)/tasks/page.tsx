import type { TaskDto } from '@mimic/shared';
import { TasksList } from '@/components/tasks-list';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function TasksPage() {
  const tasks = await apiGet<TaskDto[]>('/tasks');
  return (
    <>
      <h1>我的待办</h1>
      <TasksList tasks={tasks} showClient />
    </>
  );
}
