export const PRESENCE_TTL_MS = 90000;

export function createPresenceStore(database) {
  const columns = database.prepare('PRAGMA table_info(sessions)').all();
  if (!columns.some(column => column.name === 'presence_at')) {
    database.exec('ALTER TABLE sessions ADD COLUMN presence_at INTEGER');
  }
  const touch = database.prepare('UPDATE sessions SET presence_at = ? WHERE token_hash = ? AND user_id = ? AND expires_at > ?');
  const friends = database.prepare(`SELECT f.friend_id AS id, EXISTS (
    SELECT 1 FROM sessions s WHERE s.user_id = f.friend_id
    AND s.expires_at > ? AND s.presence_at > ?
  ) AS online FROM friendships f WHERE f.user_id = ?`);
  return {
    heartbeat(userId, tokenHash, now = Date.now()) {
      const timestamp = new Date(now).toISOString();
      touch.run(now, tokenHash, userId, timestamp);
      return Object.fromEntries(friends.all(timestamp, now - PRESENCE_TTL_MS, userId)
        .map(friend => [friend.id, Boolean(friend.online)]));
    },
  };
}
