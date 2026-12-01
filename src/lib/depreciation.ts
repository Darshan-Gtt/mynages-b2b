import type { Asset, Db, DepConvention, Subcategory } from './types';
import { addDays, fyOf, fyStart } from './utils';

/** Months between two yyyy-mm-dd dates, counting part months as used (monthly pro-rata). */
function monthsBetween(from: string, to: string): number {
  const a = new Date(from + 'T00:00:00');
  const b = new Date(to + 'T00:00:00');
  if (b < a) return 0;
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + (b.getDate() >= a.getDate() ? 1 : 0);
}

/** Days in use from put-to-use date to asOf, both days included. */
function daysBetween(from: string, to: string): number {
  const ms = new Date(to + 'T00:00:00').getTime() - new Date(from + 'T00:00:00').getTime();
  return ms < 0 ? 0 : Math.round(ms / 86_400_000) + 1;
}

/**
 * Years of use for Books depreciation.
 * - monthly: a started month counts as a full month (simple, used by many SMEs)
 * - daily: pro-rata by days in use (Companies Act Schedule II)
 */
export function yearsInUse(convention: DepConvention | undefined, from: string, to: string): number {
  return convention === 'daily' ? daysBetween(from, to) / 365 : monthsBetween(from, to) / 12;
}

export function grossCost(db: Db, a: Asset, asOf: string): number {
  const adds = db.additions.filter((x) => x.assetId === a.id && x.status === 'capitalised' && x.putToUseDate <= asOf);
  return a.purchaseCost + adds.reduce((s, x) => s + x.amount, 0);
}

/**
 * Net book value as per Books (Companies Act) on a date.
 * SLM: (cost − residual) spread evenly over useful life. WDV: cost × (1 − rate)^(months/12), floored at residual.
 */
export function booksNbv(db: Db, a: Asset, asOf: string): number {
  const sub = db.subcategories.find((s) => s.id === a.subcategoryId);
  const start = a.putToUseDate || a.purchaseDate;
  if (!sub || !start || start > asOf) return a.purchaseCost;
  let nbv = 0;
  const parts: { cost: number; from: string }[] = [{ cost: a.purchaseCost, from: start }];
  db.additions
    .filter((x) => x.assetId === a.id && x.status === 'capitalised' && x.putToUseDate <= asOf)
    .forEach((x) => parts.push({ cost: x.amount, from: x.putToUseDate }));
  for (const p of parts) nbv += nbvOfPart(sub, p.cost, p.from, asOf, a.salvagePercent, db.settings.depConvention);
  return Math.round(nbv);
}

function nbvOfPart(sub: Subcategory, cost: number, from: string, asOf: string, salvagePct: number, convention?: DepConvention): number {
  const residual = cost * (salvagePct / 100);
  const years = yearsInUse(convention, from, asOf);
  if (sub.booksMethod === 'slm') {
    const life = Math.max(1, sub.usefulLifeYears);
    const charge = ((cost - residual) / life) * Math.min(years, life);
    return Math.max(residual, cost - charge);
  }
  const v = cost * Math.pow(1 - sub.booksRate / 100, years);
  return Math.max(residual, v);
}

export function booksChargeBetween(db: Db, a: Asset, from: string, to: string): number {
  // charge for a period = NBV at day before period start − NBV at period end
  const b = addDays(from, -1);
  const open = booksNbv(db, a, b) + addedWithin(db, a, from, to);
  return Math.max(0, Math.round(open - booksNbv(db, a, to)));
}

function addedWithin(db: Db, a: Asset, from: string, to: string): number {
  let s = 0;
  const start = a.putToUseDate || a.purchaseDate || '';
  if (start >= from && start <= to) s += a.purchaseCost;
  db.additions
    .filter((x) => x.assetId === a.id && x.status === 'capitalised' && x.putToUseDate >= from && x.putToUseDate <= to)
    .forEach((x) => (s += x.amount));
  return s;
}

export interface ItRow {
  fy: string;
  opening: number;
  additions: number;
  rate: number;
  halfRate: boolean;
  depreciation: number;
  closing: number;
}

/**
 * Income-Tax WDV schedule per asset, by financial year. Half the block rate applies when the asset
 * is put to use for fewer than 180 days in the year of acquisition (the 180-day rule).
 */
export function itSchedule(db: Db, a: Asset, uptoDate: string): ItRow[] {
  const sub = db.subcategories.find((s) => s.id === a.subcategoryId);
  const block = db.itBlocks.find((b) => b.id === sub?.itBlockId);
  const start = a.putToUseDate || a.purchaseDate;
  if (!sub || !block || !start) return [];
  const rows: ItRow[] = [];
  let wdv = 0;
  let fy = fyStart(start);
  const lastFy = fyStart(uptoDate);
  let guard = 0;
  while (fy <= lastFy && guard++ < 40) {
    const fyEnd = `${Number(fy.slice(0, 4)) + 1}-03-31`;
    const adds: { amt: number; date: string }[] = [];
    if (start >= fy && start <= fyEnd) adds.push({ amt: a.purchaseCost, date: start });
    db.additions
      .filter((x) => x.assetId === a.id && x.status === 'capitalised' && x.putToUseDate >= fy && x.putToUseDate <= fyEnd)
      .forEach((x) => adds.push({ amt: x.amount, date: x.putToUseDate }));
    const opening = wdv;
    let dep = opening * (block.rate / 100);
    let half = false;
    for (const ad of adds) {
      const daysUsed = Math.round((new Date(fyEnd).getTime() - new Date(ad.date).getTime()) / 86_400_000) + 1;
      const h = daysUsed < 180;
      half = half || h;
      dep += ad.amt * (block.rate / 100) * (h ? 0.5 : 1);
    }
    const additions = adds.reduce((s, x) => s + x.amt, 0);
    dep = Math.round(dep);
    wdv = Math.max(0, opening + additions - dep);
    rows.push({ fy: fyOf(fy), opening: Math.round(opening), additions, rate: block.rate, halfRate: half, depreciation: dep, closing: Math.round(wdv) });
    fy = `${Number(fy.slice(0, 4)) + 1}-04-01`;
  }
  return rows;
}

export interface BooksRow {
  fy: string;
  opening: number;
  additions: number;
  depreciation: number;
  closing: number;
}

export function booksSchedule(db: Db, a: Asset, uptoDate: string): BooksRow[] {
  const start = a.putToUseDate || a.purchaseDate;
  if (!start) return [];
  const rows: BooksRow[] = [];
  let fy = fyStart(start);
  const lastFy = fyStart(uptoDate);
  let guard = 0;
  while (fy <= lastFy && guard++ < 40) {
    const fyEnd = `${Number(fy.slice(0, 4)) + 1}-03-31`;
    const end = fyEnd < uptoDate ? fyEnd : uptoDate;
    const openDate = addDays(fy, -1);
    const opening = start > openDate ? 0 : booksNbv(db, a, openDate);
    const additions = addedWithin(db, a, fy, end);
    const closing = booksNbv(db, a, end);
    rows.push({ fy: fyOf(fy), opening, additions, depreciation: Math.max(0, opening + additions - closing), closing });
    fy = `${Number(fy.slice(0, 4)) + 1}-04-01`;
  }
  return rows;
}
