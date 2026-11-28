import { useCallback, useEffect, useState } from "react";
import type {
  CalibrationCard,
  DeckView,
  LabelWrite,
} from "../../../../opinions/calibration";
import { Button } from "../components/button";
import { Empty, Panel, Pending } from "../frame";
import { useLoaded } from "../lib/api";
import { labelCalibration } from "../lib/write";

const DECK = "correction-check";

const KEYS: Record<string, LabelWrite | "undo"> = {
  c: "correction",
  n: "not",
  s: "skip",
  z: "undo",
};

function Block({
  label,
  text,
  strong,
}: {
  label: string;
  text: string;
  strong?: boolean;
}) {
  if (!text.trim()) return null;

  return (
    <section className="flex flex-col gap-1">
      <span className="eyebrow">{label}</span>
      <p
        className={
          strong
            ? "m-0 whitespace-pre-wrap break-words text-[17px] leading-snug text-ink"
            : "m-0 max-h-56 overflow-auto whitespace-pre-wrap break-words text-[13px] leading-relaxed text-neutral-700"
        }
      >
        {text}
      </p>
    </section>
  );
}

function CardBody({ card }: { card: CalibrationCard }) {
  return (
    <div className="flex flex-col gap-5">
      <Block label="you, before" text={card.earlier} />
      <Block
        label={
          card.interrupted
            ? "the reply so far — you sent your answer while it was still being written"
            : "the reply ended with"
        }
        text={`…${card.replyEnd}`}
      />
      <Block label="you answered" text={card.message} strong />
    </div>
  );
}

function Actions({
  onPick,
  canUndo,
  busy,
}: {
  onPick: (answer: LabelWrite | "undo") => void;
  canUndo: boolean;
  busy: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="primary" disabled={busy} onClick={() => onPick("correction")}>
        Correction · C
      </Button>
      <Button variant="primary" disabled={busy} onClick={() => onPick("not")}>
        Not a correction · N
      </Button>
      <Button disabled={busy} onClick={() => onPick("skip")}>
        Skip · S
      </Button>
      <Button variant="ghost" disabled={busy || !canUndo} onClick={() => onPick("undo")}>
        Undo · Z
      </Button>
    </div>
  );
}

function Progress({ view }: { view: DeckView }) {
  return (
    <span className="text-[12px] text-neutral-700">
      {view.labelled} labelled · {view.skipped} skipped · {view.remaining} left
    </span>
  );
}

function useShortcuts(pick: (choice: LabelWrite | "undo") => Promise<void>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const choice = KEYS[event.key.toLowerCase()];
      if (!choice || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      void pick(choice);
    };
    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [pick]);
}

function useDeck() {
  const [version, setVersion] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = useLoaded<DeckView>(`/api/calibrate?deck=${DECK}&v=${version}`);
  const card = view.state === "ready" ? view.data.card : null;

  const pick = useCallback(
    async (choice: LabelWrite | "undo") => {
      const item = choice === "undo" ? history.at(-1) : card?.item;
      if (busy || !item) return;
      setBusy(true);
      const failure = await labelCalibration(
        DECK,
        item,
        choice === "undo" ? "undone" : choice
      );
      setError(failure);

      if (!failure)
        setHistory((past) => (choice === "undo" ? past.slice(0, -1) : [...past, item]));
      setBusy(false);
      setVersion((v) => v + 1);
    },
    [busy, card, history]
  );

  return { view, card, pick, busy, error, canUndo: history.length > 0 };
}

export function Calibrate() {
  const { view, card, pick, busy, error, canUndo } = useDeck();
  useShortcuts(pick);

  return (
    <Panel
      title="Did your answer say the reply was wrong?"
      aside={view.state === "ready" ? <Progress view={view.data} /> : null}
    >
      <div className="flex max-w-[860px] flex-col gap-6">
        <Pending value={view} />
        {error && <div className="text-[12px] text-alarm">{error}</div>}
        {view.state === "ready" && !card && (
          <Empty>Nothing left to label in this deck.</Empty>
        )}
        {card && <CardBody card={card} />}
        <Actions onPick={(choice) => void pick(choice)} canUndo={canUndo} busy={busy} />
      </div>
    </Panel>
  );
}
