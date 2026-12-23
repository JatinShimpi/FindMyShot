import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { buildApp } from '../src/app.js';
import { SqliteDatabaseService } from '../src/db/sqlite.js';
import { IMlService } from '../src/ml/interface.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fms-test-'));
const photos = path.join(tmp, 'photos');
const previewsDir = path.join(tmp, 'previews');
const REMOTE = { remoteAddress: '192.168.1.50' };
const LOCAL = { headers: { host: 'localhost:3000' } };

const ml: IMlService = {
  async indexFolder(_folder, _id, previewDir) {
    fs.mkdirSync(previewDir, { recursive: true });
    for (const f of ['a b.HEIC', 'c.jpg']) fs.writeFileSync(path.join(previewDir, `${f}.thumb.jpg`), `thumb ${f}`);
    return {
      photoCount: 2, faceCount: 2, skippedFiles: [],
      profiles: ['prof_1', 'prof_2'].map((id, i) => ({
        profile_id: id, face_count: 1, matched_file_ids: [['a b.HEIC', 'c.jpg'][i]], exemplar_vectors: ['x']
      })),
      photos: ['a b.HEIC', 'c.jpg'].map(f => ({ file_id: f, filename: f, width: 1, height: 1 }))
    };
  },
  async matchSelfies(_selfies, profiles) {
    const mine = profiles.filter(p => p.profileId === 'prof_1');
    return {
      matchedFileIds: mine.flatMap(p => p.matchedFileIds),
      matchedProfiles: mine.map(p => ({ profileId: p.profileId, score: 0.9, photoCount: 1 })),
      totalMatches: mine.length
    };
  }
};

let app: Awaited<ReturnType<typeof buildApp>>;
let slug: string;
const url = (p = '') => `/api/events/${slug}${p}`;
const selfie = {
  payload: '--x\r\nContent-Disposition: form-data; name="selfies"; filename="s.jpg"\r\nContent-Type: image/jpeg\r\n\r\nhi\r\n--x--\r\n',
  type: { 'content-type': 'multipart/form-data; boundary=x' }
};
const create = (payload: object, extra: object = LOCAL) =>
  app.inject({ method: 'POST', url: '/api/events', payload, ...extra });
const login = async (passcode = '4321', remoteAddress = REMOTE.remoteAddress) => {
  const res = await app.inject({ method: 'POST', url: url('/verify'), payload: { passcode }, remoteAddress });
  return { status: res.statusCode, auth: { authorization: `Bearer ${res.json().token}` } };
};

before(async () => {
  fs.mkdirSync(photos);
  for (const f of ['a b.HEIC', 'c.jpg', 'unindexed.jpg']) fs.writeFileSync(path.join(photos, f), `original ${f}`);
  const db = new SqliteDatabaseService(path.join(tmp, 'test.db').replace(/\\/g, '/'));
  await db.init();
  app = await buildApp({ db, ml, previewsDir });
  const res = await create({ name: 'Trek', folderPath: photos, passcode: '4321', allowBrowseAll: false });
  assert.equal(res.statusCode, 201);
  slug = res.json().slug;
  await new Promise(resolve => setTimeout(resolve, 200));
});
after(async () => {
  await app.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* Windows may still hold the db file */ }
});

test('only the laptop itself can create or list albums', async () => {
  const payload = { name: 'x', folderPath: photos };
  assert.equal((await create(payload, REMOTE)).statusCode, 403);
  assert.equal((await create(payload, { headers: { host: 'evil.example' } })).statusCode, 403);
  assert.equal((await create(payload, { headers: { host: 'localhost', 'x-forwarded-for': '1.2.3.4' } })).statusCode, 403);
  assert.equal((await app.inject({ url: '/api/events', ...REMOTE })).statusCode, 403);
  assert.equal((await app.inject({ method: 'DELETE', url: url(), ...REMOTE })).statusCode, 403);
});

test('bad album input is rejected', async () => {
  assert.equal((await create({ name: 'x', folderPath: path.join(tmp, 'nope') })).statusCode, 400);
  assert.equal((await create({ name: 'x', folderPath: 'photos' })).statusCode, 400);
  assert.equal((await create({ name: 'x', folderPath: photos, passcode: '12' })).statusCode, 400);
});

test('search and gallery need the passcode', async () => {
  const post = (headers: object) =>
    app.inject({ method: 'POST', url: url('/match'), payload: selfie.payload, headers: { ...selfie.type, ...headers }, ...REMOTE });
  assert.equal((await post({})).statusCode, 401);
  assert.equal((await post({ authorization: `Bearer ${Date.now() + 1e6}.forged` })).statusCode, 401);
  assert.equal((await app.inject({ url: url('/photos'), ...REMOTE })).statusCode, 401);
  assert.equal((await login('0000')).status, 401);

  const { auth } = await login();
  assert.equal((await app.inject({ url: url('/photos'), headers: auth, ...REMOTE })).statusCode, 403); // browsing is off
  const res = await post(auth);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().matchedPhotos.map((p: any) => p.fileId), ['a b.HEIC']);
});

test('photo links work only for the signed photo', async () => {
  const list = (await app.inject({ url: url('/photos'), ...LOCAL })).json();
  const [first, second] = list.photos;
  const get = (u: string) => app.inject({ url: u, ...REMOTE });

  const thumb = await get(first.thumbnailUrl);
  assert.equal(thumb.headers['content-type'], 'image/jpeg');
  assert.equal(thumb.body, 'thumb a b.HEIC');
  assert.equal((await get(first.originalUrl)).body, 'original a b.HEIC');

  assert.equal((await get(first.thumbnailUrl.split('?')[0])).statusCode, 403);
  const stolenSig = first.originalUrl.split('?')[1];
  assert.equal((await get(`${second.originalUrl.split('?')[0]}?${stolenSig}`)).statusCode, 403);
  assert.equal((await get(url('/photos/..%2Ftest.db/original?') + stolenSig)).statusCode, 403);
});

test('people can only erase faces that matched their selfie', async () => {
  const { auth } = await login();
  const res = await app.inject({ method: 'POST', url: url('/match'), payload: selfie.payload, headers: { ...selfie.type, ...auth }, ...REMOTE });
  const [mine] = res.json().matchedProfiles;
  const erase = (id: string) => app.inject({
    method: 'DELETE', url: url(`/profiles/${id}`), headers: { ...auth, 'x-erase-token': mine.eraseToken }, ...REMOTE
  });
  assert.equal((await erase('prof_2')).statusCode, 403);
  assert.equal((await erase('prof_1')).statusCode, 200);
});

test('passcode guessing is blocked after 10 tries, even in parallel', async () => {
  const tries = await Promise.all(Array.from({ length: 30 }, () => login('9999', '192.168.1.99')));
  assert.equal(tries.filter(t => t.status === 401).length, 10);
  assert.equal((await login('4321', '192.168.1.99')).status, 429);
  assert.equal((await login('4321', '192.168.1.98')).status, 200);
});

test('deleting an album removes previews but not the original photos', async () => {
  assert.equal(fs.readdirSync(previewsDir).length, 1);
  assert.equal((await app.inject({ method: 'DELETE', url: url(), ...LOCAL })).statusCode, 200);
  assert.equal(fs.readdirSync(previewsDir).length, 0);
  assert.equal((await app.inject({ url: url(), ...LOCAL })).statusCode, 404);
  assert.equal(fs.readdirSync(photos).length, 3);
});
