import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function importer(fetch) {
  const context = { exports: {}, fetch };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/story-character-library.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  return context.exports.addStoryCharacterToChatLibrary;
}

test('story role creates an authenticated original chat character with trimmed fields', async () => {
  const add = importer(async (url, options) => {
    assert.equal(url, 'http://test/api/characters');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.deepEqual(JSON.parse(options.body), { name: '林月', traits: '旅行者', mode: 'original', source: '故事自创角色' });
    return { ok: true, json: async () => ({ character: { id: 'copy', name: '林月' } }) };
  });
  assert.equal((await add('http://test', 'test-token', ' 林月 ', ' 旅行者 ')).id, 'copy');
});

test('invalid and oversized roles never send a request or silently truncate settings', async () => {
  const add = importer(() => { throw Error('Must not request'); });
  await assert.rejects(add('', '', '林月', '旅行者'), /登录/);
  await assert.rejects(add('', 'token', '', '旅行者'), /填写/);
  await assert.rejects(add('', 'token', '林月', ''), /填写/);
  await assert.rejects(add('', 'token', '长'.repeat(61), '旅行者'), /60/);
  await assert.rejects(add('', 'token', '林月', '长'.repeat(2001)), /2000/);
});

test('server failures and malformed success responses are not reported as saved', async () => {
  await assert.rejects(importer(async () => ({ ok: false, json: async () => ({ error: '登录已过期' }) }))('', 'token', '林月', '旅行者'), /登录已过期/);
  await assert.rejects(importer(async () => ({ ok: true, json: async () => ({}) }))('', 'token', '林月', '旅行者'), /失败/);
});
