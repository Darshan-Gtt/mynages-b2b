import { Link } from 'react-router-dom';
import { AlertTriangle, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { useDb } from '../lib/store';
import { useCan } from '../lib/session';
import { coverageState, obligationState, taskOverdue, type CoverageState, type ObligationState } from '../lib/compute';
import { daysUntil, fmtDate } from '../lib/utils';
import type { Asset, Coverage, ModuleId, Obligation, Task, Action } from '../lib/types';
import { Badge, Empty, type Tone } from './ui/Misc';
import { CatIcon } from './Icons';

export function AssetStatus({ statusId }: { statusId: string }) {
  const db = useDb();
  const s = db.statuses.find((x) => x.id === statusId);
  return <Badge tone={(s?.tone ?? 'neutral') as Tone}>{s?.name ?? '—'}</Badge>;
}

const covTone: Record<CoverageState, Tone> = { active: 'success', expiring: 'warning', lapsed: 'danger', upcoming: 'info' };
export function CoverageBadge({ c }: { c: Coverage }) {
  if (c.supersededById) return <Badge tone="neutral">History</Badge>;
  const st = coverageState(c);
  const d = daysUntil(c.endDate);
  const label = st === 'lapsed' ? `Lapsed ${-d}d ago` : st === 'expiring' ? `${d} days left` : st === 'upcoming' ? 'Starts later' : `Active · ${d}d`;
  return <Badge tone={covTone[st]}>{label}</Badge>;
}

const obTone: Record<ObligationState, Tone> = { upcoming: 'info', due: 'warning', overdue: 'danger', completed: 'success', cancelled: 'neutral' };
export function ObligationBadge({ o }: { o: Obligation }) {
  const st = obligationState(o);
  const d = daysUntil(o.dueDate);
  const label = st === 'overdue' ? `Overdue ${-d}d` : st === 'due' ? (d === 0 ? 'Due today' : `Due in ${d}d`) : st === 'upcoming' ? `In ${d} days` : st === 'completed' ? 'Renewed / paid' : 'Cancelled';
  return <Badge tone={obTone[st]}>{label}</Badge>;
}

export function TaskStatus({ t }: { t: Task }) {
  if (taskOverdue(t)) return <Badge tone="danger" icon={<AlertTriangle size={11} />}>Overdue</Badge>;
  const m: Record<Task['status'], [Tone, string]> = { pending: ['info', 'Pending'], in_progress: ['warning', 'In progress'], done: ['success', 'Done'], cancelled: ['neutral', 'Cancelled'] };
  return <Badge tone={m[t.status][0]}>{m[t.status][1]}</Badge>;
}

export function Priority({ p }: { p: Task['priority'] }) {
  return <Badge tone={p === 'high' ? 'danger' : p === 'medium' ? 'warning' : 'neutral'}>{p[0].toUpperCase() + p.slice(1)}</Badge>;
}

export function AssetCell({ a, sub }: { a?: Asset; sub?: ReactNode }) {
  const db = useDb();
  if (!a) return <span className="muted">—</span>;
  const cat = db.categories.find((c) => c.id === a.categoryId);
  return (
    <Link to={`/assets/${a.id}`} className="row" style={{ gap: 9, color: 'inherit', textDecoration: 'none' }} onClick={(e) => e.stopPropagation()}>
      <span className="icon-tile sm" style={{ background: `color-mix(in srgb, ${a.photoColor ?? 'var(--brand)'} 16%, var(--surface))`, color: a.photoColor ?? 'var(--brand-700)' }}><CatIcon name={cat?.icon} size={15} /></span>
      <span style={{ minWidth: 0 }}>
        <span className="cell-main ellipsis" style={{ display: 'block', maxWidth: 280 }}>{a.name}</span>
        <span className="cell-sub">{a.code}{sub ? <> · {sub}</> : null}</span>
      </span>
    </Link>
  );
}

export function AssetLink({ id }: { id?: string }) {
  const db = useDb();
  const a = db.assets.find((x) => x.id === id);
  if (!a) return <span className="muted">—</span>;
  return <Link to={`/assets/${a.id}`} onClick={(e) => e.stopPropagation()}>{a.code} · {a.name}</Link>;
}

export function DateCell({ d, warnDays }: { d?: string; warnDays?: number }) {
  if (!d) return <span className="muted">—</span>;
  const n = daysUntil(d);
  const cls = warnDays !== undefined ? (n < 0 ? 'text-danger' : n <= warnDays ? 'text-warning' : '') : '';
  return <span className={`nowrap ${cls}`}>{fmtDate(d)}</span>;
}

/** Page-level permission guard (the server enforces the same rule in production — AC-02). */
export function Guard({ module, action = 'view', children }: { module: ModuleId; action?: Action; children: ReactNode }) {
  const can = useCan();
  const db = useDb();
  if (module !== 'settings' && module !== 'audit' && module !== 'dashboard' && db.settings.modules[module] === false) {
    return <div className="card"><Empty icon={<Lock size={20} />} title="This module is switched off">
      <p className="small">An Owner or Admin can turn it on in Settings → Modules.</p>
      {can('settings', 'edit') && <Link className="btn btn-sm" to="/settings/modules">Open module settings</Link>}
    </Empty></div>;
  }
  if (!can(module, action)) {
    return <div className="card"><Empty icon={<Lock size={20} />} title="You don’t have access to this page"><p className="small">Ask your workspace Admin if you need it.</p><Link className="btn btn-sm" to="/">Back to dashboard</Link></Empty></div>;
  }
  return <>{children}</>;
}
