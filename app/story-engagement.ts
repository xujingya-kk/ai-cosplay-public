import type { PublishedStory } from './published-stories';
export type StoryVote = 'like' | 'dislike' | null;
export type StoryEngagement = { heat: number; likeCount: number; dislikeCount: number; favoriteCount: number; myVote: StoryVote; favorited: boolean };
export type EngagementPatch = { vote?: StoryVote; favorite?: boolean };
export function rankStories(stories: PublishedStory[]) {
  return [...stories].sort((a, b) => (b.heat || 0) - (a.heat || 0) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}
export function legacyStoryEngagement(stories: PublishedStory[], userId: string, storage: Pick<Storage, 'getItem'>) {
  const stored = JSON.parse(storage.getItem('role_coplay_story_favorites_' + userId) || '[]');
  const favorites = new Set(Array.isArray(stored) ? stored.filter(id => typeof id === 'string') : []);
  return stories.flatMap(story => {
    const value = JSON.parse(storage.getItem(`role_coplay_story_interactions_${userId}_${story.id}`) || 'null');
    const vote: StoryVote = value?.vote === 'like' || value?.vote === 'dislike' ? value.vote : null;
    const favorite = favorites.has(story.id);
    return vote || favorite ? [{ storyId: story.id, vote, favorite }] : [];
  }).slice(0, 1000);
}
export async function loadPublishedStories(api: string, token: string, userId: string, signal: AbortSignal): Promise<PublishedStory[]> {
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
  async function read() {
    const response = await fetch(api + '/api/stories', { headers, signal }); const body = await response.json();
    if (!response.ok || !Array.isArray(body.stories)) throw new Error(body.error || '故事加载失败。');
    return body.stories as PublishedStory[];
  }
  const stories = await read();
  const imported = await fetch(api + '/api/stories/engagement/import', { method: 'POST', headers, signal, body: JSON.stringify({ entries: legacyStoryEngagement(stories, userId, localStorage) }) });
  const result = await imported.json();
  if (!imported.ok) throw new Error(result.error || '旧互动记录同步失败。');
  return result.imported ? read() : stories;
}
export async function setStoryEngagement(api: string, token: string, storyId: string, patch: EngagementPatch, signal?: AbortSignal): Promise<StoryEngagement> {
  if (!token) throw new Error('请先登录。');
  const response = await fetch(api + '/api/stories/' + encodeURIComponent(storyId) + '/engagement', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(patch), signal });
  const body = await response.json();
  if (!response.ok || typeof body.engagement?.heat !== 'number') throw new Error(body.error || '互动保存失败，请重试。');
  return body.engagement;
}
