"use client";
import { SkinImage } from "./site-skin-provider";
import { useEffect, useRef, useState } from "react";

export default function DeleteFriendDialog({ name, kind = "friend", onCancel, onConfirm }: {
  name: string; kind?: "friend" | "character" | "announcement" | "post"; onCancel: () => void; onConfirm: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    element?.showModal();
    cancelButton.current?.focus();
    return () => {
      element?.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);
  async function confirm() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try { await onConfirm(); onCancel(); }
    catch (reason) {
      setError(reason instanceof Error ? reason.message : "删除失败，请稍后重试。");
      submitting.current = false;
      setBusy(false);
    }
  }
  return <dialog ref={dialog} className="delete-friend-dialog" aria-labelledby="delete-friend-title" aria-describedby="delete-friend-description" aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!submitting.current) onCancel(); }}>
    <SkinImage className="delete-friend-frame" src="/delete-friend-frame.png" alt="" aria-hidden="true" />
    <div className="delete-friend-dialog-content">
    <h2 id="delete-friend-title">{kind === "post" ? "删除帖子" : kind === "announcement" ? "删除公告" : kind === "character" ? "删除角色" : "删除朋友"}</h2>
    <div className="delete-friend-dialog-message" tabIndex={0} aria-label="删除提示">
    <p id="delete-friend-description">{kind === "post" ? <>确定删除这条帖子吗？帖子下的评论也会一并删除，且无法恢复。</> : kind === "announcement" ? <>确定删除公告“{name}”吗？删除后所有用户将无法查看，且无法撤销。</> : kind === "character" ? <>确定要删除角色“{name}”吗？删除后无法恢复。</> : <>确定删除朋友“{name}”吗？删除后双方的全部聊天记录将被彻底清除，且无法恢复。</>}</p>
    {error && <p className="delete-friend-error" role="alert">{error}</p>}
    </div>
    <div className="delete-friend-dialog-actions">
      <button ref={cancelButton} type="button" disabled={busy} onClick={onCancel}>取消</button>
      <button type="button" className="delete-friend-confirm" disabled={busy} onClick={() => void confirm()}>{busy ? "正在删除…" : "确认删除"}</button>
    </div>
    </div>
  </dialog>;
}
