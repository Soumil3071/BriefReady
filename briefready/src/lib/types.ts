/** The decisions every project needs. Each one becomes a card. */
export const FIELD_KEYS = [
  "deliverable", "pages", "features", "content", "deadline", "budget", "done", "limits", "style",
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
/** Decisions that are lists, so a later phrase can add to them. */
export const LIST_FIELDS: readonly FieldKey[] = ["pages", "features", "limits", "style"];
export type Status = "confirmed" | "unclear" | "missing";

/** One numbered piece of a message. start and end are positions in the original text. */
export interface Phrase {
  id: string;
  source: number; // 0 is the first request, 1 and up are client replies
  n: number;
  start: number;
  end: number;
  text: string;
  smallTalk: boolean;
}

/** A normalised value, used only to compare two quotes for conflicts. Never shown as a fact. */
export type Value =
  | { kind: "count"; n: number }
  | { kind: "names"; names: string[]; sections: boolean }
  | { kind: "date"; month: number; day: number; year?: number; milestone: boolean }
  | { kind: "money"; low: number; high: number; currency: string; partial: boolean }
  | { kind: "content"; text: boolean; images: boolean };

/** A link from a card to the client's exact words. The quote is always copied from the source. */
export interface Evidence {
  source: number;
  start: number;
  end: number;
  quote: string;
  status: "confirmed" | "unclear";
  reason?: string;
  origin: "rule" | "ai" | "user";
  /** The AI put this phrase in a different section, so a person should decide. */
  disputed?: boolean;
  /** Set when a person says yes to an AI suggestion or settles a disagreement. */
  accepted?: boolean;
  value?: Value;
}

export interface Field {
  key: FieldKey;
  evidence: Evidence[];
  /** Earlier wording that a client reply has since answered. Kept so tracing stays honest. */
  replaced?: Evidence[];
  /** Typed by the user. Always shown as "Added by you", never as the client's words. */
  userValue?: string;
}

export interface Assessment {
  status: Status;
  reason?: string;
  conflict?: [Evidence, Evidence];
}

export interface Project {
  /** sources[0] is the request, the rest are replies. They are never changed. */
  sources: string[];
  fields: Record<FieldKey, Field>;
  /** How many of the sources the AI has sorted. */
  sorted?: number;
  /** The question order the client was last sent, so numbered answers match. */
  asked?: FieldKey[];
}
