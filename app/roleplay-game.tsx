"use client";
import { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from './api-config';
import { createRequestId } from './request-id';
type Identity = { id: string; name: string; description: string };
type Session = { id: string; title: string; identity: Identity; storyVersion: string; sceneIndex: number; sceneCount: number; revision: number; status: 'active' | 'completed'; updatedAt: string;
  scene: { title: string; opening: string; objective: string; cast: string[]; conditionMet: boolean; turns: number; requiredTurns: number | null; selectedChoice: string; choices: { id: string; label: string }[] };
  messages: { id: string; sceneIndex: number; kind: string; speaker: string; content: string; created_at: string }[]; clues: string[]; unlockedScenes: { index: number; title: string }[]; ending?: { title: string; text: string } };
type Summary = { id: string; title: string; identityName: string; status: string; updatedAt: string };

export default function RoleplayGame({ storyId, userId }: { storyId: string; userId: string }) {
  const [identities, setIdentities] = useState<Identity[]>([]), [identityId, setIdentityId] = useState('');
  const [session, setSession] = useState<Session | null>(null), [records, setRecords] = useState<Summary[]>([]);
  const [playing, setPlaying] = useState(false), [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [retry, setRetry] = useState(0), [confirmRestart, setConfirmRestart] = useState(false);
  const [text, setText] = useState(''), [mode, setMode] = useState<'speech' | 'action'>('speech'), [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const pending = useRef<AbortController | null>(null), alive = useRef(false), previousRequest = useRef<{ key: string; id: string } | null>(null), tail = useRef<HTMLDivElement>(null);
  const url = API_BASE_URL + '/api/stories/' + encodeURIComponent(storyId) + '/roleplay';
  const headers = () => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('role_coplay_token') || '') });
  useEffect(() => {
    alive.current = true; let active = true;
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
    setReady(false); setError('');
    void fetch(url, { headers: headers(), signal: controller.signal }).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.error || '进度加载失败。');
      if (active) { setIdentities(data.identities); setSession(data.session); setRecords(data.sessions || []); setReady(true); }
    }).catch(reason => { if (active) setError(controller.signal.aborted ? '进度加载超时，请重试。' : reason instanceof Error ? reason.message : '进度加载失败。'); }).finally(() => clearTimeout(timer));
    return () => { active = false; alive.current = false; clearTimeout(timer); controller.abort(); pending.current?.abort(); };
  }, [url, userId, retry]);
  useEffect(() => { tail.current?.scrollIntoView({ block: 'end' }); }, [session?.revision, playing, reviewIndex]);

  async function operate(action: string, extra: Record<string, unknown> = {}) {
    if (!ready || pending.current) return;
    const payload = { action, sessionId: session?.id, revision: session?.revision, ...extra };
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 55000);
    pending.current = controller; setBusy(true); setError('');
    try {
      const key = JSON.stringify(payload), requestId = previousRequest.current?.key === key ? previousRequest.current.id : createRequestId();
      previousRequest.current = { key, id: requestId };
      const response = await fetch(url, { method: 'POST', headers: headers(), signal: controller.signal, body: JSON.stringify({ ...payload, requestId }) });
      const data = await response.json(); if (!response.ok || !data.session) throw new Error(data.error || '操作失败，请稍后重试。');
      if (alive.current) { setSession(data.session); setPlaying(true); setReviewIndex(null); setConfirmRestart(false); previousRequest.current = null; if (action === 'turn' || action === 'start' || action === 'restart') setText(''); }
    } catch (reason) { if (alive.current) setError(controller.signal.aborted ? '角色回应超时，输入仍保留，请重试或重新加载进度。' : reason instanceof Error ? reason.message : '操作失败。'); }
    finally { clearTimeout(timer); pending.current = null; if (alive.current) setBusy(false); }
  }
  const reviewing = session && reviewIndex !== null && reviewIndex !== session.sceneIndex;
  const selectedIndex = reviewIndex ?? session?.sceneIndex;
  const canInput = ready && !busy && session?.status === 'active' && !reviewing;
  const refresh = () => { setPlaying(false); setRetry(value => value + 1); };
  return <div className="roleplay-workspace">
    {error && <div className="soup-chat-error" role="alert">{error}<button type="button" disabled={busy} onClick={refresh}>重新加载进度</button></div>}
    {!ready ? <p role="status">正在读取身份与游戏进度…</p> : !playing || !session ? <section className="roleplay-menu">
      <h2>选择玩家身份</h2><p>这里只展示作者开放的身份与公开介绍，不展示角色秘密。</p>
      <div className="roleplay-identities">{identities.map(identity => <label key={identity.id} className={identityId === identity.id ? 'selected' : ''}><input type="radio" name="player-identity" value={identity.id} checked={identityId === identity.id} onChange={() => setIdentityId(identity.id)} disabled={busy} /><strong>{identity.name}</strong><p>{identity.description || '暂无公开介绍'}</p></label>)}</div>
      <div className="roleplay-menu-actions">
        {session && <button type="button" disabled={busy} onClick={() => { setPlaying(true); setReviewIndex(null); }}>{session.status === 'completed' ? '查看上次结局与记录' : '继续游戏'}</button>}
        <button type="button" disabled={!identityId || busy} onClick={() => session ? setConfirmRestart(true) : void operate('start', { identityId })}>{session ? '重新开始' : '进入开场'}</button>
      </div>
      {confirmRestart && <div className="roleplay-restart-confirm" role="group" aria-label="重新开始确认"><p>开始新一局？旧游戏记录会保留，本局使用最新发布版本。</p><button type="button" onClick={() => setConfirmRestart(false)}>取消</button><button type="button" disabled={busy} onClick={() => void operate('restart', { identityId })}>确认重新开始</button></div>}
      {!!records.length && <details><summary>历史游戏记录</summary>{records.map(record => <button className="roleplay-history-record" type="button" key={record.id} disabled={busy} onClick={() => void operate('load', { sessionId: record.id })}>{record.identityName} · {record.status === 'completed' ? '已结束' : '进行中'} · {new Date(record.updatedAt).toLocaleString('zh-CN')}</button>)}</details>}
    </section> : <div className="roleplay-session-layout">
      <section className="soup-surface-banner"><h2>{reviewing ? session.unlockedScenes.find(item => item.index === reviewIndex)?.title : session.scene.title}</h2><p>{reviewing ? '正在回顾已解锁场景的演绎记录。' : session.scene.opening}</p><small>作品：{session.title} · 身份：{session.identity.name} · 场景 {session.sceneIndex + 1} / {session.sceneCount} · 本局版本：{new Date(session.storyVersion).toLocaleString('zh-CN')}</small></section>
      <div className="roleplay-play-columns">
        <div className="roleplay-chat-column">
          <main className="soup-chat-messages" role="log" aria-label="剧情演绎聊天记录" aria-live="polite">{session.messages.filter(message => message.sceneIndex === selectedIndex).map(message => <article key={message.id} className={'soup-chat-message ' + (message.kind === 'player' ? 'user' : 'assistant')}><small>{message.speaker}</small><p>{message.content}</p></article>)}{busy && <p role="status">角色正在回应…</p>}<div ref={tail} /></main>
          <footer className="soup-composer-wrap">
            {session.status === 'completed' && <section className="roleplay-ending"><h3>{session.ending?.title}</h3><p>{session.ending?.text}</p><small>结局与演绎记录已保存。</small></section>}
            <form className="soup-composer" onSubmit={event => { event.preventDefault(); if (canInput && text.trim()) void operate('turn', { content: text.trim(), mode }); }}>
              <textarea aria-label="剧情发言或行动" placeholder={reviewing ? '回顾模式不能发言，请返回当前场景。' : '说点什么，或描述你要采取的行动…'} rows={2} maxLength={2000} disabled={!canInput} value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (canInput && text.trim()) void operate('turn', { content: text.trim(), mode }); } }} />
              <div className="soup-composer-tools"><div><select aria-label="输入方式" value={mode} disabled={!canInput} onChange={event => setMode(event.target.value as 'speech' | 'action')}><option value="speech">发言</option><option value="action">行动</option></select><span>Shift + Enter 换行</span></div><button type="submit" className="soup-send" aria-label="发送剧情互动" disabled={!canInput || !text.trim()}>↑</button></div>
            </form>
          </footer>
        </div>
        <aside className="roleplay-progress"><details open><summary>目标与进度</summary><p>{session.scene.objective}</p>{session.scene.requiredTurns !== null && <p>互动：{session.scene.turns} / {session.scene.requiredTurns} 轮</p>}<p>{session.scene.conditionMet ? '场景条件已达成' : '场景条件尚未达成'}</p>
          {session.status === 'active' && <button type="button" disabled={busy || !session.scene.conditionMet || !!reviewing} onClick={() => void operate('advance')}>{session.sceneIndex + 1 === session.sceneCount ? '查看结局' : '进入下一章'}</button>}
        </details>
          <details open><summary>场景行动</summary>{session.scene.choices.length ? session.scene.choices.map(choice => <button type="button" key={choice.id} disabled={!canInput || !!session.scene.selectedChoice} onClick={() => void operate('choice', { choiceId: choice.id })}>{choice.label}{session.scene.selectedChoice === choice.id ? ' ✓' : ''}</button>) : <p>通过发言或行动探索当前场景。</p>}</details>
          <details><summary>已发现线索（{session.clues.length}）</summary>{session.clues.map((clue, index) => <p key={index}>{clue}</p>)}</details>
          <details><summary>已解锁场景</summary>{session.unlockedScenes.map(scene => <button type="button" disabled={busy} key={scene.index} onClick={() => setReviewIndex(scene.index)}>{scene.title}</button>)}</details>
          <details><summary>本场角色</summary><p>{session.scene.cast.join('、') || '旁白'}</p></details>
          <button type="button" disabled={busy} onClick={refresh}>保存并返回游戏菜单</button>
        </aside>
      </div>
    </div>}
  </div>;
}
