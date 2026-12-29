"use client";

import { useEffect, useState } from "react";
import { getJakartaMonthKey, summarizeMonthlyReport } from "@/lib/admin/monthly-report";
import { shiftMonth } from "@/lib/calendar";
import { formatDateIdLong, formatIDR } from "@/lib/format";
import { getMonthlyReportBookings } from "@/lib/supabase/admin-monthly-report";
import { supabaseBrowser } from "@/lib/supabase/client";

const FIRST_MONTH = "0100-01";
const LAST_MONTH = "9999-11";

const PAYMENT_SERIES = [
  { key: "clientPayments", label: "Pembayaran Klien", color: "bg-gold" },
  { key: "muaShare", label: "Bagian MUA Tercatat", color: "bg-espresso" },
] as const;

type MonthlyReport = ReturnType<typeof summarizeMonthlyReport>;
type ReportLoad =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; report: MonthlyReport };

export function MonthlyReportPanel({ active }: { active: boolean }) {
  const [selectedMonth, setSelectedMonth] = useState<string>();
  const [monthInput, setMonthInput] = useState<string>();
  if (!active) return null;

  const monthKey = selectedMonth ?? getJakartaMonthKey();
  function selectMonth(value: string) {
    setSelectedMonth(value);
    setMonthInput(undefined);
  }

  return (
    <section id="laporan" aria-labelledby="laporan-title" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-md">
          <h2 id="laporan-title" className="font-display text-xl font-bold">Laporan</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Laporan mengikuti tanggal booking. DP dan Pelunasan masuk ke bulan booking meski dibayar di bulan lain.
          </p>
        </div>
        <div className="flex min-w-0 items-end gap-2">
          <button
            type="button"
            aria-label="Bulan sebelumnya"
            onClick={() => selectMonth(shiftMonth(monthKey, -1))}
            disabled={monthKey === FIRST_MONTH}
            className="size-11 shrink-0 rounded-full border border-neutral-300 bg-white text-lg font-semibold hover:bg-neutral-100 disabled:opacity-60"
          >
            ‹
          </button>
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            Bulan
            <input
              type="month"
              min={FIRST_MONTH}
              max={LAST_MONTH}
              placeholder="YYYY-MM"
              maxLength={7}
              value={monthInput ?? monthKey}
              onChange={(event) => {
                const { type, value } = event.currentTarget;
                if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= FIRST_MONTH && value <= LAST_MONTH) {
                  selectMonth(value);
                } else if (type === "text") {
                  setMonthInput(value);
                }
              }}
              onBlur={() => setMonthInput(undefined)}
              className="min-h-11 min-w-0 rounded-lg border border-neutral-300 bg-white px-3 text-base"
            />
          </label>
          <button
            type="button"
            aria-label="Bulan berikutnya"
            onClick={() => selectMonth(shiftMonth(monthKey, 1))}
            disabled={monthKey === LAST_MONTH}
            className="size-11 shrink-0 rounded-full border border-neutral-300 bg-white text-lg font-semibold hover:bg-neutral-100 disabled:opacity-60"
          >
            ›
          </button>
        </div>
      </div>
      <ReportResults key={monthKey} monthKey={monthKey} />
    </section>
  );
}

function ReportResults({ monthKey }: { monthKey: string }) {
  const [load, setLoad] = useState<ReportLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReport() {
      try {
        const bookings = await getMonthlyReportBookings(supabaseBrowser(), monthKey, controller.signal);
        if (!controller.signal.aborted) {
          setLoad({ status: "ready", report: summarizeMonthlyReport(monthKey, bookings) });
        }
      } catch {
        if (!controller.signal.aborted) setLoad({ status: "error" });
      }
    }

    void loadReport();
    return () => controller.abort();
  }, [monthKey, attempt]);

  if (load.status === "loading") {
    return <p role="status" className="text-sm text-neutral-600">Memuat laporan…</p>;
  }

  if (load.status === "error") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm text-red-700">Laporan gagal dimuat.</p>
        <button
          type="button"
          onClick={() => {
            setLoad({ status: "loading" });
            setAttempt((value) => value + 1);
          }}
          className="min-h-11 rounded-full border border-neutral-300 bg-white px-4 text-sm font-semibold hover:bg-neutral-100"
        >
          Muat ulang
        </button>
      </div>
    );
  }

  const { totals, days, rows } = load.report;
  const cards = [
    ...PAYMENT_SERIES.map(({ key, label }) => ({ label, amount: formatIDR(totals[key]) })),
    { label: "Klien Unik", amount: totals.uniqueClients },
    { label: "Total Booking", amount: totals.bookings },
  ];

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(({ label, amount }) => (
          <div key={label} className="min-w-0 rounded-xl border border-neutral-200 bg-white p-3 sm:p-4">
            <dt className="text-sm text-neutral-600">{label}</dt>
            <dd className="mt-1 text-lg font-semibold break-words tabular-nums sm:text-xl">{amount}</dd>
          </div>
        ))}
      </dl>

      <DailyPaymentChart days={days} />
      <section aria-labelledby="laporan-rincian">
        <h3 id="laporan-rincian" className="text-sm font-semibold">Rincian Booking</h3>
        {rows.length ? (
          <div
            role="region"
            aria-labelledby="laporan-rincian"
            tabIndex={0}
            className="mt-3 overflow-x-auto rounded-xl border border-neutral-200 bg-white"
          >
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
                <tr>
                  <th scope="col" className="px-3 py-3">Tanggal booking</th>
                  <th scope="col" className="px-3 py-3">Klien</th>
                  <th scope="col" className="px-3 py-3">Status</th>
                  <th scope="col" className="px-3 py-3 text-right">DP</th>
                  <th scope="col" className="px-3 py-3 text-right">Pelunasan</th>
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Bagian MUA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <time dateTime={row.date}>{formatDateIdLong(row.date)}</time>
                    </td>
                    <th scope="row" className="min-w-24 px-3 py-3 font-medium">{row.client_name}</th>
                    <td className="px-3 py-3">{row.statusLabel}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{formatIDR(row.dp_amount)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                      {row.pelunasan_amount === null ? "—" : formatIDR(row.pelunasan_amount)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                      {row.bagian_mua === null ? "Belum dicatat" : formatIDR(row.bagian_mua)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-neutral-200 bg-white p-4 text-sm text-neutral-600">
            Tidak ada rincian booking untuk bulan ini.
          </p>
        )}
      </section>
    </div>
  );
}

function DailyPaymentChart({ days }: { days: MonthlyReport["days"] }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selected = days[selectedIndex];
  const maximum = Math.max(...days.flatMap(({ clientPayments, muaShare }) => [clientPayments, muaShare]));

  return (
    <section aria-labelledby="laporan-harian" className="rounded-xl border border-neutral-200 bg-white p-3 sm:p-4">
      <h3 id="laporan-harian" className="text-sm font-semibold">Pembayaran per hari</h3>

      <div role="status" className="mt-3 rounded-lg bg-neutral-50 px-3 py-2.5">
        <time dateTime={selected.date} className="text-sm font-semibold">{formatDateIdLong(selected.date)}</time>
        <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {PAYMENT_SERIES.map(({ key, label, color }) => (
            <div key={key} className="flex flex-wrap items-baseline gap-x-2">
              <dt className="flex items-center gap-1.5 text-neutral-600">
                <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-sm ${color}`} />
                {label}
              </dt>
              <dd className="font-semibold whitespace-nowrap tabular-nums">{formatIDR(selected[key])}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-4 flex gap-2">
        <div aria-hidden="true" className="flex h-32 flex-col justify-between text-right text-xs whitespace-nowrap text-neutral-600 tabular-nums">
          <span>{maximum > 0 ? formatIDR(maximum) : ""}</span>
          <span>{formatIDR(0)}</span>
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto pb-2">
          <fieldset aria-label="Tanggal booking" className="flex min-w-max">
            {days.map((day, index) => (
              <label
                key={day.date}
                className="relative flex min-w-7 flex-1 cursor-pointer flex-col items-center rounded-lg hover:bg-neutral-100 has-checked:bg-gold-soft has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-gold lg:min-w-6"
              >
                <input
                  type="radio"
                  name="laporan-tanggal"
                  aria-label={formatDateIdLong(day.date)}
                  checked={selectedIndex === index}
                  onChange={() => setSelectedIndex(index)}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                />
                <span aria-hidden="true" className="flex h-32 w-full items-end justify-center gap-0.5 border-y border-neutral-200">
                  {PAYMENT_SERIES.map(({ key, color }) => (
                    <span
                      key={key}
                      className={`w-2.5 rounded-t-sm ${color}`}
                      style={{ height: `${day[key] / (maximum || 1) * 100}%` }}
                    />
                  ))}
                </span>
                <span aria-hidden="true" className="py-1 text-xs tabular-nums">{index + 1}</span>
              </label>
            ))}
          </fieldset>
        </div>
      </div>
    </section>
  );
}
