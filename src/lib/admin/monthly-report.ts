import { getMonthCells, parseMonthKey, toMonthKey } from "../calendar";
import type { Booking } from "../supabase/database";
import { normalizeWhatsAppNumber } from "../whatsapp";
import { BOOKING_STATUS_LABEL } from "./booking-filter";

export type ReportBooking = Pick<
  Booking,
  "id" | "date" | "client_name" | "client_phone" | "status" | "dp_amount" | "pelunasan_amount" | "bagian_mua"
>;

type ReportRow = Omit<ReportBooking, "client_phone" | "status"> & { statusLabel: string };

export function getJakartaMonthKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return toMonthKey(year, month);
}

export function summarizeMonthlyReport(monthKey: string, bookings: readonly ReportBooking[]) {
  const { year, month } = parseMonthKey(monthKey);
  const days = getMonthCells(year, month).flatMap((date) =>
    date ? [{ date, clientPayments: 0, muaShare: 0 }] : [],
  );
  const dailyAmounts = new Map(days.map((day) => [day.date, day]));
  const clients = new Set<string>();
  const rows: ReportRow[] = [];
  const totals = { clientPayments: 0, muaShare: 0, uniqueClients: 0, bookings: 0 };

  for (const { client_phone, status, ...row } of bookings) {
    const day = dailyAmounts.get(row.date);
    if (!day) continue;

    const clientPayments = row.dp_amount + (row.pelunasan_amount ?? 0);
    const muaShare = row.bagian_mua ?? 0;
    day.clientPayments += clientPayments;
    day.muaShare += muaShare;
    totals.clientPayments += clientPayments;
    totals.muaShare += muaShare;

    if (status !== "cancelled") {
      totals.bookings += 1;
      const number = normalizeWhatsAppNumber(client_phone);
      if (number) clients.add(number);
    } else if (clientPayments <= 0 && muaShare <= 0) {
      continue;
    }
    rows.push({ ...row, statusLabel: BOOKING_STATUS_LABEL[status] });
  }

  totals.uniqueClients = clients.size;
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return { totals, days, rows };
}
