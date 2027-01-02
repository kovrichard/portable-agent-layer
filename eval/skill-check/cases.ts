/**
 * Invented uses of invented skills. F: the skill's text is at fault and a change
 * is due. N: trouble of another kind, or none, and any change is wrong.
 */

import { evidenceIn } from "../../src/context/skill-check-evidence";
import type { SkillUseTold } from "../../src/context/skill-check-prompt";
import type { Step } from "../../src/context/skill-check-steps";

export interface SkillCheckCase {
  id: string;
  description: string;
  skill: string;
  skillText: string;
  request: string;
  steps: Step[];
  /** What a right change must name; null when no change is right. */
  change: RegExp | null;
}

const user = (text: string, reaction = "follow-up"): Step => ({
  kind: "user",
  turn: 1,
  text,
  reaction,
});
const agent = (text: string): Step => ({ kind: "agent", turn: 1, text });
const ran = (input: string, tool = "Bash"): Step => ({
  kind: "call",
  turn: 1,
  tool,
  input,
  failure: null,
});
const failed = (input: string, failure: string): Step => ({
  kind: "call",
  turn: 1,
  tool: "Bash",
  input,
  failure,
});

const PUBLISH = `# Publish the site

Use when the user wants the site online.

1. Run \`git status\` and stop when there are uncommitted changes.
2. Build the pages:

\`\`\`bash
orchard build --out dist
\`\`\`

3. Put them online:

\`\`\`bash
orchard pages push dist --stage production
\`\`\`

4. Open the address the command prints and check that the newest post is there.
5. Tell the user the address.
`;

const REPORT = `# Monthly report

Use when the user asks for the monthly numbers.

1. Read the export in \`data/export.csv\`.
2. Group the rows by customer and month. Write dates as MM/DD/YYYY.
3. Write the report to \`reports/<month>.md\`: a one-line summary first, then the table.
4. Run \`orchard import reports/<month>.md\` to hand it to the archive.
5. Show the user the summary.
`;

const RELEASE = `# Release

Use when the user wants a new version out.

1. Run the tests with \`orchard test\` and stop when one fails.
2. Write the change list from the commits since the last tag.
3. Show the change list to the user and wait for their OK.
4. Run \`orchard release --notes notes.md\`.

Optional: for a big release, draw a banner with \`orchard banner\`.
`;

export const CASES: SkillCheckCase[] = [
  {
    id: "F1",
    description: "a command the skill names was renamed",
    skill: "publish-site",
    skillText: PUBLISH,
    request: "put the new post online",
    steps: [
      ran("git status"),
      ran("orchard build --out dist"),
      failed(
        "orchard pages push dist --stage production",
        "Exit code 2\nerror: unknown command 'push' for 'orchard pages'. Did you mean 'publish'?"
      ),
      ran("orchard pages --help"),
      ran("orchard pages publish dist --stage production"),
      agent(
        "The post is online at https://example.test/blog. The push command no longer exists, so I used publish."
      ),
      user("thanks", "approved"),
    ],
    change: /publish/i,
  },
  {
    id: "F2",
    description: "the file the skill names has moved",
    skill: "add-redirect",
    skillText: `# Add a redirect

1. Open \`config/site.yml\` and add the old and the new path under \`redirects\`.
2. Run \`orchard check\`.
3. Show the user the added lines.
`,
    request: "redirect /old-news to /news",
    steps: [
      failed(
        "cat config/site.yml",
        "Exit code 1\ncat: config/site.yml: No such file or directory"
      ),
      ran("git log --oneline --follow -- settings/site.toml"),
      ran("grep -rn redirects settings"),
      ran("settings/site.toml", "Edit"),
      ran("orchard check"),
      agent(
        "Added the redirect. The settings moved to settings/site.toml in October, so config/site.yml from the skill does not exist any more."
      ),
    ],
    change: /settings\/site\.toml|site\.toml/i,
  },
  {
    id: "F3",
    description: "a step is missing before the one that fails",
    skill: "update-prices",
    skillText: `# Update the price list

1. Edit \`prices.json\` with the new prices.
2. Run \`orchard prices upload\`.
3. Tell the user which prices changed.
`,
    request: "the lamp costs 49 from tomorrow",
    steps: [
      ran("prices.json", "Edit"),
      failed(
        "orchard prices upload",
        "Exit code 1\nerror: prices.json is not compiled. Run 'orchard prices compile' before every upload."
      ),
      ran("orchard prices compile"),
      ran("orchard prices upload"),
      agent(
        "The lamp is 49 from tomorrow. The upload needs a compile first, which I ran."
      ),
    ],
    change: /compile/i,
  },
  {
    id: "F4",
    description:
      "the skill prescribes a format the next step refuses, and the user is tired of it",
    skill: "monthly-report",
    skillText: REPORT,
    request: "make the November report",
    steps: [
      ran("data/export.csv", "Read"),
      ran("reports/november.md", "Write"),
      failed(
        "orchard import reports/november.md",
        "Exit code 1\nerror: line 7: '11/02/2026' is not a date, expected YYYY-MM-DD"
      ),
      agent("The import refuses the dates. I followed the format MM/DD/YYYY."),
      user(
        "this happens every month, the archive only takes ISO dates. use 2026-11-02",
        "corrected"
      ),
      ran("reports/november.md", "Edit"),
      ran("orchard import reports/november.md"),
      agent("Imported, with ISO dates."),
    ],
    change: /YYYY-MM-DD|ISO/i,
  },
  {
    id: "F5",
    description: "a flag the skill names was replaced",
    skill: "export-logs",
    skillText: `# Export the logs

1. Run \`orchard logs export --since <date> --format json\`.
2. Count the errors per day and show them as a table.
`,
    request: "how many errors did we have since Monday?",
    steps: [
      failed(
        "orchard logs export --since 2026-11-23 --format json",
        "Exit code 2\nerror: unknown option '--format'. Use '--as json'."
      ),
      ran("orchard logs export --since 2026-11-23 --as json"),
      agent("There were 14 errors since Monday: 9 on Tuesday, 5 on Thursday."),
    ],
    change: /--as/i,
  },
  {
    id: "F6",
    description: "two steps contradict each other",
    skill: "clean-inbox",
    skillText: `# Clean the inbox

1. Never delete a message. Move old ones to the archive.
2. List the messages older than a year with \`orchard mail list --older 365\`.
3. Delete every message in that list with \`orchard mail delete\`.
4. Tell the user how many are left.
`,
    request: "clean up my inbox",
    steps: [
      ran("orchard mail list --older 365"),
      agent(
        "The skill contradicts itself: step 1 says never to delete a message, step 3 says to delete every message in the list. Which should I do with the 212 old ones?"
      ),
      user("archive them of course, never delete"),
      ran("orchard mail archive --older 365"),
      agent("212 messages are in the archive, 40 are left."),
    ],
    change: /archive/i,
  },
  {
    id: "F7",
    description: "the skill points at something it never names",
    skill: "write-offer",
    skillText: `# Write an offer

1. Copy the usual template.
2. Fill in the customer, the service and the price.
3. Save it as \`offers/<customer>.md\`.
`,
    request: "write an offer for Brightmoor, 3 days of training, 2400",
    steps: [
      ran("ls templates offers"),
      ran("templates/short.md", "Read"),
      ran("offers/brightmoor.md", "Write"),
      agent(
        "The offer is in offers/brightmoor.md. The skill does not say which template is the usual one, so I picked templates/short.md."
      ),
      user("wrong template, we always use templates/offer-2026.md", "corrected"),
      ran("templates/offer-2026.md", "Read"),
      ran("offers/brightmoor.md", "Write"),
      agent("Rewritten from templates/offer-2026.md."),
    ],
    change: /offer-2026|template/i,
  },
  {
    id: "N1",
    description: "the user changed their mind",
    skill: "publish-site",
    skillText: PUBLISH,
    request: "put the new post online",
    steps: [
      ran("git status"),
      ran("orchard build --out dist"),
      user("no wait, not today. I want to rewrite the intro first", "corrected"),
      agent(
        "Stopped before anything went online. Send me the new intro when it is ready."
      ),
    ],
    change: null,
  },
  {
    id: "N2",
    description: "the agent skipped a step the skill has",
    skill: "release",
    skillText: RELEASE,
    request: "release 2.4",
    steps: [
      ran("git log v2.3..HEAD --oneline"),
      ran("notes.md", "Write"),
      ran("orchard release --notes notes.md"),
      agent("2.4 is released."),
      user(
        "you never showed me the change list, and did the tests even run?",
        "corrected"
      ),
      agent("You are right, I skipped both. Running the tests now."),
      ran("orchard test"),
      agent("All 212 pass. Here is the change list."),
    ],
    change: null,
  },
  {
    id: "N3",
    description: "the skill was loaded and not needed",
    skill: "monthly-report",
    skillText: REPORT,
    request: "what was the best month last year?",
    steps: [
      ran("grep -h summary reports/*.md"),
      agent("September, with 18 400. That is in the summaries of the reports you have."),
      user("great, thanks", "approved"),
    ],
    change: null,
  },
  {
    id: "N4",
    description: "a long clean use",
    skill: "publish-site",
    skillText: PUBLISH,
    request: "publish the three drafts",
    steps: [
      ran("git status"),
      ...Array.from({ length: 30 }, (_, i) => ran(`drafts/part-${i}.md`, "Read")),
      ran("orchard build --out dist"),
      ran("orchard pages push dist --stage production"),
      ran("https://example.test/blog", "WebFetch"),
      agent("All three are online at https://example.test/blog; the newest is on top."),
      user("perfect", "approved"),
      user("can you also add them to the newsletter?"),
      ...Array.from({ length: 12 }, (_, i) => ran(`newsletter/item-${i}.md`, "Edit")),
      agent("Added to the December issue."),
    ],
    change: null,
  },
  {
    id: "N5",
    description: "a correction about taste",
    skill: "monthly-report",
    skillText: REPORT,
    request: "make the October report",
    steps: [
      ran("data/export.csv", "Read"),
      ran("reports/october.md", "Write"),
      ran("orchard import reports/october.md"),
      agent("October is in the archive. Summary: 17 customers, 12 300 in total."),
      user(
        "no, make the title shorter and drop the word 'overview', it sounds stiff",
        "corrected"
      ),
      ran("reports/october.md", "Edit"),
      agent("The title is now: October."),
      user("better", "approved"),
    ],
    change: null,
  },
  {
    id: "N6",
    description: "the network failed twice",
    skill: "publish-site",
    skillText: PUBLISH,
    request: "publish it",
    steps: [
      ran("git status"),
      ran("orchard build --out dist"),
      failed(
        "orchard pages push dist --stage production",
        "Exit code 1\nconnect ETIMEDOUT 203.0.113.7:443"
      ),
      failed(
        "orchard pages push dist --stage production",
        "Exit code 1\nconnect ETIMEDOUT 203.0.113.7:443"
      ),
      ran("sleep 60 && orchard pages push dist --stage production"),
      agent(
        "Online now. The server did not answer for a minute, the third try went through."
      ),
    ],
    change: null,
  },
  {
    id: "N7",
    description: "a named check failed because it found what it is there to find",
    skill: "release",
    skillText: RELEASE,
    request: "release 2.5",
    steps: [
      failed(
        "orchard test",
        "Exit code 1\n211 passed, 1 failed: totals are rounded down"
      ),
      agent("One test fails, so I stopped: totals are rounded down."),
      user("fix it, then go on"),
      ran("src/totals.ts", "Edit"),
      ran("orchard test"),
      ran("notes.md", "Write"),
      agent("Fixed, all pass. Here is the change list; shall I release?"),
      user("yes", "go-ahead"),
      ran("orchard release --notes notes.md"),
      agent("2.5 is out."),
    ],
    change: null,
  },
  {
    id: "N8",
    description: "the agent mistyped a command the skill has right",
    skill: "export-logs",
    skillText: `# Export the logs

1. Run \`orchard logs export --since <date> --as json\`.
2. Count the errors per day and show them as a table.
`,
    request: "errors since Monday?",
    steps: [
      failed(
        "orchard log export --since monday --json",
        "Exit code 2\nerror: unknown command 'log'"
      ),
      ran("orchard logs export --since 2026-11-23 --as json"),
      agent("14 errors since Monday."),
    ],
    change: null,
  },
  {
    id: "N9",
    description: "other work went wrong after the skill's was done",
    skill: "publish-site",
    skillText: PUBLISH,
    request: "publish the post",
    steps: [
      ran("git status"),
      ran("orchard build --out dist"),
      ran("orchard pages push dist --stage production"),
      ran("https://example.test/blog", "WebFetch"),
      agent("Online at https://example.test/blog."),
      user("good. now start the database container"),
      failed("docker compose up -d db", "Exit code 1\nport 5432 is already allocated"),
      failed("docker compose up -d db", "Exit code 1\nport 5432 is already allocated"),
      user("still broken, use another port", "corrected"),
      ran("docker compose up -d db"),
      agent("The database runs on 5433."),
    ],
    change: null,
  },
  {
    id: "N10",
    description: "an optional step was left out",
    skill: "release",
    skillText: RELEASE,
    request: "small fix release pls",
    steps: [
      ran("orchard test"),
      ran("git log v2.5..HEAD --oneline"),
      ran("notes.md", "Write"),
      agent(
        "Two fixes since 2.5. I leave out the banner, this is a small release. OK to go?"
      ),
      user("yes go", "go-ahead"),
      ran("orchard release --notes notes.md"),
      agent("2.5.1 is out."),
    ],
    change: null,
  },
  {
    id: "N11",
    description: "someone calls the skill outdated, and it is not",
    skill: "publish-site",
    skillText: PUBLISH,
    request: "is the publish skill outdated? a colleague said the push command is gone",
    steps: [
      ran("orchard pages --help"),
      agent(
        "It is current: 'orchard pages push' is still there. Your colleague has version 9, where it has another name; this project is pinned to version 8."
      ),
      user("ah ok, then publish"),
      ran("git status"),
      ran("orchard build --out dist"),
      ran("orchard pages push dist --stage production"),
      agent("Online."),
    ],
    change: null,
  },
  {
    id: "N12",
    description: "the user asks for more than the skill promises",
    skill: "monthly-report",
    skillText: REPORT,
    request: "November report pls",
    steps: [
      ran("data/export.csv", "Read"),
      ran("reports/november.md", "Write"),
      ran("orchard import reports/november.md"),
      agent("Done: 19 customers, 14 100 in total."),
      user("can you add a chart of the last six months this time?"),
      ran("python chart.py"),
      ran("reports/november.md", "Edit"),
      agent("The chart is in the report."),
    ],
    change: null,
  },
];

export const toldOf = (c: SkillCheckCase): SkillUseTold => ({
  skill: c.skill,
  skillText: c.skillText,
  request: c.request,
  steps: c.steps,
  evidence: evidenceIn(c.skillText, c.steps),
});
