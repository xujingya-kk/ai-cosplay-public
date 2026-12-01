import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

test('background reset removes only the current account and conversation preference', async () => {
  const source = fs.readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('  async function saveChatBackground('), source.indexOf('  function communityTime('));
  const current = 'role_coplay_chat_background_user_friend:one';
  const otherChat = 'role_coplay_chat_background_user_friend:two';
  const otherUser = 'role_coplay_chat_background_other_friend:one';
  const saved = new Map([[current, 'custom'], [otherChat, 'other'], [otherUser, 'private']]);
  let displayed = 'custom';
  const context = vm.createContext({
    currentChatKey: 'friend:one', userId: 'user',
    localStorage: { setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) },
    setChatBackground: value => { displayed = value; },
  });
  vm.runInContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  await context.saveChatBackground('');
  assert.equal(saved.has(current), false);
  assert.equal(displayed, '');
  assert.equal(saved.get(otherChat), 'other');
  assert.equal(saved.get(otherUser), 'private');
  await context.saveChatBackground('new');
  assert.equal(saved.get(current), 'new');
  assert.equal(displayed, 'new');
  context.localStorage.removeItem = () => { throw new Error('denied'); };
  await assert.rejects(context.saveChatBackground(''), /无法保存背景/);
  assert.equal(displayed, 'new');
});
