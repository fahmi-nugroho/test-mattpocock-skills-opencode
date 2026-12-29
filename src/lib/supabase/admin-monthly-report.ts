import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReportBooking } from "../admin/monthly-report";
import { shiftMonth } from "../calendar";
import type { Database } from "./database";

const PAGE_SIZE = 1_000;

export async function getMonthlyReportBookings(
  client: SupabaseClient<Database>,
  monthKey: string,
  signal?: AbortSignal,
): Promise<ReportBooking[]> {
  const firstDate = `${monthKey}-01`;
  const nextMonth = `${shiftMonth(monthKey, 1)}-01`;
  const bookings: ReportBooking[] = [];

  // Advance by the rows received, since the server may cap pages below PAGE_SIZE.
  while (true) {
    signal?.throwIfAborted();
    const query = client
      .from("bookings")
      .select("id,date,client_name,client_phone,status,dp_amount,pelunasan_amount,bagian_mua")
      .gte("date", firstDate)
      .lt("date", nextMonth)
      .order("date", { ascending: false })
      .order("id", { ascending: false })
      .range(bookings.length, bookings.length + PAGE_SIZE - 1);
    const { data, error } = await (signal ? query.abortSignal(signal) : query)
      .overrideTypes<ReportBooking[], { merge: false }>();
    if (error || !Array.isArray(data)) {
      throw new Error(`Failed to load monthly report: ${error?.message ?? "invalid response"}`);
    }
    if (data.length === 0) return bookings;
    bookings.push(...data);
  }
}
