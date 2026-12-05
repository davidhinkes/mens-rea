import { ruleById } from "./rules";
import { SKILLS, type CaseFile } from "./types";

/** Validate a case file. Returns a list of problems; empty means playable. */
export function validateCase(cf: CaseFile): string[] {
  const errs: string[] = [];
  const need = (cond: unknown, msg: string) => { if (!cond) errs.push(msg); };
  if (!cf || typeof cf !== "object") return ["Case file is not an object."];

  for (const k of ["id", "title", "type", "blurb", "setting", "clientId", "truth"] as const)
    need(typeof cf[k] === "string" && (cf[k] as string).length > 0, `Missing ${k}.`);
  need(cf.charge?.name && cf.charge?.code, "Missing charge.");
  if (cf.charge?.code) need(ruleById(cf.charge.code), `Charge code ${cf.charge.code} is not in the legal code.`);
  if (cf.lesserCharge?.code) need(ruleById(cf.lesserCharge.code), `Lesser charge code ${cf.lesserCharge.code} is not in the legal code.`);
  const arrays = ["characters", "evidence", "facts", "leads", "motions", "pleaTiers"] as const;
  for (const k of arrays) need(Array.isArray(cf[k]), `${k} must be an array.`);
  if (errs.length) return errs;

  const ids = new Set<string>();
  const uniq = (id: string, what: string) => { need(!ids.has(id), `Duplicate id ${id} (${what}).`); ids.add(id); };
  cf.characters.forEach((c) => uniq(c.id, "character"));
  cf.evidence.forEach((e) => uniq(e.id, "evidence"));
  cf.facts.forEach((f) => uniq(f.id, "fact"));
  cf.leads.forEach((l) => uniq(l.id, "lead"));
  cf.motions.forEach((m) => uniq(m.id, "motion"));

  const charIds = new Set(cf.characters.map((c) => c.id));
  const evIds = new Set(cf.evidence.map((e) => e.id));
  const factIds = new Set(cf.facts.map((f) => f.id));
  const leadIds = new Set(cf.leads.map((l) => l.id));

  need(charIds.has(cf.clientId), "Client is not among the characters.");
  need(cf.characters.some((c) => c.testifies && c.side === "prosecution"), "Needs at least one prosecution witness who testifies.");
  need(cf.characters.length >= 3 && cf.characters.length <= 8, "Needs 3 to 8 characters.");
  need(cf.evidence.length >= 2 && cf.evidence.length <= 7, "Needs 2 to 7 evidence items.");

  for (const e of cf.evidence) need(e.weight >= 5 && e.weight <= 25, `Evidence ${e.id} weight must be 5..25.`);
  const start = cf.evidence.reduce((s, e) => s + e.weight, 0);
  need(start >= 40 && start <= 100, `Starting strength ${start} should be 40..100.`);

  for (const f of cf.facts) {
    need(f.knownBy?.length, `Fact ${f.id} is known by nobody.`);
    for (const k of f.knownBy ?? []) {
      if (k.startsWith("lead:")) need(leadIds.has(k.slice(5)), `Fact ${f.id} names unknown lead ${k}.`);
      else need(charIds.has(k), `Fact ${f.id} names unknown character ${k}.`);
    }
    for (const u of f.undercuts ?? []) need(evIds.has(u), `Fact ${f.id} undercuts unknown evidence ${u}.`);
    if (f.unlock?.check) need(SKILLS.includes(f.unlock.check.skill), `Fact ${f.id} has unknown skill.`);
    for (const s of f.unlock?.shown ?? []) need(evIds.has(s) || factIds.has(s), `Fact ${f.id} unlock names unknown id ${s}.`);
  }
  for (const l of cf.leads) {
    for (const r of l.reveals) need(factIds.has(r), `Lead ${l.id} reveals unknown fact ${r}.`);
    need(l.blocks >= 0 && l.money >= 0, `Lead ${l.id} has a negative cost.`);
  }
  for (const m of cf.motions) {
    need(ruleById(m.rule), `Motion ${m.id} cites unknown rule ${m.rule}.`);
    for (const s of m.supportedBy) need(factIds.has(s), `Motion ${m.id} names unknown fact ${s}.`);
    for (const e of m.effects) if (e.kind === "suppress") need(evIds.has(e.evidenceId), `Motion ${m.id} suppresses unknown evidence.`);
    need(m.difficulty >= 0 && m.difficulty <= 8, `Motion ${m.id} difficulty must be 0..8.`);
  }

  // At least one defense route: a helpful fact someone can reveal that undercuts evidence or supports a motion.
  const routes = cf.facts.filter((f) => f.helpsDefense && (f.undercuts?.length || cf.motions.some((m) => m.supportedBy.includes(f.id))));
  need(routes.length >= 2, "Needs at least two helpful facts that undercut evidence or support a motion.");

  need(cf.pleaTiers.length >= 2, "Needs at least two plea tiers.");
  for (let i = 1; i < cf.pleaTiers.length; i++)
    need(cf.pleaTiers[i - 1].minStrength > cf.pleaTiers[i].minStrength, "Plea tiers must be sorted by minStrength, high to low.");
  need(cf.outcomes && ["acquittal", "lesser", "hung", "guilty"].every((k) => typeof (cf.outcomes as Record<string, string>)[k] === "string"), "Missing outcome texts.");
  need(cf.blocks >= 3 && cf.blocks <= 8, "Discovery blocks must be 3..8.");
  need(cf.prosecutor?.name && cf.judge?.name, "Missing prosecutor or judge.");
  need(cf.fee && typeof cf.fee.retainer === "number", "Missing fee.");
  return errs;
}
