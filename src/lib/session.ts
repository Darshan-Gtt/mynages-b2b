import { useSyncExternalStore } from 'react';
import { getDb, useDb } from './store';
import type { Action, Asset, Db, ModuleId, User } from './types';

const KEY = 'mynages.b2b.session';
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
let current = read();

export function signIn(userId: string) {
  current = userId;
  try { localStorage.setItem(KEY, userId); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

export function signOut() {
  current = null;
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

const sub = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The signed-in user, or null. A deleted / deactivated user is treated as signed out. */
export function useCurrentUser(): User | null {
  const id = useSyncExternalStore(sub, () => current);
  const db = useDb();
  const u = db.users.find((x) => x.id === id);
  return u && u.status === 'active' ? u : null;
}

export function currentUserId(): string {
  return current ?? 'system';
}

export function can(db: Db, user: User | null, module: ModuleId, action: Action = 'view'): boolean {
  if (!user) return false;
  if (module !== 'dashboard' && module !== 'settings' && module !== 'audit' && db.settings.modules[module] === false) return false;
  const role = db.roles.find((r) => r.id === user.role);
  return !!role?.perms[module]?.includes(action);
}

export function useCan() {
  const db = useDb();
  const user = useCurrentUser();
  return (module: ModuleId, action: Action = 'view') => can(db, user, module, action);
}

/** Branch / department scope (member_scopes). Employees only see assets in their custody. */
export function assetInScope(user: User | null, a: Asset): boolean {
  if (!user) return false;
  if (user.role === 'employee') return a.custodianId === user.id;
  if (user.scopeType === 'branch') return a.branchId === user.scopeId;
  if (user.scopeType === 'department') return a.departmentId === user.scopeId;
  return true;
}

export function scopedAssets(db: Db, user: User | null, includeArchived = false): Asset[] {
  return db.assets.filter((a) => (includeArchived || !a.archived) && assetInScope(user, a));
}

export function scopedAssetIds(db: Db, user: User | null): Set<string> {
  return new Set(scopedAssets(db, user, true).map((a) => a.id));
}

export function userById(id?: string): User | undefined {
  return getDb().users.find((u) => u.id === id);
}

export function scopeLabel(db: Db, u: User): string {
  if (u.role === 'employee') return 'Own custody';
  if (u.scopeType === 'all') return 'All branches';
  if (u.scopeType === 'branch') return db.branches.find((b) => b.id === u.scopeId)?.name ?? 'Branch';
  return db.departments.find((d) => d.id === u.scopeId)?.name ?? 'Department';
}
