// Courtroom wording built from engine results. Pure strings: no page, no state, so it's testable.
import type { ClaimCheck } from "../engine/types";
import type { ArgumentKind } from "../harness/director";

/** The words of one challenged claim: who said what, and why. Formatting only; the engine decided it. */
export function objectionLines(kind: ArgumentKind, x: ClaimCheck, P: string, J: string): string[] {
  const claim = x.claim.replace(/[.!?]+$/, "");
  const why = x.why?.trim() || (x.contradicts ? "That isn't what the record shows." : "Nothing in the record supports that.");
  if (x.withdrawn) return [objectionLines(kind, { ...x, withdrawn: false }, P, J)[0],
    kind === "closing" ? `You: "Withdrawn, Your Honor." ${J}: "The jury will disregard it." ${why}`
    : kind === "cross" ? `You: "I'll withdraw the question." ${J}: "Move on, counsel." ${why}`
    : kind === "motion" ? `You withdraw the point. ${J}: "The court won't consider it." ${why}`
    : `You let it go. ${why} Backing down costs you some leverage.`];
  if (kind === "closing") return [
    `${P}: "Objection, Your Honor. ${x.contradicts ? "Counsel is misstating the evidence" : "Counsel is arguing facts not in evidence"}: ${claim}."`,
    x.caught
      ? `${J}: "Sustained. ${why} Counsel may argue what the evidence shows, not add to it. The jury will disregard that remark."`
      : `${J}: "Overruled. The jury heard the evidence and will decide for itself what it showed." It got past, but it still isn't in your notes: ${why}`,
  ];
  if (kind === "cross") return [
    `${P}: "Objection. The question assumes a fact not in evidence: ${claim}."`,
    x.caught ? `${J}: "Sustained. ${why} Rephrase, counsel, or move on."` : `${J}: "Overruled. The witness may answer." It got past, but it isn't in your notes: ${why}`,
  ];
  if (kind === "motion") return [
    `${P}: "The motion leans on something that isn't in the record: ${claim}."`,
    x.caught ? `${J}: "The court won't rely on it. ${why}"` : `${J}: "Noted. The court will give it whatever weight it deserves." It isn't in your notes: ${why}`,
  ];
  return [
    `${P}: "${claim}? Show me where that is in the file."`,
    x.caught ? `It isn't. ${why} The bluff costs you leverage.` : `${P} lets it slide for now. It isn't in your notes: ${why}`,
  ];
}


/** A claim quoted mid-sentence: "promised you the guard..." not "promised you The guard...". Names keep their capital. */
export function midSentence(claim: string): string {
  const t = claim.trim().replace(/[.!?]+$/, "");
  return /^(The|A|An|He|She|They|It|His|Her|Their|There|That|This|Nobody|No one|Someone)\b/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
}
