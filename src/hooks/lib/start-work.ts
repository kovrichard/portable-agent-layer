import { refreshCachesOnStart } from "../../context/start-refresh";
import { hookSessionId } from "../../core/hook-payload";
import { dyepackOnStart } from "../../safety/dyepack-refresh";
import { logSessionStart, type SessionStartPayload } from "../../usage/session-events";
import { exportEnvHoneytoken } from "./env-honeytoken";
import { startSyncIfDue } from "./sync-trigger";
import { heartbeatOnStart } from "./telemetry";

/** What session start sets off; none of it holds the session up. */
export function startBackgroundWork(): void {
  exportEnvHoneytoken();
  heartbeatOnStart();
  refreshCachesOnStart();
  startSyncIfDue("start");
}

/** What needs the hook's payload, once read: the session-start event, then work that needs the session's id. */
export function startSessionWork(input: SessionStartPayload | null): void {
  logSessionStart(input);
  dyepackOnStart(hookSessionId(input) ?? undefined);
}
