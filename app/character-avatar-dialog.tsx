"use client";
import { SkinImage } from "./site-skin-provider";
import { useEffect, useRef, useState } from "react";

export default function CharacterAvatarDialog({ name, avatar, onClose, onSave, kind = "avatar" }: {
  name: string; avatar?: string; onClose: () => void; onSave: (value: string) => Promise<void>; kind?: "avatar" | "background";
}) {
  const isBackground = kind === "background";
  const title = isBackground ? "修改当前聊天背景" : "修改角色头像";
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  async function save(file?: File) {
    if (pending.current) return;
    if (file && (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1000000)) {
      setError("请选择不超过 1MB 的 PNG、JPEG 或 WebP 图片。"); return;
    }
    pending.current = true; setBusy(true); setError("");
    try {
      const value = file ? await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("图片读取失败，请重新选择。"));
        reader.onabort = () => reject(new Error("图片读取已取消。"));
        reader.readAsDataURL(file);
      }) : "";
      await onSave(value); onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "图片保存失败，请重试。"); }
    finally { pending.current = false; setBusy(false); }
  }
  return <dialog ref={dialog} className={"character-avatar-dialog" + (isBackground ? " decorated-chat-background-dialog" : "")} aria-labelledby="character-avatar-title" aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!pending.current) onClose(); }}>
    {isBackground && <SkinImage className="chat-background-dialog-frame" src="/chat-background-dialog-frame.png" alt="" aria-hidden="true" />}
    <div className="character-avatar-dialog-content">
    <h2 id="character-avatar-title">{title}</h2>
    <div className={isBackground ? "chat-background-preview" : "character-avatar-preview"}>{avatar ? <img src={avatar} alt={name + (isBackground ? "当前聊天背景" : "当前头像")} /> : isBackground ? "系统默认背景" : name.slice(0, 1)}</div>
    <p>{isBackground ? "仅修改当前会话，保存在当前浏览器中，不影响其他聊天。" : "系统默认头像为角色名字的首字头像。"}</p>
    {error && <p role="alert">{error}</p>}
    <input ref={fileInput} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={event => {
      const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void save(file);
    }} />
    <div className="character-avatar-options">
      <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>上传图片</button>
      <button type="button" disabled={busy || !avatar} onClick={() => void save()}>{isBackground ? "恢复系统默认聊天背景" : "恢复系统默认头像"}</button>
      <button type="button" disabled={busy} onClick={onClose}>取消</button>
    </div>
    {busy && <p role="status">{isBackground ? "正在保存背景…" : "正在保存头像…"}</p>}
    </div>
  </dialog>;
}
