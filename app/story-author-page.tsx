"use client";
import { useEffect, useRef, useState } from "react";
import StoryCreationPage from "./story-creation-page";
import { loadStoryLibrary, removeRequestedEmptyWorks, saveStoryRecord, type StoryRecord } from "./story-library";
import { API_BASE_URL } from "./api-config";
import { createRequestId } from "./request-id";

type Props = React.ComponentProps<typeof StoryCreationPage>;
export default function StoryAuthorPage({ userId, characters, onBack, onAddToChatLibrary, onPublishStory, onPublished }: Props) {
  const [records, setRecords] = useState<StoryRecord[]>([]);
  const [remoteWorks, setRemoteWorks] = useState<StoryRecord[] | null>(null);
  const [loadingWorks, setLoadingWorks] = useState(true);
  const refreshVersion = useRef(0);
  const [editing, setEditing] = useState<{ id: string; isNew: boolean } | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [cleanupNotice, setCleanupNotice] = useState("");
  const publishedWorks = remoteWorks ?? records.filter(item => item.published === true);
  const drafts = records.filter(item => !item.published && !publishedWorks.some(work => work.id === item.id));
  async function refresh() {
    const version = ++refreshVersion.current;
    setReady(false);
    setLoadingWorks(true); setRemoteWorks(null); setError("");
    let localError = "";
    try {
      const removed = removeRequestedEmptyWorks(userId);
      if (removed) setCleanupNotice(`已移除 ${removed} 个指定的未命名作品，并保留恢复备份。`);
      setRecords(loadStoryLibrary(userId)); setError(""); setReady(true);
    }
    catch { localError = "本地草稿无法读取，请检查浏览器存储权限。"; setRecords([]); setError(localError); }
    try {
      const response = await fetch(API_BASE_URL + '/api/stories/mine', { headers: { Authorization: 'Bearer ' + (localStorage.getItem('role_coplay_token') || '') }, signal: AbortSignal.timeout(15000) });
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.records)) throw new Error(body.error || '已发布作品加载失败。');
      if (version === refreshVersion.current) setRemoteWorks(body.records);
    } catch (reason) {
      if (version === refreshVersion.current) setError(localError + (reason instanceof Error ? reason.message : '已发布作品加载失败。') + ' 请重新读取，服务器作品不会因此被删除。');
    } finally { if (version === refreshVersion.current) setLoadingWorks(false); }
  }
  useEffect(() => { setEditing(null); setRecords([]); void refresh(); return () => { refreshVersion.current++; }; }, [userId]);
  function createStory() {
    try {
      const id = createRequestId();
      setEditing({ id, isNew: true });
    } catch { setError("无法新建作品，请检查浏览器存储空间或权限。"); }
  }
  function editStory(record: StoryRecord) {
    try {
      const local = loadStoryLibrary(userId).find(item => item.id === record.id);
      // Keep unpublished local edits; restore from the server only if no local copy exists.
      if (!local || (record.published && !local.published)) saveStoryRecord(userId, record.id, local?.data || record.data, local?.status || 'work', record.published);
      setEditing({ id: record.id, isNew: false });
    } catch { setError('无法打开编辑副本，请检查浏览器存储权限。服务器上的已发布作品仍然保留。'); }
  }
  function card(record: StoryRecord) {
    return <button type="button" className="author-story-card" key={record.id} onClick={() => editStory(record)}>
      <span className="author-story-tag">{record.genre} · {record.gameType === "turtleSoup" ? "海龟汤" : record.storyLength === "short" ? "短故事" : `长故事 · ${record.chapterCount} 章`}</span>
      <strong>{record.title.trim() || (record.published === true ? "未命名作品" : "未命名草稿")}</strong>
      <p>{record.summary.trim() || "点击继续创作，完善你的故事。"}</p>
      <small>最近编辑：{new Date(record.updatedAt).toLocaleString("zh-CN")}</small>
      <span className="author-story-open">继续编辑 →</span>
    </button>;
  }
  if (editing) return <StoryCreationPage key={userId + editing.id} userId={userId} characters={characters} storyId={editing.id} isNew={editing.isNew} onAddToChatLibrary={onAddToChatLibrary} onPublishStory={onPublishStory} onPublished={() => { setEditing(null); refresh(); onPublished?.(); }} onBack={() => { setEditing(null); refresh(); }} />;
  return <section className="story-creation-page story-author-page" aria-label="作者页面">
    <div className="story-author-inner">
      <header className="story-author-header"><button type="button" onClick={onBack}>← 返回故事厅</button><div><h1>我的创作空间</h1><p>从一个灵感开始，续写属于你的故事。</p></div></header>
      {error && <p role="alert" className="author-storage-error">{error}<button type="button" onClick={refresh}>重新读取</button></p>}
      {cleanupNotice && <p role="status" className="author-local-note">{cleanupNotice}</p>}
      <section className="author-library-section author-draft-section" aria-labelledby="author-drafts-title">
        <div className="author-section-title"><h2 id="author-drafts-title">草稿箱</h2><span>{drafts.length} 份草稿</span></div>
        <div className="author-story-grid"><button type="button" className="author-new-story" disabled={!userId || !ready} onClick={createStory}><span aria-hidden="true">＋</span><strong>新建作品</strong><small>开启一个新的故事</small></button>{drafts.map(card)}</div>
      </section>
      <section className="author-library-section" aria-labelledby="author-works-title">
        <div className="author-section-title"><h2 id="author-works-title">我的作品</h2><span>{loadingWorks ? '正在读取…' : remoteWorks === null ? '暂未同步' : `${publishedWorks.length} 个已发布作品`}</span></div>
        {publishedWorks.length ? <div className="author-story-grid">{publishedWorks.map(card)}</div> : <p className="author-empty-drafts">{loadingWorks ? '正在加载已发布作品…' : remoteWorks === null ? '暂时无法读取已发布作品，请重试。' : '暂无已发布作品'}</p>}
      </section>
    </div>
  </section>;
}
