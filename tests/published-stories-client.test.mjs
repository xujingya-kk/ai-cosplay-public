import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function client(fetch) {
  const context = { exports: {}, fetch };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/published-stories.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context.exports.publishStory;
}
test('publish submits authenticated full draft and requires a server acknowledgement', async () => {
  const publish = client(async (url, options) => {
    assert.equal(url, 'http://test/api/stories');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer token');
    assert.deepEqual(JSON.parse(options.body), { draftId: 'local', data: { title: '故事', chapters: [{ content: '正文' }] } });
    return { ok: true, json: async () => ({ story: { id: 'public-id' } }) };
  });
  assert.equal((await publish('http://test', 'token', 'local', JSON.stringify({ title: '故事', chapters: [{ content: '正文' }] }))).id, 'public-id');
  await assert.rejects(publish('', '', '', '{}'), /登录/);
  await assert.rejects(client(async () => ({ ok: false, json: async () => ({ error: '发布服务不可用' }) }))('', 'token', 'local', '{}'), /发布服务不可用/);
  await assert.rejects(client(async () => ({ ok: true, json: async () => ({}) }))('', 'token', 'local', '{}'), /发布失败/);
});
