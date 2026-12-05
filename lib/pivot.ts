import type { Cell, SheetSpec } from "./export-xlsx";

/** Kolom yang dibutuhkan pivot per grup pemroses (subset SampleRow). */
export interface PivotSource {
  colorCode: string | null;
  motif: string | null;
  customerName: string | null;
  colorName: string | null;
  processName: string;
  parties: string[];
  processorName: string | null;
  statusLabel: string;
}

export const NO_PROCESSOR = "Belum diproses";

export const PIVOT_COLUMNS = [
  { header: "No. urut", width: 8 },
  { header: "No. CM", width: 12 },
  { header: "Motif", width: 12 },
  { header: "Nama customer", width: 28 },
  { header: "Warna", width: 16 },
  { header: "Proses", width: 24 },
  { header: "Partai", width: 12 },
  { header: "Jumlah partai", width: 10 },
  { header: "Status", width: 16 },
];

/**
 * Pivot seperti di Excel lab: dikelompokkan per pelaksana (grup pemroses), satu baris per partai,
 * kolom pengajuan hanya ditulis pada baris pertama, subtotal per grup, dan total keseluruhan.
 * Urutan baris mengikuti urutan rows (antrean); No. urut = posisi pengajuan pada rows.
 */
export function pivotByProcessor(name: string, title: string, rows: PivotSource[]): SheetSpec {
  const groups = new Map<string, { no: number; r: PivotSource }[]>();
  rows.forEach((r, i) => {
    const key = r.processorName ?? NO_PROCESSOR;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ no: i + 1, r });
  });
  const keys = Array.from(groups.keys()).sort((a, b) => (a === NO_PROCESSOR ? 1 : b === NO_PROCESSOR ? -1 : a.localeCompare(b, "id")));

  const out: Cell[][] = [];
  const styles: SheetSpec["rowStyles"] = [];
  let grand = 0;
  for (const k of keys) {
    const list = groups.get(k)!;
    out.push([`Pelaksana: ${k}`, null, null, null, null, null, null, null, null]);
    styles.push("group");
    let sub = 0;
    for (const { no, r } of list) {
      const head: Cell[] = [no, r.colorCode, r.motif, r.customerName, r.colorName, r.processName];
      const parties = r.parties.length ? r.parties : [null];
      parties.forEach((p, j) => {
        out.push([...(j === 0 ? head : head.map(() => null)), p, p ? 1 : 0, j === 0 ? r.statusLabel : null]);
        styles.push(undefined);
      });
      sub += r.parties.length;
    }
    out.push([`Total ${k}`, null, null, null, null, null, `${list.length} pengajuan`, sub, null]);
    styles.push("total");
    grand += sub;
  }
  out.push(["Total keseluruhan", null, null, null, null, null, `${rows.length} pengajuan`, grand, null]);
  styles.push("total");
  return { name, title, columns: PIVOT_COLUMNS, rows: out, rowStyles: styles, noFilter: true };
}
