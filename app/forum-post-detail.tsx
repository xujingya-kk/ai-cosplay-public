import { useState, type FormEvent } from "react";

type Post = {
  id: string;
  content: string;
  image_data?: string;
  created_at: string;
  display_name: string;
  email: string;
  avatar_data: string;
  comment_count?: number;
};

type Comment = {
  id: string;
  parent_id?: string | null;
  content: string;
  created_at: string;
  user_id: string;
  display_name: string;
  email: string;
  avatar_data: string;
};

type Props = {
  post: Post;
  comments: Comment[];
  loading: boolean;
  loadError: string;
  actionError: string;
  draft: string;
  currentUserId: string;
  isAdmin: boolean;
  formatTime: (value: string) => string;
  onBack: () => void;
  onRetry: () => void;
  onDraftChange: (value: string) => void;
  onSubmit: (parentId?: string) => Promise<boolean>;
  onDeleteComment: (comment: Comment) => void;
};

export default function ForumPostDetail({ post, comments, loading, loadError, actionError, draft, currentUserId, isAdmin, formatTime, onBack, onRetry, onDraftChange, onSubmit, onDeleteComment }: Props) {
  const authorName = post.display_name || post.email.split("@")[0];
  const [replyToId, setReplyToId] = useState("");
  const commentById = new Map(comments.map((comment) => [comment.id, comment]));
  const repliesByParent = new Map<string, Comment[]>();
  const topLevelComments: Comment[] = [];
  for (const comment of comments) {
    if (comment.parent_id && commentById.has(comment.parent_id)) {
      const siblings = repliesByParent.get(comment.parent_id) || [];
      siblings.push(comment);
      repliesByParent.set(comment.parent_id, siblings);
    } else topLevelComments.push(comment);
  }
  const orderedComments: Array<{ comment: Comment; isReply: boolean }> = [];
  const visited = new Set<string>();
  function addThread(comment: Comment, isReply: boolean) {
    if (visited.has(comment.id)) return;
    visited.add(comment.id);
    orderedComments.push({ comment, isReply });
    for (const reply of repliesByParent.get(comment.id) || []) addThread(reply, true);
  }
  for (const comment of topLevelComments) addThread(comment, false);
  const replyTo = commentById.get(replyToId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await onSubmit(replyTo?.id)) setReplyToId("");
  }

  function chooseReply(comment: Comment) {
    setReplyToId(comment.id);
    requestAnimationFrame(() => document.getElementById("forum-detail-draft")?.focus());
  }

  return <section className="forum-post-detail" aria-label="帖子详情与评论">
    <header className="forum-detail-header">
      <button type="button" className="forum-detail-back" onClick={onBack} aria-label="返回论坛列表">← <span>返回论坛</span></button>
      <div><span>论坛 / 帖子详情</span><h1>帖子与评论</h1></div>
    </header>

    <article className="forum-detail-post">
        <div className="forum-detail-author">
          <span className="forum-detail-avatar">{post.avatar_data ? <img src={post.avatar_data} alt={authorName + "头像"} /> : authorName.slice(0, 1)}</span>
          <div><strong>{authorName}</strong><time>{formatTime(post.created_at)}</time></div>
        </div>
        <div className="forum-detail-post-content">
          {post.content && <p>{post.content}</p>}
          {post.image_data && <img src={post.image_data} alt="帖子配图" />}
        </div>
    </article>

    <div className="forum-detail-scroll">
      <section className="forum-detail-comments" aria-label="相关评论">
        <h2>相关评论 <span>{post.comment_count ?? comments.length}</span></h2>
        <div className="forum-detail-comment-list" role="region" aria-label="评论列表，可滚动" tabIndex={0}>
        {loading ? <p className="forum-detail-message" role="status">正在加载评论…</p>
          : loadError ? <div className="forum-detail-message" role="alert">{loadError} <button type="button" onClick={onRetry}>重试</button></div>
          : orderedComments.length ? orderedComments.map(({ comment, isReply }) => {
            const name = comment.display_name || comment.email.split("@")[0];
            const parent = comment.parent_id ? commentById.get(comment.parent_id) : undefined;
            const parentName = parent ? (parent.display_name || parent.email.split("@")[0]) : "";
            return <article className={"forum-detail-comment" + (isReply ? " forum-detail-reply" : "")} key={comment.id}>
              <span className="forum-detail-avatar">{comment.avatar_data ? <img src={comment.avatar_data} alt={name + "头像"} /> : name.slice(0, 1)}</span>
              <div className="forum-detail-comment-content">
                <div className="forum-detail-comment-meta"><strong>{name}</strong><time>{formatTime(comment.created_at)}</time></div>
                <p>{parent && <span className="forum-detail-reply-to">回复 {parentName}：</span>}{comment.content}</p>
              </div>
              <div className="forum-detail-comment-actions">
                <button type="button" onClick={() => chooseReply(comment)}>回复</button>
                {(isAdmin || comment.user_id === currentUserId) && <button type="button" className="forum-detail-delete" onClick={() => onDeleteComment(comment)}>删除</button>}
              </div>
            </article>;
          }) : <p className="forum-detail-message">还没有评论，来发表第一条吧</p>}
        </div>
      </section>
    </div>

    <form className="forum-detail-composer" onSubmit={submit}>
      {replyTo && <label htmlFor="forum-detail-draft">{"回复 " + (replyTo.display_name || replyTo.email.split("@")[0])}</label>}
      {replyTo && <button type="button" className="forum-detail-cancel-reply" onClick={() => setReplyToId("")}>取消回复</button>}
      <div><input id="forum-detail-draft" aria-label={replyTo ? undefined : "评论内容"} value={draft} onChange={(event) => onDraftChange(event.target.value)} placeholder={replyTo ? "回复 " + (replyTo.display_name || replyTo.email.split("@")[0]) + "…" : "说说你的想法…"} maxLength={1000} /><button type="submit" disabled={!draft.trim()}>发送评论</button></div>
      {actionError && <p role="alert">{actionError}</p>}
    </form>
  </section>;
}
