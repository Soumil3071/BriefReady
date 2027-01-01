/**
 * Asks the server once whether the AI is set up, and remembers the answer while the page is open.
 * A failed check is tried again, so one slow moment does not hide the AI for good.
 */
let known: boolean | null = null;
let pending: Promise<boolean> | null = null;

async function check(): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch("/api/ai", { cache: "no-store", signal: AbortSignal.timeout(5000) });
      if (response.ok) return (known = (await response.json()).available === true);
    } catch { /* Try again below. */ }
    await new Promise((done) => setTimeout(done, 600));
  }
  return false;
}

/** The remembered answer, or null if we have not heard back yet. */
export const aiKnown = () => known;
export const aiAvailable = (): Promise<boolean> =>
  known !== null ? Promise.resolve(known) : (pending ??= check().finally(() => { pending = null; }));
