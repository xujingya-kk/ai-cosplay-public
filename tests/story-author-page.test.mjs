import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function page({ local = [], remote = [], failed = false } = {}) {
  const storage = new Map([['role_coplay_story_library_author', JSON.stringify(local)]]);
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  const compile = file => ts.transpileModule(fs.readFileSync(new URL('../app/' + file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const library = { exports: {}, localStorage };
  vm.runInNewContext(compile('story-library.ts'), library);
  let cursor = 0, effects = [], tree;
  const state = [], requests = [];
  const react = {
    useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], v => { state[i] = typeof v === 'function' ? v(state[i]) : v; }]; },
    useRef(initial) { const i = cursor++; return state[i] ??= { current: initial }; },
    useEffect(effect, deps) { const i = cursor++; if (!state[i] || deps.some((v, n) => v !== state[i][n])) effects.push(effect); state[i] = deps; },
  };
  const jsx = (type, props) => ({ type, props });
  const Editor = () => null;
  const context = { exports: {}, localStorage, AbortSignal, fetch: async (url, options) => { requests.push({ url, options }); return { ok: !failed, json: async () => failed ? { error: '服务器暂不可用' } : { records: remote } }; },
    require: name => name === 'react' ? react : name === './story-library' ? library.exports : name === './story-creation-page' ? { default: Editor } : name === './api-config' ? { API_BASE_URL: '' } : name === './request-id' ? { createRequestId: () => 'new-id' } : { jsx, jsxs: jsx } };
  vm.runInNewContext(compile('story-author-page.tsx'), context);
  function render() { cursor = 0; tree = context.exports.default({ userId: 'author', characters: [], onBack() {} }); const run = effects; effects = []; run.forEach(f => f()); }
  function nodes(node = tree) { if (!node || typeof node !== 'object') return []; if (Array.isArray(node)) return node.flatMap(nodes); return [node, ...nodes(node.props?.children)]; }
  function text(node = tree) { if (node == null || typeof node === 'boolean') return ''; if (typeof node !== 'object') return String(node); if (Array.isArray(node)) return node.map(text).join(''); return text(node.props?.children); }
  render();
  return { requests, library: library.exports, text, cards: () => nodes().filter(n => n.props?.className === 'author-story-card'),
    flush: async () => { await new Promise(r => setImmediate(r)); render(); render(); },
    open: title => { nodes().find(n => n.props?.className === 'author-story-card' && text(n).includes(title)).props.onClick(); render(); },
    editing: () => tree.type === Editor ? tree.props : null };
}
const record = (id, title, published = true) => ({ id, title, status: published ? 'work' : 'draft', published, summary: '', genre: '悬疑', chapterCount: 0, gameType: 'turtleSoup', updatedAt: '2026-10-30T00:00:00Z', data: JSON.stringify({ title, turtleSoup: { base: '作者答案' } }) });

test('fresh browser lists server publications and restores an editable copy only when opened', async () => {
  const work = record('one', '人鱼公主'); const p = page({ remote: [work] });
  assert.doesNotMatch(p.text(), /暂无已发布作品/); await p.flush();
  assert.match(p.text(), /1 个已发布作品/); assert.equal(p.cards().length, 1);
  assert.equal(p.requests[0].url, '/api/stories/mine');
  assert.equal(p.library.loadStoryLibrary('author').length, 0);
  p.open('人鱼公主'); assert.equal(p.editing().storyId, 'one');
  assert.equal(p.library.readStoryRecord('author', 'one'), work.data);
});

test('server list avoids duplicate draft cards and preserves newer local edits', async () => {
  const local = record('one', '本地未发布修改', false), draft = record('draft', '其他草稿', false);
  const p = page({ local: [local, draft], remote: [record('one', '已发布版本')] }); await p.flush();
  assert.equal(p.cards().length, 2); assert.match(p.text(), /1 份草稿/);
  p.open('已发布版本'); assert.equal(p.library.readStoryRecord('author', 'one'), local.data);
  assert.equal(p.library.loadStoryLibrary('author').find(r => r.id === 'one').published, true);
});

test('server errors do not claim that publications are missing or destroy local records', async () => {
  const local = record('one', '本地作品'); const p = page({ local: [local], failed: true }); await p.flush();
  assert.match(p.text(), /服务器暂不可用/); assert.doesNotMatch(p.text(), /暂无已发布作品/);
  assert.equal(p.cards().length, 1); assert.equal(p.library.readStoryRecord('author', 'one'), local.data);
});
