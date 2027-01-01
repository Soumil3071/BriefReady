import type { FieldKey } from "./types";

/** One light colour per section, used for the card and for its lines in the message. */
export const TINT: Record<FieldKey, string> = {
  deliverable: "#cfe0f7", pages: "#d3efe9", features: "#ffe2b8", content: "#e3daf6", deadline: "#ffd3d0",
  budget: "#d5eec4", done: "#f9d5e7", limits: "#dfe3e8", style: "#f7efab",
};
