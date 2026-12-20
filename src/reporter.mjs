import fs from "node:fs";
import path from "node:path";
import { buildReportStoryboard, renderVideo } from "./video/hyperframes.mjs";

function describeStatus(item) {
  if (item.decision && item.decision !== "proceed") return `refused (${item.decision})`;
  return item.status || "processed";
}

export function buildMorningReportMarkdown(state) {
  const processed = state.processed || [];
  const lines = [
    "# Night Shift Morning Report",
    "",
    `- **Shift:** ${state.shiftId || "night-shift"}`,
    `- **Started:** ${state.startedAt || "n/a"}`,
    `- **Items processed:** ${processed.length}`,
    `- **Fixes used:** ${state.fixesUsed ?? 0} / ${state.maxFixesPerShift ?? "n/a"}`,
    "",
    "## Items",
    "",
  ];

  if (processed.length === 0) {
    lines.push("No items were processed during this shift.");
  } else {
    lines.push("| Item | Title | Outcome | Links |", "| --- | --- | --- | --- |");
    for (const item of processed) {
      const links = [];
      if (item.draftPrUrl) links.push(`[Draft PR](${item.draftPrUrl})`);
      if (item.videoUrl) links.push(`[Video](${item.videoUrl})`);
      if (item.commentUrl) links.push(`[Comment](${item.commentUrl})`);
      const title = String(item.title || "").replaceAll("|", "\\|").slice(0, 80);
      lines.push(`| #${item.number} | ${title} | ${describeStatus(item)} | ${links.join(" · ") || "—"} |`);
    }
  }

  const refused = processed.filter(
    (item) =>
      (item.decision && item.decision !== "proceed") ||
      item.status === "aborted_gate_failed" ||
      item.status === "skipped_budget",
  );
  lines.push("", "## Refused or Escalated (Honest Report)", "");
  if (refused.length === 0) {
    lines.push("No items were refused or escalated.");
  } else {
    for (const item of refused) {
      const reason = item.decision && item.decision !== "proceed" ? item.decision : item.status;
      lines.push(`- **#${item.number} ${item.title || ""}** — ${reason}`);
    }
  }

  lines.push("", "## Cost", "", "**Total Cost: $0.00** — all models ran on the OpenRouter `:free` tier and videos rendered locally with HyperFrames.", "");
  return lines.join("\n");
}

export async function generateMorningReport({
  config,
  logger,
  state,
  date = new Date().toISOString().slice(0, 10),
  renderVideoImpl = renderVideo,
  fsImpl = fs,
}) {
  const reportsDir = config.paths.reports;
  await fsImpl.promises.mkdir(reportsDir, { recursive: true });
  const reportPath = path.join(reportsDir, `morning-report-${date}.md`);
  await fsImpl.promises.writeFile(reportPath, buildMorningReportMarkdown(state), "utf8");

  const videoPath = path.join(reportsDir, `morning-briefing-${date}.mp4`);
  const storyboard = buildReportStoryboard(state);
  const video = await renderVideoImpl({
    config,
    logger,
    storyboard,
    title: "NightShift Morning Briefing",
    subtitle: `${state.shiftId || "Night Shift"} · ${state.processed?.length || 0} item(s)`,
    footer: "Total Cost: $0.00",
    outputPath: videoPath,
  });
  return { reportPath, videoPath: video.outputPath };
}
