import {
  existsSync,
  lstatSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../bronze/bronze";
import { loggedEventIds } from "../bronze/events";
import { palHome, paths, platform } from "../core/paths";
import { formerSettingsPath, SETTINGS_FILE } from "../core/settings";
import { legacyTurnId, legacyTurns } from "../opinions/interaction";
import { readJson, writeJson } from "../targets/json-file";
import { v10ThreadsToProgressTree } from "./migrations/v10-threads-to-progress-tree";

/** Something an older PAL wrote that the current one neither writes nor reads. */
export interface Leftover {
  id: string;
  description: string;
  find(): string[];
  remove(): void;
}

type Json = Record<string, unknown>;

const claudeSettings = () => resolve(platform.claudeDir(), "settings.json");
const everyPalSettingsFile = () =>
  [...new Set([formerSettingsPath(), resolve(palHome(), SETTINGS_FILE)])].filter(
    existsSync
  );

function isPathScopedFileToolRule(rule: string): boolean {
  return /^(?:Grep|Glob)\(/.test(rule);
}

function allowRulesIn(settingsPath: string): string[] {
  const settings = readJson<Json>(settingsPath, {});
  const allow = (settings.permissions as { allow?: unknown } | undefined)?.allow;

  return Array.isArray(allow)
    ? allow.filter((r): r is string => typeof r === "string")
    : [];
}

const claudeAllowRules = () => allowRulesIn(claudeSettings());

const claudeFileToolRules: Leftover = {
  id: "claude-file-tool-rules",
  description:
    "Remove Grep()/Glob() allow rules older templates wrote — Claude Code ignores them and warns on every prompt",
  find: () => claudeAllowRules().filter(isPathScopedFileToolRule),
  remove() {
    const settings = readJson<Json>(claudeSettings(), {});
    const permissions = settings.permissions as { allow: string[] };
    permissions.allow = permissions.allow.filter(
      (rule) => !isPathScopedFileToolRule(rule)
    );
    writeJson(claudeSettings(), settings);
  },
};

const palWrittenFactoryHome = () => resolve(palHome(), "dark-factory");

function pinnedFactoryHome(): string | null {
  const env = (readJson<Json>(claudeSettings(), {}).env ?? {}) as Json;
  const value = env.DARK_FACTORY_HOME;

  return typeof value === "string" && resolve(value) === palWrittenFactoryHome()
    ? value
    : null;
}

function dropClaudeSetting(section: "env" | "enabledPlugins", key: string): void {
  const settings = readJson<Json>(claudeSettings(), {});
  const entries = settings[section] as Json;
  delete entries[key];

  if (Object.keys(entries).length === 0) delete settings[section];
  writeJson(claudeSettings(), settings);
}

const claudeFactoryHomeOverride: Leftover = {
  id: "claude-factory-home-override",
  description:
    "Remove the DARK_FACTORY_HOME PAL wrote into Claude Code settings — the dark factory no longer ships",
  find: () => (pinnedFactoryHome() ? ["env.DARK_FACTORY_HOME"] : []),
  remove: () => dropClaudeSetting("env", "DARK_FACTORY_HOME"),
};

const FACTORY_PLUGIN = "dark-factory@pal";

function listsFactoryPlugin(): boolean {
  const plugins = readJson<Json>(claudeSettings(), {}).enabledPlugins as Json | undefined;

  return plugins?.[FACTORY_PLUGIN] !== undefined;
}

const claudeFactoryPlugin: Leftover = {
  id: "claude-dark-factory-plugin",
  description:
    "Remove the dark-factory plugin from Claude Code settings — PAL's marketplace no longer lists it",
  find: () => (listsFactoryPlugin() ? [`enabledPlugins.${FACTORY_PLUGIN}`] : []),
  remove: () => dropClaudeSetting("enabledPlugins", FACTORY_PLUGIN),
};

function startupFiles(settingsFile: string): string[] {
  const settings = readJson<Json>(settingsFile, {});
  const files = (settings.loadAtStartup as { files?: unknown } | undefined)?.files;

  return Array.isArray(files)
    ? files.filter((f): f is string => typeof f === "string")
    : [];
}

const isProjectsFile = (file: string) => file.endsWith("PROJECTS.md");

const loadsProjectsFile = (settingsFile: string) =>
  startupFiles(settingsFile).some(isProjectsFile);

function stopLoadingProjectsFile(settingsFile: string): void {
  const settings = readJson<Json>(settingsFile, {});
  const startup = settings.loadAtStartup as { files: string[] };
  startup.files = startup.files.filter((file) => !isProjectsFile(file));
  writeJson(settingsFile, settings);
}

const startupProjectsFile: Leftover = {
  id: "startup-projects-md",
  description:
    "Stop loading PROJECTS.md at startup — projects moved to the project store",
  find: () =>
    everyPalSettingsFile().flatMap((file) =>
      startupFiles(file)
        .filter(isProjectsFile)
        .map((entry) => `${file}: ${entry}`)
    ),
  remove() {
    everyPalSettingsFile().filter(loadsProjectsFile).forEach(stopLoadingProjectsFile);
  },
};

const oldOpencodePlugin = () =>
  resolve(platform.opencodeDir(), "plugins", "pai-plugin.ts");

const opencodePluginOldName: Leftover = {
  id: "opencode-pai-plugin",
  description: "Remove the opencode plugin under its old name, pai-plugin.ts",
  find: () => (existsSync(oldOpencodePlugin()) ? [oldOpencodePlugin()] : []),
  remove: () => unlinkSync(oldOpencodePlugin()),
};

const oldCopilotInstructions = () =>
  resolve(platform.copilotDir(), "copilot-instructions.md");

function linksToAgentsMd(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink() && readlinkSync(path).includes("AGENTS.md");
  } catch {
    return false;
  }
}

const copilotInstructionsLink: Leftover = {
  id: "copilot-instructions-link",
  description:
    "Remove the copilot-instructions.md link to AGENTS.md — Copilot now reads PAL's own instruction files",
  find: () =>
    linksToAgentsMd(oldCopilotInstructions()) ? [oldCopilotInstructions()] : [],
  remove: () => unlinkSync(oldCopilotInstructions()),
};

const opencodeConfig = () => resolve(platform.opencodeDir(), "config.json");

function opencodeInstructions(): string[] {
  const instructions = readJson<Json>(opencodeConfig(), {}).instructions;

  return Array.isArray(instructions)
    ? instructions.filter((i): i is string => typeof i === "string")
    : [];
}

interface RetiredContextSource {
  id: string;
  name: string;
  slug: string;
  digest: () => string;
}

function retiredContextSource(source: RetiredContextSource): Leftover {
  const copies = () =>
    [
      resolve(platform.cursorDir(), "rules", `pal-${source.slug}.mdc`),
      resolve(
        platform.copilotDir(),
        "instructions",
        `pal-${source.slug}.instructions.md`
      ),
      resolve(platform.antigravityPluginDir(), "rules", `pal-${source.slug}.md`),
    ].filter((path) => existsSync(path));
  const opencodeLoadsIt = () => opencodeInstructions().includes(source.digest());

  return {
    id: source.id,
    description: `Stop loading the ${source.name} into Cursor, Copilot, Antigravity and opencode — PAL no longer writes it`,
    find: () => [
      ...copies(),
      ...(opencodeLoadsIt() ? [`${opencodeConfig()}#instructions`] : []),
    ],
    remove() {
      for (const path of copies()) unlinkSync(path);

      if (!opencodeLoadsIt()) return;
      const config = readJson<Json>(opencodeConfig(), {});
      config.instructions = opencodeInstructions().filter((i) => i !== source.digest());
      writeJson(opencodeConfig(), config);
    },
  };
}

const failuresDigestContext = retiredContextSource({
  id: "failures-digest-context",
  name: "failures digest",
  slug: "failures",
  digest: () => resolve(paths.memory(), "learning", "failures-digest.md"),
});

const selfModelContext = retiredContextSource({
  id: "self-model-context",
  name: "self-model",
  slug: "self-model",
  digest: () => resolve(paths.memory(), "self-model", "current.md"),
});

const wisdomContext = retiredContextSource({
  id: "wisdom-context",
  name: "wisdom digest",
  slug: "wisdom",
  digest: () => resolve(paths.memory(), "wisdom", "context.md"),
});

const RETIRED_VERBS = [
  "relationship-note",
  "wisdom-frame",
  "handoff-note",
  "thread",
  "algorithm-reflect",
  "algorithm-synthesize",
  "analyze",
  "synthesize",
];

const isRetiredVerbRule = (rule: string) =>
  RETIRED_VERBS.some(
    (verb) => rule === `Bash(pal cli ${verb} *)` || rule === `command(pal cli ${verb})`
  );

const settingsWithRetiredVerbs = () =>
  [claudeSettings(), platform.antigravitySettings()].filter((path) =>
    allowRulesIn(path).some(isRetiredVerbRule)
  );

const retiredVerbRules: Leftover = {
  id: "retired-verb-rules",
  description: `Remove the allow rules for the verbs ${RETIRED_VERBS.join(", ")} — those commands are gone`,
  find: () =>
    settingsWithRetiredVerbs().flatMap((path) =>
      allowRulesIn(path).filter(isRetiredVerbRule)
    ),
  remove() {
    for (const path of settingsWithRetiredVerbs()) {
      const settings = readJson<Json>(path, {});
      const permissions = settings.permissions as { allow: string[] };
      permissions.allow = permissions.allow.filter((rule) => !isRetiredVerbRule(rule));
      writeJson(path, settings);
    }
  },
};

function retiredDoc(id: string, name: string, why: string): Leftover {
  const doc = () => resolve(palHome(), "docs", name);

  return {
    id,
    description: `Remove ${name} — ${why}`,
    find: () => (existsSync(doc()) ? [doc()] : []),
    remove: () => unlinkSync(doc()),
  };
}

const opinionTrackingDocCopy = retiredDoc(
  "opinion-tracking-doc",
  "OPINION_TRACKING.md",
  "it described the opinion skill, which no longer ships"
);

const algorithmDocCopy = retiredDoc(
  "algorithm-doc",
  "ALGORITHM.md",
  "its steps gave way to the conditions of finished work in the agent's instructions"
);

const debugLog = () => resolve(paths.debug(), "debug.log");

const debugLogPrev: Leftover = {
  id: "debug-log-prev",
  description: "Rename the old single rotated debug log, debug.log.prev, to debug.log.1",
  find: () => (existsSync(`${debugLog()}.prev`) ? [`${debugLog()}.prev`] : []),
  remove() {
    const prev = `${debugLog()}.prev`;

    if (existsSync(`${debugLog()}.1`)) unlinkSync(prev);
    else renameSync(prev, `${debugLog()}.1`);
  },
};

const CACHES_MOVED_OUT_OF_STATE = [
  "update-available.json",
  "environment.json",
  "skill-index.json",
  "nudges-shown.json",
  "collect-last-run",
  "agenda.json",
  "goal-links.json",
  "counts.json",
];

const oldStateCache = (name: string) => resolve(paths.formerState(), name);
const oldRunModeFolder = () => resolve(paths.formerState(), "run-mode");

function isEmptyFolder(dir: string): boolean {
  return existsSync(dir) && lstatSync(dir).isDirectory() && readdirSync(dir).length === 0;
}

function keepNewestCacheCopy(name: string): void {
  const old = oldStateCache(name);
  const current = resolve(paths.cache(), name);

  if (existsSync(current)) unlinkSync(old);
  else renameSync(old, current);
}

const cachesInState: Leftover = {
  id: "caches-in-state",
  description:
    "Move machine-local caches from memory/state to ~/.pal/cache, so export stops carrying them to other machines",
  find: () => [
    ...CACHES_MOVED_OUT_OF_STATE.map(oldStateCache).filter((path) => existsSync(path)),
    ...(isEmptyFolder(oldRunModeFolder()) ? [oldRunModeFolder()] : []),
  ],
  remove() {
    for (const name of CACHES_MOVED_OUT_OF_STATE) {
      if (existsSync(oldStateCache(name))) keepNewestCacheCopy(name);
    }

    if (isEmptyFolder(oldRunModeFolder())) rmdirSync(oldRunModeFolder());
  },
};

const DEAD_STATE_FILES = ["last-handoff.json", "signal-cache.json", "synthesis.json"];
const DEAD_EMPTY_FOLDERS = ["memory/content"];
const OLD_TOKEN_USAGE = "memory/signals/token-usage.jsonl";

const pendingFailureFiles = () =>
  existsSync(paths.formerState())
    ? readdirSync(paths.formerState())
        .filter((name) => /^pending-failure(\..+)?\.json$/.test(name))
        .map((name) => resolve(paths.formerState(), name))
    : [];

const threadsMovedToTree = () => !v10ThreadsToProgressTree.check().pending;
const oldThreads = () => resolve(paths.formerState(), "threads.jsonl");

function deadFiles(): string[] {
  return [
    ...DEAD_STATE_FILES.map((name) => resolve(paths.formerState(), name)),
    ...pendingFailureFiles(),
    resolve(palHome(), OLD_TOKEN_USAGE),
    resolve(paths.cache(), "algorithm-runs.json"),
    resolve(paths.cache(), "synthesis.json"),
    resolve(paths.state(), "algorithm-review.json"),
    resolve(paths.state(), "captured-learnings.json"),
    resolve(paths.state(), "last-analyze.json"),
    ...(threadsMovedToTree() ? [oldThreads()] : []),
  ].filter((path) => existsSync(path));
}

const deadFolders = () =>
  DEAD_EMPTY_FOLDERS.map((folder) => resolve(palHome(), folder)).filter(isEmptyFolder);

const deadStateFiles: Leftover = {
  id: "dead-state-files",
  description:
    "Remove files no PAL reads any more: the old handoff, signal cache, pending failures, token usage, the threads the progress tree took over, the ALGORITHM run cache silver replaced, the marks of the last algorithm review and learning analysis, the count of summarized sessions, the rating averages, and the empty content folder",
  find: () => [...deadFiles(), ...deadFolders()],
  remove() {
    for (const path of deadFiles()) unlinkSync(path);

    for (const folder of deadFolders()) rmdirSync(folder);
  },
};

const RETIRED_LEARNED_STORES = [
  "memory/relationship/reflections",
  "memory/self-model",
  "memory/learning/session",
  "memory/learning/failures-digest.md",
  "memory/learning/.retrieval-index.json",
];
const oldRelationship = () => resolve(palHome(), "memory/relationship");

const dailyRelationshipNotes = () =>
  existsSync(oldRelationship())
    ? readdirSync(oldRelationship())
        .filter((name) => /^\d{4}-\d{2}$/.test(name))
        .map((name) => resolve(oldRelationship(), name))
    : [];

function everyLegacyTurnInBronze(): boolean {
  if (!existsSync(storeLocation("events"))) return false;
  const logged = loggedEventIds();

  return legacyTurns().every((turn) => logged.has(legacyTurnId(turn)));
}

const legacyTurnsCarriedOver = () =>
  existsSync(paths.legacyTurns()) && everyLegacyTurnInBronze()
    ? [paths.legacyTurns()]
    : [];

function retiredLearnedPaths(): string[] {
  return [
    ...RETIRED_LEARNED_STORES.map((path) => resolve(palHome(), path)),
    ...dailyRelationshipNotes(),
  ].filter((path) => existsSync(path));
}

const retiredLearnedStores: Leftover = {
  id: "retired-learned-stores",
  description:
    "Remove learned stores no PAL writes or reads any more: relationship notes and reflections, the self-model, session learnings, the failures digest, the retrieval index, and the old turns once the event log holds every one",
  find: () => [...retiredLearnedPaths(), ...legacyTurnsCarriedOver()],
  remove() {
    for (const path of [...retiredLearnedPaths(), ...legacyTurnsCarriedOver()])
      rmSync(path, { recursive: true });
  },
};

export const LEFTOVERS: Leftover[] = [
  claudeFileToolRules,
  claudeFactoryHomeOverride,
  claudeFactoryPlugin,
  startupProjectsFile,
  opencodePluginOldName,
  copilotInstructionsLink,
  failuresDigestContext,
  selfModelContext,
  wisdomContext,
  retiredVerbRules,
  opinionTrackingDocCopy,
  algorithmDocCopy,
  debugLogPrev,
  cachesInState,
  deadStateFiles,
  retiredLearnedStores,
];
