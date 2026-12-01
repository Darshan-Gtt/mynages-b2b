import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BellRing, CalendarCheck, CheckCheck, Edit3, Moon, Phone, Plus, Repeat, Trash2, X } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssetIds, useCan, useCurrentUser } from '../lib/session';
import { cancelObligation, completeObligation, removeRow, snoozeObligation } from '../lib/actions';
import { nameOf, nextReminderDate, obligationState } from '../lib/compute';
import { addDays, fmtDateTime, inr, label, today } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RowMenu, Tabs } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { AssetLink, DateCell, Guard, ObligationBadge } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import { OBLIGATION_TYPES } from '../data/masters';
import type { Obligation } from '../lib/types';

type View = 'upcoming' | 'due30' | 'overdue' | 'completed' | 'subscriptions' | 'all';

export function RenewalsPage() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  const [params, setParams] = useSearchParams();
  const view = (params.get('view') as View) ?? 'upcoming';
  const [confirm, setConfirm] = useState<null | { title: string; message: string; run: () => void; label?: string; safe?: boolean }>(null);
  const askPaid = (sel: Obligation[], clear: () => void) => {
    const os = sel.filter((o) => o.status === 'open');
    if (!os.length) { toast({ type: 'info', title: 'Those items are already completed or cancelled' }); return; }
    const money = os.reduce((sum, o) => sum + (o.assetId ? o.amount ?? 0 : 0), 0);
    const repeats = os.filter((o) => o.recurrence !== 'none').length;
    setConfirm({
      title: `Mark ${os.length} as renewed / paid?`, label: `Yes, complete ${os.length}`, safe: true,
      message: `${os.length} item${os.length > 1 ? 's are' : ' is'} marked renewed / paid today${money ? `; ${inr(money)} is added to asset expenses` : ''}.${repeats ? ` ${repeats} repeating item${repeats > 1 ? 's get' : ' gets'} the next one created.` : ''} To record a different date or amount, use “Renewed” on a single row.`,
      run: () => { os.forEach((o) => completeObligation(o.id, { paidOn: today(), amount: o.amount })); clear(); },
    });
  };
  const ids = scopedAssetIds(db, user);
  const all = useMemo(() => db.obligations.filter((o) => (!o.assetId || ids.has(o.assetId)) && (user?.scopeType !== 'branch' || !o.branchId || o.branchId === user.scopeId)), [db.obligations, ids, user]);
  const rows = all.filter((o) => {
    const st = obligationState(o);
    switch (view) {
      case 'upcoming': return o.status === 'open';
      case 'due30': return o.status === 'open' && (st === 'overdue' || st === 'due' || (new Date(o.dueDate).getTime() - Date.now()) / 86_400_000 <= 30);
      case 'overdue': return st === 'overdue';
      case 'completed': return o.status !== 'open';
      case 'subscriptions': return o.type === 'subscription_renewal';
      default: return true;
    }
  });
  const count = (v: View) => all.filter((o) => {
    const st = obligationState(o);
    if (v === 'upcoming') return o.status === 'open';
    if (v === 'due30') return o.status === 'open' && (new Date(o.dueDate).getTime() - Date.now()) / 86_400_000 <= 30;
    if (v === 'overdue') return st === 'overdue';
    if (v === 'completed') return o.status !== 'open';
    return o.type === 'subscription_renewal';
  }).length;

  return (
    <Guard module="renewals">
      <PageHeader title="Renewals & Reminders" subtitle="Insurance, AMC, warranty, licences, taxes, PUC, subscriptions and bills — with reminders to the right people."
        actions={can('renewals', 'create') && <button className="btn btn-primary" onClick={() => open({ kind: 'obligation' })}><Plus size={15} /> Add renewal</button>} />
      <div style={{ marginBottom: 14 }}>
        <Tabs<View> value={view} onChange={(v) => setParams({ view: v }, { replace: true })} tabs={[
          { id: 'upcoming', label: 'All open', count: count('upcoming') }, { id: 'due30', label: 'Due in 30 days', count: count('due30') },
          { id: 'overdue', label: 'Overdue', count: count('overdue') }, { id: 'completed', label: 'Completed', count: count('completed') },
          { id: 'subscriptions', label: 'Subscriptions', count: count('subscriptions') },
        ]} />
      </div>
      {view === 'subscriptions' && <p className="small muted" style={{ marginBottom: 10 }}>Reminders of type “Subscription renewal” — software licences, cloud, SaaS tools. Mark auto-renewing ones so you get time to cancel.</p>}
      <DataTable rows={rows} rowKey={(o) => o.id} exportName={`renewals-${view}`} initialQuery={params.get('q') ?? undefined}
        selectable={can('renewals', 'edit') && view !== 'completed'}
        bulkActions={(sel, clear) => <button className="btn btn-sm" onClick={() => askPaid(sel, clear)}><CheckCheck size={14} /> Mark renewed / paid</button>}
        search={(o) => [o.title, nameOf.asset(db, o.assetId), label(o.type)].join(' ')}
        filters={[
          { key: 'type', label: 'Type', options: OBLIGATION_TYPES.map((t) => ({ value: t.id, label: t.label })), test: (o, v) => o.type === v },
          { key: 'branch', label: 'Branch', options: db.branches.map((b) => ({ value: b.id, label: b.name })), test: (o, v) => (o.branchId ?? db.assets.find((a) => a.id === o.assetId)?.branchId) === v },
        ]}
        initialSort={{ key: 'due', dir: view === 'completed' ? 'desc' : 'asc' }}
        empty={<Empty icon={<BellRing size={20} />} title={view === 'overdue' ? 'Nothing overdue' : 'Nothing here'}>{can('renewals', 'create') && view !== 'completed' && <button className="btn btn-primary btn-sm" onClick={() => open({ kind: 'obligation' })}><Plus size={14} /> Add renewal</button>}</Empty>}
        columns={[
          { key: 'title', header: 'Item', render: (o) => <span><b className="small">{o.title}</b><span className="cell-sub" style={{ display: 'block' }}>{o.type === 'custom' && o.customType ? o.customType : OBLIGATION_TYPES.find((t) => t.id === o.type)?.label}{o.recurrence !== 'none' && <> · <Repeat size={10} style={{ display: 'inline' }} /> {label(o.recurrence)}</>}{o.autoRenew ? ' · auto-renew' : ''}</span></span>, sort: (o) => o.title, exportValue: (o) => o.title },
          { key: 'asset', header: 'Linked to', render: (o) => (o.assetId ? <AssetLink id={o.assetId} /> : <span className="small">{o.branchId ? nameOf.branch(db, o.branchId) : 'Company'}</span>), exportValue: (o) => (o.assetId ? nameOf.asset(db, o.assetId) : nameOf.branch(db, o.branchId)) },
          { key: 'due', header: 'Due', render: (o) => <span><DateCell d={o.dueDate} warnDays={7} />{o.dueTime && <span className="cell-sub" style={{ display: 'block' }}>{o.dueTime}</span>}</span>, sort: (o) => o.dueDate, exportValue: (o) => o.dueDate },
          { key: 'amt', header: 'Amount', className: 'num', render: (o) => (o.amount ? inr(o.amount) : '—'), sort: (o) => o.amount ?? 0, exportValue: (o) => o.amount },
          { key: 'who', header: 'Reminds', render: (o) => <span className="small">{o.notifyIds.map((id) => nameOf.user(db, id).split(' ')[0]).join(', ')}<span className="cell-sub" style={{ display: 'block' }}>{o.status === 'open' ? (nextReminderDate(db, o.dueDate, o.reminders, o.dueTime) ? `Next ${fmtDateTime(nextReminderDate(db, o.dueDate, o.reminders, o.dueTime))}` : 'All reminders sent') : '—'}</span></span> },
          { key: 'st', header: 'Status', render: (o) => <ObligationBadge o={o} />, sort: (o) => obligationState(o), exportValue: (o) => obligationState(o) },
          { key: 'a', header: '', className: 'actions', render: (o) => (
            <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              {o.contactId && db.contacts.find((c) => c.id === o.contactId) && <a className="btn btn-sm btn-icon" href={`tel:${db.contacts.find((c) => c.id === o.contactId)!.phone.replace(/\s/g, '')}`} aria-label={`Call ${db.contacts.find((c) => c.id === o.contactId)!.name}`} title={`Call ${db.contacts.find((c) => c.id === o.contactId)!.name}`}><Phone size={13} /></a>}
              {o.status === 'open' && can('renewals', 'edit') && <button className="btn btn-sm" onClick={() => open({ kind: 'completeObligation', obligation: o })}><CalendarCheck size={13} /> Renewed</button>}
              <RowMenu items={[
                { label: 'Snooze until tomorrow', icon: <Moon size={14} />, onClick: () => { snoozeObligation(o.id, addDays(today(), 1)); toast({ type: 'info', title: 'Snoozed' }); }, hidden: o.status !== 'open' || !can('renewals', 'edit') },
                { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'obligation', obligation: o }), hidden: !can('renewals', 'edit') },
                { label: 'Cancel (stop reminders)', icon: <X size={14} />, onClick: () => setConfirm({ title: 'Cancel renewal?', message: 'Pending reminders stop; it stays in history.', label: 'Cancel renewal', run: () => cancelObligation(o.id) }), hidden: o.status !== 'open' || !can('renewals', 'edit') },
                { label: 'Delete', icon: <Trash2 size={14} />, danger: true, divider: true, onClick: () => setConfirm({ title: 'Delete renewal?', message: o.title, run: () => removeRow('obligations', o.id, 'Renewal', o.title) }), hidden: !can('renewals', 'delete') },
              ]} />
            </div>
          ) },
        ]}
      />
      <p className="xs muted" style={{ marginTop: 10 }}>Reminders are delivered in-app (and by email where enabled). Completing or cancelling an item cancels its pending reminders. <Badge tone="neutral">Calendar view — planned (P1)</Badge></p>
      <ConfirmDialog open={!!confirm} title={confirm?.title ?? ''} message={confirm?.message ?? ''} confirmLabel={confirm?.label} danger={!confirm?.safe} onConfirm={() => { confirm?.run(); toast({ type: 'success', title: 'Done' }); }} onClose={() => setConfirm(null)} />
    </Guard>
  );
}

