import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('avatar reset persists empty default only for the owned character', async () => {
  const source = fs.readFileSync(new URL('../backend/server.mjs', import.meta.url), 'utf8');
  const character = { id: 'role', avatar_data: 'data:image/png;base64,custom' };
  const calls = [];
  const context = vm.createContext({
    bearerUser: request => request.user,
    readJson: async request => request.body,
    sendJson: (_response, status, body) => ({ status, body }),
    findOwnedCharacterStatement: { get: (id, owner) => id === 'role' && owner === 'owner' ? character : undefined },
    updateCharacterAvatarStatement: { run: (value, id, owner) => { calls.push([value, id, owner]); character.avatar_data = value; } },
  });
  vm.runInContext(source.slice(source.indexOf('async function updateCharacterAvatar('), source.indexOf('async function changePassword(')), context);
  const call = (user, avatar) => context.updateCharacterAvatar({ user, body: { avatar } }, {}, 'role');
  assert.equal((await call(null, '')).status, 401);
  assert.equal((await call({ id: 'stranger' }, '')).status, 404);
  assert.equal(calls.length, 0);
  assert.equal((await call({ id: 'owner' }, '')).status, 200);
  assert.equal(character.avatar_data, '');
  assert.deepEqual(calls[0], ['', 'role', 'owner']);
  assert.equal((await call({ id: 'owner' }, 'data:image/png;base64,new')).status, 200);
  assert.equal(character.avatar_data, 'data:image/png;base64,new');
  assert.equal((await call({ id: 'owner' }, 'https://invalid/avatar')).status, 400);
});
