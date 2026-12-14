"use client";

import { Card, CardContent } from "@/components/ui/card";
import type { PumpRisk, PumpTracker } from "@/lib/askedgar/pumpTracker";

const RISK_CLASS: Record<PumpRisk, string> = {
  high: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  medium: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  low: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300",
};

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

function RiskPill({ label, risk }: { label: string; risk: PumpRisk | null }) {
  if (!risk) return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${RISK_CLASS[risk]}`}>
      {label} {risk}
    </span>
  );
}

function formatCount(count: number | null, singular: string, plural: string): string | null {
  if (count == null || count <= 0) return null;
  return `${count} ${count === 1 ? singular : plural}`;
}

export default function PumpTrackerCard({ tracker }: { tracker?: PumpTracker | null }) {
  if (!tracker || tracker.status === "unavailable") {
    if (tracker?.status === "unavailable" && tracker.reason !== "no_api_key") {
      return (
        <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
          AskEdgar pump tracker unavailable
        </p>
      );
    }
    return null;
  }

  if (tracker.status === "not_tracked") {
    return (
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        Not in AskEdgar&apos;s pump tracker
      </p>
    );
  }

  const liquidations = formatCount(tracker.numberLiquidations, "single-day drop of 70%+", "single-day drops of 70%+");
  const splits = formatCount(tracker.numSplits, "recorded reverse split", "recorded reverse splits");
  const flaggedUnderwriter = tracker.knownUnderwriter === true || tracker.knownIpoUnderwriter === true;
  const facts = [
    tracker.underwriters,
    flaggedUnderwriter ? "flagged underwriter" : null,
    liquidations
      ? `${liquidations}${tracker.lastLiquidationDate ? `, last ${tracker.lastLiquidationDate}` : ""}`
      : null,
    tracker.lockUpExpiration ? `lockup ${tracker.lockUpExpiration}` : null,
    splits,
  ].filter(Boolean);

  return (
    <Card className="mt-3">
      <CardContent className="space-y-2 p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400">
          AskEdgar · Pump tracker
        </p>
        <div className="flex flex-wrap gap-1.5">
          <RiskPill label="Promotion" risk={tracker.scamRisk} />
          <RiskPill label="Underwriter" risk={tracker.underwriterRisk} />
          <RiskPill label="Liquidations" risk={tracker.liquidationHistory} />
        </div>
        {tracker.scamDescription && (
          <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300">
            {clip(tracker.scamDescription, 360)}
            {tracker.lastPostDate ? ` (${tracker.lastPostDate})` : ""}
            {tracker.relevantUrl && (
              <>
                {" "}
                <a
                  href={tracker.relevantUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-blue-700 underline dark:text-blue-400"
                >
                  Source
                </a>
              </>
            )}
          </p>
        )}
        {facts.length > 0 && (
          <p className="text-xs text-gray-600 dark:text-gray-400">{facts.join(" · ")}</p>
        )}
      </CardContent>
    </Card>
  );
}
