import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type AgentType, getActiveAgent } from "../core/agent";
import { logError } from "../core/log";
import { paths } from "../core/paths";
import {
  type AgentLogin,
  type CommandRunner,
  type LoginRead,
  readAgentLogin,
  reportsLoginExpiry,
  systemRunner,
} from "./agent-login";

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function loginCacheFile(): string {
  return resolve(paths.cache(), "claude-login.json");
}

export function readLoginCache(): AgentLogin | null {
  try {
    const login = JSON.parse(readFileSync(loginCacheFile(), "utf-8"));

    return typeof login?.checkedAt === "string" ? login : null;
  } catch {
    return null;
  }
}

function writeLoginCache(login: AgentLogin): void {
  const file = loginCacheFile();
  const partial = `${file}.${process.pid}.tmp`;
  writeFileSync(partial, `${JSON.stringify(login)}\n`, "utf-8");
  renameSync(partial, file);
}

/** A broken login is checked again at every start, so the warning clears as soon as it is fixed. */
export function isLoginCacheStale(login: AgentLogin | null, now: Date): boolean {
  if (login?.loggedIn === false) return true;
  const age = login ? now.getTime() - Date.parse(login.checkedAt) : Number.NaN;

  return !(age <= STALE_AFTER_MS);
}

/** `claude auth status` ran and refused; a timeout or a missing binary says nothing about the login. */
const loginRefused = (reason: string) => reason.startsWith("claude auth status exited");

const brokenLogin = (now: Date, failure: string): AgentLogin => ({
  checkedAt: now.toISOString(),
  loggedIn: false,
  authMethod: null,
  expiresAt: null,
  expiresAtEpoch: null,
  failure,
});

export function refreshLogin(agent: AgentType, run: CommandRunner, now: Date): LoginRead {
  const read = readAgentLogin(agent, run, now);
  if (read.kind === "known") writeLoginCache(read.login);

  if (read.kind === "failed" && loginRefused(read.reason))
    writeLoginCache(brokenLogin(now, read.reason));

  return read;
}

export function refreshLoginOnStart(
  agent: AgentType = getActiveAgent(),
  run: CommandRunner = systemRunner,
  now: Date = new Date()
): void {
  try {
    if (!reportsLoginExpiry(agent) || !isLoginCacheStale(readLoginCache(), now)) return;
    const read = refreshLogin(agent, run, now);
    if (read.kind === "failed") logError("login-refresh", read.reason);
  } catch (err) {
    logError("login-refresh", err);
  }
}
