import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Package } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Drawer } from '../ui/Modal';
import { EntityForm, type FieldSpec } from '../ui/EntityForm';
import { useToast } from '../ui/Toast';
import { CatIcon } from '../Icons';
import { getDb, useDb } from '../../lib/store';
import { ASSET_CLASS_LABEL, CRITICALITY_LABEL } from '../../lib/compute';
import { ImagePicker } from '../ui/Pickers';
import { useCurrentUser } from '../../lib/session';
import { ActionError, findDuplicate, saveAsset } from '../../lib/actions';
import { today } from '../../lib/utils';
import type { Asset, FieldDef } from '../../lib/types';
import { opt } from './options';

type V = Record<string, unknown>;

function dynToSpec(f: FieldDef): FieldSpec<V> {
  const key = `f__${f.key}`;
  const base = { key, label: f.unit ? `${f.label} (${f.unit})` : f.label, required: f.required, hint: f.helpText };
  switch (f.type) {
    case 'select': return { ...base, type: 'select', options: (f.options ?? []).map((o) => ({ value: o, label: o })) };
    case 'multiselect': return { ...base, type: 'multiselect', options: (f.options ?? []).map((o) => ({ value: o, label: o })) };
    case 'boolean': return { ...base, type: 'checkbox', hint: f.label };
    case 'number': return { ...base, type: 'number' };
    case 'currency': return { ...base, type: 'currency' };
    case 'date': return { ...base, type: 'date' };
    case 'textarea': return { ...base, type: 'textarea' };
    default: return { ...base, type: 'text' };
  }
}

/** Add / edit asset: category tile → subcategory → dynamic form (PRD §6.3–6.5, AC-18). */
export function AssetEditor({ asset, preset, onClose }: { asset?: Asset; preset?: Partial<Asset>; onClose: () => void }) {
  const db = useDb();
  const user = useCurrentUser();
  const toast = useToast();
  const navigate = useNavigate();
  const isNew = !asset;
  const [categoryId, setCategoryId] = useState<string | undefined>(asset?.categoryId ?? preset?.categoryId);
  const [subId, setSubId] = useState<string | undefined>(asset?.subcategoryId ?? preset?.subcategoryId);
  const [allowDup, setAllowDup] = useState(false);
  const sub = db.subcategories.find((s) => s.id === subId);
  const cat = db.categories.find((c) => c.id === categoryId);

  const initial = useMemo<V>(() => {
    const a = asset ?? preset ?? {};
    const userBranch = user?.scopeType === 'branch' ? user.scopeId : user?.branchId;
    const v: V = {
      name: a.name ?? '', itemId: a.itemId, serialNo: a.serialNo ?? '', statusId: a.statusId ?? 'st_inuse', tags: (a.tags ?? []).join(', '),
      branchId: a.branchId ?? userBranch ?? db.branches[0]?.id, locationId: a.locationId, departmentId: a.departmentId, costCentreId: a.costCentreId,
      custodianId: a.custodianId, parentId: a.parentId, purchaseDate: a.purchaseDate ?? today(), putToUseDate: a.putToUseDate, purchaseCost: a.purchaseCost ?? '',
      vendorId: a.vendorId, invoiceNo: a.invoiceNo ?? '', poNo: a.poNo ?? '', grnNo: a.grnNo ?? '', salvagePercent: a.salvagePercent ?? 5, notes: a.notes ?? '',
      code: '', photos: a.photos ?? [], assetClass: a.assetClass, criticality: a.criticality, manufactureDate: a.manufactureDate ?? '',
    };
    Object.entries(a.fields ?? {}).forEach(([k, val]) => (v[`f__${k}`] = val));
    return v;
  }, [asset, preset, subId]); // eslint-disable-line react-hooks/exhaustive-deps

  const clinical = db.settings.company.industry === 'Healthcare';
  const fields: FieldSpec<V>[] = sub ? [
    { key: 'name', label: 'Asset name', type: 'text', required: true, full: true, section: 'Identity', placeholder: `e.g. ${sub.name} — ${db.branches[0]?.name ?? 'Head office'}` },
    ...(isNew ? [{ key: 'code', label: 'Asset ID (optional)', type: 'text', hint: 'Leave blank to generate the next ID. Fill it only to keep an existing label number.', validate: (val: unknown) => (String(val ?? '').trim() && getDb().assets.some((x) => x.code.toLowerCase() === String(val).trim().toLowerCase()) ? 'This asset ID is already used' : undefined) } as FieldSpec<V>] : []),
    {
      key: 'itemId', label: 'Item master (SKU)', type: 'select', options: db.items.filter((i) => i.isActive && i.subcategoryId === sub.id).map((i) => ({ value: i.id, label: `${i.itemCode} · ${i.name}` })),
      hint: 'Optional — fills name, make and model', emptyLabel: 'None',
      effect: (val, v) => {
        const it = db.items.find((i) => i.id === val);
        if (!it) return {};
        return { name: v.name || it.name, f__make: it.make, f__brand: it.make, f__model: it.model } as Partial<V>;
      },
    },
    { key: 'serialNo', label: 'Serial number (on the sticker or box)', type: 'text', hint: 'Used for the duplicate check and scanning' },
    { key: 'statusId', label: 'Status', type: 'select', required: true, options: opt.statuses(db).filter((s) => isNew ? !/lost|dispos|sold/i.test(s.label) : true), disabled: !isNew, hint: isNew ? undefined : 'Use “Change status” on the asset page (keeps history and approvals)' },
    { key: 'tags', label: 'Tags (words to find it later)', type: 'text', placeholder: 'critical, line-1', hint: 'Optional · comma separated · used by search' },
    { key: 'photos', label: 'Photos (optional · up to 5)', type: 'custom', render: (val, set) => <ImagePicker value={(val as string[] | undefined) ?? []} onChange={set} /> },
    ...(clinical ? [
      { key: 'assetClass', label: 'Asset class', type: 'select', section: 'Clinical', options: Object.entries(ASSET_CLASS_LABEL).map(([value, label]) => ({ value, label })), hint: 'Life-support devices are flagged on lists and reports' },
      { key: 'criticality', label: 'Criticality', type: 'select', options: Object.entries(CRITICALITY_LABEL).map(([value, label]) => ({ value, label })) },
      { key: 'manufactureDate', label: 'Date of manufacture', type: 'date', validate: (val: unknown, v: V) => (val && v.purchaseDate && String(val) > String(v.purchaseDate) ? 'Cannot be after the purchase date' : undefined) },
    ] as FieldSpec<V>[] : []),
    { key: 'branchId', label: 'Branch', type: 'select', required: true, section: 'Location & ownership', options: opt.branches(db), effect: () => ({ locationId: undefined, departmentId: undefined }) },
    { key: 'locationId', label: 'Location', type: 'select', options: (v) => opt.locations(db, v.branchId as string) },
    { key: 'departmentId', label: 'Department', type: 'select', options: (v) => opt.departments(db, v.branchId as string), effect: (val) => ({ costCentreId: db.departments.find((d) => d.id === val)?.costCentreId }) },
    { key: 'costCentreId', label: 'Cost centre', type: 'select', options: opt.costCentres(db) },
    { key: 'custodianId', label: 'Custodian', type: 'select', options: opt.users(db), emptyLabel: 'No person — held by the department', hint: isNew ? 'They will be asked to acknowledge custody' : 'Changing it records a custody transfer' },
    { key: 'parentId', label: 'Installed on / part of', type: 'select', options: db.assets.filter((a) => a.id !== asset?.id && !a.archived).map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })), emptyLabel: 'None' },
    { key: 'purchaseDate', label: 'Purchase date', type: 'date', section: 'Purchase & capitalisation', validate: (val) => (val && String(val) > today() ? 'Purchase date cannot be in the future' : undefined) },
    { key: 'putToUseDate', label: 'Put-to-use date', type: 'date', hint: 'Depreciation starts here (defaults to purchase date)', validate: (val, v) => (val && v.purchaseDate && String(val) < String(v.purchaseDate) ? 'Cannot be before the purchase date' : undefined) },
    { key: 'purchaseCost', label: 'Purchase cost (capitalised)', type: 'currency', min: 0, required: true },
    { key: 'salvagePercent', label: 'Residual value %', type: 'number', min: 0, hint: `Books: ${sub.booksMethod === 'slm' ? `straight line over ${sub.usefulLifeYears} yrs` : `WDV ${sub.booksRate}%`}` },
    { key: 'vendorId', label: 'Vendor', type: 'select', options: opt.vendors(db) },
    { key: 'invoiceNo', label: 'Invoice number (on the supplier bill)', type: 'text' },
    { key: 'poNo', label: 'PO number', type: 'text' },
    { key: 'grnNo', label: 'GRN number', type: 'text', hint: 'Goods receipt note from stores' },
    ...sub.fields.map((f, i) => ({ ...dynToSpec(f), section: i === 0 || sub.fields[i - 1].section !== f.section ? `${f.section} — ${sub.name}` : undefined })),
    { key: 'notes', label: 'Notes', type: 'textarea', section: 'Notes' },
  ] : [];

  const submit = async (v: V) => {
    const fieldsOut: Asset['fields'] = {};
    sub!.fields.forEach((f) => {
      const val = v[`f__${f.key}`];
      if (val !== undefined && val !== '') fieldsOut[f.key] = val as string;
    });
    const draft: Asset = {
      ...(asset ?? ({} as Asset)),
      id: asset?.id ?? '', code: asset?.code ?? String(v.code ?? '').trim(), name: String(v.name).trim(), categoryId: cat!.id, subcategoryId: sub!.id, itemId: v.itemId as string | undefined,
      statusId: String(v.statusId), branchId: String(v.branchId), locationId: v.locationId as string | undefined, departmentId: v.departmentId as string | undefined,
      costCentreId: v.costCentreId as string | undefined, custodianId: v.custodianId as string | undefined, parentId: v.parentId as string | undefined,
      serialNo: String(v.serialNo ?? '').trim() || undefined, purchaseDate: v.purchaseDate as string | undefined, putToUseDate: (v.putToUseDate as string) || (v.purchaseDate as string | undefined),
      purchaseCost: Number(v.purchaseCost) || 0, vendorId: v.vendorId as string | undefined, invoiceNo: String(v.invoiceNo ?? '').trim() || undefined, poNo: String(v.poNo ?? '').trim() || undefined, grnNo: String(v.grnNo ?? '').trim() || undefined,
      photos: (v.photos as string[] | undefined)?.length ? (v.photos as string[]) : undefined, assetClass: (v.assetClass as Asset['assetClass']) || undefined, criticality: (v.criticality as Asset['criticality']) || undefined, manufactureDate: (v.manufactureDate as string) || undefined,
      salvagePercent: Number(v.salvagePercent) || 0, fields: fieldsOut, tags: String(v.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean), notes: String(v.notes ?? '').trim() || undefined,
      archived: asset?.archived ?? false, createdBy: asset?.createdBy ?? '', createdAt: asset?.createdAt ?? '',
    };
    const dup = findDuplicate(getDb(), draft);
    if (dup && !allowDup) {
      setAllowDup(true);
      throw new ActionError(`Possible duplicate: ${dup.code} “${dup.name}” has the same serial number. Check it, or press Save again to save anyway.`);
    }
    const saved = saveAsset(draft, isNew);
    toast({ type: 'success', title: isNew ? `Asset ${saved.code} added` : 'Asset updated', message: isNew ? 'Opening its 360° page…' : saved.name });
    onClose();
    if (isNew) navigate(`/assets/${saved.id}`);
  };

  return (
    <Drawer open onClose={onClose} title={isNew ? 'Add asset' : `Edit ${asset!.code}`} icon={<span className="icon-tile sm"><Package size={17} /></span>}>
      {!cat ? (
        <div className="stack">
          <p className="muted small">Pick a category. The form then asks only the fields that matter for it.</p>
          <div className="tile-grid">
            {[...db.categories].sort((a, b) => a.sortOrder - b.sortOrder).map((c) => (
              <button key={c.id} type="button" className="cat-tile" onClick={() => { setCategoryId(c.id); setSubId(undefined); }}>
                <span className="icon-tile"><CatIcon name={c.icon} /></span>
                <b>{c.name}</b>
                <span className="xs muted">{db.subcategories.filter((s) => s.categoryId === c.id).length} types</span>
              </button>
            ))}
          </div>
        </div>
      ) : !sub ? (
        <div className="stack">
          <button type="button" className="link-btn small" onClick={() => setCategoryId(undefined)}><ArrowLeft size={14} /> All categories</button>
          <div className="row"><span className="icon-tile"><CatIcon name={cat.icon} /></span><h3>{cat.name}</h3></div>
          <div className="tile-grid">
            {db.subcategories.filter((s) => s.categoryId === cat.id).map((s) => (
              <button key={s.id} type="button" className="cat-tile" onClick={() => setSubId(s.id)}>
                <b>{s.name}</b>
                <span className="xs muted">{s.fields.length} fields{s.requiresCalibration ? ' · calibration' : ''}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="stack">
          <div className="picked">
            <span className="icon-tile sm"><CatIcon name={cat.icon} size={16} /></span>
            <span className="grow"><b>{cat.name}</b> › {sub.name}</span>
            {isNew && <button type="button" className="btn btn-sm" onClick={() => { setSubId(undefined); setAllowDup(false); }}>Change</button>}
            {!isNew && <span className="badge tone-brand"><Check size={12} /> {asset!.code}</span>}
          </div>
          <EntityForm<V> key={sub.id} fields={fields} initial={initial} onSubmit={submit} onCancel={onClose} submitLabel={isNew ? 'Add asset' : 'Save changes'} />
        </div>
      )}
    </Drawer>
  );
}
