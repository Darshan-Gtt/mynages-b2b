import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { cx, initials } from '../../lib/utils';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'brand';

export function Badge({ tone = 'neutral', children, icon, title }: { tone?: Tone; children: ReactNode; icon?: ReactNode; title?: string }) {
  return <span className={cx('badge', `tone-${tone}`)} title={title}>{icon}{children}</span>;
}

export function Avatar({ name, size }: { name: string; size?: 'sm' | 'lg' }) {
  return <span className={cx('avatar', size)} aria-hidden="true">{initials(name)}</span>;
}

export function PageHeader({ title, subtitle, actions, icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="page-head">
      <div className="row" style={{ gap: 12, minWidth: 0 }}>
        {icon && <span className="icon-tile">{icon}</span>}
        <div style={{ minWidth: 0 }}>
          <h1>{title}</h1>
          {subtitle && <p className="muted small">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="row-wrap page-actions">{actions}</div>}
    </div>
  );
}

export interface TabDef { to: string; label: string; count?: number; hidden?: boolean }

/** Route-backed tabs — each tab has its own URL so refresh and deep links work. */
export function RouteTabs({ tabs }: { tabs: TabDef[] }) {
  return (
    <nav className="tabs page-tabs" aria-label="Sections">
      {tabs.filter((t) => !t.hidden).map((t) => (
        <NavLink key={t.to} to={t.to} end className={({ isActive }) => cx('tab', isActive && 'active')}>
          {t.label}
          {t.count !== undefined && <span className="count">{t.count}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" className="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

export function Empty({ icon, title, children, small }: { icon: ReactNode; title: string; children?: ReactNode; small?: boolean }) {
  return (
    <div className={cx('empty', small && 'sm')}>
      <span className={cx('icon-tile', small && 'sm')}>{icon}</span>
      <h4>{title}</h4>
      {children}
    </div>
  );
}

export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="kv">
      {rows.map(([k, v], i) => (
        <div key={i} style={{ display: 'contents' }}>
          <dt>{k}</dt>
          <dd>{v === undefined || v === null || v === '' ? '—' : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface MenuItem { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean; hidden?: boolean; divider?: boolean }

/** Row actions menu. Rendered in a fixed layer so scrolling table containers never clip it. */
export function RowMenu({ items, label = 'More actions' }: { items: MenuItem[]; label?: string }) {
  const [pos, setPos] = useState<{ top: number; right: number; up: boolean } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = !!pos;
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node) && setPos(null);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setPos(null);
    const close = () => setPos(null);
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);
  const visible = items.filter((i) => !i.hidden);
  if (!visible.length) return null;
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (open) { setPos(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const up = r.bottom + 40 * visible.length + 20 > window.innerHeight;
    setPos({ top: up ? r.top - 4 : r.bottom + 4, right: Math.max(8, window.innerWidth - r.right), up });
  };
  return (
    <div className="rowmenu" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button className="btn btn-ghost btn-sm btn-icon" aria-label={label} aria-expanded={open} onClick={toggle}><MoreHorizontal size={16} /></button>
      {pos && createPortal(
        <div className="menu" role="menu" ref={menuRef} onClick={(e) => e.stopPropagation()} style={{ position: 'fixed', top: pos.top, right: pos.right, transform: pos.up ? 'translateY(-100%)' : undefined, zIndex: 950 }}>
          {visible.map((it, i) => (
            <div key={i}>
              {it.divider && <hr />}
              <button role="menuitem" className={cx(it.danger && 'danger')} onClick={() => { setPos(null); it.onClick(); }}>{it.icon}{it.label}</button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

export function Stat({ label, value, sub, icon, tone, onClick }: { label: string; value: ReactNode; sub?: ReactNode; icon: ReactNode; tone?: 'warn' | 'danger' | 'info' | 'neutral'; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={cx('stat card', onClick && 'clickable')} onClick={onClick}>
      <span className={cx('icon-tile', tone)}>{icon}</span>
      <span className="stat-body">
        <span className="stat-label">{label}</span>
        <b className="stat-value">{value}</b>
        {sub && <span className="stat-sub">{sub}</span>}
      </span>
    </Tag>
  );
}

export function SectionCard({ title, icon, actions, children, id, count, className }: { title: ReactNode; icon?: ReactNode; actions?: ReactNode; children: ReactNode; id?: string; count?: number; className?: string }) {
  return (
    <section className={cx('card', className)} id={id}>
      <div className="card-head">
        {icon && <span className="icon-tile sm">{icon}</span>}
        <h3>{title}{count !== undefined && <span className="muted" style={{ fontWeight: 500 }}> · {count}</span>}</h3>
        {actions}
      </div>
      <div className="card-body">{children}</div>
    </section>
  );
}
