import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Building2, Briefcase, Lock, Mail, MapPin, Network, RotateCcw, Save, ShieldCheck, UserMinus, UserPlus, Users, Wallet } from 'lucide-react';
import { setDb, useDb } from '../lib/store';
import { scopeLabel, useCan, useCurrentUser } from '../lib/session';
import { upsert, withLog } from '../lib/actions';
import { nameOf } from '../lib/compute';
import { fmtDate, label, timeAgo, uid } from '../lib/utils';
import { CrudTab } from '../components/CrudTab';
import { DataTable } from '../components/ui/DataTable';
import { Avatar, Badge, PageHeader, RouteTabs, RowMenu } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { FormDrawer } from '../components/ui/EntityForm';
import { useToast } from '../components/ui/Toast';
import { Guard } from '../components/common';
import { opt } from '../components/editors/options';
import { MODULES } from '../data/masters';
import type { Action, Branch, ClientOrg, CostCentre, Department, Location, Role, RoleId, User } from '../lib/types';

export function OrganisationPage() {
  const { tab = 'branches' } = useParams();
  const db = useDb();
  return (
    <Guard module="organisation">
      <PageHeader title="Organisation & Users" subtitle="Branches, locations, departments and cost centres; users with roles and scopes." />
      <RouteTabs tabs={[
        { to: '/organisation/branches', label: 'Branches / sites', count: db.branches.length },
        { to: '/organisation/locations', label: 'Locations', count: db.locations.length },
        { to: '/organisation/departments', label: 'Departments', count: db.departments.length },
        { to: '/organisation/cost-centres', label: 'Cost centres', count: db.costCentres.length },
        { to: '/organisation/users', label: 'Users', count: db.users.length },
        { to: '/organisation/roles', label: 'Roles & permissions' },
        { to: '/organisation/clients', label: 'Client organisations', count: db.clientOrgs.length },
      ]} />
      {tab === 'branches' && <Branches />}
      {tab === 'locations' && <Locations />}
      {tab === 'departments' && <Departments />}
      {tab === 'cost-centres' && <CostCentres />}
      {tab === 'users' && <UsersTab />}
      {tab === 'roles' && <RolesTab />}
      {tab === 'clients' && <Clients />}
    </Guard>
  );
}

const activeBadge = (on: boolean) => <Badge tone={on ? 'success' : 'neutral'}>{on ? 'Active' : 'Inactive'}</Badge>;

function Branches() {
  const db = useDb();
  return (
    <CrudTab<Branch> collection="branches" entity="Branch" module="organisation" rows={db.branches} emptyIcon={<Building2 size={20} />} exportName="branches"
      title={(b) => b.name} search={(b) => `${b.name} ${b.code} ${b.city}`}
      inUse={(b) => (db.assets.some((a) => a.branchId === b.id) ? `${db.assets.filter((a) => a.branchId === b.id).length} assets belong to ${b.name}.` : undefined)}
      columns={[
        { key: 'n', header: 'Branch', render: (b) => <span><b className="small">{b.name}</b><span className="cell-sub" style={{ display: 'block' }}>{b.code} · {label(b.type)}</span></span>, sort: (b) => b.name, exportValue: (b) => b.name },
        { key: 'c', header: 'Address', render: (b) => <span className="small">{b.address}<span className="cell-sub" style={{ display: 'block' }}>{b.city}, {b.state} {b.pin}</span></span>, exportValue: (b) => `${b.address}, ${b.city}` },
        { key: 'm', header: 'Manager', render: (b) => nameOf.user(db, b.managerId), exportValue: (b) => nameOf.user(db, b.managerId) },
        { key: 'g', header: 'GSTIN', render: (b) => <span className="mono small">{b.gstin ?? '—'}</span> },
        { key: 'a', header: 'Assets', className: 'num', render: (b) => db.assets.filter((a) => a.branchId === b.id && !a.archived).length },
        { key: 's', header: 'Status', render: (b) => activeBadge(b.isActive) },
      ]}
      fields={[
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'code', label: 'Code', type: 'text', required: true, validate: (v, f) => (db.branches.some((b) => b.code.toLowerCase() === String(v).toLowerCase() && b.id !== f.id) ? 'Code must be unique' : undefined) },
        { key: 'type', label: 'Type', type: 'select', required: true, options: ['head_office', 'hospital', 'office', 'plant', 'warehouse', 'store', 'lab'].map((t) => ({ value: t, label: label(t) })) },
        { key: 'managerId', label: 'Branch manager', type: 'select', options: opt.users(db), hint: 'Approves transfers when the workflow says “branch manager”' },
        { key: 'address', label: 'Address', type: 'text', full: true },
        { key: 'city', label: 'City', type: 'text', required: true },
        { key: 'state', label: 'State', type: 'text', required: true },
        { key: 'pin', label: 'PIN', type: 'text', validate: (v) => (v && !/^\d{6}$/.test(String(v)) ? 'PIN must be 6 digits' : undefined) },
        { key: 'gstin', label: 'GSTIN', type: 'text', validate: (v) => (v && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(v)) ? 'Invalid GSTIN' : undefined) },
        { key: 'phone', label: 'Phone', type: 'tel' },
        { key: 'isActive', label: 'Active', type: 'checkbox', hint: 'Active branch' },
      ]}
      defaults={{ type: 'office', isActive: true, state: 'Maharashtra' }}
      fromForm={(v, cur) => {
        if (!cur && db.branches.length >= db.settings.plan.limits.branches) throw new Error(`Your plan allows ${db.settings.plan.limits.branches} branches. Contact us to raise the limit.`);
        return { ...(cur ?? {}), ...v, id: cur?.id ?? uid('b') } as Branch;
      }}
    />
  );
}

function Locations() {
  const db = useDb();
  return (
    <CrudTab<Location> collection="locations" entity="Location" module="organisation" rows={db.locations} emptyIcon={<MapPin size={20} />} title={(l) => l.name} search={(l) => `${l.name} ${nameOf.branch(db, l.branchId)}`} exportName="locations"
      filters={[{ key: 'b', label: 'Branch', options: opt.branches(db), test: (l, v) => l.branchId === v }]}
      inUse={(l) => (db.assets.some((a) => a.locationId === l.id) ? `${db.assets.filter((a) => a.locationId === l.id).length} assets are at this location.` : undefined)}
      columns={[
        { key: 'n', header: 'Location', render: (l) => <b className="small">{l.name}</b>, sort: (l) => l.name, exportValue: (l) => l.name },
        { key: 'b', header: 'Branch', render: (l) => nameOf.branch(db, l.branchId), sort: (l) => nameOf.branch(db, l.branchId), exportValue: (l) => nameOf.branch(db, l.branchId) },
        { key: 'k', header: 'Kind', render: (l) => <Badge>{l.kind}</Badge> },
        { key: 'a', header: 'Assets', className: 'num', render: (l) => db.assets.filter((a) => a.locationId === l.id && !a.archived).length },
        { key: 's', header: 'Status', render: (l) => activeBadge(l.isActive) },
      ]}
      fields={[
        { key: 'branchId', label: 'Branch', type: 'select', required: true, options: opt.branches(db) },
        { key: 'name', label: 'Name', type: 'text', required: true, placeholder: 'Building · floor · room' },
        { key: 'kind', label: 'Kind', type: 'select', required: true, options: ['building', 'floor', 'room', 'area', 'store'].map((k) => ({ value: k, label: label(k) })) },
        { key: 'isActive', label: 'Active', type: 'checkbox', hint: 'Active location' },
      ]}
      defaults={{ kind: 'room', isActive: true, branchId: db.branches[0]?.id }} />
  );
}

function Departments() {
  const db = useDb();
  return (
    <CrudTab<Department> collection="departments" entity="Department" module="organisation" rows={db.departments} emptyIcon={<Network size={20} />} title={(d) => d.name} search={(d) => `${d.name} ${d.code}`} exportName="departments"
      filters={[{ key: 'b', label: 'Branch', options: opt.branches(db), test: (d, v) => d.branchId === v }]}
      inUse={(d) => (db.assets.some((a) => a.departmentId === d.id) || db.users.some((u) => u.departmentId === d.id) ? 'Assets or users are linked to this department.' : undefined)}
      columns={[
        { key: 'n', header: 'Department', render: (d) => <span><b className="small">{d.name}</b><span className="cell-sub" style={{ display: 'block' }}>{d.code}</span></span>, sort: (d) => d.name, exportValue: (d) => d.name },
        { key: 'b', header: 'Branch', render: (d) => nameOf.branch(db, d.branchId), exportValue: (d) => nameOf.branch(db, d.branchId) },
        { key: 'h', header: 'Head', render: (d) => nameOf.user(db, d.headId), exportValue: (d) => nameOf.user(db, d.headId) },
        { key: 'c', header: 'Default cost centre', render: (d) => nameOf.costCentre(db, d.costCentreId) },
        { key: 'u', header: 'Users', className: 'num', render: (d) => db.users.filter((u) => u.departmentId === d.id).length },
        { key: 'a', header: 'Assets', className: 'num', render: (d) => db.assets.filter((a) => a.departmentId === d.id).length },
      ]}
      fields={[
        { key: 'branchId', label: 'Branch', type: 'select', required: true, options: opt.branches(db) },
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'code', label: 'Code', type: 'text', required: true },
        { key: 'headId', label: 'Department head', type: 'select', options: opt.users(db), hint: 'Approves requests when the workflow says “department head”' },
        { key: 'costCentreId', label: 'Default cost centre', type: 'select', options: opt.costCentres(db) },
        { key: 'isActive', label: 'Active', type: 'checkbox', hint: 'Active' },
      ]}
      defaults={{ isActive: true, branchId: db.branches[0]?.id }} />
  );
}

function CostCentres() {
  const db = useDb();
  return (
    <CrudTab<CostCentre> collection="costCentres" entity="Cost centre" module="organisation" rows={db.costCentres} emptyIcon={<Wallet size={20} />} title={(c) => `${c.code} ${c.name}`} search={(c) => `${c.code} ${c.name}`}
      inUse={(c) => (db.assets.some((a) => a.costCentreId === c.id) ? `${db.assets.filter((a) => a.costCentreId === c.id).length} assets are charged to this cost centre.` : undefined)}
      columns={[
        { key: 'c', header: 'Code', render: (c) => <span className="mono">{c.code}</span>, sort: (c) => c.code },
        { key: 'n', header: 'Name', render: (c) => <b className="small">{c.name}</b> },
        { key: 'a', header: 'Assets', className: 'num', render: (c) => db.assets.filter((a) => a.costCentreId === c.id).length },
        { key: 's', header: 'Status', render: (c) => activeBadge(c.isActive) },
      ]}
      fields={[{ key: 'code', label: 'Code', type: 'text', required: true }, { key: 'name', label: 'Name', type: 'text', required: true }, { key: 'isActive', label: 'Active', type: 'checkbox', hint: 'Active' }]}
      defaults={{ isActive: true }} />
  );
}

function Clients() {
  const db = useDb();
  return (
    <CrudTab<ClientOrg> collection="clientOrgs" entity="Client organisation" module="organisation" rows={db.clientOrgs} emptyIcon={<Briefcase size={20} />} title={(c) => c.name} search={(c) => `${c.name} ${c.contactName}`}
      columns={[
        { key: 'n', header: 'Client', render: (c) => <span><b className="small">{c.name}</b>{c.notes && <span className="cell-sub" style={{ display: 'block' }}>{c.notes}</span>}</span>, sort: (c) => c.name },
        { key: 'p', header: 'Contact', render: (c) => <span className="small">{c.contactName}<span className="cell-sub" style={{ display: 'block' }}>{c.email} · {c.phone}</span></span> },
        { key: 'c', header: 'City', render: (c) => c.city },
      ]}
      fields={[
        { key: 'name', label: 'Name', type: 'text', required: true, full: true }, { key: 'contactName', label: 'Contact person', type: 'text', required: true },
        { key: 'email', label: 'Email', type: 'email', required: true }, { key: 'phone', label: 'Phone', type: 'tel', required: true }, { key: 'city', label: 'City', type: 'text' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ]}
      defaults={{}} />
  );
}

function UsersTab() {
  const db = useDb();
  const me = useCurrentUser()!;
  const can = useCan();
  const toast = useToast();
  const [params] = useSearchParams();
  const [edit, setEdit] = useState<User | 'new' | null>(null);
  const [deact, setDeact] = useState<User | null>(null);
  const cur = edit && edit !== 'new' ? edit : undefined;
  const limit = db.settings.plan.limits.users;
  const active = db.users.filter((u) => u.status !== 'inactive').length;
  return (
    <>
      <div className="alert alert-info small" style={{ marginBottom: 12 }}><Users size={15} /><span>{active} of {limit} users on your plan ({db.settings.plan.name}).</span></div>
      <DataTable rows={db.users} rowKey={(u) => u.id} exportName="users" initialQuery={params.get('q') ?? undefined} onRowClick={can('organisation', 'edit') ? (u) => setEdit(u) : undefined}
        search={(u) => [u.name, u.email, u.mobile, u.employeeCode, u.designation].join(' ')}
        filters={[
          { key: 'r', label: 'Role', options: db.roles.map((r) => ({ value: r.id, label: r.name })), test: (u, v) => u.role === v },
          { key: 's', label: 'Status', options: [{ value: 'active', label: 'Active' }, { value: 'invited', label: 'Invited' }, { value: 'inactive', label: 'Inactive' }], test: (u, v) => u.status === v },
          { key: 'b', label: 'Branch', options: opt.branches(db), test: (u, v) => u.branchId === v },
        ]}
        toolbar={can('organisation', 'create') && <button className="btn btn-primary btn-sm" onClick={() => setEdit('new')}><UserPlus size={14} /> Invite user</button>}
        columns={[
          { key: 'n', header: 'User', render: (u) => <span className="row"><Avatar name={u.name} size="sm" /><span><b className="small">{u.name}</b><span className="cell-sub" style={{ display: 'block' }}>{u.email}</span></span></span>, sort: (u) => u.name, exportValue: (u) => u.name },
          { key: 'd', header: 'Designation', render: (u) => <span className="small">{u.designation}<span className="cell-sub" style={{ display: 'block' }}>{u.employeeCode} · {nameOf.department(db, u.departmentId)}</span></span>, exportValue: (u) => u.designation },
          { key: 'r', header: 'Role', render: (u) => <Badge tone="brand">{db.roles.find((r) => r.id === u.role)?.name}</Badge>, sort: (u) => u.role, exportValue: (u) => u.role },
          { key: 'sc', header: 'Scope', render: (u) => <span className="small">{scopeLabel(db, u)}</span>, exportValue: (u) => scopeLabel(db, u) },
          { key: 's', header: 'Status', render: (u) => <Badge tone={u.status === 'active' ? 'success' : u.status === 'invited' ? 'warning' : 'neutral'}>{u.status}</Badge>, exportValue: (u) => u.status },
          { key: 'l', header: 'Last active', render: (u) => <span className="small muted">{u.lastActiveAt ? timeAgo(u.lastActiveAt) : '—'}</span> },
          { key: 'a', header: '', className: 'actions', render: (u) => (
            <RowMenu items={[
              { label: 'Resend invite', icon: <Mail size={14} />, onClick: () => toast({ type: 'success', title: 'Invite re-sent', message: u.email }), hidden: u.status !== 'invited' || !can('organisation', 'edit') },
              { label: 'Deactivate', icon: <UserMinus size={14} />, danger: true, onClick: () => setDeact(u), hidden: u.status === 'inactive' || u.id === me.id || u.role === 'owner' || !can('organisation', 'edit') },
              { label: 'Reactivate', icon: <RotateCcw size={14} />, onClick: () => { upsert('users', { ...u, status: 'active' }, 'User', u.name); toast({ type: 'success', title: 'User reactivated' }); }, hidden: u.status !== 'inactive' || !can('organisation', 'edit') },
            ]} />
          ) },
        ]} />
      <FormDrawer<Record<string, unknown>> open={!!edit} onClose={() => setEdit(null)} title={cur ? `Edit ${cur.name}` : 'Invite user'}
        fields={[
          { key: 'name', label: 'Full name', type: 'text', required: true },
          { key: 'email', label: 'Work email', type: 'email', required: true, validate: (v, f) => (db.users.some((u) => u.email.toLowerCase() === String(v).toLowerCase() && u.id !== f.id) ? 'A user with this email already exists' : undefined) },
          { key: 'mobile', label: 'Mobile', type: 'tel', required: true, validate: (v) => (!/^[6-9]\d{9}$/.test(String(v)) ? 'Enter a 10-digit mobile' : undefined) },
          { key: 'designation', label: 'Designation', type: 'text', required: true },
          { key: 'employeeCode', label: 'Employee code', type: 'text' },
          { key: 'branchId', label: 'Branch', type: 'select', required: true, options: opt.branches(db), effect: () => ({ departmentId: undefined }) },
          { key: 'departmentId', label: 'Department', type: 'select', options: (v) => opt.departments(db, v.branchId as string) },
          { key: 'role', label: 'Role', type: 'select', required: true, section: 'Access', options: db.roles.filter((r) => r.id !== 'owner' || cur?.role === 'owner').map((r) => ({ value: r.id, label: `${r.name} — ${r.description}` })), disabled: cur?.role === 'owner', full: true },
          { key: 'scopeType', label: 'Scope', type: 'select', required: true, options: [{ value: 'all', label: 'All branches' }, { value: 'branch', label: 'One branch' }, { value: 'department', label: 'One department' }], showIf: (v) => v.role !== 'employee' && v.role !== 'owner', effect: () => ({ scopeId: undefined }) },
          { key: 'scopeId', label: 'Scope to', type: 'select', required: (v) => v.scopeType !== 'all', showIf: (v) => v.scopeType !== 'all' && v.role !== 'employee' && v.role !== 'owner', options: (v) => (v.scopeType === 'branch' ? opt.branches(db) : opt.departments(db)) },
        ]}
        initial={cur ? { ...cur } : { role: 'editor', scopeType: 'all', branchId: db.branches[0]?.id }}
        submitLabel={cur ? 'Save' : 'Send invite'}
        onSubmit={(v) => {
          if (!cur && active >= limit) throw new Error(`Your plan allows ${limit} users. Deactivate someone or contact us to raise the limit.`);
          const row: User = { ...(cur ?? { status: 'invited', createdAt: new Date().toISOString() } as User), ...(v as unknown as User), id: cur?.id ?? uid('u'), scopeType: v.role === 'employee' ? 'all' : (v.scopeType as User['scopeType']) ?? 'all', scopeId: v.scopeType === 'all' ? undefined : (v.scopeId as string) };
          upsert('users', row, 'User', row.email);
          toast({ type: 'success', title: cur ? 'User updated' : 'Invitation sent', message: cur ? row.name : `${row.email} will receive a sign-in link` });
          setEdit(null);
        }} />
      <ConfirmDialog open={!!deact} title={`Deactivate ${deact?.name}?`} confirmLabel="Deactivate"
        message={deact ? `They can no longer sign in. ${db.assets.filter((a) => a.custodianId === deact.id).length} assets remain in their custody — reassign them from Asset Custody.` : ''}
        onConfirm={() => { if (deact) { upsert('users', { ...deact, status: 'inactive' }, 'User', `${deact.email} deactivated`); toast({ type: 'success', title: 'User deactivated' }); } }} onClose={() => setDeact(null)} />
    </>
  );
}

const ACTIONS: Action[] = ['view', 'create', 'edit', 'delete', 'approve'];

function RolesTab() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const [roleId, setRoleId] = useState<RoleId>('editor');
  const role = db.roles.find((r) => r.id === roleId)!;
  const [draft, setDraft] = useState<Role>(role);
  const [dirty, setDirty] = useState(false);
  const locked = role.id === 'owner' || !can('organisation', 'edit');
  const pick = (id: RoleId) => { setRoleId(id); setDraft(db.roles.find((r) => r.id === id)!); setDirty(false); };
  const toggle = (m: string, a: Action) => {
    const cur = draft.perms[m as keyof Role['perms']] ?? [];
    let next = cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a];
    if (a !== 'view' && next.includes(a) && !next.includes('view')) next = ['view', ...next];
    if (a === 'view' && !next.includes('view')) next = [];
    setDraft({ ...draft, perms: { ...draft.perms, [m]: next } });
    setDirty(true);
  };
  return (
    <div className="stack">
      <div className="row-wrap">
        {db.roles.map((r) => <button key={r.id} className="chip-toggle" aria-pressed={r.id === roleId} onClick={() => pick(r.id)}>{r.id === 'owner' && <Lock size={11} />}{r.name} <span className="muted">({db.users.filter((u) => u.role === r.id).length})</span></button>)}
      </div>
      <div className="card">
        <div className="card-head"><span className="icon-tile sm"><ShieldCheck size={15} /></span><h3>{role.name}<span className="muted small" style={{ fontWeight: 400 }}> — {role.description}</span></h3>
          {!locked && <button className="btn btn-primary btn-sm" disabled={!dirty} onClick={() => { setDb((d) => withLog({ ...d, roles: d.roles.map((r) => (r.id === draft.id ? draft : r)) }, 'updated', 'Role permissions', draft.name)); setDirty(false); toast({ type: 'success', title: `${draft.name} permissions saved`, message: 'Applies immediately to every user with this role' }); }}><Save size={14} /> Save</button>}
        </div>
        <div className="dt-scroll">
          <table className="table compact matrix">
            <thead><tr><th>Module</th>{ACTIONS.map((a) => <th key={a}>{a}</th>)}</tr></thead>
            <tbody>
              {MODULES.map((m) => (
                <tr key={m.id}><td className="small">{m.label}{db.settings.modules[m.id] === false && <Badge tone="neutral">off</Badge>}</td>
                  {ACTIONS.map((a) => <td key={a}><input type="checkbox" aria-label={`${m.label} ${a}`} disabled={locked} checked={!!draft.perms[m.id]?.includes(a)} onChange={() => toggle(m.id, a)} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card-foot xs muted">{role.id === 'owner' ? 'The Owner role always has full access and cannot be changed.' : 'Scope (branch / department) is set per user on the Users tab. Employees always see only assets in their custody.'}</div>
      </div>
    </div>
  );
}
