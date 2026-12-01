import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createStoryEngagementStore, createStoryEngagementHandler } from '../backend/story-engagement.mjs';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE published_stories(id TEXT PRIMARY KEY); INSERT INTO users VALUES ('alice'),('bob'); INSERT INTO published_stories VALUES ('one'),('two');");
  return { db, store: createStoryEngagementStore(db) };
}
test('heat aggregates accounts; toggles reverse scores and repeats cannot farm heat', t => {
  const { store } = fixture(t);
  assert.equal(store.set('alice', 'one', { vote: 'like' }).heat, 1);
  assert.equal(store.set('alice', 'one', { vote: 'like' }).heat, 1);
  assert.equal(store.set('alice', 'one', { favorite: true }).heat, 3);
  assert.equal(store.set('alice', 'one', { favorite: true }).heat, 3);
  assert.equal(store.set('bob', 'one', { vote: 'like', favorite: true }).heat, 6);
  const changed = store.set('alice', 'one', { vote: 'dislike' });
  assert.equal(changed.heat, 4); assert.equal(changed.likeCount, 1); assert.equal(changed.dislikeCount, 1);
  assert.equal(store.set('bob', 'one', { vote: null, favorite: false }).heat, 1);
  assert.equal(store.set('alice', 'one', { favorite: false }).heat, -1);
  assert.equal(store.set('alice', 'one', { vote: null }).heat, 0);
});
test('legacy import is once per account, ignores deleted stories and preserves server state', t => {
  const { store } = fixture(t);
  store.set('alice', 'one', { vote: null, favorite: false });
  const entries = ['one', 'two', 'deleted'].map(storyId => ({ storyId, vote: 'like', favorite: true }));
  assert.equal(store.importLegacy('alice', entries), true);
  assert.equal(store.stats('one', 'alice').heat, 0);
  assert.equal(store.stats('two', 'alice').heat, 3);
  store.set('alice', 'two', { vote: null, favorite: false });
  assert.equal(store.importLegacy('alice', entries), false);
  assert.equal(store.stats('two', 'alice').heat, 0);
  assert.equal(store.importLegacy('bob', entries), true);
  assert.equal(store.stats('two', 'alice').myVote, null);
  assert.equal(store.stats('two', 'alice').heat, 3);
});
test('endpoint requires login, validates inputs and never trusts client account or heat', async t => {
  const { db, store } = fixture(t);
  const handler = createStoryEngagementHandler({ database: db, bearerUser: r => r.user, readJson: async r => r.body, sendJson: (r, status, body) => ({ status, body }) });
  const call = (body, user = { id: 'alice' }, id = 'one') => handler({ body, user }, { setHeader() {} }, id);
  assert.equal((await call({ vote: 'like' }, null)).status, 401);
  for (const body of [{}, { vote: 1 }, { favorite: 'yes' }, null]) assert.equal((await call(body)).status, 400);
  assert.equal((await call({ vote: 'like' }, undefined, 'missing')).status, 404);
  const result = await call({ vote: 'like', favorite: true, userId: 'bob', heat: 999 });
  assert.equal(result.status, 200); assert.equal(result.body.engagement.heat, 3);
  assert.equal(store.stats('one', 'bob').myVote, null);
  assert.equal((await call({ entries: [{ storyId: 'two', vote: 'dislike', favorite: false }] }, undefined, null)).body.imported, true);
});

function client(globals = {}) {
  const context = { exports: {}, ...globals };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/story-engagement.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
test('ranking orders heat descending, handles negatives and does not reorder the feed', () => {
  const stories = [{ id: 'a', heat: -1, updatedAt: '2026-10-28' }, { id: 'b', heat: 3, updatedAt: '2026-10-26' }, { id: 'c', heat: 3, updatedAt: '2026-10-27' }, { id: 'd', updatedAt: '2026-10-28' }];
  assert.equal(client().rankStories(stories).map(s => s.id).join(','), 'c,b,d,a');
  assert.equal(stories.map(s => s.id).join(','), 'a,b,c,d');
});
test('client migrates only this account and known stories; PATCH sends desired state', async () => {
  const calls = [];
  const helpers = client({ fetch: async (url, options) => { calls.push({ url, ...options }); return { ok: true, json: async () => ({ engagement: { heat: 3 } }) }; } });
  const storage = { getItem: key => ({ role_coplay_story_favorites_alice: '["one","deleted"]', role_coplay_story_interactions_alice_one: '{"vote":"like"}', role_coplay_story_interactions_bob_two: '{"vote":"dislike"}' })[key] || null };
  assert.equal(JSON.stringify(helpers.legacyStoryEngagement([{ id: 'one' }, { id: 'two' }], 'alice', storage)), '[{"storyId":"one","vote":"like","favorite":true}]');
  await helpers.setStoryEngagement('http://localhost', 'test-token', 'one', { vote: null, favorite: false });
  assert.equal(calls[0].method, 'PATCH');
  assert.equal(calls[0].headers.Authorization, 'Bearer test-token');
  assert.deepEqual(JSON.parse(calls[0].body), { vote: null, favorite: false });
});
