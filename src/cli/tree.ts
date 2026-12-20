/**
 * Every `pal cli` command, as one tree. The commands whose code lives in
 * index.ts arrive as handlers, because index.ts routes on import and so can
 * never be imported by a test that walks this tree.
 */

import { AGENT_NAMES, AGENT_REGISTRY } from "../core/agent-registry";
import {
  type Group,
  group,
  type Leaf,
  leaf,
  type OptionSpec,
  type OptionSpecs,
} from "../tools/lib/command";
import { adviseCommand } from "./advise";
import { algorithmRunCommand } from "./algorithm-run";
import { authCommand } from "./auth";
import { backupsCommand } from "./backups";
import { builtinTools } from "./builtin-tools";
import { calibrateCommand } from "./calibrate";
import { compactionCommand } from "./compaction";
import { contentCommand } from "./content";
import { contextCommand } from "./context";
import { correctionCommand } from "./correction";
import { costCommand } from "./cost";
import { envCommand } from "./env";
import { eventsCommand } from "./events";
import { evidenceCommand } from "./evidence";
import { honeytokenCommand } from "./honeytoken";
import { identityCommand } from "./identity";
import { inferCommand } from "./infer";
import { judgeCommand } from "./judge";
import { knowledgeCommand } from "./knowledge";
import { ledgerCommand } from "./ledger-command";
import { runMigrate } from "./migrate";
import { patternsCommand } from "./patterns";
import { telosCommand, timezoneCommand } from "./personal-context";
import { privacyCheckLeaf } from "./privacy";
import { progressCommand } from "./progress";
import { reportCommand } from "./report";
import { ruleCommand } from "./rule";
import { minimumCommand, timeboxCommand, unattendedCommand } from "./run-mode";
import { scheduleCommand } from "./schedule";
import { screenCommand } from "./screen";
import { serverCommand } from "./server";
import { settingsCommand } from "./settings-command";
import { silverCommand } from "./silver";
import { skillCommand } from "./skill";
import { subagentCommand } from "./subagent";
import { syncCommand } from "./sync";
import { teamCommand } from "./team";
import { telemetryCommand } from "./telemetry";
import { usageCommand } from "./usage";
import { worktreeCommand } from "./worktree";
import { wrappedCommand } from "./wrapped";

type Handler = Leaf["run"];
export type DebugState = "on" | "off" | "status";

export interface AdminHandlers {
  init: Handler;
  install: Handler;
  uninstall: Handler;
  update: Handler;
  export: Handler;
  import: Handler;
  status: Handler;
  doctor: Handler;
  debug(state: DebugState): void;
  version: Handler;
}

const ENVIRONMENT = `Environment:
  PAL_HOME          Override user state directory (default: ~/.pal or repo root)
  PAL_PKG           Override package root
  PAL_CLAUDE_DIR    Override Claude config dir (default: ~/.claude)
  PAL_OPENCODE_DIR  Override opencode config dir (default: ~/.config/opencode)
  PAL_CURSOR_DIR    Override Cursor config dir (default: ~/.cursor)
  PAL_COPILOT_DIR   Override Copilot config dir (default: ~/.copilot)
  PAL_CODEX_DIR     Override Codex config dir (default: ~/.codex)
  PAL_GEMINI_DIR    Override Antigravity's Gemini dir (default: ~/.gemini)
  PAL_AGENTS_DIR    Override agents dir (default: ~/.agents)`;

const ROOT_DETAILS = `Running pal with no arguments starts the first installed agent, in this order: Claude Code, Codex, Cursor CLI, Copilot CLI, opencode, Antigravity CLI. Claude Code sessions print a summary on exit.

Every command, its arguments and its options: https://pal.konvert7.com/docs/cli

${ENVIRONMENT}`;

const UPDATE_DETAILS = `Install asks once whether PAL updates on its own. If it does, a closing session checks for a release at most once an hour and installs it, so opening PAL is never slowed; a failed update waits a day before it retries. The switch is in the control room under Settings → Updates.

On a repo install, an update waits while the clone has uncommitted changes.

After --canary, plain update, auto-update and the update notice follow the canary channel until --stable switches back. No update installs a version older than the one you have, and a new major version is installed only with --major; the update notice and the status line say when one is out.`;

function agentOptions(verb: string): OptionSpecs {
  const perAgent = AGENT_NAMES.map((agent): [string, OptionSpec] => [
    agent,
    { type: "boolean", description: `${verb} ${AGENT_REGISTRY[agent].label}` },
  ]);

  return {
    ...Object.fromEntries(perAgent),
    all: { type: "boolean", description: `${verb} every supported agent` },
  };
}

const VERBOSE: OptionSpec = {
  type: "boolean",
  description: "Step-by-step log, and every passing doctor check",
};
const DRY_RUN: OptionSpec = { type: "boolean", description: "Show what would happen" };
const INTO_REAL_AGENTS: OptionSpec = {
  type: "boolean",
  description:
    "With PAL_HOME set elsewhere, still write your real agent folders; without it that is refused",
};

function debugCommand(admin: AdminHandlers): Group {
  const state = (s: DebugState, summary: string) =>
    leaf({ summary, run: () => admin.debug(s) });

  return group({
    summary: "Verbose hook debug logging (persisted)",
    fallback: "status",
    commands: {
      status: state("status", "Show whether it is on, and where it logs"),
      on: state("on", "Turn it on"),
      off: state("off", "Turn it off"),
    },
  });
}

function lifecycleCommands(admin: AdminHandlers): Record<string, Leaf> {
  return {
    init: leaf({
      summary: "Scaffold PAL home and install (default: every installed agent)",
      options: {
        ...agentOptions("Install into"),
        verbose: VERBOSE,
        "into-real-agents": INTO_REAL_AGENTS,
      },
      run: admin.init,
    }),
    install: leaf({
      summary:
        "Register hooks and skills (default: every installed agent), then run the doctor",
      options: {
        ...agentOptions("Install into"),
        verbose: VERBOSE,
        "into-real-agents": INTO_REAL_AGENTS,
      },
      run: admin.install,
    }),
    uninstall: leaf({
      summary: "Remove hooks and skills (default: every agent)",
      options: {
        ...agentOptions("Uninstall from"),
        "into-real-agents": INTO_REAL_AGENTS,
      },
      run: admin.uninstall,
    }),
    update: leaf({
      summary: "Update PAL (git pull or bun add -g)",
      details: UPDATE_DETAILS,
      options: {
        canary: {
          type: "boolean",
          description:
            "Switch to the canary channel: this and every later update installs prereleases",
        },
        stable: {
          type: "boolean",
          description: "Switch back to the stable channel",
        },
        major: {
          type: "boolean",
          description:
            "Install a new major release; without it, updates stay within this major",
        },
      },
      run: admin.update,
    }),
  };
}

function stateTransferCommands(admin: AdminHandlers): Record<string, Leaf> {
  return {
    export: leaf({
      summary: "Export your state to a zip",
      args: "[path]",
      options: { "dry-run": DRY_RUN },
      run: admin.export,
    }),
    import: leaf({
      summary: "Merge your state from a zip (default: the newest export or backup)",
      args: "[path]",
      options: {
        "dry-run": DRY_RUN,
        overwrite: { type: "boolean", description: "Replace instead of merging" },
      },
      run: admin.import,
    }),
  };
}

function maintenanceCommands(admin: AdminHandlers): Record<string, Leaf> {
  return {
    status: leaf({ summary: "Show PAL configuration", run: admin.status }),
    doctor: leaf({
      summary: "Find what is wrong and how to fix it; exits 1 on any failure",
      options: {
        verbose: { type: "boolean", description: "Show passing checks too" },
        json: { type: "boolean", description: "Machine-readable output" },
        "probe-inference": {
          type: "boolean",
          description: "Also fire a real inference call per route (costs tokens)",
        },
        probe: { type: "boolean", description: "Same as --probe-inference" },
      },
      run: admin.doctor,
    }),
    migrate: leaf({
      summary: "Run pending data migrations, or the one named",
      details: "A migration never deletes your data.",
      args: "[id]",
      options: {
        list: { type: "boolean", description: "List pending and done migrations" },
        "dry-run": DRY_RUN,
        undo: { type: "string", description: "Undo a migration that supports it, by id" },
        force: {
          type: "boolean",
          description: "Run a named move even though PAL looks busy",
        },
      },
      run: ({ argv }) => runMigrate(argv),
    }),
  };
}

function adminCommands(admin: AdminHandlers): Record<string, Leaf | Group> {
  return {
    ...lifecycleCommands(admin),
    ...stateTransferCommands(admin),
    ...maintenanceCommands(admin),
  };
}

function usageCommands(): Record<string, Leaf | Group> {
  return {
    usage: usageCommand,
    cost: costCommand,
    context: contextCommand,
    wrapped: wrappedCommand,
  };
}

/** What the user states about themselves and how PAL behaves for them. */
const preferenceCommands = {
  telos: telosCommand,
  timezone: timezoneCommand,
  telemetry: telemetryCommand,
  settings: settingsCommand,
};

/** Commands that ask a model for PAL or for programs outside it. */
const modelCallCommands = {
  advise: adviseCommand,
  infer: inferCommand,
  judge: judgeCommand,
  screen: screenCommand,
};

/** Memory shared beyond this machine: the person's own machines, then the team. */
const sharingCommands = {
  sync: syncCommand,
  team: teamCommand,
  privacy: group({
    summary: "Keep personal names out of what you share",
    commands: { check: privacyCheckLeaf },
  }),
};

/** What PAL keeps on this machine alone: its backups and the agents' raw transcripts. */
const localStoreCommands = {
  backups: backupsCommand,
  content: contentCommand,
};

export function cliTree(admin: AdminHandlers): Group {
  return group({
    summary: "Admin commands for the Portable Agent Layer",
    aliases: { "-v": "version", "--version": "version" },
    details: ROOT_DETAILS,
    commands: {
      ...adminCommands(admin),
      ...usageCommands(),
      env: envCommand,
      report: reportCommand,
      ...sharingCommands,
      auth: authCommand,
      patterns: patternsCommand,
      ...localStoreCommands,
      events: eventsCommand,
      silver: silverCommand,
      evidence: evidenceCommand,
      ...modelCallCommands,
      actor: identityCommand("actor"),
      machine: identityCommand("machine"),
      ...preferenceCommands,
      knowledge: knowledgeCommand,
      ledger: ledgerCommand,
      honeytoken: honeytokenCommand,
      rule: ruleCommand,
      calibrate: calibrateCommand,
      correction: correctionCommand,
      compaction: compactionCommand,
      "algorithm-run": algorithmRunCommand,
      progress: progressCommand,
      timebox: timeboxCommand,
      unattended: unattendedCommand,
      minimum: minimumCommand,
      schedule: scheduleCommand,
      server: serverCommand,
      skill: skillCommand,
      subagent: subagentCommand,
      worktree: worktreeCommand,
      ...builtinTools,
      debug: debugCommand(admin),
      version: leaf({ summary: "Print the installed PAL version", run: admin.version }),
    },
  });
}

export function inertAdmin(): AdminHandlers {
  return new Proxy({} as AdminHandlers, { get: () => () => undefined });
}
