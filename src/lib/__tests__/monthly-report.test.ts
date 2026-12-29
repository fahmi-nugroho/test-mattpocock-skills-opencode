import { describe, expect, it } from "vitest";
import { getJakartaMonthKey, summarizeMonthlyReport, type ReportBooking } from "../admin/monthly-report";

function booking(id: string, fields: Partial<ReportBooking> = {}): ReportBooking {
  return {
    id,
    date: "2026-12-01",
    client_name: "Ayu",
    client_phone: "0812 3456 7890",
    status: "confirmed",
    dp_amount: 0,
    pelunasan_amount: null,
    bagian_mua: null,
    ...fields,
  };
}

it("defaults to the next month at midnight in Jakarta", () => {
  expect(getJakartaMonthKey(new Date("2026-12-31T16:59:59Z"))).toBe("2026-12");
  expect(getJakartaMonthKey(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01");
});

describe("summarizeMonthlyReport", () => {
  it("reconciles the monthly totals, daily amounts, and contributing Bookings", () => {
    const report = summarizeMonthlyReport("2026-12", [
      booking("split", { dp_amount: 100_000, pelunasan_amount: 200_000, bagian_mua: 175_000 }),
      booking("same-client", { client_phone: "+62 (812) 3456-7890", status: "pending", bagian_mua: 0 }),
      booking("no-deposit", {
        date: "2026-12-31",
        client_name: "Nia",
        client_phone: "0812 3456 7891",
        pelunasan_amount: 600_000,
      }),
      booking("paid-cancellation", {
        date: "2026-12-31",
        client_name: "Sari",
        client_phone: "0852 3456 7892",
        status: "cancelled",
        dp_amount: 100_000,
        pelunasan_amount: 150_000,
        bagian_mua: 80_000,
      }),
      booking("unpaid-cancellation", { status: "cancelled" }),
    ]);

    expect(report.totals).toEqual({
      clientPayments: 1_150_000,
      muaShare: 255_000,
      uniqueClients: 2,
      bookings: 3,
    });
    expect(report.days).toHaveLength(31);
    expect(report.days[0]).toEqual({ date: "2026-12-01", clientPayments: 300_000, muaShare: 175_000 });
    expect(report.days[1]).toEqual({ date: "2026-12-02", clientPayments: 0, muaShare: 0 });
    expect(report.days[30]).toEqual({ date: "2026-12-31", clientPayments: 850_000, muaShare: 80_000 });
    expect(report.days.reduce((total, day) => total + day.clientPayments, 0)).toBe(report.totals.clientPayments);
    expect(report.days.reduce((total, day) => total + day.muaShare, 0)).toBe(report.totals.muaShare);
    expect(report.rows).toEqual([
      expect.objectContaining({ id: "no-deposit", dp_amount: 0, pelunasan_amount: 600_000, bagian_mua: null }),
      expect.objectContaining({
        id: "paid-cancellation",
        statusLabel: "Dibatalkan",
        dp_amount: 100_000,
        pelunasan_amount: 150_000,
        bagian_mua: 80_000,
      }),
      expect.objectContaining({ id: "split", dp_amount: 100_000, pelunasan_amount: 200_000, bagian_mua: 175_000 }),
      expect.objectContaining({ id: "same-client", bagian_mua: 0 }),
    ]);
  });

  it("returns zero totals and a complete calendar for an empty month", () => {
    const { totals, days, rows } = summarizeMonthlyReport("2028-02", []);

    expect(totals).toEqual({ clientPayments: 0, muaShare: 0, uniqueClients: 0, bookings: 0 });
    expect(days).toHaveLength(29);
    expect(days[28]).toEqual({ date: "2028-02-29", clientPayments: 0, muaShare: 0 });
    expect(rows).toEqual([]);
  });
});
