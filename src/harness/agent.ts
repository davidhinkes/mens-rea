// The Agent interface: the only thing in the game that talks to a model.
// SampleAgent uses the artifact's in-app "sample" capability (the player's Claude account).
// MockAgent stands in when Claude isn't available (local dev, headless tests).

import { ApiAgent, type Health } from "./api";

export type Tier = "quick" | "default" | "complex";
export interface Msg { role: "user" | "assistant"; content: string; }

export interface Tool {
  name: string;
  description: string;
  inputSchema?: { type: "object"; properties?: Record<string, unknown>; required?: string[] };
  execute(input: Record<string, unknown>): unknown;
}

export interface CallOpts {
  tier: Tier;
  tools?: Tool[];
  onText?: (text: string) => void;
  signal?: AbortSignal;
  effort?: "low" | "medium" | "high";
  /**
   * Tools the model must call before it replies (L32). Words written in the same step as one of
   * these calls are pre-check chatter ("let me check...", a refusal it then reverses): they are
   * held back and dropped, and only used if the model writes nothing after. Until such a tool has
   * been called, a step's words are shown when the step ends, so nothing shown is ever withdrawn (L2).
   */
  preambleTools?: string[];
  /**
   * Tools the model calls after it has replied (record_statement, offer_choices). When a step has
   * words and only calls these, they run and the turn ends: asking the model to continue only
   * made it repeat its reply (L32).
   */
  finalTools?: string[];
  /** Hints for MockAgent only. */
  mock?: { role: string; factIds?: string[] };
}

export interface Agent {
  readonly mode: "claude" | "mock";
  text(input: string | Msg[], opts: CallOpts): Promise<string>;
  json<T>(input: string | Msg[], opts: CallOpts): Promise<T>;
}

export class AgentError extends Error {
  constructor(public code: string, message: string, public partial?: string) { super(message); }
}

// ---------- in-app Claude ----------

type SampleFn = ((input: string | Msg[], opts?: Record<string, unknown>) => Promise<{ text: string; truncated: boolean }>) & {
  json: <T>(input: string | Msg[], opts?: Record<string, unknown>) => Promise<T>;
  limits: () => Promise<{ tools?: unknown }>;
};

export class SampleAgent implements Agent {
  readonly mode = "claude" as const;
  constructor(private sample: SampleFn, public toolsOk: boolean) {}

  private opts(o: CallOpts) {
    const r: Record<string, unknown> = { modelTier: o.tier };
    if (o.effort && o.tier !== "quick") r.effort = o.effort;
    if (o.signal) r.signal = o.signal;
    if (o.onText) r.onText = ({ text }: { text: string }) => o.onText!(text);
    if (o.tools?.length) {
      r.tools = o.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, execute: (i: Record<string, unknown>) => t.execute(i ?? {}) }));
    } else r.cache = false;
    return r;
  }

  async text(input: string | Msg[], o: CallOpts) {
    try {
      const { text } = await this.sample(input, this.opts(o));
      return text;
    } catch (e) { throw wrap(e); }
  }

  async json<T>(input: string | Msg[], o: CallOpts) {
    try { return await this.sample.json<T>(input, this.opts(o)); } catch (e) { throw wrap(e); }
  }
}

function wrap(e: unknown) {
  const x = e as { code?: string; message?: string; text?: string };
  return new AgentError(x?.code ?? "upstream_error", x?.message ?? String(e), x?.text);
}

// ---------- offline stand-in ----------

const MOCK_LINES: Record<string, string[]> = {
  character: [
    "*shifts in the chair* I already told the police everything. What do you want from me?",
    "Look, I don't know what you're getting at. Ask me something straight.",
    "*long pause* Fine. Maybe there's more to it. Not that anyone asked.",
  ],
  voice: ["Suspicion: That pause was a second too long.", "Empathy: They're scared, not hostile. Go gently."],
};

export class MockAgent implements Agent {
  readonly mode = "mock" as const;
  private n = 0;

  async text(_input: string | Msg[], o: CallOpts) {
    const role = o.mock?.role ?? "character";
    if (role === "character" && o.tools) {
      const reveal = o.tools.find((t) => t.name === "reveal_fact");
      const id = o.mock?.factIds?.[this.n % Math.max(1, o.mock.factIds.length)];
      if (reveal && id) await reveal.execute({ fact_id: id });
      await o.tools.find((t) => t.name === "record_statement")?.execute({ summary: `Placeholder statement ${this.n + 1}: the witness says something you could use.` });
    }
    const pool = MOCK_LINES[role] ?? ["(Claude is offline. This is placeholder text.)"];
    const t = pool[this.n++ % pool.length];
    await new Promise((r) => setTimeout(r, 120));
    o.onText?.(t);
    return t;
  }

  async json<T>(_input: string | Msg[], o: CallOpts): Promise<T> {
    await new Promise((r) => setTimeout(r, 150));
    const role = o.mock?.role;
    if (role === "evaluator") return { score: 3, legal_basis: 1, evidence_cited: [], relevance: 1, persuasion: 0, unsupported_claims: [], claims_outside_record: [{ claim: "The guard has been fired before for violence", contradicts: false, why: "Offline: nothing in your notes says Briggs was ever fired; his record shows one prior complaint only if you found it." }, { claim: "Ruth never left the store", contradicts: true, why: "Offline: the incident report and the guard's statement both put her outside the door." }, { claim: "The officer laughed at her", contradicts: false, why: "Offline: no one has said that." }], note: "Offline mode: every argument scores 3.", strengths: ["You named the issue in front of the court."], weaknesses: ["Didn't say why the law should allow it.", "Didn't mention any facts from your case notes."], law_notes: "Offline: under Miranda and Missouri v. Seibert, a statement taken in custody before warnings is inadmissible, and warning afterward does not cure it." } as T;
    if (role === "release-objection") return { objects: true, ground: "Overbroad", argument: "Offline: the People object. The request is a fishing expedition into a third party's records." } as T;
    if (role === "ruling") return { prosecutor: "The People oppose, Your Honor.", judge: "I've heard enough. My ruling stands as entered." } as T;
    if (role === "investigator") { const id = o.mock?.factIds?.[0]; return (id ? { kind: "lead", id, narration: "Offline: you send a subpoena and wait." } : { kind: "none", plausible: true, narration: "Offline: nothing turns up." }) as T; }
    if (role === "motion") return { matchedId: o.mock?.factIds?.[0] ?? null, title: "Defense motion (offline)", rule: "Miranda", bar: 2, bar_reason: "Offline: a question-first interrogation is a strong Miranda/Seibert claim." } as T;
    if (role === "promises") return { kept: [false, false, false] } as T;
    if (role === "character") return { say: "(Offline) I've said what I'm going to say.", reveal: [], attitude: 0, choices: [] } as T;
    if (role === "people-direct") return { exchanges: [
      { q: "Please tell the jury your job.", a: "(Offline) I do what my title says. I was working that night." },
      { q: "What did you see?", a: "(Offline) What's in the report. She walked out without paying." },
      { q: "What happened next?", a: "(Offline) Things got physical at the door." }] } as T;
    if (role === "people-cross") return { exchanges: [
      { q: "(Offline) You're friends with the defendant, aren't you?", a: "(Offline) I know her. That doesn't change what I saw." },
      { q: "(Offline) And you only looked up after the shout?", a: "(Offline) I looked up in time." }] } as T;
    if (role === "leading") return { leading: /^(isn'?t|didn'?t|wasn'?t|you saw|so you)/i.test(String(_input).split('"""')[1] ?? ""), why: "Offline rule: starts like a leading question.", rephrase: "What did you see?" } as T;
    if (role === "generator") throw new AgentError("offline", "Case generation needs Claude.");
    return { line: "(placeholder)" } as T;
  }
}

// ---------- discovery ----------

declare global { interface Window { claude?: { use(name: string): Promise<unknown> } } }

export async function getCapability<T>(name: string): Promise<T | null> {
  try {
    if (!window.claude?.use) return null;
    return ((await window.claude.use(name)) as T) ?? null;
  } catch { return null; }
}

/**
 * Pick the backend: the in-app Claude capability when running as a Claude artifact, our own
 * server's Claude API proxy when self-hosted, and the offline stand-in otherwise.
 */
export async function getAgent(health: Health | null): Promise<Agent> {
  const sample = await getCapability<SampleFn>("sample");
  if (!sample) return health?.claude ? new ApiAgent() : new MockAgent();
  let toolsOk = false;
  try { toolsOk = !!(await sample.limits())?.tools; } catch { /* no tools */ }
  return new SampleAgent(sample, toolsOk);
}
