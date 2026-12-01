import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createStoryHandlers } from '../backend/stories.mjs';

function fixture() {
  const database = new DatabaseSync(':memory:');
  database.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY, display_name TEXT); INSERT INTO users VALUES ('alice', '作者甲'), ('bob', '作者乙');");
  const dependencies = { database, bearerUser: request => request.user, isAdmin: user => user.id === 'admin', readJson: async request => request.body, sendJson: (_, status, body) => ({ status, body }) };
  const handler = createStoryHandlers(dependencies);
  createStoryHandlers(dependencies); // Safe migration on every boot.
  return { database, request: (method, user, body, storyId) => handler({ method, user: user ? { id: user } : null, body }, { setHeader() {} }, storyId) };
}
const payload = (title = '月下之约') => ({ draftId: 'local-one', data: { title, genre: '奇幻', summary: '旅人的约定', chapters: [{ title: '相逢', content: '旅人来到湖边。' }], customCharacters: [{ name: '林月', description: '谨慎的旅行者', chatCharacterId: 'private-chat-id' }], characterIds: ['private-id'], roleplayPolicy: { existingCharacters: [{ name: '钟离', traits: '沉稳', avatar_data: 'private-avatar' }] } } });

test('identity descriptions are available only to the author and server-recognized administrators', async () => {
  const f = fixture();
  try {
    const id = (await f.request('POST', 'alice', payload())).body.story.id;
    for (const user of ['alice', 'bob', 'admin']) {
      const list = (await f.request('GET', user)).body;
      assert.doesNotMatch(JSON.stringify(list), /谨慎的旅行者|沉稳|"traits"/); // The feed is always safe to cache.
    }
    const reader = (await f.request('GET', 'bob', { canViewSecrets: true, authorId: 'alice' }, id)).body.story;
    assert.equal(reader.canViewSecrets, false);
    assert.equal(reader.customCharacters[0].name, '林月');
    assert.equal(reader.customCharacters[0].traits, undefined);
    assert.equal(reader.existingCharacters[0].traits, undefined);
    for (const user of ['alice', 'admin']) {
      const story = (await f.request('GET', user, undefined, id)).body.story;
      assert.equal(story.canViewSecrets, true);
      assert.equal(story.customCharacters[0].traits, '谨慎的旅行者');
      assert.equal(story.existingCharacters[0].traits, '沉稳');
    }
    assert.equal((await f.request('GET', null, undefined, id)).status, 401);
    assert.equal((await f.request('GET', 'bob', undefined, 'missing')).status, 404);
  } finally { f.database.close(); }
});

const soupPayload = () => {
  const body = payload('海龟汤谜题');
  body.data.gameType = 'turtleSoup';
  body.data.turtleSoup = { surface: '他推开门后为何落泪？', base: '绝密汤底：门后是失散多年的亲人。', difficulty: 'hard', hintLimit: 3, hintsUsed: 1, status: 'in_progress' };
  return body;
};

test('author library restores only the authenticated author snapshots and can republish without duplicates', async () => {
  const f = fixture();
  try {
    const body = soupPayload();
    const published = await f.request('POST', 'alice', body);
    assert.equal((await f.request('GET', null, undefined, 'mine')).status, 401);
    assert.equal((await f.request('GET', 'bob', { userId: 'alice' }, 'mine')).body.records.length, 0);
    assert.equal((await f.request('GET', 'admin', undefined, 'mine')).body.records.length, 0);
    const records = (await f.request('GET', 'alice', undefined, 'mine')).body.records;
    assert.equal(records.length, 1); assert.equal(records[0].id, body.draftId); assert.equal(records[0].published, true);
    const restored = JSON.parse(records[0].data);
    assert.equal(restored.turtleSoup.base, body.data.turtleSoup.base);
    assert.equal(restored.customCharacters[0].description, '谨慎的旅行者');
    assert.equal(restored.roleplayPolicy.existingCharacters[0].traits, '沉稳');
    assert.equal(restored.characterIds[0], restored.roleplayPolicy.existingCharacters[0].id);
    const again = await f.request('POST', 'alice', { draftId: records[0].id, data: restored });
    assert.equal(again.status, 200); assert.equal(again.body.story.id, published.body.story.id);
    assert.equal((await f.request('GET', 'alice')).body.stories.length, 1);
  } finally { f.database.close(); }
});

test('restored long and short roleplay preserve scenes, cast, identities and endings', async () => {
  const f = fixture();
  try {
    for (const storyLength of ['short', 'long']) {
      const body = payload(); body.draftId = storyLength;
      body.data.storyLength = storyLength;
      const scene = { opening: '公开场景', objective: '目标', completionType: 'keyword', minTurns: 3, keyword: '私密条件', choices: [] };
      body.data.chapters[0].scene = scene;
      body.data.chapters[0].castIds = ['custom:0'];
      body.data.shortContent = '短篇正文'; body.data.shortScene = scene; body.data.shortCastIds = ['existing:0'];
      body.data.playerIdentities = [{ id: 'detective', name: '侦探', description: '调查者' }];
      body.data.endingTitle = '真相'; body.data.endingText = '私密结局';
      const original = await f.request('POST', 'alice', body);
      assert.equal(original.status, 201);
      const record = (await f.request('GET', 'alice', undefined, 'mine')).body.records.find(r => r.id === storyLength);
      const restored = JSON.parse(record.data);
      assert.equal(restored.endingText, '私密结局'); assert.deepEqual(restored.playerIdentities, body.data.playerIdentities);
      assert.equal(restored.chapters[0].scene.keyword, '私密条件');
      assert.equal(restored.chapters[0].castIds.length, 1);
      const again = await f.request('POST', 'alice', { draftId: record.id, data: restored });
      assert.equal(again.status, 200);
      const detail = (await f.request('GET', 'alice', undefined, original.body.story.id)).body.story;
      assert.equal(detail.chapters[0].content, storyLength === 'short' ? '短篇正文' : '旅人来到湖边。');
      assert.deepEqual(detail.chapters[0].cast, [storyLength === 'short' ? '钟离' : '林月']);
    }
  } finally { f.database.close(); }
});

test('public host name matches the chosen TangTang persona without publishing its instructions', async () => {
  const f = fixture();
  try {
    const body = soupPayload();
    body.data.customCharacters = [{ name: '汤汤', description: '仅供模型使用的私密主持人人设' }];
    const published = await f.request('POST', 'alice', body);
    assert.equal(published.body.story.hostName, '汤汤');
    const id = published.body.story.id;
    const detail = await f.request('GET', 'bob', undefined, id);
    assert.equal(detail.body.story.hostName, '汤汤');
    assert.doesNotMatch(JSON.stringify(detail.body), /仅供模型使用|"traits"/);
    assert.doesNotMatch(JSON.stringify((await f.request('GET', 'bob')).body), /仅供模型使用|"traits"/);
  } finally { f.database.close(); }
});

test('turtle soup publication excludes inactive plot and never exposes its answer in public responses', async () => {
  const f = fixture();
  try {
    const result = await f.request('POST', 'alice', soupPayload());
    assert.equal(result.status, 201);
    const id = result.body.story.id;
    assert.equal(result.body.story.gameType, 'turtleSoup');
    assert.deepEqual(result.body.story.chapters, []);
    assert.equal(result.body.story.turtleSoup.hintsUsed, 1);
    for (const response of [result, await f.request('GET', 'bob'), await f.request('GET', 'alice'), await f.request('GET', 'bob', undefined, id)]) {
      assert.doesNotMatch(JSON.stringify(response.body), /绝密汤底|失散多年的亲人|旅人来到湖边|谨慎的旅行者|"base"|"traits"/);
    }
    for (const user of ['alice', 'admin']) {
      const story = (await f.request('GET', user, undefined, id)).body.story;
      assert.match(story.turtleSoup.base, /绝密汤底/);
      assert.equal(story.canViewSecrets, true);
    }
  } finally { f.database.close(); }
});

test('soup validation rejects missing answers, invalid limits, difficulties and statuses', async () => {
  const f = fixture();
  try {
    for (const changes of [{ base: '' }, { surface: '' }, { hintLimit: -1 }, { hintLimit: 101 }, { hintsUsed: 4 }, { hintsUsed: -1 }, { hintsUsed: 1.5 }, { difficulty: 'invalid' }, { status: 'invalid' }]) {
      const body = soupPayload(); Object.assign(body.data.turtleSoup, changes);
      assert.equal((await f.request('POST', 'alice', body)).status, 400);
    }
    const zero = soupPayload(); zero.data.turtleSoup.hintLimit = 0; zero.data.turtleSoup.hintsUsed = 0;
    assert.equal((await f.request('POST', 'alice', zero)).status, 201);
  } finally { f.database.close(); }
});

test('legacy snapshots are filtered without republishing or modifying the stored originals', async () => {
  const f = fixture();
  try {
    const old = { title: '旧作品', genre: '奇幻', summary: '', chapters: [{ title: '', content: '公开正文' }], customCharacters: [{ name: '角色', traits: '旧版秘密身份' }], existingCharacters: [] };
    f.database.prepare('INSERT INTO published_stories VALUES (?,?,?,?,?,?)').run('legacy', 'alice', 'old-draft', JSON.stringify(old), '2026-10-01', '2026-10-01');
    assert.doesNotMatch(JSON.stringify((await f.request('GET', 'bob')).body), /旧版秘密身份/);
    assert.doesNotMatch(JSON.stringify((await f.request('GET', 'bob', undefined, 'legacy')).body), /旧版秘密身份/);
    assert.equal((await f.request('GET', 'alice', undefined, 'legacy')).body.story.customCharacters[0].traits, '旧版秘密身份');
    assert.match(f.database.prepare('SELECT data FROM published_stories WHERE id=?').get('legacy').data, /旧版秘密身份/);
  } finally { f.database.close(); }
});

test('short publication omits hidden long chapters and keeps scene cast without private identifiers', async () => {
  const f = fixture();
  try {
    const body = payload();
    body.data.storyLength = 'short'; body.data.shortContent = '一篇完整的短故事';
    body.data.customCharacters[0].id = 'custom-one';
    body.data.shortCastIds = ['custom:custom-one', 'custom:deleted-role'];
    const publication = await f.request('POST', 'alice', body);
    const result = await f.request('GET', 'alice', undefined, publication.body.story.id);
    assert.equal(result.status, 200);
    assert.equal(result.body.story.storyLength, 'short');
    assert.equal(result.body.story.chapters.length, 1);
    assert.equal(result.body.story.chapters[0].title, '');
    assert.equal(result.body.story.chapters[0].content, '一篇完整的短故事');
    assert.deepEqual(result.body.story.chapters[0].cast, ['林月']);
    assert.doesNotMatch(JSON.stringify(result.body.story), /旅人来到湖边|custom-one|deleted-role/);
    body.data.shortContent = '';
    assert.equal((await f.request('POST', 'alice', body)).status, 400);
  } finally { f.database.close(); }
});

test('long publication stores independent casts including explicit no-cast scenes', async () => {
  const f = fixture();
  try {
    const body = payload();
    body.data.storyLength = 'long';
    body.data.customCharacters[0].id = 'custom-one';
    body.data.chapters.push({ title: '独白', content: '风吹过湖面。', castIds: [] });
    const publication = await f.request('POST', 'alice', body);
    const result = await f.request('GET', 'alice', undefined, publication.body.story.id);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.story.chapters[0].cast, ['钟离', '林月']);
    assert.deepEqual(result.body.story.chapters[1].cast, []);
    body.data.chapters[0].castIds = 'invalid';
    assert.equal((await f.request('POST', 'alice', body)).status, 400);
  } finally { f.database.close(); }
});

test('publishing requires authentication and validates content without altering published data', async () => {
  const f = fixture();
  try {
    assert.equal((await f.request('POST', null, payload())).status, 401);
    assert.equal((await f.request('GET', null)).status, 401);
    for (const data of [{ ...payload().data, title: '' }, { ...payload().data, chapters: [] }, { ...payload().data, chapters: [{ title: '', content: '' }] }, { ...payload().data, customCharacters: [{ name: '林月', description: '' }] }, { ...payload().data, summary: '长'.repeat(501) }]) {
      assert.equal((await f.request('POST', 'alice', { draftId: 'invalid', data })).status, 400);
    }
    assert.equal((await f.request('GET', 'alice')).body.stories.length, 0);
  } finally { f.database.close(); }
});

test('published snapshots are visible to another user and republishing updates rather than duplicates', async () => {
  const f = fixture();
  try {
    const first = await f.request('POST', 'alice', payload());
    assert.equal(first.status, 201);
    assert.equal(first.body.story.authorName, '作者甲');
    assert.equal((await f.request('GET', 'alice', undefined, first.body.story.id)).body.story.chapters[0].content, '旅人来到湖边。');
    assert.equal(first.body.story.customCharacters[0].traits, undefined);
    assert.equal((await f.request('GET', 'alice', undefined, first.body.story.id)).body.story.customCharacters[0].traits, '谨慎的旅行者');
    const visible = (await f.request('GET', 'bob')).body.stories;
    assert.equal(visible.length, 1);
    assert.equal(visible[0].id, first.body.story.id);
    assert.doesNotMatch(JSON.stringify(visible), /private-chat-id|private-avatar|private-id/);
    const update = await f.request('POST', 'alice', payload('更新作品'));
    assert.equal(update.status, 200);
    assert.equal(update.body.story.id, first.body.story.id);
    assert.equal((await f.request('GET', 'bob')).body.stories.length, 1);
    assert.equal((await f.request('GET', 'bob')).body.stories[0].title, '更新作品');
    // Another author using the same browser draft identifier cannot overwrite Alice.
    const other = await f.request('POST', 'bob', payload('另一位作者'));
    assert.notEqual(other.body.story.id, first.body.story.id);
    assert.equal((await f.request('GET', 'alice')).body.stories.length, 2);
    const invalid = payload('');
    assert.equal((await f.request('POST', 'alice', invalid)).status, 400);
    assert.equal((await f.request('GET', 'alice')).body.stories.find(s => s.authorId === 'alice').title, '更新作品');
  } finally { f.database.close(); }
});
