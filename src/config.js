import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV_SECRET = 'dev-only-secret-change-me';

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET || DEV_SECRET,
  tokenTtl: process.env.TOKEN_TTL || '12h',
  dbFile: path.resolve(serverRoot, process.env.DB_FILE || 'data/db.json'),
  uploadsDir: path.join(path.dirname(path.resolve(serverRoot, process.env.DB_FILE || 'data/db.json')), 'uploads'),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  clientDist: path.resolve(serverRoot, '../client/dist'),
};

if (config.env === 'production' && config.jwtSecret === DEV_SECRET) {
  throw new Error('JWT_SECRET must be set when NODE_ENV=production');
}
