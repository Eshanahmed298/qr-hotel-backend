import { createApp } from './app.js';
import { config } from './config.js';
import { db } from './db/index.js';
import { closeAllClients } from './utils/events.js';

await db.init();

const server = createApp().listen(config.port, () => {
  console.log(`Dastarkhwan server running on http://localhost:${config.port}`);
  console.log(`Database file: ${config.dbFile}`);
});

function shutdown(signal) {
  console.log(`\n${signal} received, shutting down`);
  closeAllClients();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
