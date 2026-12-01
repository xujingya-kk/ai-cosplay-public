"use client";
import { useEffect, useRef, useState } from "react";

type Announcement = { id: string; title?: string; content: string; created_at: string; display_name: string; email: string };
type Account = { id: string; email: string; display_name: string; character_count: number; latest_character_at: string | null };
type Story = { id: string; title: string; subtitle: string; setting: string };

type Props = {
  page: "favorites" | "admin";
  onBack: () => void;
  favoriteIds: string[];
  announcements: Announcement[];
  favoritesLoading: boolean;
  favoritesError: string;
  onRemoveFavorite: (id: string) => void;
  onOpenAnnouncement: (id: string) => Promise<void>;
  storyFavoriteIds: string[];
  stories: Story[];
  onRemoveStoryFavorite: (id: string) => void;
  accounts: Account[];
};

function dateLabel(value: string | null) {
  if (!value) return "暂无创建记录";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" });
}

function FavoriteAnnouncementCard({ item, onOpen, onRemove }: { item: Announcement; onOpen: () => void; onRemove: () => void }) {
  const preview = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const element = preview.current;
    if (!element) return;
    const measure = () => setOverflow(element.scrollHeight > element.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [item.content]);
  return <article className="settings-detail-item favorite-announcement-card" tabIndex={0} role="button" aria-label={"查看公告：" + (item.title || "未命名公告")} onClick={onOpen} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } }}>
    <div className="settings-detail-item-head"><div><small>公告 · {dateLabel(item.created_at)}</small><h3 title={item.title}>{item.title || "未命名公告"}</h3></div><button type="button" onClick={event => { event.stopPropagation(); onRemove(); }}>取消收藏</button></div>
    <div className="favorite-announcement-preview" ref={preview}><p>{item.content}</p></div>
    <footer><small>发布者：{item.display_name || item.email}</small>{overflow && <span className="favorite-announcement-more">… 详情 ›</span>}</footer>
  </article>;
}

export default function SettingsDetailPage({ page, onBack, favoriteIds, announcements, favoritesLoading, favoritesError, onRemoveFavorite, onOpenAnnouncement, storyFavoriteIds, stories, onRemoveStoryFavorite, accounts }: Props) {
  const [openError, setOpenError] = useState("");
  const opening = useRef(false);
  async function openAnnouncement(id: string) {
    if (opening.current) return;
    opening.current = true;
    setOpenError("");
    try { await onOpenAnnouncement(id); }
    catch (reason) { setOpenError(reason instanceof Error ? reason.message : "无法跳转，请稍后重试。"); }
    finally { opening.current = false; }
  }
  const favorites = favoriteIds.map((id) => announcements.find((item) => item.id === id)).filter((item): item is Announcement => Boolean(item));
  const favoriteStories = storyFavoriteIds.map((id) => stories.find((item) => item.id === id)).filter((item): item is Story => Boolean(item));
  const totalCharacters = accounts.reduce((sum, account) => sum + account.character_count, 0);
  return <section className="settings-detail-page" aria-label={page === "favorites" ? "收藏页面" : "管理员角色创建概况页面"}>
    <div className="settings-detail-inner">
      <header className="settings-detail-header">
        <button type="button" className="settings-detail-back" onClick={onBack}>← 返回设置</button>
      </header>
      {page === "favorites" ? <main className="settings-detail-content">
        <section className="favorite-group" aria-label="收藏的公告">
        <div className="settings-detail-section-title"><h2>收藏的公告</h2><span>{favoriteIds.length} 项</span></div>
        {openError && <p className="auth-error" role="alert">{openError}</p>}
        {favoritesLoading ? <p className="settings-detail-empty">正在加载收藏内容…</p> : favoritesError ? <p className="settings-detail-empty" role="alert">{favoritesError}</p> : favorites.length ? <div className="settings-detail-list">{favorites.map(item => <FavoriteAnnouncementCard key={item.id} item={item} onOpen={() => void openAnnouncement(item.id)} onRemove={() => onRemoveFavorite(item.id)} />)}</div> : <p className="settings-detail-empty">{favoriteIds.length ? "已收藏的公告可能已被删除，无法跳转。" : "暂无收藏的公告。"}</p>}
        </section>
        <section className="favorite-group" aria-label="收藏的故事">
        <div className="settings-detail-section-title settings-detail-secondary-title"><h2>收藏的故事</h2><span>{favoriteStories.length} 项</span></div>
        {favoriteStories.length ? <div className="settings-detail-list favorite-story-list">{favoriteStories.map((story) => <article className="settings-detail-item favorite-story-card" key={story.id}>
          <div className="settings-detail-item-head"><div><small>故事 · {story.subtitle}</small><h3>{story.title}</h3></div><button type="button" onClick={() => onRemoveStoryFavorite(story.id)}>取消收藏</button></div>
          <p>{story.setting}</p>
        </article>)}</div> : <p className="settings-detail-empty">暂无收藏的故事。</p>}
        </section>
      </main> : <main className="settings-detail-content">
        <div className="settings-detail-stats"><div><small>用户总数</small><strong>{accounts.length}</strong></div><div><small>已创建角色</small><strong>{totalCharacters}</strong></div><div><small>有创建记录的用户</small><strong>{accounts.filter((item) => item.character_count > 0).length}</strong></div></div>
        <div className="settings-detail-section-title"><h2>用户创建情况</h2><span>{accounts.length} 位用户</span></div>
        {accounts.length ? <div className="settings-detail-list" role="region" aria-label="用户创建情况列表" tabIndex={0}>{accounts.map((account) => <article className="settings-detail-account" key={account.id}>
          <div className="settings-detail-avatar" aria-hidden="true">{(account.display_name || account.email || "用").slice(0, 1)}</div>
          <div><h3>{account.display_name || account.email}</h3><small>{account.email}</small><p>最近创建：{dateLabel(account.latest_character_at)}</p></div>
          <strong>{account.character_count} 个角色</strong>
        </article>)}</div> : <p className="settings-detail-empty">暂无用户数据。</p>}
      </main>}
    </div>
  </section>;
}
