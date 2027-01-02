export type Notice = string | null;

export type Given = "yes" | "no" | "later";

export interface Question {
  id: string;
  text: string;
  reasons: string[];
}

export interface Feedback {
  question: Question | null;
  open: Question[];
  /** The user's click, kept back for a moment so that Undo has nothing to take back. */
  given: { id: string; answer: Given; from: "row" | "panel"; at: number } | null;
  /** The agent's last reply offers numbered choices, so a digit may be meant for it. */
  isDigitTaken: boolean;
}

declare module "claude-code" {
  interface PluginState {
    "pal-status": { notice: Notice; feedback: Feedback };
  }
}
