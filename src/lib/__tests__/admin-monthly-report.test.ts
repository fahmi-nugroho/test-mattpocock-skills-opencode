import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { summarizeMonthlyReport } from "../admin/monthly-report";
import { createInvoice } from "../supabase/admin-invoices";
import { getMonthlyReportBookings } from "../supabase/admin-monthly-report";
import type { Database } from "../supabase/database";

describe("getMonthlyReportBookings", () => {
  it("reads all Booking pages within the selected month in stable ID order", async () => {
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
          expect(query.get("order")).toBe("id.asc");
          const cursor = query.get("id")?.slice(3) ?? "";
          const limit = Math.min(600, Number(query.get("limit")));
          return Response.json(bookings
            .filter(({ date, id }) => date >= "2026-12-01" && date < "2027-01-01" && id > cursor)
            .sort((a, b) => a.id.localeCompare(b.id))
            .slice(0, limit));
        },
      },
    });

    const reportBookings = await getMonthlyReportBookings(client, "2026-12");
    expect(reportBookings).toHaveLength(1_001);
    expect(reportBookings[0].id).toBe("0000");
    expect(reportBookings[599].id).toBe("0599");
    expect(reportBookings[600].id).toBe("0600");
    expect(reportBookings[1_000].id).toBe("start");
    expect(new Set(reportBookings.map(({ id }) => id)).size).toBe(1_001);
  });

  it("keeps reading every remaining Booking when a Booking on the previous page is deleted", async () => {
    let bookings = ["a", "b", "c"];
    const client = createClient<Database>("https://example.test", "test-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (url) => {
          const query = new URL(String(url)).searchParams;
          const cursor = query.get("id")?.slice(3) ?? "";
          const offset = Number(query.get("offset"));
          const page = bookings
            .filter((id) => id > cursor)
            .slice(offset, offset + 1)
            .map((id) => ({ id, date: "2026-12-01" }));
          if (!cursor && offset === 0) {
            bookings = bookings.filter((id) => id !== page[0].id);
          }
          return Response.json(page);
        },
      },
    });

    const rows = await getMonthlyReportBookings(client, "2026-12");
    expect(rows.map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("rejects the full read when a later page fails", async () => {
    const client = createClient<Database>("https://example.test", "test-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (url) =>
          !new URL(String(url)).searchParams.has("id")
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
          return Response.json(request.searchParams.has("id") ? [] : [booking]);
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
