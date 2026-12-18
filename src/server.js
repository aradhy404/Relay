import { app } from './app.js';
import { db } from './db.js';
import { startWorker } from './worker.js';

const server = app.listen(3000, () => {
  console.log('listening on 3000');
});

const worker = startWorker();

// On Ctrl+C or a deploy: stop taking requests, let the worker finish its round, close the database.
async function shutdown() {
  console.log('shutting down');
  server.close();
  await worker.stop();
  await db.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
