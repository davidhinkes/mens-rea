// Persistence. DbStore uses the artifact's db capability (private per-player subtree),
// LocalStore falls back to localStorage. Documents: "career", "case-<id>" (locked case file),
// "progress-<id>" (play state, transcripts, legal documents).
import { getCapability } from "../harness/agent";
import { apiHeaders, type Health } from "../harness/api";

export interface Store {
  readonly kind: "db" | "server" | "local" | "memory";
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

interface DocRef { get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>; set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void>; }
interface DB { collection(path: string): { doc(id: string): DocRef } }
interface User { id(): Promise<string | null> }

class DbStore implements Store {
  readonly kind = "db" as const;
  private queue = new Map<string, Promise<void>>();
  constructor(private db: DB, private uid: string) {}
  private ref(key: string) { return this.db.collection(`data/users/${this.uid}`).doc(key); }
  async get<T>(key: string) {
    const snap = await this.ref(key).get();
    if (!snap.exists) return null;
    const raw = snap.data()?.json;
    return typeof raw === "string" ? (JSON.parse(raw) as T) : null;
  }
  set(key: string, value: unknown) {
    // One write at a time per document. The document and the data are fixed when the save is
    // queued, not when it runs (L33).
    const ref = this.ref(key), doc = { json: JSON.stringify(value), at: Date.now() };
    const prev = this.queue.get(key) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(() => ref.set(doc));
    this.queue.set(key, next);
    return next;
  }
  async remove(key: string) { await this.ref(key).delete(); }
}

class LocalStore implements Store {
  readonly kind: "local" | "memory";
  private mem = new Map<string, string>();
  private ls: Storage | null = null;
  constructor() {
    try { localStorage.setItem("mr-probe", "1"); localStorage.removeItem("mr-probe"); this.ls = localStorage; } catch { this.ls = null; }
    this.kind = this.ls ? "local" : "memory";
  }
  async get<T>(key: string) {
    const raw = this.ls ? this.ls.getItem(`mens-rea:${key}`) : this.mem.get(key) ?? null;
    return raw ? (JSON.parse(raw) as T) : null;
  }
  async set(key: string, value: unknown) {
    const s = JSON.stringify(value);
    try { if (this.ls) this.ls.setItem(`mens-rea:${key}`, s); else this.mem.set(key, s); } catch { this.mem.set(key, s); }
  }
  async remove(key: string) { try { this.ls?.removeItem(`mens-rea:${key}`); } catch { /* ignore */ } this.mem.delete(key); }
}

/** Saves on our own server, in a folder per player. The player id doubles as a sync code. */
export class ServerStore implements Store {
  readonly kind = "server" as const;
  private queue = new Map<string, Promise<void>>();
  constructor(readonly player: string) {} // one store per sync code: switching codes makes a new one (L33)
  private url(key: string) { return `api/store/${encodeURIComponent(this.player)}/${encodeURIComponent(key)}`; }
  async get<T>(key: string) {
    const r = await fetch(this.url(key), { headers: apiHeaders() });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`load failed: ${r.status}`);
    return (await r.json()) as T;
  }
  set(key: string, value: unknown) {
    // Destination and data are fixed when the save is queued, so a save waiting behind a slow one
    // still goes to the career that made it, with the state it had then (L33).
    const url = this.url(key), body = JSON.stringify(value);
    const prev = this.queue.get(key) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(async () => {
      const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json", ...apiHeaders() }, body });
      if (!r.ok) throw new Error(`save failed: ${r.status}`);
    });
    this.queue.set(key, next);
    return next;
  }
  async remove(key: string) { await this.set(key, null); }
}

export function playerId(): string {
  try {
    let id = localStorage.getItem("mens-rea:player");
    if (!id) { id = crypto.randomUUID(); localStorage.setItem("mens-rea:player", id); }
    return id;
  } catch { return crypto.randomUUID(); }
}

export function setPlayerId(id: string) {
  try { localStorage.setItem("mens-rea:player", id.trim()); } catch { /* ignore */ }
}

export const validPlayerId = (id: string) => /^[A-Za-z0-9-]{8,64}$/.test(id.trim());

export async function openStore(health: Health | null): Promise<Store> {
  const [db, user] = await Promise.all([getCapability<DB>("db"), getCapability<User>("user")]);
  if (db && user) {
    try {
      const uid = await user.id();
      if (uid) return new DbStore(db, uid);
    } catch { /* fall through */ }
  }
  if (health?.store) return new ServerStore(playerId());
  return new LocalStore();
}
