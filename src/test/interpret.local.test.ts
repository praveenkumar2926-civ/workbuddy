import { describe, expect, it } from "vitest";

import { interpretLocal } from "@/lib/interpret.local";

// 2026-05-13 is a Wednesday, so "by Friday" resolves to 2026-05-15.
const TODAY = "2026-05-13";

describe("on-device interpreter", () => {
  it("turns the opening sentence into a structured job", () => {
    const r = interpretLocal("I need to repair two ceiling fans for Ravi. Labour charge is 800 rupees.", TODAY, []);

    expect(r.intent).toBe("new_job");
    expect(r.customer_name).toBe("Ravi");
    expect(r.amount).toBe(800);
    expect(r.amount_unclear).toBe(false);
    expect(r.description).toContain("ceiling fans");
  });

  it("resolves 'by Friday' to the coming Friday", () => {
    const r = interpretLocal("repair two ceiling fans for Ravi 800 rupees by Friday", TODAY, []);

    expect(r.due_date).toBe("2026-05-15");
  });

  it("reads a payment against a known customer", () => {
    const r = interpretLocal("Ravi paid 500 rupees as advance", TODAY, ["Ravi"]);

    expect(r.intent).toBe("payment");
    expect(r.customer_name).toBe("Ravi");
    expect(r.amount).toBe(500);
  });

  it("reads extra work added to an existing job", () => {
    const r = interpretLocal("Ravi also asked me to replace one fan regulator for 200 rupees", TODAY, ["Ravi"]);

    expect(r.intent).toBe("add_work");
    expect(r.amount).toBe(200);
  });

  it("answers 'who still owes me money'", () => {
    const r = interpretLocal("Who still owes me money?", TODAY, ["Ravi"]);

    expect(r.intent).toBe("query");
    expect(r.query_kind).toBe("owes");
  });

  it("answers 'show my pending jobs'", () => {
    const r = interpretLocal("Show my pending jobs", TODAY, []);

    expect(r.intent).toBe("query");
    expect(r.query_kind).toBe("pending");
  });

  it("answers 'what work do I have due tomorrow'", () => {
    const r = interpretLocal("What work do I have due tomorrow?", TODAY, []);

    expect(r.intent).toBe("query");
    expect(r.query_kind).toBe("due_tomorrow");
  });

  it("understands romanised Tamil", () => {
    const r = interpretLocal("Ravi ku fan repair ainooru", TODAY, []);

    expect(r.intent).toBe("new_job");
    expect(r.customer_name).toBe("Ravi");
    expect(r.amount).toBe(500);
    expect(r.description).toBe("fan repair");
  });

  it("understands a Tamil script sentence with a mixed English word", () => {
    const r = interpretLocal("ரவிக்கு இரண்டு fan repair, கூலி 800 ரூபாய்", TODAY, []);

    expect(r.intent).toBe("new_job");
    expect(r.amount).toBe(800);
    expect(r.customer_name).toBeTruthy();
  });

  it("accepts a plain yes or no in either language", () => {
    expect(interpretLocal("Yes, save it", TODAY, []).intent).toBe("yes");
    expect(interpretLocal("sari", TODAY, []).intent).toBe("yes");
    expect(interpretLocal("vendaam", TODAY, []).intent).toBe("no");
    expect(interpretLocal("illa", TODAY, []).intent).toBe("no");
  });

  it("asks again instead of guessing a price", () => {
    const r = interpretLocal("the charge is rupees", TODAY, []);

    expect(r.amount).toBeNull();
    expect(r.amount_unclear).toBe(true);
  });

  it("reads a price correction as a change request", () => {
    const r = interpretLocal("no, change the price to 900", TODAY, []);

    expect(r.intent).toBe("no");
    expect(r.change_field).toBe("amount");
    expect(r.amount).toBe(900);
  });

  it("says unclear rather than inventing a job", () => {
    const r = interpretLocal("ummm ah", TODAY, []);

    expect(r.intent).toBe("unclear");
  });
});
