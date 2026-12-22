"use client";

import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip } from "@/components/ui/tooltip";
import type { ConversionPrices, ConversionRow } from "@/lib/askedgar/conversionPrices";

const HINT_CLASS = "cursor-help underline decoration-dotted underline-offset-2";

const TYPE_LABEL: Record<string, string> = {
  convertible_debt: "Convertible note",
  convertible_preferred: "Convertible preferred",
  warrant: "Warrant",
  pre_funded_warrant: "Pre-funded warrant",
};

function typeLabel(type: string | null): string {
  if (!type) return "Instrument";
  return TYPE_LABEL[type] ?? type.replace(/_/g, " ");
}

function money(value: number | null): string | null {
  if (value == null) return null;
  const digits = value >= 1 ? 2 : 4;
  return `$${value.toFixed(digits)}`;
}

function shares(value: number | null): string | null {
  if (value == null) return null;
  return `${value.toLocaleString("en-US")} shares`;
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

function Hint({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <Tooltip content={tip} side="bottom">
      <span className={HINT_CLASS}>{children}</span>
    </Tooltip>
  );
}

function Row({ row }: { row: ConversionRow }) {
  const bits = [
    money(row.price),
    shares(row.shares),
    row.floorPrice != null ? `floor ${money(row.floorPrice)}` : null,
    row.pricesThrough ? `prices through ${row.pricesThrough}` : null,
    row.filedAt ? `filed ${row.filedAt}` : null,
  ].filter(Boolean);
  return (
    <li className="text-xs leading-relaxed text-gray-700 dark:text-gray-300">
      <span className="font-medium text-gray-900 dark:text-gray-100">{typeLabel(row.derivativeType)}</span>
      {row.inPlay ? (
        <>
          {" · "}
          <Hint tip="AskEdgar marked this instrument on its in-play screen. That screen can include prices that are not available today.">
            in play
          </Hint>
        </>
      ) : null}
      {bits.length > 0 ? ` · ${bits.join(" · ")}` : ""}
      {row.basis.toLowerCase() !== "current" ? ` · ${row.basis}` : ""}
      {row.note ? (
        <span className="block text-gray-500 dark:text-gray-400">{clip(row.note, 280)}</span>
      ) : null}
    </li>
  );
}

function List({ title, tip, rows }: { title: string; tip: string; rows: ConversionRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-1">
      <Tooltip content={tip} side="bottom">
        <p className={`w-fit text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 ${HINT_CLASS}`}>
          {title}
        </p>
      </Tooltip>
      <ul className="space-y-1.5">
        {rows.map((row, index) => (
          <Row key={`${row.derivativeType}-${row.filedAt}-${row.basis}-${index}`} row={row} />
        ))}
      </ul>
    </div>
  );
}

export default function ConversionPricesCard({ prices }: { prices?: ConversionPrices | null }) {
  if (!prices || prices.status === "unavailable") {
    if (prices?.status === "unavailable" && prices.reason !== "no_api_key") {
      const detail =
        prices.reason === "company_limit"
          ? "AskEdgar's daily company allowance for this endpoint is used up"
          : "AskEdgar conversion prices unavailable";
      return <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">{detail}</p>;
    }
    return null;
  }

  if (prices.status === "none") {
    return (
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        No calculated conversion prices on file
      </p>
    );
  }

  return (
    <Card className="mt-3">
      <CardContent className="space-y-3 p-4">
        <Tooltip
          content="AskEdgar's formula price for convertible notes, from recent trading prices plus the note's discount, cap, and floor. Context only — this does not change the verdict. Share counts are not added together."
          side="bottom"
        >
          <p className={`w-fit text-[11px] font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400 ${HINT_CLASS}`}>
            AskEdgar · Conversion prices
          </p>
        </Tooltip>
        <List
          title="Available today"
          tip="calculation_basis is current. A holder could convert at this price today."
          rows={prices.current}
        />
        <List
          title="Scenarios"
          tip="These prices are not available today. A basis such as only on default shows what that case would mean. It does not mean the company is in default."
          rows={prices.scenarios}
        />
        {prices.truncated && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            AskEdgar has more instruments than this card loads.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
