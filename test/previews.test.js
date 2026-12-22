import assert from 'node:assert/strict';
import test from 'node:test';
import { unstable_readConfig as readConfig } from 'wrangler';

const read = config => readConfig({ config }, { hideWarnings: true });
const { previews, ...production } = read('wrangler.jsonc');

test('pull request previews never use the real trees and photos', () => {
  const [database, bucket] = [production.d1_databases[0], production.r2_buckets[0]];
  const [previewDatabase, previewBucket] = [previews.d1_databases[0], previews.r2_buckets[0]];
  assert.deepEqual([previewDatabase.binding, previewBucket.binding], [database.binding, bucket.binding]);
  assert.notEqual(previewDatabase.database_id, database.database_id);
  assert.notEqual(previewBucket.bucket_name, bucket.bucket_name);
  // Migrations tried on a preview go to the database that previews read.
  assert.equal(read('wrangler.preview-migrations.jsonc').d1_databases[0].database_id, previewDatabase.database_id);
  // The smaller share of the free storage applies to previews only.
  assert.ok(previews.vars.PREVIEW);
  assert.equal(production.vars.PREVIEW, undefined);
});
