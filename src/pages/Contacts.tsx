import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Contact as ContactIcon, Edit3, MessageCircle, Phone, Plus, Trash2 } from 'lucide-react';
import { useDb } from '../lib/store';
import { useCan } from '../lib/session';
import { removeRow, upsert } from '../lib/actions';
import { nameOf } from '../lib/compute';
import { label, uid } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RowMenu } from '../components/ui/Misc';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { FormDrawer } from '../components/ui/EntityForm';
import { useToast } from '../components/ui/Toast';
import { AssetLink, Guard } from '../components/common';
import { opt } from '../components/editors/options';
import type { Contact } from '../lib/types';

const TYPES = ['service_engineer', 'technician', 'sales', 'insurance_agent', 'account_manager', 'other'];

export function ContactsPage() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const [params] = useSearchParams();
  const [edit, setEdit] = useState<Contact | 'new' | null>(null);
  const [view, setView] = useState<Contact | null>(null);
  const [del, setDel] = useState<Contact | null>(null);
  const cur = edit && edit !== 'new' ? edit : undefined;
  return (
    <Guard module="contacts">
      <PageHeader title="Contacts" subtitle="People to call — service engineers, insurance agents, account managers — mapped to assets with a purpose."
        actions={can('contacts', 'create') && <button className="btn btn-primary" onClick={() => setEdit('new')}><Plus size={15} /> Add contact</button>} />
      <DataTable rows={db.contacts} rowKey={(c) => c.id} onRowClick={setView} exportName="contacts" initialQuery={params.get('q') ?? undefined}
        search={(c) => [c.name, c.phone, c.email, nameOf.vendor(db, c.vendorId)].join(' ')}
        filters={[{ key: 't', label: 'Type', options: TYPES.map((t) => ({ value: t, label: label(t) })), test: (c, v) => c.type === v }, { key: 'v', label: 'Company', options: opt.vendors(db), test: (c, v) => c.vendorId === v }]}
        empty={<Empty icon={<ContactIcon size={20} />} title="No contacts yet" />}
        columns={[
          { key: 'n', header: 'Name', render: (c) => <b className="small">{c.name}</b>, sort: (c) => c.name, exportValue: (c) => c.name },
          { key: 'v', header: 'Company', render: (c) => nameOf.vendor(db, c.vendorId), sort: (c) => nameOf.vendor(db, c.vendorId), exportValue: (c) => nameOf.vendor(db, c.vendorId) },
          { key: 't', header: 'Type', render: (c) => <Badge>{label(c.type)}</Badge>, exportValue: (c) => c.type },
          { key: 'p', header: 'Phone', render: (c) => <span className="mono small">{c.phone}</span>, exportValue: (c) => c.phone },
          { key: 'm', header: 'Mapped assets', className: 'num', render: (c) => db.assetContacts.filter((m) => m.contactId === c.id).length, sort: (c) => db.assetContacts.filter((m) => m.contactId === c.id).length },
          { key: 'a', header: '', className: 'actions', render: (c) => (
            <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              <a className="btn btn-sm btn-icon" href={`tel:${c.phone.replace(/\s/g, '')}`} aria-label={`Call ${c.name}`}><Phone size={14} /></a>
              <a className="btn btn-sm btn-icon" href={`https://wa.me/91${c.phone.replace(/\D/g, '').slice(-10)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${c.name}`}><MessageCircle size={14} /></a>
              <RowMenu items={[{ label: 'Edit', icon: <Edit3 size={14} />, onClick: () => setEdit(c), hidden: !can('contacts', 'edit') }, { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => setDel(c), hidden: !can('contacts', 'delete') }]} />
            </div>
          ) },
        ]} />
      <FormDrawer<Record<string, unknown>> open={!!edit} onClose={() => setEdit(null)} title={cur ? 'Edit contact' : 'Add contact'}
        fields={[
          { key: 'name', label: 'Name', type: 'text', required: true },
          { key: 'type', label: 'Type', type: 'select', required: true, options: TYPES.map((t) => ({ value: t, label: label(t) })) },
          { key: 'vendorId', label: 'Company', type: 'select', options: opt.vendors(db), emptyLabel: 'Independent' },
          { key: 'phone', label: 'Phone', type: 'tel', required: true },
          { key: 'email', label: 'Email', type: 'email' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        initial={cur ? { ...cur } : { type: 'service_engineer' }}
        onSubmit={(v) => { const row = { ...(cur ?? {}), ...v, id: cur?.id ?? uid('c') } as Contact; upsert('contacts', row, 'Contact', row.name); toast({ type: 'success', title: cur ? 'Contact updated' : 'Contact added', message: row.name }); setEdit(null); }} />
      <Modal open={!!view} onClose={() => setView(null)} title={view?.name} subtitle={view ? `${label(view.type)} · ${nameOf.vendor(db, view.vendorId)}` : ''}>
        {view && (
          <div className="stack">
            <div className="row"><a className="btn" href={`tel:${view.phone.replace(/\s/g, '')}`}><Phone size={14} /> {view.phone}</a><a className="btn" href={`https://wa.me/91${view.phone.replace(/\D/g, '').slice(-10)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a></div>
            {view.email && <p className="small">{view.email}</p>}
            {view.notes && <p className="small muted">{view.notes}</p>}
            <b className="small">Mapped to</b>
            {db.assetContacts.filter((m) => m.contactId === view.id).map((m) => <div key={m.id} className="list-row"><div className="meta"><AssetLink id={m.assetId} /><span>{m.purpose}</span></div></div>)}
            {!db.assetContacts.some((m) => m.contactId === view.id) && <p className="small muted">Not mapped to any asset yet. Map from an asset’s 360° page.</p>}
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!del} title="Delete contact?" message={del ? `${del.name} will also be unmapped from ${db.assetContacts.filter((m) => m.contactId === del.id).length} assets.` : ''}
        onConfirm={() => { if (del) { removeRow('contacts', del.id, 'Contact', del.name); db.assetContacts.filter((m) => m.contactId === del.id).forEach((m) => removeRow('assetContacts', m.id, 'Contact mapping', del.name)); toast({ type: 'success', title: 'Contact deleted' }); } }} onClose={() => setDel(null)} />
    </Guard>
  );
}
