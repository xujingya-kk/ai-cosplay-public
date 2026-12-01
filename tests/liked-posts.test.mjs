import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../backend/server.mjs', import.meta.url), 'utf8');
const handler = source.slice(source.indexOf('function likedForumPosts('), source.indexOf('async function forumPosts('));
test('likes endpoint requires authentication and scopes results to the authenticated account', () => {
  let user = null, queriedUser;
  const context = {
    bearerUser: () => user,
    sendJson: (_, status, body) => ({ status, body }),
    listForumPostsStatement: { all: id => {
      queriedUser = id;
      return [{ id: 'liked', liked_by_me: 1 }, { id: 'other', liked_by_me: 0 }];
    } },
  };
  vm.createContext(context);
  vm.runInContext(handler, context);
  assert.equal(context.likedForumPosts({}, {}).status, 401);
  assert.equal(queriedUser, undefined);
  user = { id: 'current-account' };
  const result = context.likedForumPosts({}, {});
  assert.equal(queriedUser, 'current-account');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.posts.map(post => post.id), ['liked']);
});
