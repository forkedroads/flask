import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runCommand } from "../process.mjs";

function round1(value) {
  return Math.round(value * 10) / 10;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function redistribute(durations, target, minDur, maxDur) {
  let diff = round1(target - sum(durations));
  let guard = 0;
  while (Math.abs(diff) > 0.05 && guard < 60) {
    for (let i = 0; i < durations.length && Math.abs(diff) > 0.05; i += 1) {
      const room = diff > 0 ? maxDur - durations[i] : durations[i] - minDur;
      if (room <= 0) continue;
      const delta = Math.sign(diff) * Math.min(Math.abs(diff), room);
      durations[i] = round1(durations[i] + delta);
      diff = round1(target - sum(durations));
    }
    guard += 1;
  }
}

export function fitDurations(durations, targetMin, targetMax) {
  const minDur = 3;
  const maxDur = 20;
  let fitted = durations.map((value) => clamp(round1(value), minDur, maxDur));
  const total = sum(fitted);
  if (total < targetMin && total > 0) {
    const factor = targetMin / total;
    fitted = fitted.map((value) => clamp(round1(value * factor), minDur, maxDur));
    redistribute(fitted, targetMin, minDur, maxDur);
  } else if (total > targetMax && total > 0) {
    const factor = targetMax / total;
    fitted = fitted.map((value) => clamp(round1(value * factor), minDur, maxDur));
    redistribute(fitted, targetMax, minDur, maxDur);
  }
  return fitted;
}

function fallbackScenes(title) {
  return [
    {
      title: String(title || "NightShift Video Overview"),
      badge: "NIGHTSHIFT",
      durationSec: 15,
      bullets: ["Automated analysis completed.", "See the GitHub comment for full details."],
    },
    {
      title: "Next Steps",
      badge: "REVIEW",
      durationSec: 15,
      bullets: ["A human maintainer should review the posted findings.", "Total cost: $0.00"],
    },
  ];
}

export function normalizeStoryboard(scenes, config, fallbackTitle = "NightShift Video Overview") {
  const targetMin = config?.video?.targetMinSec ?? 30;
  const targetMax = config?.video?.targetMaxSec ?? 45;
  const list = Array.isArray(scenes) && scenes.length >= 2 ? scenes.slice(0, 6) : fallbackScenes(fallbackTitle);
  const normalized = list.map((scene, index) => {
    const bullets =
      Array.isArray(scene?.bullets) && scene.bullets.length > 0
        ? scene.bullets.map((b) => String(b)).filter((b) => b.trim().length > 0)
        : ["No details provided."];
    const duration = Number(scene?.durationSec ?? 8);
    return {
      title: String(scene?.title || `Scene ${index + 1}`),
      badge: String(scene?.badge || "NIGHTSHIFT"),
      bullets: bullets.length > 0 ? bullets : ["No details provided."],
      codeSnippet: typeof scene?.codeSnippet === "string" && scene.codeSnippet.trim() ? scene.codeSnippet : null,
      durationSec: Number.isFinite(duration) ? duration : 8,
    };
  });
  const fitted = fitDurations(
    normalized.map((scene) => scene.durationSec),
    targetMin,
    targetMax,
  );
  const scenesOut = normalized.map((scene, index) => ({ ...scene, durationSec: fitted[index] }));
  return { scenes: scenesOut, totalDurationSec: round1(sum(fitted)) };
}

function sceneStarts(scenes) {
  let cursor = 0;
  return scenes.map((scene) => {
    const start = round1(cursor);
    cursor += scene.durationSec;
    return start;
  });
}

function renderScene(scene, index, total, start, safeMode) {
  const bullets = scene.bullets
    .map((bullet) => `<li>${escapeHtml(bullet)}</li>`)
    .join("\n        ");
  const code =
    !safeMode && scene.codeSnippet
      ? `\n        <pre class="code"><code>${escapeHtml(scene.codeSnippet)}</code></pre>`
      : "";
  return `      <section id="scene-${index}" class="clip scene${safeMode ? " safe" : ""}" data-start="${start}" data-duration="${scene.durationSec}" data-track-index="0">
        <span class="badge">${escapeHtml(scene.badge)}</span>
        <span class="counter">${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}</span>
        <h1>${escapeHtml(scene.title)}</h1>
        <ul>
        ${bullets}
        </ul>${code}
      </section>`;
}

const BASE_CSS = `
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #0b1020; }
    #stage { position: relative; width: 1280px; height: 720px; overflow: hidden; background: #0b1020; color: #f8fafc; font-family: Inter, Helvetica, Arial, sans-serif; }
    .scene { position: absolute; inset: 0; padding: 120px 72px 76px; display: flex; flex-direction: column; justify-content: center; gap: 22px; background: linear-gradient(135deg, #0b1020 0%, #111827 55%, #0f172a 100%); }
    .badge { position: absolute; top: 48px; left: 72px; display: inline-block; padding: 8px 18px; border-radius: 999px; background: #1d4ed8; color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: 0.08em; }
    .counter { position: absolute; top: 54px; right: 72px; font-size: 20px; color: #cbd5e1; font-weight: 600; }
    h1 { margin: 0; font-size: 54px; line-height: 1.1; color: #ffffff; font-weight: 800; }
    ul { margin: 0; padding-left: 30px; display: flex; flex-direction: column; gap: 12px; }
    li { font-size: 28px; line-height: 1.3; color: #e2e8f0; }
    .code { margin: 0; padding: 18px 22px; background: #020617; color: #a5f3fc; border: 1px solid #334155; border-radius: 12px; font-family: Menlo, monospace; font-size: 20px; line-height: 1.35; white-space: pre-wrap; }
    .footer { position: absolute; left: 72px; right: 72px; bottom: 22px; font-size: 20px; color: #cbd5e1; display: flex; justify-content: space-between; }
    .scene.safe { background: #0b1020; }
    .scene.safe h1 { font-size: 48px; }
    .scene.safe li { font-size: 26px; }
`;

function timelineScript(scenes, starts, totalDuration) {
  const tweens = scenes
    .map((scene, index) => {
      const start = starts[index];
      return [
        `      tl.fromTo("#scene-${index} h1", { opacity: 0, x: -28 }, { opacity: 1, x: 0, duration: 0.5, ease: "power2.out" }, ${start + 0.1});`,
        `      tl.fromTo("#scene-${index} li", { opacity: 0, x: 24 }, { opacity: 1, x: 0, duration: 0.45, stagger: 0.15, ease: "power2.out" }, ${start + 1.0});`,
      ].join("\n");
    })
    .join("\n");
  return `    (function () {
      var totalDuration = ${totalDuration};
      if (typeof gsap !== "undefined") {
        var tl = gsap.timeline({ paused: true });
${tweens}
        window.__timelines = window.__timelines || {};
        window.__timelines.nightshift = tl;
      } else {
        var fallback = { seek: function () {}, duration: function () { return totalDuration; }, totalDuration: function () { return totalDuration; } };
        window.__timelines = window.__timelines || {};
        window.__timelines.nightshift = fallback;
      }
    })();`;
}

export function buildCompositionHtml({
  title = "NightShift Video Overview",
  subtitle = "",
  footer = "",
  storyboard,
  totalDurationSec,
  safeMode = false,
}) {
  const scenes = storyboard;
  const starts = sceneStarts(scenes);
  const total = totalDurationSec ?? round1(sum(scenes.map((scene) => scene.durationSec)));
  const sections = scenes.map((scene, index) => renderScene(scene, index, scenes.length, starts[index], safeMode)).join("\n");
  const footerHtml = footer
    ? `\n      <div class="footer"><span>${escapeHtml(subtitle || title)}</span><span>${escapeHtml(footer)}</span></div>`
    : "";
  const script = safeMode
    ? ""
    : `\n    <script src="https://cdn.jsdelivr.net/npm/gsap@3/dist/gsap.min.js"></script>\n    <script>\n${timelineScript(scenes, starts, total)}\n    </script>`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>${BASE_CSS}    </style>
  </head>
  <body>
    <div id="stage" data-composition-id="nightshift" data-start="0" data-width="1280" data-height="720" data-duration="${total}">
${sections}${footerHtml}
    </div>${script}
  </body>
</html>
`;
}

export function buildSafeHtml({ title, subtitle, footer, storyboard, totalDurationSec }) {
  const safeStoryboard = storyboard.map((scene) => ({
    ...scene,
    bullets: scene.bullets.slice(0, 3),
    codeSnippet: null,
  }));
  return buildCompositionHtml({
    title,
    subtitle,
    footer,
    storyboard: safeStoryboard,
    totalDurationSec,
    safeMode: true,
  });
}

export function buildTriageStoryboard(triage, context) {
  const decisionLabels = {
    quarantine_slop: "Quarantined",
    wontfix_out_of_scope: "Won't Fix (Out of Scope)",
    escalate_human: "Escalated to Human",
  };
  const evidence = (triage.evidence || []).slice(0, 4);
  const rationale = triage.rationale || "No additional rationale provided.";
  return [
    {
      title: `Triage: ${decisionLabels[triage.decision] || triage.decision}`,
      badge: "TRIAGE",
      durationSec: 8,
      bullets: [
        `Decision: ${triage.decision}`,
        `Confidence: ${Math.round((Number(triage.confidence) || 0) * 100)}%`,
        `Risk: ${triage.risk || "n/a"}`,
      ],
    },
    {
      title: "Evidence",
      badge: "WHY",
      durationSec: 9,
      bullets: evidence.length > 0 ? evidence : ["No evidence recorded."],
    },
    {
      title: `#${context.number}: ${context.title}`.slice(0, 90),
      badge: "ITEM",
      durationSec: 8,
      bullets: [rationale.slice(0, 220), `Author: ${context.author || "unknown"}`],
    },
    {
      title: "Next Step",
      badge: "HUMAN REVIEW",
      durationSec: 7,
      bullets: ["No code changes were attempted automatically.", "A human maintainer should review this item."],
    },
  ];
}

export function buildReportStoryboard(state) {
  const processed = state.processed || [];
  const fixed = processed.filter((item) => item.status === "completed");
  const refused = processed.filter(
    (item) => item.decision && item.decision !== "proceed" || item.status === "aborted_gate_failed" || item.status === "skipped_budget",
  );
  const describe = (item) => `#${item.number} ${item.title || ""} (${item.status || item.decision || "processed"})`.slice(0, 90);
  return [
    {
      title: "Night Shift Morning Briefing",
      badge: "SUMMARY",
      durationSec: 8,
      bullets: [
        `Shift: ${state.shiftId || "night-shift"}`,
        `Items processed: ${processed.length}`,
        `Fixes used: ${state.fixesUsed || 0} / ${state.maxFixesPerShift ?? "n/a"}`,
      ],
    },
    {
      title: "Completed Fixes",
      badge: "FIXED",
      durationSec: 9,
      bullets: fixed.length > 0 ? fixed.slice(0, 4).map(describe) : ["No fixes completed this shift."],
    },
    {
      title: "Refused or Escalated",
      badge: "HONEST",
      durationSec: 9,
      bullets: refused.length > 0 ? refused.slice(0, 4).map(describe) : ["No items were refused or escalated."],
    },
    {
      title: "Total Cost: $0.00",
      badge: "COST",
      durationSec: 8,
      bullets: [
        "All models ran on the OpenRouter :free tier.",
        "HyperFrames rendered locally with FFmpeg.",
        "Draft PRs stay in draft for human review.",
      ],
    },
  ];
}

export async function renderVideo({
  config,
  logger,
  storyboard,
  title,
  subtitle = "",
  footer = "",
  outputPath,
  runCommandImpl = runCommand,
  fsImpl = fs,
  tmpRoot = os.tmpdir(),
}) {
  const normalized = normalizeStoryboard(storyboard, config, title);
  const html = buildCompositionHtml({
    title,
    subtitle,
    footer,
    storyboard: normalized.scenes,
    totalDurationSec: normalized.totalDurationSec,
  });
  const safeHtml = buildSafeHtml({
    title,
    subtitle,
    footer,
    storyboard: normalized.scenes,
    totalDurationSec: normalized.totalDurationSec,
  });

  let [cmd, ...baseArgs] = config.video.command;
  if (cmd === "npx" && baseArgs.length === 1 && baseArgs[0] === "hyperframes") {
    const localBin = path.resolve(process.cwd(), "node_modules", ".bin", "hyperframes");
    if (fsImpl.existsSync(localBin)) {
      cmd = localBin;
      baseArgs = [];
    }
  }
  const base = await fsImpl.promises.mkdtemp(path.join(tmpRoot, "nightshift-hf-"));
  const projectDir = path.join(base, "video");
  const logs = [];

  try {
    const init = await runCommandImpl(cmd, [...baseArgs, "init", projectDir, "--skip-skills"], {
      cwd: base,
      env: process.env,
      timeoutMs: 180000,
    });
    logs.push({ step: "init", code: init.code });
    if (init.code !== 0) {
      logger?.warn?.(`hyperframes init failed (${init.code}); continuing with direct index.html.`);
    }

    await fsImpl.promises.mkdir(projectDir, { recursive: true });
    const indexPath = path.join(projectDir, "index.html");
    await fsImpl.promises.writeFile(indexPath, html, "utf8");

    let usedSafe = false;
    const lint = await runCommandImpl(cmd, [...baseArgs, "lint", "."], {
      cwd: projectDir,
      env: process.env,
      timeoutMs: 120000,
    });
    logs.push({ step: "lint", code: lint.code });
    if (lint.code !== 0) {
      logger?.warn?.("hyperframes lint failed; falling back to safe template.");
      usedSafe = true;
      await fsImpl.promises.writeFile(indexPath, safeHtml, "utf8");
      const relint = await runCommandImpl(cmd, [...baseArgs, "lint", "."], {
        cwd: projectDir,
        env: process.env,
        timeoutMs: 120000,
      });
      logs.push({ step: "relint", code: relint.code });
    }

    const check = await runCommandImpl(cmd, [...baseArgs, "check", "--json"], {
      cwd: projectDir,
      env: process.env,
      timeoutMs: 120000,
    });
    logs.push({ step: "check", code: check.code });
    const checkText = `${check.stdout || ""}\n${check.stderr || ""}`;
    const checkUnavailable = /unknown command|not a command|no such command/i.test(checkText);
    if (checkUnavailable) {
      logger?.warn?.("hyperframes check command unavailable; skipping check.");
    } else if (check.code !== 0 && !usedSafe) {
      logger?.warn?.("hyperframes check reported issues; falling back to safe template.");
      usedSafe = true;
      await fsImpl.promises.writeFile(indexPath, safeHtml, "utf8");
      const recheck = await runCommandImpl(cmd, [...baseArgs, "check", "--json"], {
        cwd: projectDir,
        env: process.env,
        timeoutMs: 120000,
      });
      logs.push({ step: "recheck", code: recheck.code });
    }

    const absOut = path.resolve(outputPath);
    await fsImpl.promises.mkdir(path.dirname(absOut), { recursive: true });
    const render = await runCommandImpl(cmd, [...baseArgs, "render", "--output", absOut], {
      cwd: projectDir,
      env: process.env,
      timeoutMs: 600000,
    });
    logs.push({ step: "render", code: render.code });
    if (render.code !== 0) {
      throw new Error(
        `hyperframes render failed (${render.code}): ${(render.stderr || render.stdout || "").slice(0, 500)}`,
      );
    }

    return {
      outputPath: absOut,
      usedSafeTemplate: usedSafe,
      totalDurationSec: normalized.totalDurationSec,
      html: usedSafe ? safeHtml : html,
      logs,
    };
  } finally {
    if (!config.video.keepTemp) {
      await fsImpl.promises.rm(base, { recursive: true, force: true });
    }
  }
}
