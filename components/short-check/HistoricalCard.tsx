"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { DT_RISK_PILL_CLASS, parseDtBandFromStatus } from "@/lib/shortCheckHelpers";
import type { HistoricalField, HistoricalPayload, HistoricalSnapshot } from "@/lib/historical/types";

const INITIAL_ROWS = 5;

type Column = {
  field: HistoricalField;
  label: string;
  kind: "risk" | "number" | "percent" | "text";
};

const METRIC_COLUMNS: Column[] = [
  { field: "droppiness", label: "Droppiness", kind: "number" },
  { field: "overall_dilution_risk", label: "Overall Risk", kind: "risk" },
  { field: "offering_ability", label: "Offering Ability", kind: "risk" },
  { field: "overhead_supply", label: "Overhead Supply", kind: "risk" },
  { field: "historical_dilution", label: "Historical Dilution", kind: "risk" },
  { field: "cash_need", label: "Cash Need", kind: "risk" },
  { field: "cash_position_months", label: "Cash (Months)", kind: "number" },
  { field: "market_cap_m", label: "Mkt Cap (M)", kind: "number" },
  { field: "ev_m", label: "EV (M)", kind: "number" },
  { field: "float_m", label: "Float (M)", kind: "number" },
  { field: "outstanding_shares_m", label: "Shares Out (M)", kind: "number" },
  { field: "est_cash_per_share", label: "Est Cash/Share", kind: "number" },
  { field: "institutional_ownership_pct", label: "Inst. Ownership", kind: "percent" },
  { field: "short_interest_pct", label: "Short Interest", kind: "percent" },
];

const PROFILE_COLUMNS: Column[] = [
  { field: "sector", label: "Sector", kind: "text" },
  { field: "industry", label: "Industry", kind: "text" },
  { field: "country", label: "Country", kind: "text" },
  { field: "exchange", label: "Exchange", kind: "text" },
];

function formatNumber(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function Cell({ snapshot, column }: { snapshot: HistoricalSnapshot; column: Column }) {
  const value = snapshot[column.field];
  if (value === null || value === undefined) {
    return <span className="text-gray-400 dark:text-gray-500">—</span>;
  }
  if (column.kind === "risk") {
    const band = parseDtBandFromStatus(String(value));
    if (!band) return <>{value}</>;
    return (
      <span
        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${DT_RISK_PILL_CLASS[band]}`}
      >
        {value}
      </span>
    );
  }
  if (typeof value === "number") {
    return <>{column.kind === "percent" ? `${formatNumber(value)}%` : formatNumber(value)}</>;
  }
  return <>{value}</>;
}

function align(column: Column): string {
  return column.kind === "number" || column.kind === "percent" ? "text-right tabular-nums" : "text-left";
}

function HistoricalTable({ ticker, snapshots }: { ticker: string; snapshots: HistoricalSnapshot[] }) {
  const [expanded, setExpanded] = useState(false);
  const rows = expanded ? snapshots : snapshots.slice(0, INITIAL_ROWS);

  const profile = PROFILE_COLUMNS.map(
    (column) => snapshots.find((s) => s[column.field])?.[column.field]
  ).filter(Boolean);

  // Country and exchange only get their own column when they changed over time.
  const changedProfile = PROFILE_COLUMNS.filter(
    (column) =>
      (column.field === "country" || column.field === "exchange") &&
      new Set(snapshots.map((s) => s[column.field]).filter(Boolean)).size > 1
  );
  const columns = [...METRIC_COLUMNS, ...changedProfile];
  const sticky = "sticky left-0 bg-white dark:bg-gray-800";

  return (
    <Card className="p-4 bg-white dark:bg-gray-800 shadow-sm rounded-xl min-w-0">
      <CardContent className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{ticker} Historical</h2>
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {snapshots.length} recorded {snapshots.length === 1 ? "date" : "dates"}
          </span>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          DilutionTracker and Droppiness readings saved on past dates.
        </p>
        {profile.length > 0 && (
          <p className="text-xs text-gray-600 dark:text-gray-400">{profile.join(" · ")}</p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-700 text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
                <th scope="col" className={`${sticky} py-2 pr-3 align-bottom text-left font-semibold`}>
                  Date
                </th>
                {columns.map((column) => (
                  <th
                    key={column.field}
                    scope="col"
                    className={`py-2 px-1.5 align-bottom font-semibold leading-tight ${align(column)}`}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((snapshot) => (
                <tr
                  key={snapshot.trade_date}
                  className="border-b border-gray-100 dark:border-gray-700/60 text-gray-700 dark:text-gray-300"
                >
                  <th
                    scope="row"
                    className={`${sticky} py-2 pr-3 text-left font-medium whitespace-nowrap text-gray-900 dark:text-gray-100`}
                  >
                    {snapshot.trade_date}
                  </th>
                  {columns.map((column) => (
                    <td key={column.field} className={`py-2 px-1.5 whitespace-nowrap ${align(column)}`}>
                      <Cell snapshot={snapshot} column={column} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {snapshots.length > INITIAL_ROWS && (
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            {expanded ? "Show fewer" : `Show all ${snapshots.length}`}
          </button>
        )}
      </CardContent>
    </Card>
  );
}

export default function HistoricalCard({ ticker }: { ticker: string }) {
  const symbol = ticker.trim().toUpperCase();
  const [payload, setPayload] = useState<HistoricalPayload | null>(null);

  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    fetch(`/api/historical?ticker=${encodeURIComponent(symbol)}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<HistoricalPayload>) : null))
      .then((data) => setPayload(data))
      .catch(() => {
        if (!controller.signal.aborted) setPayload(null);
      });
    return () => controller.abort();
  }, [symbol]);

  if (!payload || payload.ticker !== symbol || payload.status !== "ok" || !payload.snapshots?.length) {
    return null;
  }
  return <HistoricalTable key={symbol} ticker={symbol} snapshots={payload.snapshots} />;
}
