import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Bell, CheckCheck, ClipboardList, Edit3, Play, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssetIds, useCan, useCurrentUser } from '../lib/session';
import { markNotifications, removeRow, setTaskStatus } from '../lib/actions';
import { nameOf, taskOverdue, userWithRole } from '../lib/compute';
import { cx, fmtDate, label, timeAgo } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs, RowMenu } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { AssetLink, DateCell, Guard, Priority, TaskStatus } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import type { Task } from '../lib/types';

export function TasksPage() {
  const { tab } = useParams();
  const db = useDb();
  const user = useCurrentUser()!;
  const can = useCan();
  const { open } = useEditors();
  const mine = db.tasks.filter((t) => t.assigneeId === user.id && (t.status === 'pending' || t.status === 'in_progress')).length;
  const unread = db.notifications.filter((n) => (n.userId === user.id || n.userId === 'all') && !n.read).length;
  return (
    <Guard module="tasks">
      <PageHeader title="Tasks" subtitle="Work linked to assets, assigned to people, with due dates, recurrence and reminders."
        actions={can('tasks', 'create') && <button className="btn btn-primary" onClick={() => open({ kind: 'task' })}><Plus size={15} /> Add task</button>} />
      <RouteTabs tabs={[
        { to: '/tasks', label: 'My tasks', count: mine },
        { to: '/tasks/all', label: 'All tasks', hidden: user.role === 'employee' },
        { to: '/tasks/notifications', label: 'Notifications', count: unread },
      ]} />
      {tab === 'notifications' ? <NotificationsTab /> : <TaskList scope={tab === 'all' && user.role !== 'employee' ? 'all' : 'mine'} />}
    </Guard>
  );
}

function TaskList({ scope }: { scope: 'mine' | 'all' }) {
  const db = useDb();
  const user = useCurrentUser()!;
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  const [params] = useSearchParams();
  const [del, setDel] = useState<Task | null>(null);
  const [ask, setAsk] = useState<null | { title: string; message: string; label: string; danger?: boolean; run: () => void }>(null);
  const askDone = (ts: Task[], clear?: () => void) => {
    const open = ts.filter((t) => t.status !== 'done' && t.status !== 'cancelled');
    if (!open.length) { toast({ type: 'info', title: 'Those tasks are already done or cancelled' }); return; }
    const repeats = open.filter((t) => t.recurrence !== 'none').length;
    const others = open.filter((t) => t.assigneeId && t.assigneeId !== user.id).length;
    setAsk({
      title: open.length === 1 ? 'Mark as done?' : `Mark ${open.length} tasks as done?`, label: open.length === 1 ? 'Yes, done' : `Yes, complete ${open.length}`,
      message: `${open.length === 1 ? `“${open[0].title}” moves to done.` : `${open.length} tasks move to done.`}${repeats ? ` ${repeats} repeating task${repeats > 1 ? 's get' : ' gets'} the next one created.` : ''}${others ? ' The people who created them are notified.' : ''}`,
      run: () => { open.forEach((t) => setTaskStatus(t.id, 'done')); toast({ type: 'success', title: open.length === 1 ? 'Task done' : `${open.length} tasks marked done` }); clear?.(); },
    });
  };
  const ids = scopedAssetIds(db, user);
  const rows = useMemo(() => db.tasks.filter((t) => (scope === 'mine' ? t.assigneeId === user.id : !t.assetId || ids.has(t.assetId))), [db.tasks, scope, user.id, ids]);
  const st = params.get('status');
  return (
    <>
      <DataTable rows={rows} rowKey={(t) => t.id} exportName={`tasks-${scope}`} initialQuery={params.get('q') ?? undefined}
        initialFilters={st ? { status: st } : { status: 'open' }}
        search={(t) => [t.title, t.description, nameOf.asset(db, t.assetId), nameOf.user(db, t.assigneeId)].join(' ')}
        filters={[
          { key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open (pending + in progress)' }, { value: 'overdue', label: 'Overdue' }, { value: 'pending', label: 'Pending' }, { value: 'in_progress', label: 'In progress' }, { value: 'done', label: 'Done' }, { value: 'cancelled', label: 'Cancelled' }],
            test: (t, v) => (v === 'open' ? t.status === 'pending' || t.status === 'in_progress' : v === 'overdue' ? taskOverdue(t) : t.status === v) },
          { key: 'pri', label: 'Priority', options: [{ value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' }], test: (t, v) => t.priority === v },
          ...(scope === 'all' ? [{ key: 'who', label: 'Assignee', options: db.users.filter((u) => u.status === 'active').map((u) => ({ value: u.id, label: u.name })), test: (t: Task, v: string) => t.assigneeId === v }] : []),
        ]}
        initialSort={{ key: 'due', dir: 'asc' }}
        empty={<Empty icon={<ClipboardList size={20} />} title="No tasks">{can('tasks', 'create') && <button className="btn btn-primary btn-sm" onClick={() => open({ kind: 'task' })}><Plus size={14} /> Add task</button>}</Empty>}
        selectable={can('tasks', 'edit')}
        bulkActions={(sel, clear) => <button className="btn btn-sm" onClick={() => askDone(sel, clear)}><CheckCheck size={14} /> Mark done</button>}
        columns={[
          { key: 'done', header: '', render: (t) => (
            <input type="checkbox" className="task-check" aria-label="Mark done" checked={t.status === 'done'} disabled={!can('tasks', 'edit') || t.status === 'cancelled'}
              onClick={(e) => e.stopPropagation()} onChange={(e) => (e.target.checked ? askDone([t]) : setAsk({ title: 'Mark as not done?', label: 'Reopen', message: `“${t.title}” goes back to pending.`, run: () => { setTaskStatus(t.id, 'pending'); toast({ type: 'success', title: 'Task reopened' }); } }))} />
          ) },
          { key: 'title', header: 'Task', render: (t) => <span><b className={cx('small', t.status === 'done' && 'muted')} style={{ textDecoration: t.status === 'done' ? 'line-through' : undefined }}>{t.title}</b>{t.description && <span className="cell-sub ellipsis" style={{ display: 'block', maxWidth: 360 }}>{t.description}</span>}</span>, sort: (t) => t.title, exportValue: (t) => t.title },
          { key: 'asset', header: 'Asset', render: (t) => <AssetLink id={t.assetId} />, exportValue: (t) => nameOf.asset(db, t.assetId) },
          { key: 'who', header: 'Assignee', render: (t) => <span className="small">{userWithRole(db, t.assigneeId)}</span>, sort: (t) => nameOf.user(db, t.assigneeId), exportValue: (t) => nameOf.user(db, t.assigneeId) },
          { key: 'due', header: 'Due', render: (t) => <span>{<DateCell d={t.dueDate} warnDays={1} />}{t.dueTime && <span className="cell-sub" style={{ display: 'block' }}>{t.dueTime}</span>}{t.recurrence !== 'none' && <span className="cell-sub" style={{ display: 'block' }}>{t.recurrence === 'custom' ? 'Repeats on chosen dates' : `Repeats ${label(t.recurrence)}`}</span>}</span>, sort: (t) => t.dueDate + (t.dueTime ?? ''), exportValue: (t) => t.dueDate },
          { key: 'p', header: 'Priority', render: (t) => <Priority p={t.priority} />, sort: (t) => ({ high: 0, medium: 1, low: 2 })[t.priority], exportValue: (t) => t.priority },
          { key: 's', header: 'Status', render: (t) => <TaskStatus t={t} />, exportValue: (t) => (taskOverdue(t) ? 'overdue' : t.status) },
          { key: 'a', header: '', className: 'actions', render: (t) => (
            <RowMenu items={[
              { label: 'Start', icon: <Play size={14} />, onClick: () => setTaskStatus(t.id, 'in_progress'), hidden: t.status !== 'pending' || !can('tasks', 'edit') },
              { label: 'Reopen', icon: <RotateCcw size={14} />, onClick: () => setAsk({ title: 'Reopen this task?', label: 'Reopen', message: `“${t.title}” goes back to pending.`, run: () => setTaskStatus(t.id, 'pending') }), hidden: (t.status !== 'done' && t.status !== 'cancelled') || !can('tasks', 'edit') },
              { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'task', task: t }), hidden: !can('tasks', 'edit') },
              { label: 'Cancel', icon: <X size={14} />, onClick: () => setAsk({ title: 'Cancel this task?', label: 'Cancel task', danger: true, message: `“${t.title}” is cancelled and its reminders stop.`, run: () => setTaskStatus(t.id, 'cancelled') }), hidden: t.status === 'cancelled' || t.status === 'done' || !can('tasks', 'edit') },
              { label: 'Delete', icon: <Trash2 size={14} />, danger: true, divider: true, onClick: () => setDel(t), hidden: !can('tasks', 'delete') },
            ]} />
          ) },
        ]}
      />
      <ConfirmDialog open={!!ask} title={ask?.title ?? ''} message={ask?.message ?? ''} confirmLabel={ask?.label} danger={!!ask?.danger} onConfirm={() => ask?.run()} onClose={() => setAsk(null)} />
      <ConfirmDialog open={!!del} title="Delete task?" message={del?.title ?? ''} onConfirm={() => { if (del) { removeRow('tasks', del.id, 'Task', del.title); toast({ type: 'success', title: 'Task deleted' }); } }} onClose={() => setDel(null)} />
    </>
  );
}

function NotificationsTab() {
  const db = useDb();
  const user = useCurrentUser()!;
  const navigate = useNavigate();
  const rows = db.notifications.filter((n) => n.userId === user.id || n.userId === 'all');
  return (
    <DataTable rows={rows} rowKey={(n) => n.id} initialSort={{ key: 'at', dir: 'desc' }} search={(n) => n.text}
      onRowClick={(n) => { markNotifications([n.id], user.id); if (n.link) navigate(n.link); }}
      toolbar={<button className="btn btn-sm" onClick={() => markNotifications('all', user.id)}><CheckCheck size={14} /> Mark all read</button>}
      filters={[{ key: 'k', label: 'Type', options: ['reminder', 'approval', 'assignment', 'acknowledgement', 'system'].map((k) => ({ value: k, label: label(k) })), test: (n, v) => n.kind === v }, { key: 'r', label: 'Read', options: [{ value: 'unread', label: 'Unread' }, { value: 'read', label: 'Read' }], test: (n, v) => (v === 'unread' ? !n.read : n.read) }]}
      empty={<Empty icon={<Bell size={20} />} title="No notifications" />}
      columns={[
        { key: 'dot', header: '', render: (n) => <span className="dot" style={{ background: n.read ? 'transparent' : 'var(--brand)' }} /> },
        { key: 't', header: 'Notification', render: (n) => <span className={cx('small', !n.read && 'strong')}>{n.text}</span> },
        { key: 'k', header: 'Type', render: (n) => <Badge>{n.kind}</Badge> },
        { key: 'at', header: 'When', render: (n) => <span className="small nowrap">{timeAgo(n.at)}</span>, sort: (n) => n.at },
      ]} />
  );
}

