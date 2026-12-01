import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function library(initial = {}) {
  const data = new Map(Object.entries(initial));
  let fail = false;
  const context = { exports: {}, localStorage: {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { if (fail) throw Error('Quota exceeded'); data.set(key, value); },
  } };
  const source = fs.readFileSync(new URL('../app/story-library.ts', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { ...context.exports, data, fail: () => { fail = true; } };
}
const draft = title => JSON.stringify({ title, summary: '简介', chapters: [{ title: '第一章', content: '正文' }], customCharacters: [{ name: '林月', description: '旅行者', selected: true }] });

test('publication is explicit and autosaving edits retains the published marker', () => {
  const repo = library();
  repo.saveStoryRecord('author', 'one', draft('初稿'), 'draft');
  assert.notEqual(repo.loadStoryLibrary('author')[0].published, true);
  repo.saveStoryRecord('author', 'one', draft('已发布'), 'work', true);
  repo.saveStoryRecord('author', 'one', draft('后续修改'));
  assert.equal(repo.loadStoryLibrary('author')[0].published, true);
  assert.equal(repo.loadStoryLibrary('author')[0].status, 'work');
});

test('legacy draft migrates once without removing original and new works remain independent', () => {
  const original = draft('旧草稿');
  const repo = library({ role_coplay_story_draft_author: original });
  const migrated = repo.loadStoryLibrary('author');
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].status, 'draft');
  assert.equal(repo.readStoryRecord('author', 'legacy-draft'), original);
  assert.equal(repo.data.get('role_coplay_story_draft_author'), original);
  repo.saveStoryRecord('author', 'one', draft('新作品一'));
  repo.saveStoryRecord('author', 'two', draft('新作品二'));
  assert.equal(repo.loadStoryLibrary('author').length, 3);
  assert.equal(JSON.parse(repo.readStoryRecord('author', 'one')).title, '新作品一');
  assert.equal(repo.loadStoryLibrary('other').length, 0);
});

test('draft inbox moves a work without duplication and autosaving retains its status', () => {
  const repo = library();
  repo.saveStoryRecord('author', 'one', draft('作品'));
  repo.saveStoryRecord('author', 'one', draft('草稿'), 'draft');
  repo.saveStoryRecord('author', 'one', draft('继续编辑'));
  assert.equal(repo.loadStoryLibrary('author').length, 1);
  assert.equal(repo.loadStoryLibrary('author')[0].status, 'draft');
  repo.saveStoryRecord('author', 'one', draft('完成作品'), 'work');
  assert.equal(repo.loadStoryLibrary('author')[0].status, 'work');
  assert.equal(JSON.parse(repo.readStoryRecord('author', 'one')).chapters[0].content, '正文');
});

test('requested cleanup backs up only matching screenshot entries in the current account', () => {
  const selected = { id: 'selected', status: 'work', title: '', summary: '', updatedAt: '2026-10-26T06:20:59.123Z', data: draft(''), chapterCount: 1, genre: '奇幻' };
  const otherTime = { ...selected, id: 'other-time', updatedAt: '2026-10-26T06:21:00.000Z' };
  const named = { ...selected, id: 'named', title: '有名字的作品' };
  const inbox = { ...selected, id: 'draft', status: 'draft' };
  const original = JSON.stringify([selected, otherTime, named, inbox]);
  const repo = library({ role_coplay_story_library_author: original, role_coplay_story_library_other: original });
  assert.equal(repo.removeRequestedEmptyWorks('author'), 1);
  assert.deepEqual(Array.from(repo.loadStoryLibrary('author'), item => item.id), ['other-time', 'named', 'draft']);
  assert.equal(JSON.parse(repo.data.get('role_coplay_story_library_author_removed_20261026'))[0].id, 'selected');
  assert.equal(repo.data.get('role_coplay_story_library_other'), original);
  assert.equal(repo.removeRequestedEmptyWorks('author'), 0);
  const failed = library({ role_coplay_story_library_author: original });
  failed.fail();
  assert.throws(() => failed.removeRequestedEmptyWorks('author'));
  assert.equal(failed.data.get('role_coplay_story_library_author'), original);
});

test('failed writes and invalid storage preserve existing work', () => {
  const repo = library();
  repo.saveStoryRecord('author', 'one', draft('保留作品'));
  const before = repo.data.get('role_coplay_story_library_author');
  repo.fail();
  assert.throws(() => repo.saveStoryRecord('author', 'one', draft('新内容'), 'draft'), /Quota/);
  assert.equal(repo.data.get('role_coplay_story_library_author'), before);
  const corrupt = library({ role_coplay_story_library_author: '{broken' });
  assert.throws(() => corrupt.saveStoryRecord('author', 'one', draft('新内容')));
  assert.equal(corrupt.data.get('role_coplay_story_library_author'), '{broken');
});
