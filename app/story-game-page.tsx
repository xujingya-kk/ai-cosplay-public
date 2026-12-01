"use client";
import { useEffect, useState } from 'react';
import { API_BASE_URL } from './api-config';
import type { PublishedStory } from './published-stories';
import SoupGameChat from './soup-game-chat';
import RoleplayGame from './roleplay-game';

export default function StoryGamePage({ storyId, userId, onBack }: { storyId: string; userId: string; onBack: () => void }) {
  const [story, setStory] = useState<PublishedStory | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let active = true;
    setStory(null); setError('');
    void fetch(API_BASE_URL + '/api/stories/' + encodeURIComponent(storyId), {
      headers: { Authorization: 'Bearer ' + (localStorage.getItem('role_coplay_token') || '') }, signal: controller.signal,
    }).then(async response => {
      const body = await response.json();
      if (!response.ok || !body.story?.id) throw new Error(body.error || '游戏加载失败，请稍后重试。');
      return body.story as PublishedStory;
    }).then(value => { if (active) setStory(value); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : '游戏加载失败。'); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [storyId, userId, retry]);
  const isSoup = story?.gameType === 'turtleSoup';
  const soup = story?.turtleSoup;
  return <section className={'story-game-page' + (isSoup ? ' story-game-soup' : '')} aria-label="故事游戏页面">
    <header className="story-game-header"><button type="button" onClick={onBack}>← 返回故事厅</button><div><small>{isSoup ? '海龟汤' : '剧情演绎'}</small><h1>{story?.title || '加载游戏'}</h1>{story && <p>作者：{story.authorName} · {story.genre}</p>}</div></header>
    {error ? <div className="story-game-message" role="alert"><p>{error}</p><button type="button" onClick={() => setRetry(value => value + 1)}>重新加载</button></div> : !story ? <p className="story-game-message" role="status">正在加载游戏…</p> : isSoup && soup ? <SoupGameChat key={userId + ':' + story.id} storyId={story.id} userId={userId} surface={soup.surface} hostName={story.hostName || '主持人'} ended={soup.status === 'completed'} /> : <RoleplayGame key={userId + ':' + story.id} storyId={story.id} userId={userId} />}
  </section>;
}
