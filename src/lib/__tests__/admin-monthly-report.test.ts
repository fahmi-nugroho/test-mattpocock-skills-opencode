import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { summarizeMonthlyReport } from "../admin/monthly-report";
import { createInvoice } from "../supabase/admin-invoices";
import { getMonthlyReportBookings } from "../supabase/admin-monthly-report";
import type { Database } from "../supabase/database";

describe("getMonthlyReportBookings", () => {
  it("reads all Booking pages within the selected month in stable, newest-first order", async () => {
    const bookings = [
      { id: "before", date: "2026-11-30" },
      { id: "start", date: "2026-12-01" },
      ...Array.from({ length: 1_000 }, (_, index) => ({
        id: String(index).padStart(4, "0"),
        date: "2026-12-31",
      })),
      { id: "after", date: "2027-01-01" },
    ];
    const client = createClient<Database>("https://example.test", "test-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (url) => {
          const request = new URL(String(url));
          const query = request.searchParams;
          expect(request.pathname).toBe("/rest/v1/bookings");
          expect(query.get("select")).toBe("id,date,client_name,client_phone,status,dp_amount,pelunasan_amount,bagian_mua");
          expect(query.getAll("date")).toEqual(["gte.2026-12-01", "lt.2027-01-01"]);
          expect(query.get("order")).toBe("date.desc,id.desc");
          const offset = Number(query.get("offset"));
          const limit = Math.min(600, Number(query.get("limit")));
          return Response.json(bookings
            .filter(({ date }) => date >= "2026-12-01" && date < "2027-01-01")
            .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
            .slice(offset, offset + limit));
        },
      },
    });

    const reportBookings = await getMonthlyReportBookings(client, "2026-12");
    expect(reportBookings).toHaveLength(1_001);
    expect(reportBookings[0].id).toBe("0999");
    expect(reportBookings[599].id).toBe("0400");
    expect(reportBookings[600].id).toBe("0399");
    expect(reportBookings[1_000].id).toBe("start");
    expect(new Set(reportBookings.map(({ id }) => id)).size).toBe(1_001);
  });

  it("rejects the full read when a later page fails", async () => {
    const client = createClient<Database>("https://example.test", "test-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (url) =>
          new URL(String(url)).searchParams.get("offset") === "0"
            ? Response.json([{ id: "first" }])
            : Response.json({ message: "page unavailable" }, { status: 400 }),
      },
    });

    await expect(getMonthlyReportBookings(client, "2026-12")).rejects.toThrow("page unavailable");
  });

  it("keeps the report amounts after another Invoice is issued for the Booking", async () => {
    const booking = {
      id: "paid",
      date: "2026-12-01",
      client_name: "Ayu",
      client_phone: "081234567890",
      status: "confirmed",
      dp_amount: 100_000,
      pelunasan_amount: 200_000,
      bagian_mua: 175_000,
    };
    const client = createClient<Database>("https://example.test", "test-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (url) => {
          const request = new URL(String(url));
          if (request.pathname === "/rest/v1/rpc/create_invoice") {
            return Response.json({ id: "second-invoice", booking_id: booking.id });
          }
          expect(request.pathname).toBe("/rest/v1/bookings");
          return Response.json(request.searchParams.get("offset") === "0" ? [booking] : []);
        },
      },
    });

    const before = summarizeMonthlyReport("2026-12", await getMonthlyReportBookings(client, "2026-12"));
    expect(before.totals).toEqual({ clientPayments: 300_000, muaShare: 175_000, uniqueClients: 1, bookings: 1 });
    await createInvoice(client, { bookingId: booking.id, issuedOn: "2026-12-02", dueOn: null });
    const after = summarizeMonthlyReport("2026-12", await getMonthlyReportBookings(client, "2026-12"));
    expect(after).toEqual(before);
  });
});
