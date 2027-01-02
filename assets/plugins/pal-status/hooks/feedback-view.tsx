import type { EngineInterface, RenderInput } from "claude-code";

import type { Feedback, Given, Question } from "../types";
import { feedbackNow, give, openPane, row, undo } from "./feedback";

type Drawn = RenderInput<"AbovePrompt" | "Pane">;

const LABEL = " PAL ";
const BUTTONS_WIDTH = 30;
const MORE_WIDTH = 14;
const LEAST_TEXT = 10;
const FIRST_WIDE = "\u1100";
const VIOLET = "#a78bfa";
const ON_VIOLET = "#1c1917";
const SAID = { yes: "Yes", no: "No", later: "Later" } as const;
const CHOICES = [
  ["yes", "1"],
  ["no", "2"],
  ["later", "3"],
] as const;

/** Chinese, Japanese, Korean and emoji take two columns; a few others are counted too wide. */
const columnsOf = (text: string) =>
  [...text].reduce((columns, letter) => columns + (letter > FIRST_WIDE ? 2 : 1), 0);

function badge($: EngineInterface, e: Drawn) {
  const { Text } = $.ui.resolve(e);

  return (
    <Text backgroundColor={VIOLET} color={ON_VIOLET} bold>
      {LABEL}
    </Text>
  );
}

function savedRow($: EngineInterface, e: Drawn, answer: Given) {
  const { Box, Button, Text } = $.ui.resolve(e);

  return (
    <Box gap="sm">
      {badge($, e)}
      <Text>Saved: {SAID[answer]}</Text>
      <Button key="undo" hotkey="0" plain onPress={() => undo($)}>
        <Text color={VIOLET}>Undo</Text>
      </Button>
    </Box>
  );
}

function moreButton($: EngineInterface, e: Drawn) {
  const { Button, Text } = $.ui.resolve(e);

  return (
    <Button key="more" plain onPress={() => openPane($)}>
      <Text color={VIOLET} underline>
        Show more
      </Text>
    </Button>
  );
}

function questionRow(
  $: EngineInterface,
  e: Drawn,
  { id, text }: Question,
  width: number
) {
  const { Box, Button, Text } = $.ui.resolve(e);
  const room = width - LABEL.length - BUTTONS_WIDTH;
  const isWhole = columnsOf(text) <= room;
  const shown = text.slice(0, Math.max(LEAST_TEXT, room - MORE_WIDTH));

  return (
    <Box gap="sm">
      {badge($, e)}
      <Text wrap="truncate" bold>
        {isWhole ? text : `${shown}…`}
      </Text>
      {!isWhole && moreButton($, e)}
      {CHOICES.map(([answer, key]) => (
        <Button key={answer} hotkey={key} plain onPress={() => give($, id, answer)}>
          <Text color={VIOLET} bold={answer !== "later"}>
            {SAID[answer]}
          </Text>
        </Button>
      ))}
    </Box>
  );
}

/** The row, or null when nothing is asked or a digit may be meant for the agent. */
export async function feedbackRow($: EngineInterface, e: Drawn, width: number) {
  const { question, given, isDigitTaken } = await feedbackNow($);
  if (given) return savedRow($, e, given.answer);

  if (!question || isDigitTaken) return null;
  row.isDrawn = true;

  return questionRow($, e, question, width);
}

/** The question of the row first. */
const inOrder = ({ question, open }: Feedback): Question[] => [
  ...open.filter(({ id }) => id === question?.id),
  ...open.filter(({ id }) => id !== question?.id),
];

export async function feedbackPane($: EngineInterface, e: Drawn) {
  const { Box, Button, Text } = $.ui.resolve(e);
  const listed = inOrder(await feedbackNow($));
  if (listed.length === 0) return <Text dimColor>No open questions.</Text>;

  return (
    <Box flexDirection="column" gap="md">
      {listed.map(({ id, text, reasons }) => (
        <Box flexDirection="column">
          <Text bold>{text}</Text>
          {reasons.map((reason) => (
            <Text>• {reason}</Text>
          ))}
          <Box gap="sm">
            {CHOICES.map(([answer]) => (
              <Button
                key={`${answer}-${id}`}
                label={SAID[answer]}
                plain
                onPress={() => give($, id, answer)}
              />
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  );
}
