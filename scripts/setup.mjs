// One-time install: Python packages, face models, and the web app build.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { isWindows, root, venvPython } from './common.mjs';

function run(title, command, args, cwd = root) {
  console.log(`\n> ${title}`);
  // npm is a .cmd file on Windows, which only runs through a shell.
  const shell = isWindows && command === 'npm';
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell });
  if (result.status !== 0) {
    console.error(`\nSetup stopped at: ${title}. Fix the error above and run "npm run setup" again.`);
    process.exit(1);
  }
}

function findPython() {
  const check = 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)';
  const candidates = isWindows ? [['py', '-3'], ['python'], ['python3']] : [['python3'], ['python']];
  return candidates.find(([cmd, ...args]) =>
    spawnSync(cmd, [...args, '-c', check], { stdio: 'ignore' }).status === 0);
}

if (!existsSync(venvPython)) {
  const python = findPython();
  if (!python) {
    console.error('Python 3.10 or newer was not found. Install it from https://www.python.org/downloads/ and try again.');
    process.exit(1);
  }
  run('Creating a private Python environment', python[0], [...python.slice(1), '-m', 'venv', '.venv']);
}
run('Installing Python packages', venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '-q', '-r', 'ml-worker/requirements.txt']);
run('Downloading face models (about 280 MB, first time only)', venvPython, ['ml-worker/download_models.py']);
for (const part of ['api', 'web']) {
  run(`Installing ${part} packages`, 'npm', ['ci', '--no-audit', '--no-fund'], path.join(root, part));
  run(`Building ${part}`, 'npm', ['run', 'build'], path.join(root, part));
}
console.log('\nSetup finished. Start FindMyShot with: npm start');
