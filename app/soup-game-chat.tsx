"use client";
import { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from './api-config';
import { createRequestId } from './request-id';

type Message = { id: string; role: 'user' | 'assistant'; content: string; created_at: string };
type Progress = { sessionId: string; status: 'active' | 'passed' | 'revealed'; offerPending: boolean; endedAt: string | null; surface: string; hostName: string; hintLimit: number; hintsUsed: number; hintsRemaining: number; base?: string };
type Action = 'question' | 'solution' | 'finish' | 'continue' | 'hint';
export default function SoupGameChat({ storyId, userId, surface, hostName, ended }: { storyId: string; userId: string; surface: string; hostName: string; ended: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [mode, setMode] = useState<'question' | 'solution'>('question');
  const [pendingText, setPendingText] = useState('');
  const finished = progress?.status === 'passed' || progress?.status === 'revealed';
  const displayHost = progress?.hostName || hostName;
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const alive = useRef(false);
  const request = useRef<AbortController | null>(null);
  const retryTurn = useRef<{ content: string; action: Action; id: string } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const url = API_BASE_URL + '/api/stories/' + encodeURIComponent(storyId) + '/messages';
  const headers = () => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('role_coplay_token') || '') });
  useEffect(() => {
    alive.current = true;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    setReady(false); setMessages([]); setProgress(null); setError('');
    void fetch(url, { headers: headers(), signal: controller.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.messages)) throw new Error(body.error || '聊天记录加载失败。');
      if (active && !controller.signal.aborted) { setMessages(body.messages); setProgress(body.progress || null); setReady(true); }
    }).catch(reason => { if (active && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : '聊天记录加载失败。');
      else if (active) setError('聊天记录加载超时，请重试。'); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; alive.current = false; clearTimeout(timer); controller.abort(); request.current?.abort(); };
  }, [url, userId, retry]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [messages, busy]);

  async function send(action: Action = mode, suppliedContent?: string) {
    const content = (suppliedContent ?? text).trim();
    if (!content || !ready || ended || finished || request.current || resetting) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 55000);
    setBusy(true); setPendingText(content); setError(''); setEmojiOpen(false);
    try {
      const turn = retryTurn.current?.content === content && retryTurn.current.action === action ? retryTurn.current : { content, action, id: createRequestId() };
      retryTurn.current = turn;
      const response = await fetch(url, { method: 'POST', headers: headers(), signal: controller.signal, body: JSON.stringify({ content, action, requestId: turn.id, sessionId: progress?.sessionId }) });
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.messages)) {
        if (alive.current && body.progress) setProgress(body.progress);
        throw new Error(body.error || '发送失败，请重试。');
      }
      if (alive.current) {
        setMessages(old => [...old.filter(item => !body.messages.some((next: Message) => next.id === item.id)), ...body.messages]);
        setProgress(body.progress || null);
        if (action !== 'hint' || suppliedContent === undefined) setText('');
        retryTurn.current = null;
      }
    } catch (reason) { if (alive.current) setError(controller.signal.aborted ? '回复超时，问题仍保留，可重试。' : reason instanceof Error ? reason.message : '发送失败，请重试。'); }
    finally { clearTimeout(timer); request.current = null; if (alive.current) { setBusy(false); input.current?.focus(); } }
  }
  async function reset() {
    if (!ready || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setResetting(true); setError('');
    try {
      const response = await fetch(url, { method: 'DELETE', headers: headers(), signal: controller.signal });
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.messages) || body.messages.length) throw new Error(body.error || '重置失败，请重试。');
      if (alive.current) {
        setMessages([]); setProgress(body.progress || null); setMode('question'); setText(''); retryTurn.current = null; setEmojiOpen(false);
      }
    } catch (reason) {
      if (alive.current) setError(controller.signal.aborted ? '重置结果暂未确认，请重新加载记录后检查。' : reason instanceof Error ? reason.message : '重置失败，请重试。');
    } finally {
      clearTimeout(timer); request.current = null;
      if (alive.current) { setResetting(false); input.current?.focus(); }
    }
  }
  return <div className="soup-play-layout">
    <button type="button" className="soup-reset" aria-label="重置当前故事问答记录" title="清空你在当前故事中的问答记录" disabled={!ready || busy || resetting} onClick={() => void reset()}>{resetting ? '重置中…' : '重置'}</button>
    <section className="soup-surface-banner soup-puzzle-surface" aria-label="汤面"><h2>汤面</h2><p>{progress?.surface || surface}</p></section>
    <main className="soup-chat-messages" role="log" aria-label="海龟汤聊天记录" aria-live="polite" aria-relevant="additions">
      {!ready && !error && <p className="soup-chat-empty">正在加载聊天记录…</p>}
      {ready && <article className="soup-chat-message assistant" aria-label="主持人开场白"><small>汤汤</small><p>{'欢迎来到海龟汤。我是主持人汤汤，我知道完整汤底，但不会直接告诉你。\n你可以通过提问来还原故事，但问题必须能用“是/否”回答。\n我会回答：是、否、无关、是也不是、无法回答。\n你可以说“申请提示”或“申请揭晓”。现在开始吗？'}</p></article>}
      {messages.map(message => <article className={'soup-chat-message ' + message.role} key={message.id}><small>{message.role === 'user' ? '我' : displayHost} · {new Date(message.created_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</small><p>{message.content}</p></article>)}
      {busy && <><article className="soup-chat-message user"><small>我</small><p>{pendingText}</p></article><p className="soup-host-thinking" role="status">{displayHost}正在判断…</p></>}
      {finished && progress?.base && <section className="soup-answer-card" aria-label="汤底答案"><h2>{progress.status === 'passed' ? '通关成功' : '本局已结束'}</h2><small>{progress.status === 'passed' ? '你已完整还原真相，通关状态已保存。' : '已查看答案，本局不计为通关。'}</small><h3>汤底答案</h3><p>{progress.base}</p></section>}
      <div ref={end} />
    </main>
    <footer className="soup-composer-wrap">
      {error && <p className="soup-chat-error" role="alert">{error}{!ready && <button type="button" onClick={() => setRetry(value => value + 1)}>重新加载</button>}</p>}
      {ended && <p className="soup-chat-empty">此海龟汤已结束。</p>}
      {progress?.offerPending && !finished && <div className="soup-finish-offer" role="group" aria-label="是否结束查看汤底"><p>你已经猜出关键点，是否结束并查看汤底？</p><button type="button" disabled={busy || resetting || ended} onClick={() => void send('finish', '是')}>是，查看汤底</button><button type="button" disabled={busy || resetting || ended} onClick={() => void send('continue', '否')}>否，继续提问</button></div>}
      {!finished && <><div className="soup-mode-switch" role="group" aria-label="输入方式"><button type="button" aria-pressed={mode === 'question'} disabled={busy || resetting} onClick={() => setMode('question')}>继续提问</button><button type="button" aria-pressed={mode === 'solution'} disabled={busy || resetting} onClick={() => setMode('solution')}>提交完整推理</button><button type="button" className="soup-hint-button" aria-label="获取提示" disabled={!ready || busy || resetting || ended || !(progress && progress.hintsRemaining > 0)} onClick={() => void send('hint', '申请提示')}>获取提示（剩余 {progress?.hintsRemaining ?? '…'} 次）</button><small>{mode === 'solution' ? '写出你理解的完整真相，主持人会检查关键事实与因果关系。' : '输入“申请提示”可以获得提示；输入“申请揭晓”可以查看答案。'}</small></div>
      {progress?.hintsRemaining === 0 && <p className="soup-hint-exhausted" role="status">本局提示次数已用完，仍可继续提问。</p>}
      <form className="soup-composer" onSubmit={event => { event.preventDefault(); void send(); }}>
        <textarea ref={input} aria-label="向主持人提问" placeholder={mode === 'solution' ? '写下完整真相，包括关键人物、事件、动机和因果关系…' : `向${displayHost}提问…`} value={text} onChange={event => setText(event.target.value)} maxLength={6000} rows={2} disabled={!ready || busy || resetting || ended} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} />
        <div className="soup-composer-tools"><div><button type="button" aria-label="选择表情" aria-expanded={emojiOpen} disabled={!ready || busy || resetting || ended} onClick={() => setEmojiOpen(value => !value)}>☻</button><span>Shift + Enter 换行</span></div><button className="soup-send" type="submit" aria-label="发送问题" disabled={!ready || !text.trim() || busy || resetting || ended}>↑</button></div>
        {emojiOpen && <div className="soup-emoji-picker" aria-label="表情">{['😀', '🤔', '😮', '👍', '✨', '❤️', '😂', '🌙'].map(emoji => <button type="button" key={emoji} onClick={() => { setText(value => (value + emoji).slice(0, 6000)); setEmojiOpen(false); input.current?.focus(); }}>{emoji}</button>)}</div>}
      </form></>}
      {finished && <p className="soup-chat-empty">进度已保存，可随时返回查看；点击右上角“重置”可重新开始。</p>}
    </footer>
  </div>;
}
