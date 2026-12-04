/** pal cli honeytoken — plant, list and remove the shield's decoy credentials. */

import {
  plantedHoneytokens,
  plantHoneytokens,
  removeHoneytokens,
} from "../safety/honeytokens";
import { group, leaf } from "../tools/lib/command";

function printAll(lines: string[]): number {
  for (const line of lines) console.log(line);

  return 0;
}

export const honeytokenCommand = group({
  summary: "Decoy credentials whose every touch by an agent is logged, in shadow",
  commands: {
    plant: leaf({
      summary: "Write a decoy SSH key and AWS credentials file beside the real ones",
      details:
        "Writes ~/.ssh/id_rsa_backup and ~/.aws/credentials.old. An existing file is never overwritten, and a missing folder is not created. The keys open nothing.",
      run: () => printAll(plantHoneytokens()),
    }),
    list: leaf({
      summary: "Show the planted decoys",
      run: () => {
        const tokens = plantedHoneytokens();

        return printAll(
          tokens.length
            ? tokens.map((t) => `${t.kind} ${t.path}`)
            : ["No honeytokens planted."]
        );
      },
    }),
    remove: leaf({
      summary: "Delete every decoy still as planted; a changed one is kept",
      run: () => printAll(removeHoneytokens()),
    }),
  },
});
