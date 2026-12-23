import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const isWindows = process.platform === 'win32';
export const venvPython = path.join(root, '.venv', isWindows ? 'Scripts/python.exe' : 'bin/python');
export const isSetUp = () =>
  existsSync(venvPython)
  && existsSync(path.join(root, 'ml-worker', 'models', 'glintr100.onnx'))
  && existsSync(path.join(root, 'ml-worker', 'models', 'scrfd_10g_bnkps.onnx'))
  && existsSync(path.join(root, 'api', 'dist', 'server.js'))
  && existsSync(path.join(root, 'web', 'dist', 'index.html'));
