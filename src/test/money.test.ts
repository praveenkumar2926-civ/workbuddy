import { describe, it, expect } from "vitest";
import { computeTotals, canRecordPayment, isValidAmount } from "@/lib/money";

describe("money", () => {
  const items = [
    { description: "repair two ceiling fans", amount: 800 },
    { description: "replace fan regulator", amount: 200 },
  ];
  it("adds extra work to the total", () => {
    expect(computeTotals(items, []).total).toBe(1000);
  });
  it("advance reduces the balance", () => {
    const t = computeTotals(items, [{ amount: 500, note: "advance", at: "" }]);
    expect(t.paid).toBe(500);
    expect(t.balance).toBe(500);
  });
  it("rejects payments above the balance", () => {
    const pays = [{ amount: 500, note: "", at: "" }];
    expect(canRecordPayment(items, pays, 600)).toBe(false);
    expect(canRecordPayment(items, pays, 500)).toBe(true);
  });
  it("rejects unclear amounts", () => {
    expect(isValidAmount(null)).toBe(false);
    expect(isValidAmount(0)).toBe(false);
    expect(isValidAmount(12.5)).toBe(false);
  });
});
