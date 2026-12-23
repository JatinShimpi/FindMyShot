import os from 'os';
import path from 'path';
import dotenv from 'dotenv';

// Works from both src/ (dev) and dist/ (built).
export const ROOT_DIR = path.resolve(__dirname, '..', '..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const PORT = parseInt(process.env.PORT || '3000', 10);
export const ML_ENDPOINT = `http://127.0.0.1:${process.env.FMS_ML_PORT || '8001'}`;
export const DATA_DIR = path.resolve(ROOT_DIR, process.env.FMS_DATA_DIR || 'data');

// Off by default: only this laptop can open the app. `npm run share` turns it on.
export const SHARE = process.env.FMS_SHARE === '1';
export const HOST = SHARE ? '0.0.0.0' : '127.0.0.1';

/** Address phones on the same Wi-Fi can use, or null when sharing is off. */
export function shareOrigin(): string | null {
  if (!SHARE) return null;
  const addresses = Object.values(os.networkInterfaces())
    .flat()
    .filter(a => a && a.family === 'IPv4' && !a.internal)
    .map(a => a!.address);
  // Prefer home/office Wi-Fi ranges over virtual adapters (WSL, Docker, VPN).
  const best = process.env.FMS_SHARE_HOST
    || addresses.find(a => a.startsWith('192.168.') && !a.endsWith('.1'))
    || addresses.find(a => a.startsWith('10.'))
    || addresses[0];
  return best ? `http://${best}:${PORT}` : null;
}
