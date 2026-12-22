import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { gunzip, gzip } from '../worker/index.js';
import { backUpTrees, treesPerRun, versionsPerTree } from '../worker/backups.js';
import { maxBackupBytes, maxPreviewFileBytes, maxTotalFileBytes } from '../worker/limits.js';
import { createD1 } from './helpers/d1.js';

const day = 24 * 60 * 60 * 1000;
const week = 7 * day;
const sunday = Date.UTC(2027, 0, 3, 3);

async function setup(t) {
  t.mock.method(console, 'log', () => {});
  const objects = new Map();
  const env = {
    DB: createD1(),
    MEDIA: {
      put: async (key, bytes, options) => void objects.set(key, { bytes, ...options }),
      delete: async keys => [keys].flat().forEach(key => objects.delete(key)),
    },
  };
  env.DB.raw.prepare("INSERT INTO users (id, email, created_at) VALUES ('u1', 'louise@example.org', 1)").run();
  const addTree = async (id, text = '0 HEAD\r\n0 TRLR\r\n') => env.DB.raw
    .prepare("INSERT INTO trees (id, owner_id, name, people, revision, gedcom, created_at, updated_at) VALUES (?, 'u1', 'Famille Été', 2, 1, ?, 1, 1)")
    .run(id, await gzip(text));
  const edit = id => env.DB.raw.prepare('UPDATE trees SET revision = revision + 1 WHERE id = ?').run(id);
  const counted = () => env.DB.raw.prepare('SELECT count(*) AS total FROM tree_backups').get().total;
  return { env, objects, addTree, edit, counted };
}

test('le passage du dimanche copie le GEDCOM dans R2, avec de quoi le rendre à son propriétaire', async t => {
  const { env, objects, addTree } = await setup(t);
  await addTree('a1', '0 HEAD\r\n0 @I1@ INDI\r\n0 TRLR\r\n');
  await worker.scheduled({ scheduledTime: sunday }, env);
  const [[key, file]] = objects;
  assert.equal(key, 'sauvegardes/a1/2027-01-03-r1.ged.gz');
  assert.equal(await gunzip(file.bytes), '0 HEAD\r\n0 @I1@ INDI\r\n0 TRLR\r\n');
  assert.deepEqual(file.customMetadata, { name: encodeURIComponent('Famille Été'), owner: 'louise@example.org', people: '2', revision: '1' });
});

test('un arbre inchangé, ou déjà copié cette semaine, n’est pas recopié', async t => {
  const { env, addTree, edit } = await setup(t);
  await addTree('a1');
  assert.equal((await backUpTrees(env, sunday)).saved, 1);
  edit('a1');
  assert.equal((await backUpTrees(env, sunday + 600_000)).saved, 0);
  assert.equal((await backUpTrees(env, sunday + week)).saved, 1);
  assert.equal((await backUpTrees(env, sunday + 2 * week)).saved, 0);
});

test('les arbres restants sont pris aux passages suivants', async t => {
  const { env, addTree, counted } = await setup(t);
  for (let index = 0; index < treesPerRun + 3; index++) await addTree(`a${index}`);
  assert.equal((await backUpTrees(env, sunday)).saved, treesPerRun);
  assert.equal((await backUpTrees(env, sunday + 600_000)).saved, 3);
  assert.equal(counted(), treesPerRun + 3);
});

test('seules les dernières versions sont gardées, même anciennes', async t => {
  const { env, objects, addTree, edit, counted } = await setup(t);
  await addTree('a1');
  for (let index = 0; index < versionsPerTree + 2; index++) {
    await backUpTrees(env, sunday + index * week);
    edit('a1');
  }
  assert.equal(counted(), versionsPerTree);
  assert.deepEqual([...objects.keys()].map(key => key.match(/-r(\d+)/)[1]), ['3', '4', '5', '6']);
  env.DB.raw.exec('UPDATE trees SET revision = 6');
  await backUpTrees(env, sunday + 100 * week);
  assert.equal(objects.size, versionsPerTree);
});

test('les copies d’un arbre supprimé restent un mois', async t => {
  const { env, objects, addTree } = await setup(t);
  await addTree('a1');
  await backUpTrees(env, sunday);
  env.DB.raw.exec('DELETE FROM trees');
  await backUpTrees(env, sunday + 4 * week);
  assert.equal(objects.size, 1);
  await backUpTrees(env, sunday + 5 * week);
  assert.equal(objects.size, 0);
});

test('un échec est noté, n’empêche pas les autres copies et sera retenté', async t => {
  const { env, addTree } = await setup(t);
  const errors = t.mock.method(console, 'error', () => {});
  await addTree('a1');
  await addTree('a2');
  const { put } = env.MEDIA;
  env.MEDIA.put = async (key, ...rest) => {
    if (key.includes('/a1/')) throw new Error('R2');
    return put(key, ...rest);
  };
  assert.deepEqual(await backUpTrees(env, sunday), { saved: 1, failed: 1, deleted: 0 });
  assert.equal(errors.mock.callCount(), 1);
  env.MEDIA.put = put;
  assert.deepEqual(await backUpTrees(env, sunday + 600_000), { saved: 1, failed: 0, deleted: 0 });
});

test('les photos et les sauvegardes tiennent dans les 10 Go gratuits de R2', async t => {
  assert.ok(maxTotalFileBytes + maxBackupBytes + maxPreviewFileBytes < 10_000_000_000);
  const { env, objects, addTree } = await setup(t);
  t.mock.method(console, 'error', () => {});
  await addTree('a1');
  env.DB.raw.prepare("INSERT INTO tree_backups VALUES ('k', 'a2', 1, ?, ?)").run(maxBackupBytes, sunday);
  assert.equal((await backUpTrees(env, sunday)).failed, 1);
  assert.equal(objects.size, 0);
});
