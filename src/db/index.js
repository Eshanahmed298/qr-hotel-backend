import { config } from '../config.js';
import { LocalDB } from './localdb.js';
import { createSeed } from './seed.js';

/** The single database instance used by the whole server. */
export const db = new LocalDB(config.dbFile, createSeed);
