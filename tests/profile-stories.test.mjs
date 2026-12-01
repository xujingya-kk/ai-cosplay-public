import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

test('profile stories load server publications for this account and open the selected story', async () => {
  const state = [];
  let cursor = 0, effects = [], tree, fail = false;
  const opened = [], requests = [];
  const react = {
    useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return state[i] ??= { current: initial }; },
    useEffect(effect, deps) { const i = cursor++; if (!state[i] || deps.some((value, n) => value !== state[i][n])) effects.push(effect); state[i] = deps; },
    useLayoutEffect() {},
  };
  const jsx = (type, props) => ({ type, props });
  const own = { id: 'one', title: '我的已发布故事', authorId: 'author', genre: '悬疑', gameType: 'turtleSoup', summary: '公开简介', updatedAt: '2026-11-04T00:00:00Z' };
  const context = { exports: {}, AbortController, setTimeout, clearTimeout, localStorage: { getItem: () => 'token' },
    fetch: async url => { requests.push(url); return { ok: !fail, json: async () => fail ? { error: '加载失败' } : { stories: [own, { ...own, id: 'two', authorId: 'someone-else', title: '其他账号的作品' }] } }; },
    require: name => name === 'react' ? react : name === './api-config' ? { API_BASE_URL: '' } : { jsx, jsxs: jsx } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/account-profile-page.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
  function render() { cursor = 0; tree = context.exports.default({ userId: 'author', name: '作者', email: '', avatar: '', onOpenStory: story => opened.push(story) }); const pending = effects; effects = []; pending.forEach(effect => effect()); }
  function nodes(node = tree) { if (!node || typeof node !== 'object') return []; if (Array.isArray(node)) return node.filter(item => item !== undefined).flatMap(nodes); return [node, ...nodes(node.props?.children ?? null)]; }
  function text(node = tree) { if (node == null || typeof node === 'boolean') return ''; if (typeof node !== 'object') return String(node); if (Array.isArray(node)) return node.map(text).join(''); return text(node.props?.children ?? null); }
  async function flush() { await new Promise(resolve => setImmediate(resolve)); render(); }
  render();
  nodes().find(node => node.type === 'button' && text(node).includes('查看故事厅作品')).props.onClick();
  render(); await flush();
  assert.deepEqual(requests, ['/api/stories']);
  assert.match(text(), /共发布 1 个故事/);
  assert.doesNotMatch(text(), /其他账号的作品|尚未提供发布功能|暂无已发布的故事/);
  nodes().find(node => node.props?.['aria-label'] === '进入《我的已发布故事》游戏').props.onClick();
  assert.equal(opened[0], own);
  nodes().find(node => node.type === 'button' && text(node) === '← 返回个人资料').props.onClick();
  render(); fail = true;
  nodes().find(node => node.type === 'button' && text(node).includes('查看故事厅作品')).props.onClick();
  render(); await flush();
  assert.match(text(), /加载失败/);
  assert.doesNotMatch(text(), /暂无已发布的故事/);
  fail = false;
  nodes().find(node => node.type === 'button' && text(node) === '重新加载').props.onClick();
  render(); await flush();
  assert.match(text(), /共发布 1 个故事/);
});
