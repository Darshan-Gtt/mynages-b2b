import { useState, type ReactNode } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { useCan } from '../lib/session';
import { removeRow, upsert } from '../lib/actions';
import { uid } from '../lib/utils';
import { DataTable, type Column, type Filter } from './ui/DataTable';
import { Empty, RowMenu } from './ui/Misc';
import { ConfirmDialog, Modal } from './ui/Modal';
import { FormDrawer, type FieldSpec } from './ui/EntityForm';
import { useToast } from './ui/Toast';
import type { Db, ModuleId } from '../lib/types';

type Row = { id: string };

/** Generic master-data screen: list + add/edit drawer + delete with in-use guard. */
export function CrudTab<T extends Row>({
  collection, entity, rows, columns, fields, defaults, title, module, search, filters, inUse, toForm, fromForm, emptyIcon, extraActions, onRowClick, exportName,
}: {
  collection: keyof Db;
  entity: string;
  rows: T[];
  columns: Column<T>[];
  fields: FieldSpec<Record<string, unknown>>[];
  defaults: Record<string, unknown>;
  title: (r: T) => string;
  module: ModuleId;
  search?: (r: T) => string;
  filters?: Filter<T>[];
  inUse?: (r: T) => string | undefined;
  toForm?: (r: T) => Record<string, unknown>;
  fromForm?: (v: Record<string, unknown>, cur?: T) => T;
  emptyIcon: ReactNode;
  extraActions?: (r: T) => { label: string; icon: ReactNode; onClick: () => void; hidden?: boolean }[];
  onRowClick?: (r: T) => void;
  exportName?: string;
}) {
  const can = useCan();
  const toast = useToast();
  const [edit, setEdit] = useState<T | 'new' | null>(null);
  const [del, setDel] = useState<T | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const cur = edit && edit !== 'new' ? edit : undefined;
  return (
    <>
      <DataTable rows={rows} rowKey={(r) => r.id} search={search} filters={filters} exportName={exportName} onRowClick={onRowClick ?? (can(module, 'edit') ? (r) => setEdit(r) : undefined)}
        toolbar={can(module, 'create') && <button className="btn btn-primary btn-sm" onClick={() => setEdit('new')}><Plus size={14} /> Add {entity.toLowerCase()}</button>}
        empty={<Empty icon={emptyIcon} title={`No ${entity.toLowerCase()}s yet`}>{can(module, 'create') && <button className="btn btn-primary btn-sm" onClick={() => setEdit('new')}><Plus size={14} /> Add {entity.toLowerCase()}</button>}</Empty>}
        columns={[...columns, {
          key: '_a', header: '', className: 'actions', render: (r) => (
            <RowMenu items={[
              ...(extraActions?.(r) ?? []),
              { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => setEdit(r), hidden: !can(module, 'edit') },
              { label: 'Delete', icon: <Trash2 size={14} />, danger: true, divider: true, hidden: !can(module, 'delete'), onClick: () => { const u = inUse?.(r); if (u) setBlocked(u); else setDel(r); } },
            ]} />
          ),
        }]}
      />
      <FormDrawer<Record<string, unknown>> open={!!edit} onClose={() => setEdit(null)} title={cur ? `Edit ${entity.toLowerCase()}` : `Add ${entity.toLowerCase()}`}
        fields={fields} initial={cur ? (toForm ? toForm(cur) : { ...cur }) : defaults}
        onSubmit={(v) => {
          const row = fromForm ? fromForm(v, cur) : ({ ...(cur ?? {}), ...v, id: cur?.id ?? uid(String(collection).slice(0, 3)) } as unknown as T);
          upsert(collection, row as never, entity, title(row));
          toast({ type: 'success', title: `${entity} ${cur ? 'updated' : 'added'}`, message: title(row) });
          setEdit(null);
        }} />
      <ConfirmDialog open={!!del} title={`Delete ${entity.toLowerCase()}?`} message={del ? `${title(del)} will be deleted.` : ''}
        onConfirm={() => { if (del) { removeRow(collection, del.id, entity, title(del)); toast({ type: 'success', title: `${entity} deleted` }); } }} onClose={() => setDel(null)} />
      <Modal open={!!blocked} onClose={() => setBlocked(null)} title={`Can’t delete this ${entity.toLowerCase()}`} size="sm" footer={<button className="btn" onClick={() => setBlocked(null)}>OK</button>}>
        <p className="small">{blocked} Deactivate it instead, or move the linked records first.</p>
      </Modal>
    </>
  );
}
