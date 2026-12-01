import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import vm from 'node:vm';
import { createPresenceStore, PRESENCE_TTL_MS } from '../backend/presence.mjs';

test('heartbeat rejects unauthenticated requests and uses only the authenticated identity', () => {
  const source = fs.readFileSync(new URL('../backend/server.mjs', import.meta.url), 'utf8');
  const calls = [];
  const context = vm.createContext({
    bearerUser: request => request.user,
    hashToken: token => 'hashed:' + token,
    presenceStore: { heartbeat: (...args) => { calls.push(args); return { friend: true }; } },
    sendJson: (_response, status, body) => ({ status, body }),
  });
  vm.runInContext(source.slice(source.indexOf('function heartbeat('), source.indexOf('function bearerUser(')), context);
  const response = { setHeader() {} };
  assert.equal(context.heartbeat({ headers: {} }, response).status, 401);
  assert.equal(calls.length, 0);
  const result = context.heartbeat({ user: { id: 'authenticated' }, headers: { authorization: 'Bearer session' }, body: { userId: 'someone-else' } }, response);
  assert.equal(result.status, 200);
  assert.deepEqual(calls, [['authenticated', 'hashed:session']]);
});

test('presence is friend-scoped, expires, and respects multiple sessions and logout', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, user_id TEXT, expires_at TEXT);
      CREATE TABLE friendships(user_id TEXT, friend_id TEXT);
      INSERT INTO friendships VALUES ('a','b');
      INSERT INTO sessions VALUES ('a1','a','2099-01-01'), ('b1','b','2099-01-01'), ('b2','b','2099-01-01'), ('c1','c','2099-01-01');`);
    const store = createPresenceStore(db);
    createPresenceStore(db); // Migration can safely run more than once.
    const now = Date.parse('2026-10-26T00:00:00Z');
    assert.deepEqual(store.heartbeat('a','a1',now), { b: false });
    store.heartbeat('b','b1',now);
    assert.deepEqual(store.heartbeat('a','a1',now), { b: true });
    assert.deepEqual(store.heartbeat('a','a1',now + PRESENCE_TTL_MS), { b: false });
    store.heartbeat('b','b2',now + PRESENCE_TTL_MS);
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run('b1');
    assert.deepEqual(store.heartbeat('a','a1',now + PRESENCE_TTL_MS), { b: true });
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run('b2');
    assert.deepEqual(store.heartbeat('a','a1',now + PRESENCE_TTL_MS), { b: false });
    store.heartbeat('c','c1',now);
    assert.deepEqual(store.heartbeat('a','c1',now), { b: false });
    assert.equal(db.prepare("SELECT presence_at FROM sessions WHERE token_hash='c1'").get().presence_at, now);
    db.exec("INSERT INTO sessions(token_hash,user_id,expires_at,presence_at) VALUES ('expired','b','2020-01-01',9999999999999)");
    assert.deepEqual(store.heartbeat('a','a1',now), { b: false });
  } finally { db.close(); }
});
