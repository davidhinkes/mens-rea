// Persistence. DbStore uses the artifact's db capability (private per-player subtree),
// LocalStore falls back to localStorage. Documents: "career", "case-<id>" (locked case file),
// "progress-<id>" (play state, transcripts, legal documents).
import { getCapability } from "../harness/agent";

export interface Store {
  readonly kind: "db" | "local" | "memory";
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
    // One write at a time per document.
    const prev = this.queue.get(key) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(() => this.ref(key).set({ json: JSON.stringify(value), at: Date.now() }));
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

export async function openStore(): Promise<Store> {
  const [db, user] = await Promise.all([getCapability<DB>("db"), getCapability<User>("user")]);
  if (db && user) {
    try {
      const uid = await user.id();
      if (uid) return new DbStore(db, uid);
    } catch { /* fall through */ }
  }
  return new LocalStore();
}
