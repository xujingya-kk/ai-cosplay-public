"use client";
import { useEffect, useRef, useState } from "react";
import type { StoryVote } from './story-engagement';

type Comment = { id: string; text: string; time: string };
type Data = { vote: "like" | "dislike" | null; comments: Comment[] };
export default function StoryActions({ story, userId, saved, onFavorite, vote: currentVote = null, onVote, pending = false, heat = 0 }: {
  story: { id: string; title: string; setting: string }; userId: string;
  saved: boolean; onFavorite: () => void | Promise<void>; vote?: StoryVote; onVote?: (vote: StoryVote) => Promise<void>; pending?: boolean; heat?: number;
}) {
  const [data, setData] = useState<Data>({ vote: null, comments: [] });
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const key = `role_coplay_story_interactions_${userId}_${story.id}`;
  useEffect(() => {
    if (!["已点赞", "已拉踩", "已取消评价"].includes(notice)) return;
    const timer = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    setReady(false); setNotice(""); setDraft("");
    try {
      const stored = JSON.parse(localStorage.getItem(key) || "null");
      setData({ vote: stored?.vote === "like" || stored?.vote === "dislike" ? stored.vote : null,
        comments: Array.isArray(stored?.comments) ? stored.comments.filter((c: Comment) => c && typeof c.id === "string" && typeof c.text === "string" && typeof c.time === "string") : [] });
      setReady(true);
    } catch { setData({ vote: null, comments: [] }); setNotice("无法读取本地记录，请检查浏览器存储权限。"); }
  }, [key]);
  function persist(next: Data) {
    if (!userId || !ready) { setNotice("请登录并允许浏览器保存记录。"); return false; }
    try { localStorage.setItem(key, JSON.stringify(next)); setData(next); return true; }
    catch { setNotice("保存失败，请检查浏览器存储空间和权限。"); return false; }
  }
  async function vote(value: "like" | "dislike") {
    if (!onVote || pending) return;
    const next = currentVote === value ? null : value;
    try { await onVote(next); setNotice(next ? next === 'like' ? '已点赞' : '已拉踩' : '已取消评价'); }
    catch (reason) { setNotice(reason instanceof Error ? reason.message : '互动保存失败，请重试。'); }
  }
  function comment() {
    const text = draft.trim();
    if (!text) return;
    if (persist({ ...data, comments: [...data.comments, { id: crypto.randomUUID(), text, time: new Date().toISOString() }] })) {
      setDraft(""); setNotice("评论已保存在当前浏览器，不会发布给其他用户。");
    }
  }
  async function share() {
    try { await navigator.clipboard.writeText(`《${story.title}》\n${story.setting}`); setNotice("故事内容已复制，可粘贴分享。"); }
    catch { setNotice("复制失败，请允许剪贴板访问后重试。"); }
  }
  function close() { dialog.current?.close(); trigger.current?.focus(); }
  return <>
    <div className="story-tags story-live-actions">
      <button type="button" disabled={pending || !onVote || !userId} aria-pressed={currentVote === "like"} onClick={() => void vote("like")}>{currentVote === "like" ? "♥ 已点赞" : "♡ 点赞"}</button>
      <button type="button" disabled={pending || !onVote || !userId} aria-pressed={currentVote === "dislike"} onClick={() => void vote("dislike")}>{currentVote === "dislike" ? "↧ 已拉踩" : "↧ 拉踩"}</button>
      <button ref={trigger} type="button" onClick={() => { setNotice(""); dialog.current?.showModal(); }}>◌ 评论{data.comments.length ? ` ${data.comments.length}` : ""}</button>
      <button type="button" onClick={() => void share()}>↗ 分享</button>
      <button type="button" disabled={pending || !userId} aria-pressed={saved} onClick={() => void onFavorite()}>{saved ? "★ 已收藏" : "☆ 收藏"}</button>
      <small className="story-heat" aria-label="故事热度">热度 {heat}</small>
    </div>
    <span className="story-action-notice" role="status">{notice}</span>
    <dialog ref={dialog} className="story-comments-dialog" aria-label={`${story.title}的本地评论`} onCancel={event => { event.preventDefault(); close(); }}>
      <header><h2>《{story.title}》评论</h2><button type="button" onClick={close} aria-label="关闭评论">×</button></header>
      <p>评论仅保存在当前浏览器、当前账号下，不会发布给其他用户。</p>
      <div className="story-comments-list">{data.comments.length ? data.comments.map(c => <article key={c.id}><small>{new Date(c.time).toLocaleString("zh-CN")}</small><p>{c.text}</p></article>) : <p>暂无本地评论</p>}</div>
      <form onSubmit={event => { event.preventDefault(); comment(); }}>
        <label>写评论<textarea value={draft} onChange={event => setDraft(event.target.value)} maxLength={1000} rows={3} placeholder="写下你的想法…" /></label>
        <button type="submit" disabled={!ready || !userId || !draft.trim()}>保存评论</button>
      </form>
      <p role="status">{notice}</p>
    </dialog>
  </>;
}
