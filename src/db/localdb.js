import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * LocalDB: a small JSON-file database used while the project is in development.
 *
 * - All data lives in one JSON file and is cached in memory.
 * - Reads return deep copies, so callers can never mutate the cache by accident.
 * - Writes go through `transaction()`. Transactions run one at a time, work on a
 *   copy of the data and are written to disk atomically (temp file + rename).
 *   If the callback throws, nothing is changed.
 *
 * To move to a real database later (PostgreSQL, MongoDB, ...), keep the same
 * method names in a new class and swap it in `db/index.js`.
 */
export class LocalDB {
  #file;
  #defaults;
  #data = null;
  #queue = Promise.resolve();

  /**
   * @param {string} file       absolute path of the JSON file
   * @param {() => object} defaults  returns the initial data for a new database
   */
  constructor(file, defaults) {
    this.#file = file;
    this.#defaults = defaults;
  }

  async init() {
    await fs.mkdir(path.dirname(this.#file), { recursive: true });
    let stored = null;
    try {
      stored = JSON.parse(await fs.readFile(this.#file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        throw new Error(`Cannot read database file ${this.#file}: ${err.message}`);
      }
    }
    // Keys that are missing from an older file are filled in from the defaults.
    this.#data = stored ? { ...this.#defaults(), ...stored } : this.#defaults();
    await this.#persist(this.#data);
  }

  /* ---------- reads ---------- */

  /** A list of documents, e.g. `db.collection('orders')`. */
  collection(name) {
    this.#assertReady();
    return structuredClone(this.#data[name] ?? []);
  }

  /** A single document, e.g. `db.doc('settings')`. */
  doc(name) {
    this.#assertReady();
    return structuredClone(this.#data[name]);
  }

  findById(name, id) {
    this.#assertReady();
    return structuredClone((this.#data[name] ?? []).find((d) => d.id === id) ?? null);
  }

  /* ---------- writes ---------- */

  /**
   * Run `fn(draft)` on a copy of the data and save it if it does not throw.
   * `fn` must be synchronous. Resolves with whatever `fn` returns.
   */
  transaction(fn) {
    this.#assertReady();
    const run = this.#queue.then(async () => {
      const draft = structuredClone(this.#data);
      const result = fn(draft);
      await this.#persist(draft);
      this.#data = draft;
      return result;
    });
    this.#queue = run.catch(() => {});
    return run;
  }

  insert(name, document) {
    return this.transaction((draft) => {
      (draft[name] ??= []).push(document);
      return structuredClone(document);
    });
  }

  /** Merge `patch` into the document with this id. Resolves null if it does not exist. */
  update(name, id, patch) {
    return this.transaction((draft) => {
      const found = (draft[name] ?? []).find((d) => d.id === id);
      if (!found) return null;
      Object.assign(found, patch);
      return structuredClone(found);
    });
  }

  /** Resolves true if a document was removed. */
  remove(name, id) {
    return this.transaction((draft) => {
      const list = draft[name] ?? [];
      const index = list.findIndex((d) => d.id === id);
      if (index === -1) return false;
      list.splice(index, 1);
      return true;
    });
  }

  /** Replace everything with the default data. */
  reset() {
    return this.transaction((draft) => {
      for (const key of Object.keys(draft)) delete draft[key];
      Object.assign(draft, this.#defaults());
    });
  }

  /* ---------- internals ---------- */

  #assertReady() {
    if (!this.#data) throw new Error('LocalDB is not ready. Call init() first.');
  }

  async #persist(data) {
    const tmp = `${this.#file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, this.#file);
  }
}
