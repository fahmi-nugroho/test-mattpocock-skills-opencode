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

  // Paging by Booking ID avoids shifting the cursor when other Bookings change.
  while (true) {
    signal?.throwIfAborted();
    const query = client
      .from("bookings")
      .select("id,date,client_name,client_phone,status,dp_amount,pelunasan_amount,bagian_mua")
      .gte("date", firstDate)
      .lt("date", nextMonth)
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    const lastBooking = bookings[bookings.length - 1];
    if (lastBooking) query.gt("id", lastBooking.id);
    const { data, error } = await (signal ? query.abortSignal(signal) : query)
      .overrideTypes<ReportBooking[], { merge: false }>();
    if (error || !Array.isArray(data)) {
      throw new Error(`Failed to load monthly report: ${error?.message ?? "invalid response"}`);
    }
    if (data.length === 0) return bookings;
    bookings.push(...data);
  }
}
