import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";

const source = fs.readFileSync(new URL("../backend/server.mjs", import.meta.url), "utf8");
test("announcement management enforces permissions, persists pins and deletes only the target", async () => {
  const database = new DatabaseSync(":memory:");
  database.exec("CREATE TABLE users(id TEXT, display_name TEXT, email TEXT, avatar_data TEXT); CREATE TABLE announcements(id TEXT PRIMARY KEY, user_id TEXT, title TEXT, content TEXT, created_at TEXT); INSERT INTO users VALUES('admin','Admin','admin@test',''); INSERT INTO announcements VALUES('old','admin','Old','body','2025-01-01'),('new','admin','New','body','2026-01-01');");
  const context = vm.createContext({
    database,
    bearerUser: request => request.user,
    isAdmin: user => user.admin === true,
    readJson: async request => request.body,
    sendJson: (response, status, body) => ({ status, body }),
  });
  const migration = source.slice(source.indexOf("const announcementColumns ="), source.indexOf("const insertAnnouncementStatement ="));
  vm.runInContext(migration, context);
  const handler = source.slice(source.indexOf("async function manageAnnouncement("), source.indexOf("async function announcements("));
  vm.runInContext(handler, context);
  const call = (method, id, user, body = {}) => context.manageAnnouncement({ method, user, body }, {}, id);
  const admin = { admin: true }, ordinary = { admin: false };
  for (const method of ["PATCH", "DELETE"]) {
    assert.equal((await call(method, "old", null, { pinned: true })).status, 401);
    assert.equal((await call(method, "old", ordinary, { pinned: true })).status, 403);
  }
  assert.equal((await call("PATCH", "old", admin, { pinned: "yes" })).status, 400);
  assert.equal((await call("PATCH", "missing", admin, { pinned: true })).status, 404);
  assert.equal((await call("PATCH", "old", admin, { pinned: true })).status, 200);
  assert.equal(database.prepare("SELECT pinned FROM announcements WHERE id='old'").get().pinned, 1);
  assert.equal(vm.runInContext("listAnnouncementsStatement.all()[0].id", context), "old");
  await call("PATCH", "old", admin, { pinned: false });
  assert.equal(vm.runInContext("listAnnouncementsStatement.all()[0].id", context), "new");
  assert.equal((await call("DELETE", "old", admin)).status, 200);
  assert.equal(database.prepare("SELECT COUNT(*) n FROM announcements").get().n, 1);
  assert.equal((await call("DELETE", "old", admin)).status, 404);
  database.close();
});
