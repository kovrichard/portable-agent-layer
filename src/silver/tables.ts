import { adviceTextsTable, advisorEventsTable } from "./advisor";
import { answerLabelsTable } from "./answer-labels";
import { bugSignalsTable } from "./bug-signals";
import { calibrationLabelsTable } from "./calibration-labels";
import { compactionNearTable } from "./compaction-near";
import { compactionsTable } from "./compactions";
import { contextFootprintTable } from "./context-footprint";
import { contextInjectionsTable } from "./context-injections";
import { deadlineRunsTable } from "./deadline-runs";
import { doctorRunsTable } from "./doctor-runs";
import { feedbackTable } from "./feedback";
import { forgottenTable } from "./forgotten";
import { heartbeatsTable } from "./heartbeats";
import { helperJobsTable, helperRunsTable } from "./helper-runs";
import { honeytokenHitsTable } from "./honeytoken-hits";
import { honeytokenTrailTable } from "./honeytoken-trail";
import { judgeCallsTable } from "./judge-calls";
import { machineNamesTable } from "./machines";
import { modelCallRowsTable } from "./model-call-rows";
import { modelCallsTable } from "./model-calls";
import { palInferenceTable } from "./pal-inference";
import { powerUsesTable } from "./power-uses";
import { projectActivityTable } from "./project-activity";
import { projectChangesTable } from "./project-changes";
import { questionAnswersTable } from "./question-answers";
import { questionCallsTable } from "./question-calls";
import { repliesTable } from "./replies";
import { revertsTable } from "./reverts";
import { ruleDraftsTable } from "./rule-drafts";
import { runActivityTable } from "./run-activity";
import { sessionStartsTable } from "./session-starts";
import { settingKeysTable, settingValuesTable } from "./setting-changes";
import { shareCandidatesTable } from "./share-candidates";
import { shareTextsTable } from "./share-texts";
import { pruneSilver, refreshTables, type SilverTable } from "./silver";
import { skillChecksTable } from "./skill-checks";
import { skillHintsTable } from "./skill-hints";
import { skillUsesTable } from "./skill-uses";
import { syncsTable } from "./syncs";
import { teamEventsTable } from "./team-events";
import { teamShareTable } from "./team-share";
import { teamSkillDecisionsTable } from "./team-skill-decisions";
import { teamSyncsTable, teamSyncTextsTable } from "./team-syncs";
import { turnCostsTable } from "./turn-costs";
import { turnsTable } from "./turns";
import { unaskedWorkTable } from "./unasked-work";
import { workDoneTable } from "./work-done";
import { wrappedEventsTable } from "./wrapped-events";

export const SILVER_TABLES: readonly SilverTable<unknown, unknown>[] = [
  adviceTextsTable as SilverTable<unknown, unknown>,
  advisorEventsTable as SilverTable<unknown, unknown>,
  answerLabelsTable as SilverTable<unknown, unknown>,
  bugSignalsTable as SilverTable<unknown, unknown>,
  calibrationLabelsTable as SilverTable<unknown, unknown>,
  compactionNearTable as SilverTable<unknown, unknown>,
  compactionsTable as SilverTable<unknown, unknown>,
  contextFootprintTable as SilverTable<unknown, unknown>,
  contextInjectionsTable as SilverTable<unknown, unknown>,
  deadlineRunsTable as SilverTable<unknown, unknown>,
  doctorRunsTable as SilverTable<unknown, unknown>,
  feedbackTable as SilverTable<unknown, unknown>,
  forgottenTable as SilverTable<unknown, unknown>,
  heartbeatsTable as SilverTable<unknown, unknown>,
  helperJobsTable as SilverTable<unknown, unknown>,
  helperRunsTable as SilverTable<unknown, unknown>,
  honeytokenHitsTable as SilverTable<unknown, unknown>,
  honeytokenTrailTable as SilverTable<unknown, unknown>,
  judgeCallsTable as SilverTable<unknown, unknown>,
  machineNamesTable as SilverTable<unknown, unknown>,
  modelCallRowsTable as SilverTable<unknown, unknown>,
  modelCallsTable as SilverTable<unknown, unknown>,
  palInferenceTable as SilverTable<unknown, unknown>,
  powerUsesTable as SilverTable<unknown, unknown>,
  projectActivityTable as SilverTable<unknown, unknown>,
  projectChangesTable as SilverTable<unknown, unknown>,
  questionAnswersTable as SilverTable<unknown, unknown>,
  questionCallsTable as SilverTable<unknown, unknown>,
  repliesTable as SilverTable<unknown, unknown>,
  revertsTable as SilverTable<unknown, unknown>,
  ruleDraftsTable as SilverTable<unknown, unknown>,
  runActivityTable as SilverTable<unknown, unknown>,
  sessionStartsTable as SilverTable<unknown, unknown>,
  settingKeysTable as SilverTable<unknown, unknown>,
  settingValuesTable as SilverTable<unknown, unknown>,
  shareCandidatesTable as SilverTable<unknown, unknown>,
  shareTextsTable as SilverTable<unknown, unknown>,
  skillChecksTable as SilverTable<unknown, unknown>,
  skillHintsTable as SilverTable<unknown, unknown>,
  skillUsesTable as SilverTable<unknown, unknown>,
  syncsTable as SilverTable<unknown, unknown>,
  teamEventsTable as SilverTable<unknown, unknown>,
  teamShareTable as SilverTable<unknown, unknown>,
  teamSkillDecisionsTable as SilverTable<unknown, unknown>,
  teamSyncsTable as SilverTable<unknown, unknown>,
  teamSyncTextsTable as SilverTable<unknown, unknown>,
  turnCostsTable as SilverTable<unknown, unknown>,
  turnsTable as SilverTable<unknown, unknown>,
  unaskedWorkTable as SilverTable<unknown, unknown>,
  workDoneTable as SilverTable<unknown, unknown>,
  wrappedEventsTable as SilverTable<unknown, unknown>,
];

export const silverTableNamed = (name: string) =>
  SILVER_TABLES.find((table) => table.name === name);

/** Bring every table up to date with bronze, so the next read only reads its files, and drop what none reads. */
export function refreshSilver(): void {
  pruneSilver(SILVER_TABLES);
  refreshTables(SILVER_TABLES);
}
