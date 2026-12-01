export type StoryRecord = {
  id: string; status: "work" | "draft"; title: string; summary: string;
  published?: boolean;
  storyLength?: "long" | "short";
  gameType?: "roleplay" | "turtleSoup";
  genre: string; updatedAt: string; chapterCount: number; data: string;
};
const key = (userId: string) => "role_coplay_story_library_" + userId;

export function loadStoryLibrary(userId: string): StoryRecord[] {
  if (!userId) return [];
  const raw = localStorage.getItem(key(userId));
  if (raw !== null) {
    const records = JSON.parse(raw);
    if (!Array.isArray(records) || records.some(item => !item || typeof item.id !== "string" || typeof item.data !== "string" || !["work", "draft"].includes(item.status))) {
      throw new Error("作品列表读取失败，原有数据已保留。");
    }
    return records;
  }
  const legacy = localStorage.getItem("role_coplay_story_draft_" + userId);
  if (!legacy || legacy === "null") return [];
  const value = JSON.parse(legacy);
  if (!value || typeof value !== "object") return [];
  const records = [makeRecord("legacy-draft", legacy, "draft")];
  localStorage.setItem(key(userId), JSON.stringify(records));
  return records;
}

function makeRecord(id: string, data: string, status: StoryRecord["status"]): StoryRecord {
  const value = JSON.parse(data);
  return { id, status, data, title: typeof value.title === "string" ? value.title : "",
    summary: typeof value.summary === "string" ? value.summary : "",
    genre: typeof value.genre === "string" ? value.genre : "奇幻",
    storyLength: value.storyLength === "short" ? "short" : "long",
    gameType: value.gameType === "turtleSoup" ? "turtleSoup" : "roleplay",
    chapterCount: value.gameType === "turtleSoup" ? 0 : value.storyLength === "short" ? 1 : Array.isArray(value.chapters) ? value.chapters.length : 1,
    updatedAt: new Date().toISOString() };
}

export function saveStoryRecord(userId: string, id: string, data: string, status?: StoryRecord["status"], published?: boolean) {
  if (!userId) throw new Error("请先登录。");
  const records = loadStoryLibrary(userId);
  const existing = records.find(item => item.id === id);
  const record = makeRecord(id, data, status || existing?.status || "work");
  if (published !== undefined || existing?.published !== undefined) record.published = published ?? existing?.published;
  localStorage.setItem(key(userId), JSON.stringify([record, ...records.filter(item => item.id !== id)]));
  return record;
}

export function readStoryRecord(userId: string, id: string) {
  const record = loadStoryLibrary(userId).find(item => item.id === id);
  if (!record) throw new Error("未找到该作品，请返回作者页面重新选择。");
  return record.data;
}

// One-time cleanup explicitly requested for the nine cards in the author's screenshot.
// Preserve the complete records before removing only the matching entries.
export function removeRequestedEmptyWorks(userId: string) {
  if (!userId) return 0;
  const times = ["14:20:59", "14:02:02", "14:02:01", "14:01:59", "14:01:58", "14:01:47", "14:01:46", "13:57:03", "13:56:45"];
  const seconds = new Set(times.map(time => Math.floor(Date.parse(`2026-10-26T${time}+08:00`) / 1000)));
  const records = loadStoryLibrary(userId);
  const targets = records.filter(record => record.status === "work"
    && !record.title.trim() && !record.summary.trim()
    && seconds.has(Math.floor(Date.parse(record.updatedAt) / 1000)));
  if (!targets.length) return 0;
  const backupKey = key(userId) + "_removed_20261026";
  const backup = JSON.parse(localStorage.getItem(backupKey) || "[]");
  if (!Array.isArray(backup)) throw new Error("作品备份无法读取，未执行删除。");
  const ids = new Set(targets.map(record => record.id));
  localStorage.setItem(backupKey, JSON.stringify([...backup.filter(record => !ids.has(record.id)), ...targets]));
  localStorage.setItem(key(userId), JSON.stringify(records.filter(record => !ids.has(record.id))));
  return targets.length;
}
