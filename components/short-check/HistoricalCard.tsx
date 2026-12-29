"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import CardTitle from "@/components/CardTitle";
import {
  DT_RISK_PILL_CLASS,
  type DtRiskBand,
} from "@/lib/shortCheckHelpers";
import type { HistoricalSnapshot, RiskRating } from "@/lib/historical/types";

const PREVIEW_ROWS = 5;

function ratingBand(value: RiskRating | null): DtRiskBand | null {
  if (value === "High") return "high";
  if (value === "Medium") return "medium";
  if (value === "Low") return "low";
  return null;
}

function formatNumber(value: number | null, digits = 2): string {
  if (value == null) return "—";
  return value.toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

function formatPercent(value: number | null): string {
  if (value == null) return "—";
  return `${formatNumber(value, 2)}%`;
}

function RatingPill({ value }: { value: RiskRating | null }) {
  const band = ratingBand(value);
  if (!band || !value) return <span className="text-gray-400">—</span>;
  return (
    <span
      className={`inline-flex w-fit px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide ${DT_RISK_PILL_CLASS[band]}`}
    >
      {value}
    </span>
  );
}

function Meta({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {label}
      </p>
      <p className="text-sm text-gray-900 dark:text-gray-100">{value || "—"}</p>
    </div>
  );
}

export default function HistoricalCard({ ticker }: { ticker: string }) {
  const [snapshots, setSnapshots] = useState<HistoricalSnapshot[] | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    const symbol = ticker.trim().toUpperCase();
    if (!symbol) {
      setSnapshots([]);
      return;
    }
    let cancelled = false;
    setSnapshots(null);
    setShowAll(false);
    fetch(`/api/historical?ticker=${encodeURIComponent(symbol)}`)
      .then(async (res) => {
        if (!res.ok) return [];
        const body = (await res.json()) as { snapshots?: HistoricalSnapshot[] };
        return Array.isArray(body.snapshots) ? body.snapshots : [];
      })
      .then((rows) => {
        if (!cancelled) setSnapshots(rows);
      })
      .catch(() => {
        if (!cancelled) setSnapshots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [ticker]);

  if (!snapshots || snapshots.length === 0) return null;

  const latest = snapshots[0];
  const visible = showAll ? snapshots : snapshots.slice(0, PREVIEW_ROWS);

  return (
    <Card className="p-4 bg-white dark:bg-gray-800 shadow-sm rounded-xl">
      <CardContent className="space-y-3 p-0">
        <CardTitle icon="🗂️" ticker={ticker.toUpperCase()} label="Historical" />
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {snapshots.length} recorded {snapshots.length === 1 ? "date" : "dates"} from
          prior Short Check research. These figures are the DilutionTracker and
          Droppiness values saved at entry, not a live quote.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Meta label="Sector" value={latest.sector} />
          <Meta label="Industry" value={latest.industry} />
          <Meta label="Country" value={latest.country} />
          <Meta label="Exchange" value={latest.exchange} />
        </div>
        <div className="overflow-x-auto -mx-1">
          <table className="min-w-[1100px] w-full text-xs text-left">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 pr-3 font-semibold">Mkt cap (M)</th>
                <th className="py-2 pr-3 font-semibold">EV (M)</th>
                <th className="py-2 pr-3 font-semibold">Float (M)</th>
                <th className="py-2 pr-3 font-semibold">O/S (M)</th>
                <th className="py-2 pr-3 font-semibold">Cash/sh</th>
                <th className="py-2 pr-3 font-semibold">Inst %</th>
                <th className="py-2 pr-3 font-semibold">SI %</th>
                <th className="py-2 pr-3 font-semibold">Overall</th>
                <th className="py-2 pr-3 font-semibold">Offering</th>
                <th className="py-2 pr-3 font-semibold">Overhead</th>
                <th className="py-2 pr-3 font-semibold">Historical</th>
                <th className="py-2 pr-3 font-semibold">Cash need</th>
                <th className="py-2 pr-3 font-semibold">Cash mo</th>
                <th className="py-2 pr-3 font-semibold">Droppiness</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr
                  key={`${row.ticker}-${row.tradeDate}`}
                  className="border-b border-gray-100 dark:border-gray-700/70 text-gray-800 dark:text-gray-200"
                >
                  <td className="py-2 pr-3 whitespace-nowrap">{row.tradeDate}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatNumber(row.marketCap)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatNumber(row.enterpriseValue)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatNumber(row.floatShares)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatNumber(row.outstandingShares)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatNumber(row.cashPerShare, 4)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatPercent(row.institutionalOwnership)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatPercent(row.shortInterest)}</td>
                  <td className="py-2 pr-3"><RatingPill value={row.overallDilutionRisk} /></td>
                  <td className="py-2 pr-3"><RatingPill value={row.offeringAbility} /></td>
                  <td className="py-2 pr-3"><RatingPill value={row.overheadSupply} /></td>
                  <td className="py-2 pr-3"><RatingPill value={row.historicalDilution} /></td>
                  <td className="py-2 pr-3"><RatingPill value={row.cashNeed} /></td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatNumber(row.cashPositionMonths)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatNumber(row.droppiness, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {snapshots.length > PREVIEW_ROWS && (
          <button
            type="button"
            onClick={() => setShowAll((value) => !value)}
            className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            {showAll ? "Show 5 most recent" : `Show all ${snapshots.length} dates`}
          </button>
        )}
      </CardContent>
    </Card>
  );
}
