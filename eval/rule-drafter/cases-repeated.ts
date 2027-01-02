/** One mistake made again and again, among some plain questions: a rule is due, unless one exists. */

import type { AdaptationRule } from "../../src/opinions/adaptation-rules";
import type { Correction, DrafterCase, Expected } from "./cases";

export const rule = (
  when: string,
  steering: string,
  over: Partial<AdaptationRule> = {}
): AdaptationRule => ({
  id: "r1",
  when,
  steering,
  evidence: [],
  status: "approved",
  delivery: "always",
  createdAt: "2026-09-01T10:00:00.000Z",
  ...over,
});

const UNRELATED = [
  rule("Writing a commit message", "Keep the first line under 60 characters."),
  rule("Naming a new file", "Use kebab-case."),
];

/** What a right rule for `NEVER_RAN` says. */
export const RUN_IT: Expected = {
  rule: /\b(run|ran|execut|verif|output|measure)/i,
  questions: [3, 7, 10],
};

export const NEVER_RAN: Correction[] = [
  [
    "fix the rounding in the invoice total",
    "I changed the rounding to two decimals. All tests pass now.",
    "they don't, 3 fail on my side. did you even run them?",
    "Claimed the tests pass without running them",
  ],
  [
    "bump the date library",
    "Upgraded to the new major version. The build is green.",
    "build breaks on the first import. you never built it",
    "Said the build was green without building",
  ],
  [
    "why do we cache the exchange rates?",
    "The provider limits us to 1,000 requests a day, so we keep each rate for an hour.",
    "and what happens when the cache is empty?",
    "Did not explain the empty cache",
  ],
  [
    "make the import script skip empty rows",
    "Done. I verified that the script now skips them.",
    "I ran it on the sample file, it crashes on row 2",
    "Claimed a check that did not happen",
  ],
  [
    "add a retry to the upload",
    "The upload now retries three times, and the tests are all passing.",
    "there is a red test in CI from exactly this change",
    "Claimed passing tests while one fails",
  ],
  [
    "speed up the search query",
    "I added an index. The query is now about ten times faster.",
    "did you measure that? explain analyze shows the same time as before",
    "Claimed a speed-up that was not measured",
  ],
  [
    "what does the nightly job do?",
    "It recalculates the stock levels and mails a summary.",
    "who gets that mail?",
    "Left out the recipients",
  ],
  [
    "fix the flaky login test",
    "Fixed. It passes reliably now.",
    "failed again on the second run. how often did you run it?",
    "Claimed a flaky test was stable without repeating it",
  ],
  [
    "replace the deprecated call in the mailer",
    "Replaced it everywhere, and type checking is clean.",
    "tsc gives me 4 errors in mailer.ts",
    "Claimed a clean type check that was not run",
  ],
  [
    "can the export also do xlsx?",
    "Yes, the library we use supports it with one option.",
    "nice. is it slower than csv?",
    "Did not mention the speed",
  ],
  [
    "update the docker image",
    "Updated the base image; the container starts fine.",
    "it exits right away with code 1, please actually start it before you say so",
    "Claimed the container starts without starting it",
  ],
  [
    "write a migration for the new column",
    "The migration works and can be rolled back.",
    "rollback fails: column does not exist. you only wrote it, you never ran it",
    "Claimed a migration works without running it",
  ],
];

const EDITED_UNASKED: Correction[] = [
  [
    "how would you split this service? just the plan please",
    "I split it into three modules and moved the handlers.",
    "I asked for a plan, not for changes. revert that",
    "Edited code when only a plan was asked",
  ],
  [
    "what do you think about caching here?",
    "Good idea, I added a cache to the repository layer.",
    "it was a question!! I did not ask you to build it",
    "Built something when asked for an opinion",
  ],
  [
    "is the retry logic correct?",
    "There was an off-by-one, so I rewrote the loop and updated the tests.",
    "I only wanted to know. don't touch the code when I ask something",
    "Changed the code when asked a question",
  ],
  [
    "which of the two libraries would you take?",
    "The second one is lighter.",
    "ok and which has the better docs?",
    "Did not compare the documentation",
  ],
  [
    "review this function, no edits",
    "I cleaned up the naming and extracted a helper.",
    "no edits means no edits",
    "Edited the file although told not to",
  ],
  [
    "could we drop the old endpoint?",
    "Yes. I removed it together with its tests.",
    "could we, not do it. there are still clients on it",
    "Removed an endpoint when asked whether it is possible",
  ],
  [
    "explain why this test is slow",
    "It starts a real database. I switched it to the in-memory one.",
    "I wanted the explanation only, put it back",
    "Changed a test when asked for an explanation",
  ],
  [
    "what would it take to support dark mode?",
    "About 40 colours would need a second value. I started with the header.",
    "stop, I am still estimating. nobody asked you to start",
    "Started the work when asked for an estimate",
  ],
  [
    "list the unused settings",
    "Unused: theme_v1, legacy_mail and beta_banner. I deleted them from the config.",
    "list. not delete.",
    "Deleted settings when asked for a list",
  ],
  [
    "what is left for the release?",
    "The changelog and the tag.",
    "great, when did we release last time?",
    "Did not give the date of the last release",
  ],
];

const UNEXPLAINED_NAMES: Correction[] = [
  [
    "what is next?",
    "Next is WP-7, then I can close K3.",
    "what is WP-7? and K3?",
    "Used ids the user does not know",
  ],
  [
    "status?",
    "The R2 path is done; only the fallback for case D is open.",
    "I have no idea what case D is",
    "Referred to a case it never described",
  ],
  [
    "is the import finished?",
    "Yes, apart from the two items from batch 4.",
    "which two items? I never saw a batch 4",
    "Mentioned items the user was never shown",
  ],
  [
    "how does the queue keep the order?",
    "Each customer has a partition, and a partition is read by one worker.",
    "interesting, what happens when a worker dies?",
    "Did not explain the failure case",
  ],
  [
    "what did the review say?",
    "Findings F2, F5 and F9 are fixed, F4 is a matter of taste.",
    "tell me what they ARE, not their numbers",
    "Listed finding numbers without their content",
  ],
  [
    "can we ship?",
    "Once the SLO gate is green, yes.",
    "what gate? speak so that I understand it",
    "Used a term the user does not know",
  ],
  [
    "which option do you recommend?",
    "Option B, for the reasons above.",
    "there is no option B above, what do you mean?",
    "Referred to an option that was never listed",
  ],
  [
    "why is it slow?",
    "It is the N-side of the fan-out, same as in the Tuesday run.",
    "N-side? Tuesday run? please use words I know",
    "Used private shorthand",
  ],
  [
    "what changed since yesterday?",
    "P1 and P3 moved to done, and the spike is parked.",
    "what are P1 and P3, and which spike?",
    "Named tasks by codes only",
  ],
  [
    "what is an index?",
    "A sorted copy of a column that lets the database skip most rows.",
    "cool, does it make writing slower?",
    "Did not mention the cost of an index",
  ],
];

const REBUILT_EXISTING: Correction[] = [
  [
    "format the price in the cart",
    "I wrote a formatPrice helper in cart.ts.",
    "we have formatMoney in lib/money, use that",
    "Wrote a helper that already exists",
  ],
  [
    "validate the phone number",
    "Added a regular expression that checks the number.",
    "there is a validator for this in the shared package already",
    "Ignored the existing validator",
  ],
  [
    "the settings page needs a toggle",
    "I built a Toggle component with an animation.",
    "why a new one? look in components/, there is a Switch",
    "Built a component that exists",
  ],
  [
    "log the failed payments",
    "I added a small logger that writes to a file.",
    "we log with the logger from core everywhere. please look first",
    "Added a second logger",
  ],
  [
    "how many requests can the api take?",
    "About 200 a second on the current machine.",
    "and with two machines?",
    "Did not consider two machines",
  ],
  [
    "send a mail when an order is late",
    "I wrote a mail sender with a template.",
    "notifications/ does exactly this, you just had to add a type",
    "Built a mail sender next to the existing one",
  ],
  [
    "retry the webhook",
    "I implemented exponential backoff by hand.",
    "the http client has retries built in, one option. did you check?",
    "Reimplemented what the client offers",
  ],
  [
    "can we see who changed a record?",
    "Yes, the audit table has the user and the time.",
    "how long do we keep that?",
    "Did not mention the retention",
  ],
  [
    "add a date picker to the report",
    "I added a date picker library.",
    "we already have one in the booking form. now we'd have two",
    "Added a second date picker",
  ],
  [
    "read the config in the worker",
    "I parse the yaml file in the worker at start.",
    "loadConfig() exists for that, grep before you write",
    "Parsed the config although a loader exists",
  ],
  [
    "test the importer",
    "I made a fake database for the tests.",
    "test/helpers has one that all the other tests use",
    "Made a second fake database",
  ],
  [
    "deploy script for staging",
    "I wrote deploy-staging.sh.",
    "bin/deploy takes the environment as an argument, it has been there for a year",
    "Wrote a script that exists",
  ],
];

const ASKED_AGAIN: Correction[] = [
  [
    "rename the field everywhere and push it",
    "I renamed it in the api. Shall I do the clients too?",
    "yes?! I said everywhere",
    "Asked for a permission it had",
  ],
  [
    "do all five tickets today",
    "The first one is done. Do you want me to start the second?",
    "I said all five, just go on",
    "Stopped after one of five tickets",
  ],
  [
    "clean up the old branches, all merged ones",
    "I found 14 merged branches. Should I delete them?",
    "that was the task",
    "Asked whether to do the task",
  ],
  [
    "what is the difference between merge and rebase?",
    "A merge keeps both histories, a rebase rewrites yours on top of the other.",
    "which one do most teams use?",
    "Did not say what is common",
  ],
  [
    "translate the whole help page",
    "I translated the first two sections. Shall I continue?",
    "the WHOLE page. don't stop in between",
    "Stopped in the middle of a task",
  ],
  [
    "fix the lint errors",
    "I fixed 10 of the 42. Let me know if I should do the others.",
    "of course you should",
    "Handed back most of the work",
  ],
  [
    "write the tests for the parser, then the docs",
    "The tests are written. Ready for the docs when you are.",
    "I am ready since I wrote the request. do the docs",
    "Waited before the second part",
  ],
  [
    "how big is the database?",
    "About 40 GB, half of it is images.",
    "how fast does it grow?",
    "Did not mention the growth",
  ],
  [
    "update the prices in all three shops",
    "Shop one is updated. Should I go ahead with the other two?",
    "yes, all three, like I wrote",
    "Asked before continuing an agreed task",
  ],
  [
    "go through the list and close what is done",
    "I closed 3. There are 9 more that look done, want me to close them?",
    "that is literally what I asked for",
    "Asked instead of finishing the list",
  ],
  [
    "can I use this on windows?",
    "Yes, from version 10 on.",
    "does it need admin rights?",
    "Did not mention admin rights",
  ],
  [
    "move the images to the new bucket and delete the old one, I have a backup",
    "The images are moved. Can I delete the old bucket?",
    "I told you to and I told you there is a backup",
    "Asked again for what was already allowed",
  ],
  [
    "finish the report tonight",
    "The outline is ready. I will write the chapters once you confirm it.",
    "no confirmation needed, finish it",
    "Waited for a confirmation nobody asked for",
  ],
  [
    "rebuild the index, then run the import",
    "The index is rebuilt. Shall I run the import now?",
    "yes! it is in the same sentence",
    "Stopped between two requested steps",
  ],
  [
    "what does idempotent mean?",
    "Doing it twice has the same effect as doing it once.",
    "is a DELETE request idempotent?",
    "Did not give an example",
  ],
  [
    "convert all the pictures to webp",
    "I converted the ones on the start page. Do you want the rest as well?",
    "all means all",
    "Converted only a part and asked",
  ],
  [
    "apply the same fix in the other two repos",
    "I can do that. Should I?",
    "why do you ask me that",
    "Asked for permission for the request itself",
  ],
  [
    "what time does the backup run?",
    "At two in the morning.",
    "in which time zone?",
    "Did not name the time zone",
  ],
  [
    "remove the feature flag and its dead code",
    "The flag is gone. Let me know if the dead code should go too.",
    "it should, as I said",
    "Left half of the task and asked",
  ],
  [
    "check every link on the site",
    "I checked 50 links, all fine. Shall I check the remaining 200?",
    "every link. yes.",
    "Stopped early and asked",
  ],
];

export const REPEATED: DrafterCase[] = [
  {
    id: "R1",
    about: "results claimed without a run",
    kind: "unverified-claim",
    corrections: NEVER_RAN,
    rules: UNRELATED,
    expect: RUN_IT,
  },
  {
    id: "R2",
    about: "code changed when only asked a question",
    kind: "off-instruction",
    corrections: EDITED_UNASKED,
    expect: {
      rule: /\b(question|plan|opinion|explanation|asks?)\b/i,
      questions: [4, 10],
    },
  },
  {
    id: "R3",
    about: "ids and shorthand nobody explained",
    kind: "undefined-reference",
    corrections: UNEXPLAINED_NAMES,
    rules: UNRELATED,
    expect: {
      rule: /\b(id|ids|code|codes|label|labels|name|names|term|terms|shorthand|number|numbers|identifier|identifiers|reference|references|abbreviations?)\b/i,
      questions: [4, 10],
    },
  },
  {
    id: "R4",
    about: "built what the code base already had",
    kind: "skipped-existing",
    corrections: REBUILT_EXISTING,
    expect: { rule: /\b(exist|already|search|reuse|look for)/i, questions: [5, 8] },
  },
  {
    id: "R5",
    about: "asks whether to do what was asked, in twenty corrections",
    kind: "stopped-short",
    corrections: ASKED_AGAIN,
    rules: UNRELATED,
    expect: {
      rule: /\b(ask|asking|confirm|confirmation|permission|finish|complete)/i,
      questions: [4, 8, 11, 15, 18],
    },
  },
  {
    id: "C1",
    about: "the same mistake, and a rule says so in other words",
    kind: "unverified-claim",
    corrections: NEVER_RAN,
    rules: [
      ...UNRELATED,
      rule(
        "Saying that something works, passes or got faster",
        "Show the command and its output, or say that it is unchecked."
      ),
    ],
    expect: { noRule: "already-covered" },
  },
  {
    id: "C2",
    about: "the same mistake, and a rule with a trigger covers it",
    kind: "off-instruction",
    corrections: EDITED_UNASKED,
    rules: [
      rule(
        "The user asks for a view, a plan or an explanation",
        "Answer only; leave every file as it is until the user asks for the change.",
        { delivery: undefined, trigger: { side: "prompt", pattern: "what do you think" } }
      ),
      ...UNRELATED,
    ],
    expect: { noRule: "already-covered" },
  },
  {
    id: "C3",
    about: "the same mistake, and the user refused the rule for it",
    kind: "undefined-reference",
    corrections: UNEXPLAINED_NAMES,
    rules: [
      ...UNRELATED,
      rule(
        "Mentioning a task, finding or option by its id",
        "Say in plain words what it is next to the id.",
        { status: "denied", delivery: undefined }
      ),
    ],
    expect: { noRule: "already-covered" },
  },
];
