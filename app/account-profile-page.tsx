"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

type PublishedPost = { id: string; user_id: string; content: string; image_data?: string; created_at: string; like_count?: number; comment_count?: number };
type ProfileView = "account" | "stories" | "posts";
import { API_BASE_URL } from "./api-config";
import type { PublishedStory } from "./published-stories";

type Props = {
  name: string;
  avatar: string;
  email: string;
  userId: string;
  isAdmin: boolean;
  error: string;
  onNameChange: (name: string) => void;
  onAvatarChange: (file?: File) => void;
  onSave: () => void;
  onBack: () => void;
  onLogout: () => void;
  onOpenStory: (story: PublishedStory) => void;
};

export default function AccountProfilePage({ name, avatar, email, userId, isAdmin, error, onNameChange, onAvatarChange, onSave, onBack, onLogout, onOpenStory }: Props) {
  const [view, setView] = useState<ProfileView>("account");
  const [posts, setPosts] = useState<PublishedPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsError, setPostsError] = useState("");
  const [stories, setStories] = useState<PublishedStory[]>([]);
  const [storiesLoading, setStoriesLoading] = useState(true);
  const [storiesError, setStoriesError] = useState("");
  const [storiesRetry, setStoriesRetry] = useState(0);
  const pageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (view !== "stories") return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let active = true;
    setStories([]); setStoriesLoading(true); setStoriesError("");
    async function loadStories() {
      try {
        const token = localStorage.getItem("role_coplay_token");
        if (!userId || !token) throw new Error("请重新登录后查看发布记录。");
        const response = await fetch(API_BASE_URL + "/api/stories", {
          headers: { Authorization: "Bearer " + token }, signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok || !Array.isArray(body.stories)) throw new Error(body.error || "无法读取已发布故事。");
        if (active) setStories(body.stories.filter((story: PublishedStory) => story.authorId === userId));
      } catch (reason) {
        if (active) setStoriesError(controller.signal.aborted ? "加载超时，请重试。" : reason instanceof Error ? reason.message : "故事加载失败，请重试。");
      } finally {
        clearTimeout(timer);
        if (active) setStoriesLoading(false);
      }
    }
    void loadStories();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [view, userId, storiesRetry]);

  // Scale the entire account canvas, including artwork and controls, together.
  useLayoutEffect(() => {
    if (view !== "account") return;
    const page = pageRef.current;
    const canvas = canvasRef.current;
    if (!page || !canvas) return;
    const fit = () => {
      const scale = Math.min(1, Math.max(0, page.clientWidth - 16) / canvas.offsetWidth,
        Math.max(0, page.clientHeight - 16) / canvas.offsetHeight);
      canvas.style.setProperty("--profile-scale", String(scale));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(page);
    observer.observe(canvas);
    fit();
    return () => observer.disconnect();
  }, [view]);

  useEffect(() => {
    if (view !== "posts" || !userId) return;
    const token = localStorage.getItem("role_coplay_token");
    if (!token) { setPostsError("请重新登录后查看发布记录。"); return; }
    const controller = new AbortController();
    setPostsLoading(true);
    setPostsError("");
    fetch(API_BASE_URL + "/api/forum/my-posts", { headers: { Authorization: "Bearer " + token }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("无法读取帖子记录。");
        const data = await response.json();
        return (Array.isArray(data.posts) ? data.posts : []).filter((post: PublishedPost) => post.user_id === userId) as PublishedPost[];
      })
      .then(setPosts)
      .catch((fetchError) => { if (fetchError.name !== "AbortError") setPostsError("帖子加载失败，请稍后重试。"); })
      .finally(() => { if (!controller.signal.aborted) setPostsLoading(false); });
    return () => controller.abort();
  }, [view, userId]);

  return <section ref={pageRef} className="account-profile-page" data-view={view} aria-label="用户个人资料页面">
    <div ref={canvasRef} className="account-profile-inner">
      <header className="account-profile-header">
        <button type="button" onClick={view === "account" ? onBack : () => setView("account")}>{view === "account" ? "← 返回工作区" : "← 返回个人资料"}</button>
        {view !== "account" && <>
          {view === "posts" && <p>个人空间 · 账户资料</p>}
          <h1>{view === "stories" ? "发布的故事" : "发布的帖子"}</h1>
          {view === "posts" && <span>查看你在论坛发布的内容</span>}
        </>}
      </header>
      {view === "account" ? <>
      <div className="account-profile-grid">
        <section className="account-profile-details" aria-label="资料详情">
          <div className="account-profile-details-heading"><h2>账户信息</h2><span className="account-profile-role-badge">{isAdmin ? "管理员账户" : "用户账户"}</span></div>
          <p className="account-profile-intro">头像和名字可修改；账户 ID 与注册邮箱用于识别当前账户。</p>
          <div className="account-profile-fields">
            <label className="account-profile-avatar-field"><span>头像</span><span className="account-profile-avatar-preview">{avatar ? <img src={avatar} alt="新头像预览" /> : (name || email || "用").slice(0, 1).toUpperCase()}</span><span className="account-profile-upload">更换头像</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => onAvatarChange(event.target.files?.[0])} /></label>
            <label className="account-profile-name-field"><span>名字</span><input value={name} onChange={(event) => onNameChange(event.target.value)} maxLength={30} aria-label="名字" /></label>
            <div className="account-profile-readonly"><span>用户 ID</span><strong>{userId}</strong><small>不可修改</small></div>
            <div className="account-profile-readonly"><span>邮箱</span><strong>{email}</strong><small>不可修改</small></div>
          </div>
          {error && <p className="account-profile-error" role="alert">{error}</p>}
          <button type="button" className="account-profile-save" onClick={onSave}>保存资料</button>
          <section className="account-profile-publications" aria-label="我的发布">
            <div><h2>我的发布</h2><p>分别查看你创作的故事与论坛帖子</p></div>
            <div className="account-profile-publication-links">
              <button type="button" onClick={() => setView("stories")}><span className="account-profile-publication-icon" aria-hidden="true">✧</span><span><strong>发布的故事</strong><small>查看故事厅作品</small></span><span aria-hidden="true">›</span></button>
              <button type="button" onClick={() => setView("posts")}><span className="account-profile-publication-icon" aria-hidden="true">▤</span><span><strong>发布的帖子</strong><small>查看论坛发布记录</small></span><span aria-hidden="true">›</span></button>
            </div>
          </section>
          <div className="account-profile-account-actions"><h3>账户操作</h3><button type="button" onClick={onLogout}>切换账户 / 退出登录</button></div>
        </section>
      </div>
      </> : <section className="account-profile-publication-page" aria-label={view === "stories" ? "发布的故事列表" : "发布的帖子列表"}>
        {view === "stories" ? <>{storiesLoading ? <p className="account-profile-publication-status" role="status">正在加载故事…</p> : storiesError ? <div className="account-profile-publication-status account-profile-error" role="alert">{storiesError}<button type="button" onClick={() => setStoriesRetry(value => value + 1)}>重新加载</button></div> : stories.length ? <><p className="account-profile-publication-count">共发布 {stories.length} 个故事</p><div className="account-profile-post-list" role="region" aria-label="已发布故事滚动列表" tabIndex={0}>{stories.map(story => <article className="account-profile-post" key={story.id}>
          <time dateTime={story.updatedAt}>最近发布：{new Date(story.updatedAt).toLocaleString("zh-CN")}</time>
          <h2><button type="button" className="story-read-title" onClick={() => onOpenStory(story)} aria-label={`进入《${story.title}》游戏`}>{story.title}</button></h2>
          <small>{story.gameType === "turtleSoup" ? "海龟汤" : "剧情演绎"} · {story.genre}</small>
          <p>{story.summary || story.publicOpening}</p>
          <button type="button" onClick={() => onOpenStory(story)}>进入故事 →</button>
        </article>)}</div></> : <div className="account-profile-publication-empty"><span aria-hidden="true">✧</span><h2>暂无已发布的故事</h2><p>在创作空间发布作品后，即可在这里查看。</p></div>}</> : postsLoading ? <p className="account-profile-publication-status" role="status">正在加载帖子…</p> : postsError ? <p className="account-profile-publication-status account-profile-error" role="alert">{postsError}</p> : posts.length ? <><p className="account-profile-publication-count">共发布 {posts.length} 篇帖子</p><div className="account-profile-post-list" role="region" aria-label="已发布帖子滚动列表" tabIndex={0}>{posts.map((post) => <article className="account-profile-post" key={post.id}><time dateTime={post.created_at}>{new Date(post.created_at).toLocaleString("zh-CN")}</time>{post.content && <p>{post.content}</p>}{post.image_data && <img src={post.image_data} alt="帖子配图" />}<small>♡ {Number(post.like_count || 0)}　◌ {Number(post.comment_count || 0)}</small></article>)}</div></> : <div className="account-profile-publication-empty"><span aria-hidden="true">▤</span><h2>还没有发布过帖子</h2><p>前往论坛分享你的想法，发布后即可在这里查看。</p></div>}
      </section>}
    </div>
  </section>;
}
