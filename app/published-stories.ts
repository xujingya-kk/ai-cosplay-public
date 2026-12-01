export type PublishedStory = {
  id: string; draftId: string; authorId: string; authorName: string;
  title: string; genre: string; summary: string; createdAt: string; updatedAt: string;
  storyLength?: "long" | "short";
  gameType?: "roleplay" | "turtleSoup";
  canViewSecrets?: boolean;
  hostName?: string;
  heat?: number; likeCount?: number; dislikeCount?: number; favoriteCount?: number;
  myVote?: 'like' | 'dislike' | null; favorited?: boolean;
  publicOpening?: string;
  chapterCount?: number;
  playerIdentities?: { id: string; name: string; description: string }[];
  turtleSoup?: { surface: string; base?: string; keyPoints?: string[]; difficulty: "easy" | "medium" | "hard"; hintLimit: number; hintsUsed: number; status: "not_started" | "in_progress" | "completed" };
  chapters: Array<{ title: string; content: string; cast?: string[] }>;
  customCharacters: Array<{ name: string; traits?: string }>;
  existingCharacters: Array<{ name: string; traits?: string }>;
};

export async function publishStory(api: string, token: string, draftId: string, data: string): Promise<PublishedStory> {
  if (!token) throw new Error('请先登录后发布作品。');
  const response = await fetch(api + '/api/stories', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ draftId, data: JSON.parse(data) }),
  });
  const body = await response.json();
  if (!response.ok || !body.story?.id) throw new Error(body.error || '发布失败，请稍后重试。');
  return body.story;
}
