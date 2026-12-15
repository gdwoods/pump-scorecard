"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Tooltip } from "@/components/ui/tooltip";
import type { PumpRisk, PumpTracker, PumpTrackerTracked } from "@/lib/askedgar/pumpTracker";

const RISK_CLASS: Record<PumpRisk, string> = {
  high: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  medium: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  low: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300",
};

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

const PILL_TIPS: Record<"Promotion" | "Underwriter" | "Liquidations", Record<PumpRisk, string>> = {
  Promotion: {
    high: "AskEdgar has recorded evidence of a coordinated promotion.",
    medium: "Promotion evidence is old or inconclusive.",
    low: "AskEdgar found no promotion evidence for this ticker.",
  },
  Underwriter: {
    high: "A flagged underwriter was on the IPO. Flagged means AskEdgar has linked that firm to other pump-and-dump names.",
    medium: "A flagged underwriter was involved in some role other than the IPO.",
    low: "AskEdgar has not tied a flagged underwriter to this company.",
  },
  Liquidations: {
    high: "Two or more trading days closed down 70% or more from the prior close.",
    medium: "One trading day closed down 70% or more from the prior close.",
    low: "No recorded trading day closed down 70% or more from the prior close.",
  },
};

const HINT_CLASS = "cursor-help underline decoration-dotted underline-offset-2";

function RiskPill({ label, risk }: { label: keyof typeof PILL_TIPS; risk: PumpRisk | null }) {
  if (!risk) return null;
  return (
    <Tooltip content={PILL_TIPS[label][risk]} side="bottom">
      <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${HINT_CLASS} ${RISK_CLASS[risk]}`}>
        {label} {risk}
      </span>
    </Tooltip>
  );
}

function Hint({ tip, children }: { tip: string; children: React.ReactNode }) {
  return (
    <Tooltip content={tip} side="bottom">
      <span className={HINT_CLASS}>{children}</span>
    </Tooltip>
  );
}

function formatCount(count: number | null, singular: string, plural: string): string | null {
  if (count == null || count <= 0) return null;
  return `${count} ${count === 1 ? singular : plural}`;
}

function factHints(tracker: PumpTrackerTracked): Array<{ text: string; tip: string }> {
  const facts: Array<{ text: string; tip: string }> = [];
  if (tracker.underwriters) {
    facts.push({
      text: tracker.underwriters,
      tip: "Underwriter names AskEdgar has on file for this company.",
    });
  }
  if (tracker.knownUnderwriter === true || tracker.knownIpoUnderwriter === true) {
    facts.push({
      text: "flagged underwriter",
      tip: tracker.knownIpoUnderwriter
        ? "AskEdgar flagged an IPO underwriter on this name for ties to other pump-and-dump tickers."
        : "AskEdgar flagged an underwriter on this name, in a role other than the IPO, for ties to other pump-and-dump tickers.",
    });
  }
  const liquidations = formatCount(
    tracker.numberLiquidations,
    "single-day drop of 70%+",
    "single-day drops of 70%+"
  );
  if (liquidations) {
    facts.push({
      text: tracker.lastLiquidationDate
        ? `${liquidations}, last ${tracker.lastLiquidationDate}`
        : liquidations,
      tip: "Count of trading days that closed down 70% or more from the prior close.",
    });
  }
  if (tracker.lockUpExpiration) {
    facts.push({
      text: `lockup ${tracker.lockUpExpiration}`,
      tip: "Recorded lockup expiration. Shares that were locked can become free to sell after this date.",
    });
  }
  const splits = formatCount(tracker.numSplits, "recorded reverse split", "recorded reverse splits");
  if (splits) {
    facts.push({
      text: splits,
      tip: "How many reverse splits AskEdgar has recorded. This count does not include the ratio or the date.",
    });
  }
  return facts;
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
      <div className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        <Hint tip="AskEdgar's tracker is a curated list. A missing name means they have not tracked it, not that the name is clean.">
          Not in AskEdgar&apos;s pump tracker
        </Hint>
      </div>
    );
  }

  const facts = factHints(tracker);

  return (
    <Card className="mt-3">
      <CardContent className="space-y-2 p-4">
        <Tooltip
          content="AskEdgar's grades for this ticker. Context only — these do not change the verdict."
          side="bottom"
        >
          <p className={`w-fit text-[11px] font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400 ${HINT_CLASS}`}>
            AskEdgar · Pump tracker
          </p>
        </Tooltip>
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
          <div className="flex flex-wrap items-baseline gap-x-1 text-xs text-gray-600 dark:text-gray-400">
            {facts.map((fact, index) => (
              <span key={fact.text}>
                {index > 0 && <span className="mr-1">·</span>}
                <Hint tip={fact.tip}>{fact.text}</Hint>
              </span>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
