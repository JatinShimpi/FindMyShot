// Runs the face engine and the app together. Ctrl+C stops both.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { isSetUp, root, venvPython } from './common.mjs';

if (!isSetUp()) {
  console.error('FindMyShot is not set up yet. Run this first: npm run setup');
  process.exit(1);
}

const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' };
if (process.argv.includes('--share')) env.FMS_SHARE = '1';

const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
function launch(name, command, args) {
  const child = spawn(command, args, { cwd: root, env, stdio: ['ignore', 'inherit', 'inherit'] });
  child.on('error', err => { console.error(`${name} could not start: ${err.message}`); stop(1); });
  child.on('exit', code => {
    if (!stopping) console.error(`${name} stopped unexpectedly (code ${code}).`);
    stop(code || 1);
  });
  children.push(child);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

const mlUrl = `http://127.0.0.1:${env.FMS_ML_PORT || '8001'}/health`;
if (await fetch(mlUrl).then(() => true, () => false)) {
  console.error('FindMyShot looks like it is already running (its face engine port is in use).');
  process.exit(1);
}
console.log('Loading face models...');
launch('Face engine', venvPython, [path.join('ml-worker', 'local_server.py')]);
const deadline = Date.now() + 120_000;
while (!stopping && !(await fetch(mlUrl).then(r => r.ok, () => false))) {
  if (Date.now() > deadline) { console.error('The face engine did not start in time.'); stop(1); }
  await new Promise(resolve => setTimeout(resolve, 500));
}
if (!stopping) launch('App', process.execPath, [path.join('api', 'dist', 'server.js')]);
