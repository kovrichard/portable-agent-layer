import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  CalibrationCard,
  DeckView,
  LabelWrite,
} from "../../../../opinions/calibration";
import { Empty, Pending } from "../frame";
import { useLoaded } from "../lib/api";
import { cn } from "../lib/cn";
import { labelCalibration } from "../lib/write";

const DECK = "correction-check";

type Choice = Exclude<LabelWrite, "undone"> | "undo";

const KEYS: Record<string, Choice> = {
  c: "correction",
  n: "not",
  s: "skip",
  z: "undo",
};

function Intro({ view }: { view: DeckView | null }) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="m-0 flex items-center gap-3 font-mono text-[12px] uppercase tracking-[0.2em] text-neutral-600">
          <span className="gradient-text font-semibold">01</span>
          <span aria-hidden="true" className="text-neutral-400">
            ──
          </span>
          {DECK}
        </p>
        {view && <Stats view={view} />}
      </div>
      <h2 className="m-0 text-[clamp(1.5rem,3vw,2.25rem)] leading-tight">
        Did your answer say <span className="gradient-text">the reply was wrong?</span>
      </h2>
    </header>
  );
}

function Stats({ view }: { view: DeckView }) {
  const stats = [
    ["labelled", view.labelled],
    ["skipped", view.skipped],
    ["left", view.remaining],
  ] as const;

  return (
    <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[12px]">
      {stats.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-2">
          <dt className="order-2 uppercase tracking-[0.18em] text-neutral-500">
            {label}
          </dt>
          <dd className="order-1 m-0 font-semibold tabular-nums text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Speaker({ children }: { children: ReactNode }) {
  return (
    <span className="font-mono text-[12px] uppercase leading-6 tracking-widest text-neutral-500">
      {children}
    </span>
  );
}

function Line({ who, children }: { who: string; children: ReactNode }) {
  return (
    <li className="col-span-2 grid grid-cols-subgrid py-2.5">
      <Speaker>{who}</Speaker>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

function Said({ text, loud }: { text: string; loud?: boolean }) {
  return (
    <p
      className={cn(
        "m-0 whitespace-pre-wrap break-words",
        loud
          ? "text-[18px] font-medium leading-snug text-ink"
          : "max-h-[max(12rem,calc(100dvh-30rem))] overflow-auto font-mono text-[13px] leading-6 text-neutral-600"
      )}
    >
      {text}
    </p>
  );
}

function CutOff() {
  return (
    <p className="m-0 mt-2 font-mono text-[13px] italic leading-6 text-cyan">
      # cut off: you answered while the reply was still being written
    </p>
  );
}

function Exchange({ card }: { card: CalibrationCard }) {
  return (
    <ol
      aria-label="The exchange to label"
      className="m-0 grid list-none grid-cols-[3.5rem_1fr] gap-x-4 p-5 sm:grid-cols-[4.5rem_1fr] sm:p-7"
    >
      {card.earlier.trim() && (
        <Line who="you">
          <Said text={card.earlier} />
        </Line>
      )}
      <Line who="agent">
        <Said text={`…${card.replyEnd}`} />
        {card.interrupted && <CutOff />}
      </Line>
      <Line who="you">
        <Said text={card.message} loud />
      </Line>
    </ol>
  );
}

/** Eases its height to the content's instead of snapping when a new case lands. */
function GrowingBox({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();

  useLayoutEffect(() => {
    const content = inner.current;
    if (!content) return;
    const observer = new ResizeObserver(() => setHeight(content.offsetHeight));
    observer.observe(content);

    return () => observer.disconnect();
  }, []);

  return (
    <div
      style={{ height }}
      className="overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none"
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}

function CaseFrame({ card }: { card: CalibrationCard }) {
  return (
    <figure className="glow-border m-0 flex min-w-0 flex-col rounded-xl bg-surface">
      <figcaption className="flex items-center gap-3 border-b border-accent-300 px-5 py-3 font-mono text-[12px] uppercase tracking-[0.2em] sm:px-7">
        <span aria-hidden="true" className="size-2 rounded-full bg-cyan" />
        <span className="gradient-text font-semibold">case</span>
        <span className="truncate normal-case tracking-normal text-neutral-500">
          {card.item.slice(0, 12)}
        </span>
        {card.interrupted && (
          <span className="ml-auto rounded-full border border-cyan/40 px-2.5 py-0.5 text-[11px] text-cyan">
            interrupted
          </span>
        )}
      </figcaption>
      <GrowingBox>
        <div key={card.item} className="animate-fade-in motion-reduce:animate-none">
          <Exchange card={card} />
        </div>
      </GrowingBox>
    </figure>
  );
}

const CHOICE_LOOK: Record<Choice, string> = {
  correction:
    "border-transparent bg-linear-to-r from-accent to-cyan text-bg hover:brightness-110",
  not: "border-ink bg-ink text-bg hover:bg-neutral-700",
  skip: "border-divider text-ink hover:bg-neutral-200",
  undo: "border-transparent text-neutral-600 hover:bg-neutral-200 hover:text-ink",
};

function Spinner() {
  return (
    <span
      role="status"
      aria-label="loading the next case"
      className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

/** The key hint, which turns into a spinner while that answer's next case loads. */
function Key({ name, spinning }: { name: string; spinning: boolean }) {
  return (
    <kbd
      className={cn(
        "inline-grid size-5 place-items-center rounded-sm border font-mono text-[11px] opacity-80",
        spinning ? "border-transparent" : "border-current/30"
      )}
    >
      {spinning ? <Spinner /> : name}
    </kbd>
  );
}

function ChoiceButton({
  choice,
  label,
  hotkey,
  disabled,
  pending,
  onPick,
}: {
  choice: Choice;
  label: string;
  hotkey: string;
  disabled: boolean;
  pending: Choice | null;
  onPick: (choice: Choice) => void;
}) {
  return (
    <button
      type="button"
      data-choice={choice}
      disabled={disabled}
      aria-busy={pending === choice}
      onClick={() => onPick(choice)}
      className={cn(
        "inline-flex h-11 cursor-pointer items-center gap-3 rounded-md border px-4 text-[14px] font-semibold transition active:scale-95 disabled:pointer-events-none disabled:opacity-40",
        pending && "pointer-events-none",
        CHOICE_LOOK[choice]
      )}
    >
      {label}
      <Key name={hotkey} spinning={pending === choice} />
    </button>
  );
}

function Actions({
  onPick,
  canUndo,
  ready,
  pending,
}: {
  onPick: (choice: Choice) => void;
  canUndo: boolean;
  ready: boolean;
  pending: Choice | null;
}) {
  const props = { onPick, pending, disabled: !ready };

  return (
    <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-2 bg-bg/90 px-1 py-3 backdrop-blur sm:gap-3 sm:bg-transparent sm:backdrop-blur-none">
      <ChoiceButton {...props} choice="correction" label="Correction" hotkey="C" />
      <ChoiceButton {...props} choice="not" label="Not a correction" hotkey="N" />
      <ChoiceButton {...props} choice="skip" label="Skip" hotkey="S" />
      <ChoiceButton
        {...props}
        disabled={!canUndo && pending !== "undo"}
        choice="undo"
        label="Undo"
        hotkey="Z"
      />
    </div>
  );
}

/** A key press gives the same squeeze a click does on its button. */
function pressButton(choice: Choice) {
  const button = document.querySelector<HTMLButtonElement>(`[data-choice="${choice}"]`);
  if (!button || button.disabled) return;

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  button.animate([{ transform: "scale(0.95)" }, { transform: "scale(1)" }], {
    duration: 160,
    easing: "ease-out",
  });
}

function useShortcuts(pick: (choice: Choice) => Promise<void>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const choice = KEYS[event.key.toLowerCase()];
      if (!choice || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      pressButton(choice);
      void pick(choice);
    };
    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [pick]);
}

/** The last deck that loaded, kept on screen while the next one is read. */
function useShownDeck(version: number) {
  const view = useLoaded<DeckView>(`/api/calibrate?deck=${DECK}&v=${version}`);
  const [shown, setShown] = useState<DeckView | null>(null);

  useEffect(() => {
    if (view.state === "ready") setShown(view.data);
  }, [view]);

  return { view, shown, reading: view.state === "loading" };
}

function useDeck() {
  const [version, setVersion] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const [pending, setPending] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { view, shown, reading } = useShownDeck(version);
  const card = shown?.card ?? null;
  const busy = pending !== null || reading;
  const failedToRead = view.state === "error";

  useEffect(() => {
    if (shown || failedToRead) setPending(null);
  }, [shown, failedToRead]);

  const pick = useCallback(
    async (choice: Choice) => {
      const item = choice === "undo" ? history.at(-1) : card?.item;
      if (busy || !item) return;
      setPending(choice);
      const failure = await labelCalibration(
        DECK,
        item,
        choice === "undo" ? "undone" : choice
      );
      setError(failure);

      if (!failure)
        setHistory((past) => (choice === "undo" ? past.slice(0, -1) : [...past, item]));
      setVersion((v) => v + 1);
    },
    [busy, card, history]
  );

  return { view, shown, card, pick, pending, error, canUndo: history.length > 0 };
}

export function Calibrate() {
  const { view, shown, card, pick, pending, error, canUndo } = useDeck();
  useShortcuts(pick);

  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-8 pt-2 pb-6">
      <Intro view={shown} />
      {view.state === "error" && <Pending value={view} />}
      {error && <div className="text-[13px] text-alarm">{error}</div>}
      {shown && !card && <Empty>Nothing left to label in this deck.</Empty>}
      {card && <CaseFrame card={card} />}
      <Actions
        onPick={(choice) => void pick(choice)}
        canUndo={canUndo}
        ready={card !== null}
        pending={pending}
      />
    </div>
  );
}
