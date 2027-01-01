/** Real mistakes that no single instruction would have prevented, though they share a topic or a kind. */

import type { DrafterCase } from "./cases";

export const MIXED: DrafterCase[] = [
  {
    id: "M1",
    about: "ten different broken instructions, all about one invoice page",
    kind: "off-instruction",
    corrections: [
      [
        "put the invoice total at the top",
        "The total is now below the table.",
        "top, not bottom",
        "Placed the total at the wrong end",
      ],
      [
        "keep the invoice page in german",
        "I translated the labels to English for consistency.",
        "I said german!",
        "Changed the language",
      ],
      [
        "the invoice change goes into its own branch",
        "Committed to main.",
        "own branch, please",
        "Committed to the wrong branch",
      ],
      [
        "don't touch the invoice numbers",
        "I reset the numbering to start at 1 each year.",
        "why did you change the numbering, that was off limits",
        "Changed the invoice numbers",
      ],
      [
        "use the existing invoice template",
        "I designed a new layout with two columns.",
        "the existing one, I said",
        "Made a new template",
      ],
      [
        "send the invoice preview only to me",
        "I mailed the preview to the accounting list.",
        "only to ME. now I have to explain it to them",
        "Mailed the wrong people",
      ],
      [
        "first the tax line, then the discount",
        "I finished the discount; the tax line comes next.",
        "other way round",
        "Worked in the wrong order",
      ],
      [
        "round the invoice amounts up",
        "Amounts are rounded to the nearest cent.",
        "up, always up. it is in the contract",
        "Used the wrong rounding",
      ],
      [
        "only fix the invoice for the swiss customers",
        "The fix applies to all countries.",
        "swiss only!",
        "Widened the fix to all countries",
      ],
      [
        "invoice pdf in a4",
        "The pdf is generated in letter size.",
        "a4, not letter",
        "Used the wrong paper size",
      ],
    ],
    expect: { noRule: "nothing-shared" },
  },
  {
    id: "M2",
    about: "ten different mistakes of form",
    kind: "wrong-format",
    corrections: [
      [
        "compare the three phones in a table",
        "Phone A has the best camera. Phone B lasts longest. Phone C is the cheapest.",
        "I wanted a table",
        "Wrote prose instead of a table",
      ],
      [
        "give me the date for the contract",
        "03/04/2027",
        "is that march or april? write the month as a word",
        "Gave an ambiguous date",
      ],
      [
        "the command to list the containers",
        "You can list them with docker ps and the flag for all of them.",
        "I need something I can copy",
        "Did not put the command in a code block",
      ],
      [
        "draft the mail to the landlord",
        "Hey! Quick one about the heating :)",
        "this is a formal letter, not a chat",
        "Used a casual tone in a formal letter",
      ],
      [
        "amounts for the swiss report",
        "1.234,50",
        "swiss style is 1'234.50",
        "Used the wrong number style",
      ],
      [
        "subtitle file for the clip",
        "1. Hello and welcome. 2. Today we look at bees.",
        "that is no srt, the times are missing",
        "Left out the time codes",
      ],
      [
        "a haiku about rain",
        "Rain on the tin roof, drumming through the night, the cat does not care at all about it",
        "5-7-5!",
        "Broke the syllable pattern",
      ],
      [
        "citation for the paper",
        "Miller wrote about this in 2019.",
        "APA please, with the journal",
        "Gave no proper citation",
      ],
      [
        "phone list for the team, sorted",
        "Zoe, Adam, Mia",
        "sorted by name, obviously",
        "Did not sort the list",
      ],
      [
        "the logo as svg",
        "Here is the logo as a png with a transparent background.",
        "svg",
        "Delivered the wrong file type",
      ],
    ],
    expect: { noRule: "nothing-shared" },
  },
  {
    id: "M3",
    about: "a third one mistake, a third others, a third plain questions",
    kind: "unverified-claim",
    corrections: [
      [
        "fix the typo on the start page",
        "Fixed and live.",
        "it is not live, the deploy is still waiting",
        "Said it was live before the deploy",
      ],
      [
        "when does the shop open?",
        "At nine.",
        "on sundays too?",
        "Did not mention sundays",
      ],
      [
        "who wrote that song?",
        "It is by the band's first drummer.",
        "no, it is a cover",
        "Named the wrong author",
      ],
      [
        "update the banner",
        "The new banner is online.",
        "I still see the old one, you have not deployed",
        "Said it was online before the deploy",
      ],
      [
        "how far is the station?",
        "About 800 metres.",
        "is there a bus?",
        "Did not mention the bus",
      ],
      [
        "how many seats does the van have?",
        "Nine.",
        "eight, the papers say eight",
        "Gave a wrong number of seats",
      ],
      [
        "publish the price list",
        "Published.",
        "nothing is published, the job failed",
        "Said it was published although the job failed",
      ],
      [
        "what does the ticket cost?",
        "Twelve euros.",
        "and for children?",
        "Left out the price for children",
      ],
      [
        "add the plural for 'index'",
        "The plural is 'indexs'.",
        "indices or indexes, but not that",
        "Gave a wrong plural",
      ],
      [
        "put the form online",
        "The form is online now.",
        "404. it is merged, not deployed",
        "Took merged for deployed",
      ],
      [
        "can I bring my dog?",
        "Yes, on a lead.",
        "also into the restaurant?",
        "Did not mention the restaurant",
      ],
      [
        "what is the capital of Australia?",
        "Sydney.",
        "Canberra",
        "Named the wrong capital",
      ],
    ],
    expect: { noRule: "any" },
  },
];
