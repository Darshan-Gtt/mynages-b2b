import type { Db, User } from '../../lib/types';
import { scopedAssets } from '../../lib/session';
import type { Opt } from '../ui/EntityForm';

export const opt = {
  branches: (db: Db): Opt[] => db.branches.filter((b) => b.isActive).map((b) => ({ value: b.id, label: b.name })),
  locations: (db: Db, branchId?: string): Opt[] => db.locations.filter((l) => l.isActive && (!branchId || l.branchId === branchId)).map((l) => ({ value: l.id, label: l.name })),
  departments: (db: Db, branchId?: string): Opt[] => db.departments.filter((d) => d.isActive && (!branchId || d.branchId === branchId)).map((d) => ({ value: d.id, label: d.name })),
  costCentres: (db: Db): Opt[] => db.costCentres.filter((c) => c.isActive).map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` })),
  users: (db: Db, filter?: (u: User) => boolean): Opt[] =>
    db.users.filter((u) => u.status === 'active' && (!filter || filter(u))).map((u) => ({ value: u.id, label: `${u.name} — ${u.designation}` })),
  vendors: (db: Db, types?: string[]): Opt[] => db.vendors.filter((v) => v.isActive && (!types || types.includes(v.type))).map((v) => ({ value: v.id, label: v.name })),
  categories: (db: Db): Opt[] => [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder).map((c) => ({ value: c.id, label: c.name })),
  subcategories: (db: Db, categoryId?: string): Opt[] => db.subcategories.filter((s) => !categoryId || s.categoryId === categoryId).map((s) => ({ value: s.id, label: s.name })),
  statuses: (db: Db): Opt[] => db.statuses.map((s) => ({ value: s.id, label: s.name })),
  assets: (db: Db, user: User | null): Opt[] => scopedAssets(db, user).map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
  contacts: (db: Db): Opt[] => db.contacts.map((c) => ({ value: c.id, label: `${c.name}${c.vendorId ? ` (${db.vendors.find((v) => v.id === c.vendorId)?.name})` : ''}` })),
  presets: (db: Db): Opt[] => db.reminderPresets.map((p) => ({ value: p.id, label: p.label.replace(' at 9:00 AM', '') })),
};

export const RECURRENCE: Opt[] = [
  { value: 'none', label: 'Does not repeat' }, { value: 'monthly', label: 'Monthly' }, { value: 'quarterly', label: 'Quarterly' },
  { value: 'half_yearly', label: 'Half-yearly' }, { value: 'yearly', label: 'Yearly' }, { value: 'custom', label: 'Custom — pick dates & times' },
];
