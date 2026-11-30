import { beforeEach, describe, expect, it } from "vitest";

import {
  localAddPayment,
  localAddWork,
  localClearJobs,
  localCreateJob,
  localGetSharedJob,
  localListJobs,
} from "@/lib/jobs.local";

const DEVICE = "test-device";

function newJob() {
  return localCreateJob({
    deviceId: DEVICE,
    customer_name: "Ravi",
    description: "repair two ceiling fans",
    amount: 800,
    due_date: "2026-05-15",
  });
}

describe("offline job store", () => {
  beforeEach(() => {
    localClearJobs();
  });

  it("starts a job with the whole agreed amount still owed", () => {
    const job = newJob();

    expect(job.total).toBe(800);
    expect(job.paid).toBe(0);
    expect(job.balance).toBe(800);
  });

  it("revises the total when extra work is added", () => {
    const job = newJob();

    const after = localAddWork({
      deviceId: DEVICE,
      jobId: job.id,
      description: "replace one fan regulator",
      amount: 200,
    });

    expect(after.total).toBe(1000);
    expect(after.items).toHaveLength(2);
    expect(after.balance).toBe(1000);
  });

  it("records a payment and derives the remaining balance", () => {
    const job = newJob();
    localAddWork({ deviceId: DEVICE, jobId: job.id, description: "replace one fan regulator", amount: 200 });

    const paid = localAddPayment({ deviceId: DEVICE, jobId: job.id, amount: 500, note: "advance" });

    expect(paid.total).toBe(1000);
    expect(paid.paid).toBe(500);
    expect(paid.balance).toBe(500);
  });

  it("refuses a payment larger than the balance", () => {
    const job = newJob();

    expect(() => localAddPayment({ deviceId: DEVICE, jobId: job.id, amount: 900, note: "advance" })).toThrow(
      /balance/i,
    );
    expect(localListJobs(DEVICE)[0]?.balance).toBe(800);
  });

  it("keeps another device's jobs out of the list", () => {
    newJob();
    localCreateJob({
      deviceId: "another-device",
      customer_name: "Lakshmi",
      description: "fix bathroom leak",
      amount: 2500,
      due_date: null,
    });

    expect(localListJobs(DEVICE)).toHaveLength(1);
    expect(localListJobs("another-device")).toHaveLength(1);
  });

  it("opens the share link only for the job it came from", () => {
    const job = newJob();

    expect(localGetSharedJob(job.share_token)?.customer_name).toBe("Ravi");
    expect(localGetSharedJob("ffffffffffffffffffff")).toBeNull();
  });
});
