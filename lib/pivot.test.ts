import { describe, expect, it } from "vitest";
import { NO_PROCESSOR, pivotByProcessor, type PivotSource } from "./pivot";

const r = (o: Partial<PivotSource>): PivotSource => ({
  colorCode: "13944", motif: "TR-62", customerName: "PT A", colorName: "Biru", processName: "PROOF REAKTIF",
  parties: [], processorName: null, statusLabel: "Sedang diproses", ...o,
});

describe("pivot per grup pelaksana", () => {
  it("mengelompokkan per pelaksana, satu baris per partai, dengan subtotal dan total", () => {
    const sheet = pivotByProcessor("Pivot", "judul", [
      r({ processorName: "Grup B", parties: ["P-01", "P-02"] }),
      r({ processorName: null, parties: ["P-09"] }),
      r({ processorName: "Grup A" }),
    ]);
    const firstCol = sheet.rows.map((x) => x[0]);
    expect(firstCol).toEqual([
      "Pelaksana: Grup A", 3, "Total Grup A",
      "Pelaksana: Grup B", 1, null, "Total Grup B",
      `Pelaksana: ${NO_PROCESSOR}`, 2, `Total ${NO_PROCESSOR}`,
      "Total keseluruhan",
    ]);
    // baris partai kedua tidak mengulang data pengajuan
    expect(sheet.rows[5].slice(0, 6).every((c) => c === null)).toBe(true);
    expect(sheet.rows[5][6]).toBe("P-02");
    expect(sheet.rows[6][7]).toBe(2);
    expect(sheet.rows[10][7]).toBe(3);
    expect(sheet.rows[10][6]).toBe("3 pengajuan");
    expect(sheet.rowStyles?.filter((s) => s === "group")).toHaveLength(3);
  });

  it("tetap menghasilkan baris total saat tidak ada data", () => {
    const sheet = pivotByProcessor("Pivot", "judul", []);
    expect(sheet.rows).toEqual([["Total keseluruhan", null, null, null, null, null, "0 pengajuan", 0, null]]);
  });
});
