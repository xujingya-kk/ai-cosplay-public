"use client";
import StoryActions from './story-actions';
import type { PublishedStory } from './published-stories';
import type { StoryVote } from './story-engagement';

export default function StoryHallCard({ story, index, userId, saved, onOpen, onFavorite, onVote, pending }: {
  story: PublishedStory; index: number; userId: string; saved: boolean;
  onOpen: (story: PublishedStory) => void; onFavorite: () => void | Promise<void>; onVote?: (vote: StoryVote) => Promise<void>; pending?: boolean;
}) {
  const setting = story.summary || story.publicOpening?.slice(0, 150) || (story.gameType === 'turtleSoup' ? story.turtleSoup?.surface.slice(0, 150) : '') || '';
  return <article className="story-card story-published-card">
    <div className="story-card-top"><span>{String(index + 1).padStart(2, '0')}</span><div>
      <h2><button type="button" className="story-read-title story-card-link" aria-label={`进入《${story.title}》游戏`} onClick={() => onOpen(story)}>{story.title}</button></h2>
      <small>{story.gameType === 'turtleSoup' ? '海龟汤' : '剧情演绎'} · {story.genre} · {story.authorName}</small>
    </div></div>
    <p>{setting}</p>
    <StoryActions story={{ id: story.id, title: story.title, setting }} userId={userId} saved={saved} onFavorite={onFavorite} vote={story.myVote} onVote={onVote} pending={pending} heat={story.heat || 0} />
  </article>;
}
