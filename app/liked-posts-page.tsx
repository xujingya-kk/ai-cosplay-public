"use client";
import { useEffect, useRef, useState } from "react";

type Post = { id: string; content: string; image_data?: string; display_name: string; email: string; created_at: string };

function LikedPostCard({ post, onOpen }: { post: Post; onOpen: () => void }) {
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
  }, [post.content, post.image_data]);
  return <article className="settings-detail-item liked-post-card" role="button" tabIndex={0} aria-label={"查看帖子：" + (post.display_name || post.email)} onClick={onOpen} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(); } }}>
    <div className="settings-detail-item-head"><div><h3>{post.display_name || post.email}</h3><small>论坛 · {new Date(post.created_at).toLocaleString("zh-CN")}</small></div></div>
    <div ref={preview} className="liked-post-preview">
      {post.content && <p>{post.content}</p>}
      {post.image_data && <img className="liked-post-image" src={post.image_data} alt="帖子配图" loading="lazy" onLoad={() => { const e = preview.current; if (e) setOverflow(e.scrollHeight > e.clientHeight + 1); }} />}
    </div>
    {overflow && <span className="liked-post-more">… 详情 ›</span>}
  </article>;
}

export default function LikedPostsPage({ apiBase, userId, onBack, onOpenPost }: { apiBase: string; userId: string; onBack: () => void; onOpenPost: (id: string) => Promise<void> }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [openError, setOpenError] = useState("");
  const opening = useRef(false);
  async function openPost(id: string) {
    if (opening.current) return;
    opening.current = true;
    setOpenError("");
    try { await onOpenPost(id); }
    catch (reason) { setOpenError(reason instanceof Error ? reason.message : "无法跳转，请稍后重试。"); }
    finally { opening.current = false; }
  }
  useEffect(() => {
    const controller = new AbortController();
    setPosts([]); setError(""); setLoading(true);
    async function load() {
      try {
        const token = localStorage.getItem("role_coplay_token");
        if (!userId || !token) throw new Error("请先登录后查看喜欢的帖子。");
        const response = await fetch(apiBase + "/api/forum/likes", { headers: { Authorization: "Bearer " + token }, signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "加载失败，请稍后重试。");
        if (!Array.isArray(data.posts)) throw new Error("帖子数据异常，请重试。");
        if (!controller.signal.aborted) setPosts(data.posts);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "加载失败，请重试。");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [apiBase, userId, attempt]);

  return <section className="settings-detail-page" aria-label="喜欢的帖子页面"><div className="settings-detail-inner">
    <header className="settings-detail-header"><button type="button" className="settings-detail-back" onClick={onBack}>← 返回设置</button></header>
    <main className="settings-detail-content">
      <div className="settings-detail-section-title"><h2>喜欢的帖子</h2>{!loading && !error && <span>{posts.length} 篇</span>}</div>
      {openError && <p role="alert" className="auth-error">{openError}</p>}
      {loading ? <p className="settings-detail-empty" role="status">正在加载喜欢的帖子…</p> : error ? <div className="settings-detail-empty" role="alert">{error} <button type="button" className="settings-detail-back" onClick={() => setAttempt(value => value + 1)}>重试</button></div> : posts.length ? <div className="settings-detail-list">{posts.map(post => <LikedPostCard key={post.id} post={post} onOpen={() => void openPost(post.id)} />)}</div> : <p className="settings-detail-empty">还没有喜欢的帖子。在论坛点击“喜欢”后，会显示在这里。</p>}
    </main>
  </div></section>;
}
