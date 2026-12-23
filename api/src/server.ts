import fs from 'fs';
import path from 'path';
import { DATA_DIR, HOST, ML_ENDPOINT, PORT, ROOT_DIR, shareOrigin } from './config.js';
import { buildApp } from './app.js';
import { SqliteDatabaseService } from './db/sqlite.js';
import { HttpMlService } from './ml/client.js';

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new SqliteDatabaseService(path.join(DATA_DIR, 'findmyshot.db'));
  await db.init();
  await db.failInterruptedEvents();

  const app = await buildApp({
    db,
    ml: new HttpMlService(ML_ENDPOINT),
    previewsDir: path.join(DATA_DIR, 'previews'),
    webDir: path.join(ROOT_DIR, 'web', 'dist'),
    shareOrigin
  });
  await app.listen({ port: PORT, host: HOST });

  console.log(`\nFindMyShot is running: http://localhost:${PORT}`);
  const origin = shareOrigin();
  if (origin) console.log(`Phones on the same Wi-Fi:  ${origin}`);
}

main().catch(err => {
  console.error('Could not start FindMyShot:', err.message || err);
  process.exit(1);
});
