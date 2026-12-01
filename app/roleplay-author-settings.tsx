"use client";
export type PlayerIdentity = { id: string; name: string; description: string };
export type SceneChoice = { id: string; label: string; result: string; clue: string; endingTitle: string; endingText: string };
export type SceneSettings = { opening: string; objective: string; completionType: 'turns' | 'keyword' | 'choice'; minTurns: number; keyword: string; choices: SceneChoice[] };
export const defaultScene: SceneSettings = { opening: '', objective: '', completionType: 'turns', minTurns: 2, keyword: '', choices: [] };
export const defaultPlayers: PlayerIdentity[] = [{ id: 'player', name: '旅人', description: '进入故事的玩家。' }];
export function readScene(value?: Partial<SceneSettings>): SceneSettings {
  return { opening: typeof value?.opening === 'string' ? value.opening : '', objective: typeof value?.objective === 'string' ? value.objective : '', completionType: value?.completionType === 'keyword' || value?.completionType === 'choice' ? value.completionType : 'turns', minTurns: Number.isInteger(value?.minTurns) ? value!.minTurns! : 2, keyword: typeof value?.keyword === 'string' ? value.keyword : '', choices: Array.isArray(value?.choices) ? value.choices : [] };
}

export function PlayerIdentityEditor({ players, onChange, endingTitle, endingText, onEnding }: { players: PlayerIdentity[]; onChange: (players: PlayerIdentity[]) => void; endingTitle: string; endingText: string; onEnding: (title: string, text: string) => void }) {
  return <details className="roleplay-author-settings"><summary>玩家身份与默认结局</summary>
    <p className="story-creation-hint">玩家只能查看这里填写的公开身份介绍；角色私密人设不会在身份选择页展示。</p>
    {players.map((player, index) => <section className="roleplay-author-card" key={player.id}>
      <label>玩家身份 {index + 1}<input aria-label={`玩家身份 ${index + 1} 名称`} value={player.name} maxLength={60} onChange={event => onChange(players.map(item => item.id === player.id ? { ...item, name: event.target.value } : item))} /></label>
      <label>公开身份介绍<textarea aria-label={`玩家身份 ${index + 1} 介绍`} value={player.description} maxLength={500} rows={2} onChange={event => onChange(players.map(item => item.id === player.id ? { ...item, description: event.target.value } : item))} /></label>
      <button type="button" onClick={() => onChange(players.filter(item => item.id !== player.id))}>删除玩家身份</button>
    </section>)}
    <button type="button" disabled={players.length >= 20} onClick={() => onChange([...players, { id: crypto.randomUUID(), name: '', description: '' }])}>＋ 添加玩家身份</button>
    <label>默认结局标题<input aria-label="默认结局标题" value={endingTitle} maxLength={100} onChange={event => onEnding(event.target.value, endingText)} placeholder="故事完结" /></label>
    <label>默认结局内容（触发前不公开）<textarea aria-label="默认结局内容" value={endingText} maxLength={5000} rows={3} onChange={event => onEnding(endingTitle, event.target.value)} placeholder="最后一个场景达成条件后展示…" /></label>
  </details>;
}

export function SceneSettingsEditor({ value, onChange }: { value: SceneSettings; onChange: (value: SceneSettings) => void }) {
  const patch = (changes: Partial<SceneSettings>) => onChange({ ...value, ...changes });
  function choicePatch(id: string, changes: Partial<SceneChoice>) { patch({ choices: value.choices.map(item => item.id === id ? { ...item, ...changes } : item) }); }
  return <div className="roleplay-author-settings">
    <label>公开开场与场景<textarea aria-label="公开开场" value={value.opening} maxLength={5000} rows={3} onChange={event => patch({ opening: event.target.value })} placeholder="玩家进入当前场景时看到的内容，不要填写秘密或后续结局。" /></label>
    <label>公开场景目标<input aria-label="场景目标" value={value.objective} maxLength={500} onChange={event => patch({ objective: event.target.value })} placeholder="例如：调查书桌并决定是否打开信件。" /></label>
    <label>场景完成条件<select aria-label="场景完成条件" value={value.completionType} onChange={event => patch({ completionType: event.target.value as SceneSettings['completionType'] })}><option value="turns">完成指定互动轮数</option><option value="keyword">玩家提及目标关键词</option><option value="choice">作出一个场景选择</option></select></label>
    {value.completionType === 'turns' && <label>需要互动轮数<input aria-label="需要互动轮数" type="number" min={1} max={100} value={value.minTurns} onChange={event => patch({ minTurns: Number(event.target.value) })} /></label>}
    {value.completionType === 'keyword' && <label>目标关键词（后台判定，不公开）<input aria-label="目标关键词" value={value.keyword} maxLength={100} onChange={event => patch({ keyword: event.target.value })} /></label>}
    <details><summary>行动选项、线索与分支结局（可选）</summary>
      {value.choices.map((choice, index) => <section className="roleplay-author-card" key={choice.id}>
        <label>选项 {index + 1}<input aria-label={`行动选项 ${index + 1}`} value={choice.label} maxLength={100} onChange={event => choicePatch(choice.id, { label: event.target.value })} placeholder="例如：打开信件" /></label>
        <label>选择后的公开结果<textarea value={choice.result} maxLength={2000} rows={2} onChange={event => choicePatch(choice.id, { result: event.target.value })} /></label>
        <label>获得的线索<input value={choice.clue} maxLength={500} onChange={event => choicePatch(choice.id, { clue: event.target.value })} /></label>
        <label>分支结局标题<input value={choice.endingTitle} maxLength={100} onChange={event => choicePatch(choice.id, { endingTitle: event.target.value })} /></label>
        <label>分支结局内容<textarea value={choice.endingText} maxLength={5000} rows={2} onChange={event => choicePatch(choice.id, { endingText: event.target.value })} placeholder="留空则继续故事；填写后，选择该选项会触发此结局。" /></label>
        <button type="button" onClick={() => patch({ choices: value.choices.filter(item => item.id !== choice.id) })}>删除行动选项</button>
      </section>)}
      <button type="button" disabled={value.choices.length >= 20} onClick={() => patch({ choices: [...value.choices, { id: crypto.randomUUID(), label: '', result: '', clue: '', endingTitle: '', endingText: '' }] })}>＋ 添加行动选项</button>
    </details>
  </div>;
}
