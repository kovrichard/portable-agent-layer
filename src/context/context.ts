/**
 * Shared context builders for session startup.
 * Used by LoadContext.ts (Claude Code) and the opencode plugin.
 */

import { existsSync, readFileSync } from "node:fs";
import type { AgentName } from "../core/agent-registry";
import { palHome, toPath } from "../core/paths";
import { sessionDir } from "../core/session-dir";
import * as settings from "../core/settings";
import { localNowLine } from "../core/wall-clock";
import { opinionsContext } from "../opinions/adaptation-rules";
import { lastWorkedOnTitles } from "../progress/last-worked-on";
import {
  loadCompactedProgressContext,
  loadProgressTreeContext,
} from "../progress/progress-tree-context";
import {
  loadActiveProjectsContext,
  loadCurrentProjectContext,
} from "../progress/projects-context";
import { awaitingNotice } from "../team/awaiting";
import { readHealthNotice } from "../usage/health-cache";
import { advisorCallingRule } from "./advisor-rule";
import { dueNudgeSections } from "./daily-nudge";
import { honeytokenNote } from "./honeytoken-note";
import { scopeRules } from "./mode";
import { projectOpinions } from "./project-opinions";
import { loadSteeringRules } from "./semi-static";

/** Load and concatenate loadAtStartup files */
function loadStartupFiles(): string {
  const files = settings.startupFiles();
  if (files.length === 0) return "";

  const sections: string[] = [];

  for (const file of files) {
    const resolved = toPath(file);
    if (!existsSync(resolved)) continue;

    try {
      const content = readFileSync(resolved, "utf-8").trim();
      if (content) sections.push(content);
    } catch {
      /* skip unreadable files */
    }
  }

  return sections.join("\n\n---\n\n");
}

function healthNoticeSection(): string {
  const notice = readHealthNotice();

  return notice
    ? `## PAL notice\n${notice}. Tell the user once in this session, and point them to \`pal cli doctor\` for what to run and why.`
    : "";
}

function wrapReminder(parts: string[]): string {
  if (parts.length === 0) return "";

  return ["<system-reminder>", localNowLine(), ...parts, "</system-reminder>"].join("\n");
}

/**
 * After a compaction the summary already carries the conversation, so only the
 * mode's scope rules, the project's opinions and where the work stands come
 * back: the active node and the project this session is in.
 */
function compactedReminder(cwd: string, sessionId?: string): string {
  const project = settings.isEnabled("projects") ? loadCurrentProjectContext(cwd) : "";
  const parts = [
    scopeRules(cwd),
    projectOpinions(cwd),
    healthNoticeSection(),
    loadCompactedProgressContext(cwd, sessionId),
    project,
    advisorCallingRule(),
  ];

  return wrapReminder(parts.filter(Boolean));
}

/**
 * Agent targets — determines which context sections are skipped due to native loading.
 * Codex has no native include for them, so its reminder carries them.
 */
export type AgentTarget = Extract<
  AgentName,
  "claude" | "opencode" | "cursor" | "copilot" | "codex"
>;

/**
 * Build the <system-reminder> content for the AI.
 *
 * Static context (TELOS, setup prompt) lives in AGENTS.md / CLAUDE.md and is
 * loaded natively by Claude Code / opencode. This injects dynamic context only —
 * things that change per-session and can't live in a static file.
 *
 * opts.agent — agent target; Claude Code skips semi-static sections (opinions,
 * steering) that load natively via @imports in CLAUDE.md.
 * opts.cwd — the session's folder, for a process that serves sessions of several.
 */
export function buildSystemReminder(
  opts: { agent?: AgentTarget; sessionId?: string; lean?: boolean; cwd?: string } = {}
): string {
  const { cwd = sessionDir() } = opts;

  if (opts.lean) return compactedReminder(cwd, opts.sessionId);
  // Semi-static sections loaded natively via @imports (Claude Code) or
  // instructions[] (opencode). Skip them from hook output for those agents.
  const skipSemiStatic =
    opts.agent === "claude" ||
    opts.agent === "opencode" ||
    opts.agent === "cursor" ||
    opts.agent === "copilot";

  const startup = loadStartupFiles();
  const activeProjects = settings.isEnabled("projects")
    ? loadActiveProjectsContext(cwd, lastWorkedOnTitles())
    : "";
  const opinions =
    !skipSemiStatic && settings.isEnabled("opinions") ? opinionsContext() : "";
  const steering = skipSemiStatic ? "" : loadSteeringRules();
  const progressTree = loadProgressTreeContext(cwd, opts.sessionId);
  const dueNudges = opts.agent === "cursor" ? dueNudgeSections() : [];
  const parts = [
    scopeRules(cwd),
    projectOpinions(cwd),
    healthNoticeSection(),
    awaitingNotice(palHome()),
  ].filter(Boolean);

  if (startup) parts.push(startup);

  if (progressTree) parts.push(progressTree);
  parts.push(...dueNudges);

  if (opinions) parts.push(opinions);

  if (activeProjects) parts.push(activeProjects);

  if (steering) parts.push(steering);
  const advisorRule = advisorCallingRule();

  if (advisorRule) parts.push(advisorRule);
  const decoy = honeytokenNote();

  if (decoy) parts.push(decoy);

  return wrapReminder(parts);
}
