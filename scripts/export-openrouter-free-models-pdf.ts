// scripts/export-openrouter-free-models-pdf.ts
// One-off PDF export of OpenRouter free model comparison (Sep 4, 2026 catalog).

import { writeFileSync } from 'fs';
import { join } from 'path';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { sanitizePdfText } from '../lib/forensic/sanitizePdfText';

type FreeModel = {
  id: string;
  name: string;
  provider: string;
  contextK: number;
  maxOutK: number;
  tools: boolean;
  structured: boolean;
  latencyS?: number;
  tps?: number;
  thesis: string;
  note: string;
};

const MODELS: FreeModel[] = [
  {
    id: 'liquid/lfm-2.5-2.6b:free',
    name: 'LFM2.5-2.6B',
    provider: 'LiquidAI',
    contextK: 66,
    maxOutK: 8,
    tools: true,
    structured: true,
    latencyS: 0.71,
    tps: 117,
    thesis: 'Risky',
    note: 'Fastest free; ~39% structured-output error rate',
  },
  {
    id: 'cohere/north-mini-code:free',
    name: 'North Mini Code',
    provider: 'Cohere',
    contextK: 256,
    maxOutK: 64,
    tools: true,
    structured: false,
    latencyS: 0.78,
    tps: 43,
    thesis: 'Best',
    note: 'App default - coding MoE, ~0.8s latency',
  },
  {
    id: 'nvidia/nemotron-3.5-lightning:free',
    name: 'Nemotron 3.5 Lightning',
    provider: 'NVIDIA',
    contextK: 1000,
    maxOutK: 66,
    tools: true,
    structured: false,
    latencyS: 27.79,
    tps: 11,
    thesis: 'Slow',
    note: 'App fallback - free queue ~28s P50',
  },
  {
    id: 'thinkingmachines/inkling-small:free',
    name: 'Inkling Small',
    provider: 'Thinking Machines',
    contextK: 1049,
    maxOutK: 262,
    tools: true,
    structured: false,
    thesis: 'Unknown',
    note: '12B active / 276B MoE multimodal',
  },
  {
    id: 'thinkingmachines/inkling:free',
    name: 'Inkling',
    provider: 'Thinking Machines',
    contextK: 1049,
    maxOutK: 262,
    tools: true,
    structured: false,
    thesis: 'Unknown',
    note: '41B active / 975B MoE multimodal',
  },
  {
    id: 'minimax/minimax-m3:free',
    name: 'MiniMax M3',
    provider: 'MiniMax',
    contextK: 1049,
    maxOutK: 944,
    tools: true,
    structured: true,
    thesis: 'Heavy',
    note: 'Largest free multimodal; likely slower',
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    name: 'Nemotron 3 Ultra',
    provider: 'NVIDIA',
    contextK: 1000,
    maxOutK: 66,
    tools: true,
    structured: false,
    thesis: 'Heavy',
    note: '55B active / 550B frontier reasoning',
  },
  {
    id: 'dots-studio/dots-3-note-preview:free',
    name: 'Dots3-Note Preview',
    provider: 'Dots Studio',
    contextK: 512,
    maxOutK: 461,
    tools: true,
    structured: true,
    thesis: 'Temp',
    note: 'Going away Sep 30, 2026',
  },
  {
    id: 'inclusionai/ling-3.0-flash-fin:free',
    name: 'Ling 3.0 Flash Fin',
    provider: 'InclusionAI',
    contextK: 262,
    maxOutK: 33,
    tools: true,
    structured: false,
    thesis: 'Niche',
    note: 'Finance-focused MoE (5.1B active)',
  },
  {
    id: 'poolside/laguna-s-2.1:free',
    name: 'Laguna S 2.1',
    provider: 'Poolside',
    contextK: 262,
    maxOutK: 33,
    tools: true,
    structured: false,
    thesis: 'Code',
    note: 'Coding agent; free inputs may train Poolside',
  },
  {
    id: 'poolside/laguna-xs-2.1:free',
    name: 'Laguna XS 2.1',
    provider: 'Poolside',
    contextK: 262,
    maxOutK: 33,
    tools: true,
    structured: false,
    thesis: 'Code',
    note: 'Smaller coding MoE (33B-A3B)',
  },
  {
    id: 'google/gemma-4-26b-a4b-it:free',
    name: 'Gemma 4 26B A4B',
    provider: 'Google',
    contextK: 262,
    maxOutK: 33,
    tools: true,
    structured: true,
    thesis: 'Candidate',
    note: 'MoE instruct; 3.8B active per token',
  },
  {
    id: 'google/gemma-4-31b-it:free',
    name: 'Gemma 4 31B',
    provider: 'Google',
    contextK: 262,
    maxOutK: 33,
    tools: true,
    structured: true,
    thesis: 'Candidate',
    note: 'Dense multimodal instruct',
  },
  {
    id: 'nvidia/nemotron-3-super-120b-a12b:free',
    name: 'Nemotron 3 Super',
    provider: 'NVIDIA',
    contextK: 262,
    maxOutK: 236,
    tools: true,
    structured: true,
    thesis: 'Heavy',
    note: '12B active / 120B hybrid MoE',
  },
  {
    id: 'z-ai/glm-5.2:free',
    name: 'GLM 5.2',
    provider: 'Z.ai',
    contextK: 256,
    maxOutK: 230,
    tools: true,
    structured: true,
    thesis: 'Heavy',
    note: 'Long-horizon agent / coding reasoning',
  },
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    name: 'Nemotron 3 Nano Omni',
    provider: 'NVIDIA',
    contextK: 256,
    maxOutK: 66,
    tools: true,
    structured: false,
    thesis: 'Niche',
    note: 'Perception / multimodal sub-agent',
  },
  {
    id: 'minimax/minimax-m2.7:free',
    name: 'MiniMax M2.7',
    provider: 'MiniMax',
    contextK: 197,
    maxOutK: 177,
    tools: true,
    structured: true,
    thesis: 'Heavy',
    note: 'Agentic productivity / multi-agent',
  },
  {
    id: 'nvidia/nemotron-3.5-content-safety:free',
    name: 'Nemotron 3.5 Content Safety',
    provider: 'NVIDIA',
    contextK: 128,
    maxOutK: 8,
    tools: false,
    structured: false,
    thesis: 'N/A',
    note: 'Guardrail model - not for thesis synthesis',
  },
];

const PAGE_W = 792; // landscape letter
const PAGE_H = 612;
const MARGIN = 36;
const ink = rgb(0.12, 0.14, 0.18);
const muted = rgb(0.4, 0.42, 0.46);
const line = rgb(0.82, 0.84, 0.87);
const headerBg = rgb(0.94, 0.95, 0.96);
const bestBg = rgb(0.9, 0.96, 0.92);
const slowBg = rgb(0.98, 0.94, 0.88);

function wrap(text: string, maxChars: number): string[] {
  const clean = sanitizePdfText(text);
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars) {
      if (cur) lines.push(cur);
      cur = w.length > maxChars ? w.slice(0, maxChars - 1) + '…' : w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

async function main() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page = pdf.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const drawText = (
    text: string,
    x: number,
    yy: number,
    size: number,
    f = font,
    color = ink
  ) => {
    page.drawText(sanitizePdfText(text), { x, y: yy, size, font: f, color });
  };

  const ensureSpace = (need: number) => {
    if (y - need < MARGIN + 24) {
      page = pdf.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
      return true;
    }
    return false;
  };

  // Title
  drawText('OpenRouter Free Models Comparison', MARGIN, y, 18, bold);
  y -= 18;
  drawText(
    'Pump Scorecard AI thesis · Catalog from openrouter.ai/api/v1/models · Sep 4, 2026',
    MARGIN,
    y,
    9,
    font,
    muted
  );
  y -= 16;
  drawText(
    'Latency/throughput = OpenRouter P50 best provider where published. Excludes openrouter/free meta-router and Lyria audio previews.',
    MARGIN,
    y,
    8,
    font,
    muted
  );
  y -= 20;

  // Summary box
  drawText('Thesis pick: cohere/north-mini-code:free (~0.8s P50)', MARGIN, y, 10, bold);
  y -= 12;
  drawText(
    'Fallback: nvidia/nemotron-3.5-lightning:free (~28s P50 free queue - too slow for Vercel). Liquid LFM is faster but has high structured-output error rate.',
    MARGIN,
    y,
    8,
    font,
    muted
  );
  y -= 22;

  // Stats
  const structured = MODELS.filter((m) => m.structured).length;
  const tools = MODELS.filter((m) => m.tools).length;
  drawText(
    `${MODELS.length} free text models  |  ${structured} with response_format  |  ${tools} with tools`,
    MARGIN,
    y,
    9,
    bold
  );
  y -= 18;

  // Known latency section
  drawText('Published P50 latency (where known)', MARGIN, y, 12, bold);
  y -= 14;
  const withLat = MODELS.filter((m) => m.latencyS != null);
  for (const m of withLat) {
    drawText(
      `${m.name.padEnd(24)}  ${m.latencyS!.toFixed(2)}s latency  |  ${m.tps} tok/s  |  ${m.thesis}`,
      MARGIN,
      y,
      9
    );
    y -= 12;
  }
  y -= 10;

  // Table
  drawText('Full catalog', MARGIN, y, 12, bold);
  y -= 14;

  const cols = [
    { key: 'name', label: 'Model', x: MARGIN, w: 108 },
    { key: 'provider', label: 'Provider', x: MARGIN + 110, w: 78 },
    { key: 'ctx', label: 'Ctx', x: MARGIN + 190, w: 36 },
    { key: 'out', label: 'Out', x: MARGIN + 228, w: 36 },
    { key: 'tools', label: 'Tools', x: MARGIN + 266, w: 32 },
    { key: 'json', label: 'JSON', x: MARGIN + 300, w: 32 },
    { key: 'lat', label: 'Latency', x: MARGIN + 334, w: 44 },
    { key: 'thesis', label: 'Fit', x: MARGIN + 380, w: 52 },
    { key: 'note', label: 'Notes', x: MARGIN + 434, w: 320 },
  ] as const;

  const drawHeader = () => {
    page.drawRectangle({
      x: MARGIN - 2,
      y: y - 4,
      width: PAGE_W - MARGIN * 2 + 4,
      height: 16,
      color: headerBg,
    });
    for (const c of cols) {
      drawText(c.label, c.x, y, 8, bold, muted);
    }
    y -= 16;
  };

  drawHeader();

  for (const m of MODELS) {
    const noteLines = wrap(m.note, 52);
    const rowH = Math.max(22, 10 + noteLines.length * 9);
    if (ensureSpace(rowH + 8)) drawHeader();

    const bg =
      m.id === 'cohere/north-mini-code:free'
        ? bestBg
        : m.id === 'nvidia/nemotron-3.5-lightning:free'
          ? slowBg
          : null;
    if (bg) {
      page.drawRectangle({
        x: MARGIN - 2,
        y: y - rowH + 10,
        width: PAGE_W - MARGIN * 2 + 4,
        height: rowH,
        color: bg,
      });
    }

    page.drawLine({
      start: { x: MARGIN, y: y + 10 },
      end: { x: PAGE_W - MARGIN, y: y + 10 },
      thickness: 0.4,
      color: line,
    });

    drawText(m.name, cols[0].x, y, 8, bold);
    drawText(m.provider, cols[1].x, y, 8);
    drawText(`${m.contextK}K`, cols[2].x, y, 8);
    drawText(`${m.maxOutK}K`, cols[3].x, y, 8);
    drawText(m.tools ? 'Yes' : '-', cols[4].x, y, 8);
    drawText(m.structured ? 'Yes' : '-', cols[5].x, y, 8);
    drawText(m.latencyS != null ? `${m.latencyS.toFixed(2)}s` : '-', cols[6].x, y, 8);
    drawText(m.thesis, cols[7].x, y, 8, bold);
    let ny = y;
    for (const nl of noteLines) {
      drawText(nl, cols[8].x, ny, 7, font, muted);
      ny -= 9;
    }
    // slug under model name
    drawText(m.id, cols[0].x, y - 9, 6, font, muted);

    y -= rowH;
  }

  // Legend page content
  ensureSpace(120);
  y -= 8;
  drawText('Thesis-fit legend', MARGIN, y, 12, bold);
  y -= 14;
  const legend = [
    'Best - Fast enough and reliable for JSON thesis (current default)',
    'Candidate - Worth testing; latency not published',
    'Risky / Slow - Speed or structured-output concerns',
    'Heavy / Code / Niche - Large, specialized, or coding-first',
    'Temp - Preview / sunsetting',
    'N/A - Wrong task type (e.g. content-safety guardrail)',
  ];
  for (const l of legend) {
    drawText(l, MARGIN, y, 9);
    y -= 12;
  }
  y -= 8;
  drawText('Caveats', MARGIN, y, 12, bold);
  y -= 14;
  for (const c of [
    'Free endpoints share provider queues - P50 can spike under load.',
    'Some free providers log prompts for training (NVIDIA, Liquid, Poolside).',
    'JSON column = advertises response_format/structured_outputs; prompt-only JSON still works.',
  ]) {
    for (const lineWrap of wrap(c, 110)) {
      drawText(lineWrap, MARGIN, y, 9, font, muted);
      y -= 11;
    }
  }

  const outPath = join(process.cwd(), 'docs', 'openrouter-free-models.pdf');
  const bytes = await pdf.save();
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes, ${pdf.getPageCount()} pages)`);

  // Also copy to Downloads for easy access
  const downloads = join(process.env.HOME || '', 'Downloads', 'openrouter-free-models.pdf');
  try {
    writeFileSync(downloads, bytes);
    console.log(`Also wrote ${downloads}`);
  } catch {
    // ignore
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
