"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { readStoryRecord, saveStoryRecord } from "./story-library";
import { PlayerIdentityEditor, SceneSettingsEditor, defaultPlayers, defaultScene, readScene, type PlayerIdentity, type SceneSettings } from "./roleplay-author-settings";

type CharacterOption = { id: string; name: string; avatar_data?: string; mode?: string; source_category?: string; source?: string; author?: string; verified_profile?: string; traits?: string; adaptation_mode?: string; fan_source?: string; fan_setting?: string; use_official_base?: number };
const storyRoleRule = "已有角色严格遵守所选版本的身份、出处、性格、语言习惯、能力边界、经历与关系；自创角色严格遵守创作者填写的设定。故事背景、章节情节、对白以及推进剧情的要求均不得覆盖人物设定。发生冲突时调整剧情或让角色作出符合设定的反应，不得强行改变人设。角色之间不得混用设定，不得凭空补造关键经历或能力；资料不足时保守演绎。每次生成前检查身份、言行、知识与能力是否一致。";
type Chapter = { title: string; content: string; castIds?: string[]; scene?: SceneSettings };
type StoryCharacter = { id: string; name: string; description: string; selected: boolean; chatCharacterId?: string };
type TurtleSoup = { surface: string; base: string; keyPoints: string[]; difficulty: "easy" | "medium" | "hard"; hintLimit: number; hintsUsed: number; status: "not_started" | "in_progress" | "completed" };
type Draft = { title: string; genre: string; summary: string; gameType: "roleplay" | "turtleSoup"; turtleSoup: TurtleSoup; storyLength: "long" | "short"; shortContent: string; shortCastIds?: string[]; shortScene?: SceneSettings; playerIdentities: PlayerIdentity[]; endingTitle: string; endingText: string; chapters: Chapter[]; characterIds: string[]; customCharacters: StoryCharacter[] };

const emptySoup: TurtleSoup = { surface: "", base: "", keyPoints: [], difficulty: "medium", hintLimit: 3, hintsUsed: 0, status: "not_started" };
const emptyDraft: Draft = { title: "", genre: "奇幻", summary: "", gameType: "roleplay", turtleSoup: emptySoup, storyLength: "long", shortContent: "", playerIdentities: defaultPlayers, endingTitle: "", endingText: "", chapters: [{ title: "", content: "" }], characterIds: [], customCharacters: [] };

export default function StoryCreationPage({ userId, characters, onBack, storyId, isNew = false, onAddToChatLibrary, onPublishStory, onPublished }: { userId: string; characters: CharacterOption[]; onBack: () => void; storyId?: string; isNew?: boolean; onAddToChatLibrary?: (name: string, traits: string) => Promise<{ id: string }>; onPublishStory?: (id: string, data: string) => Promise<void>; onPublished?: () => void }) {
  const viewportRef = useRef<HTMLElement>(null);
  const [canvasScale, setCanvasScale] = useState<number | null>(null);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const resize = () => setCanvasScale(Math.min(viewport.clientWidth / 1760, viewport.clientHeight / 1240));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [savedCharacters, setSavedCharacters] = useState<CharacterOption[]>([]);
  const availableCharacters = [...characters, ...savedCharacters.filter(saved => !characters.some(item => item.id === saved.id))];
  const [readyUserId, setReadyUserId] = useState("");
  const [notice, setNotice] = useState("");
  const [activeChapter, setActiveChapter] = useState(0);
  const [chapterNotice, setChapterNotice] = useState("");
  const [exitPrompt, setExitPrompt] = useState(false);
  const publishPending = useRef(false);
  const [publishing, setPublishing] = useState(false);
  const libraryPending = useRef(new Set<string>());
  const [libraryBusy, setLibraryBusy] = useState<Record<string, boolean>>({});
  const [roleNotices, setRoleNotices] = useState<Record<string, string>>({});
  const hasDraftChanges = JSON.stringify(draft) !== JSON.stringify(emptyDraft);
  const isShort = draft.storyLength === "short";
  const isSoup = draft.gameType === "turtleSoup";
  const chapter = isShort ? { title: "", content: draft.shortContent, castIds: draft.shortCastIds, scene: draft.shortScene } : draft.chapters[activeChapter] || draft.chapters[0];
  const availableCast = [
    ...availableCharacters.filter(item => draft.characterIds.includes(item.id)).map(item => ({ id: "existing:" + item.id, name: item.name })),
    ...draft.customCharacters.map((item, index) => ({ id: "custom:" + item.id, name: item.name.trim() || `未命名自创角色 ${index + 1}` })),
  ];
  const selectedCast = chapter.castIds ?? availableCast.map(item => item.id);
  const incompleteCustomCharacters = draft.customCharacters.some(item => !item.name.trim() || !item.description.trim());

  function serializeDraft(value: Draft) {
    return JSON.stringify({ ...value, roleplayPolicy: {
      version: 1, strictCharacterConsistency: true, instruction: storyRoleRule,
      existingCharacters: availableCharacters.filter(item => value.characterIds.includes(item.id)).map(({ avatar_data: _avatar, ...definition }) => definition),
      customCharacters: value.customCharacters.filter(item => item.name.trim() && item.description.trim()).map(item => ({ name: item.name, traits: item.description })),
    } });
  }

  function persistDraft(value: Draft, status?: "work" | "draft") {
    if (isNew && !status) return;
    const data = serializeDraft(value);
    if (storyId) saveStoryRecord(userId, storyId, data, status);
    else localStorage.setItem("role_coplay_story_draft_" + userId, data);
  }

  function returnToAuthor(status?: "work" | "draft") {
    if (publishPending.current) return;
    if (!userId || readyUserId !== userId) return;
    if (status === "work" && (!draft.title.trim() || incompleteCustomCharacters)) {
      setNotice(!draft.title.trim() ? "请先填写故事名称，再保存作品。" : "请补全自创角色的姓名与设定，或删除无需保留的角色。");
      return;
    }
    try { persistDraft(draft, status); onBack(); }
    catch { setExitPrompt(false); setNotice("保存失败，当前内容仍在编辑器中，请检查浏览器存储权限或空间。"); }
  }

  async function publishWork() {
    if (publishPending.current || !storyId || !onPublishStory || readyUserId !== userId) return;
    if (!draft.title.trim()) { setNotice("请先填写故事名称，再发布作品。"); return; }
    if (incompleteCustomCharacters) { setNotice("请补全自创角色的姓名与设定，或删除无需保留的角色。"); return; }
    if (isSoup) {
      if (!draft.turtleSoup.surface.trim() || !draft.turtleSoup.base.trim()) { setNotice("请填写海龟汤的汤面与汤底，再发布作品。"); return; }
      if (!validSoupCounts()) { setNotice("提示次数需为整数，已用提示次数不能超过上限（0 至 100）。"); return; }
    } else if (isShort ? !draft.shortContent.trim() : !draft.chapters.some(item => item.content.trim())) { setNotice(isShort ? "请先填写故事正文，再发布作品。" : "请先填写至少一章正文，再发布作品。"); return; }
    if (libraryPending.current.size) { setNotice("请等待角色加入聊天库完成后再发布。"); return; }
    publishPending.current = true; setPublishing(true); setNotice("正在发布作品…");
    let published = false;
    try {
      const data = serializeDraft(draft);
      await onPublishStory(storyId, data);
      published = true;
      saveStoryRecord(userId, storyId, data, "work", true);
      (onPublished || onBack)();
    } catch (error) {
      setNotice(published ? "作品已发布到故事厅，但本地记录保存失败，当前内容仍保留在编辑器中。" : (error instanceof Error ? error.message : "发布失败，请稍后重试。"));
    } finally { publishPending.current = false; setPublishing(false); }
  }

  useEffect(() => {
    setReadyUserId("");
    setActiveChapter(0);
    setChapterNotice("");
    try {
      const stored = isNew ? null : userId ? JSON.parse(storyId ? readStoryRecord(userId, storyId) : localStorage.getItem("role_coplay_story_draft_" + userId) || "null") : null;
      setSavedCharacters(Array.isArray(stored?.roleplayPolicy?.existingCharacters) ? stored.roleplayPolicy.existingCharacters.filter((item: CharacterOption) => item && typeof item.id === 'string' && typeof item.name === 'string') : []);
      setDraft(stored && typeof stored === "object" ? {
        title: typeof stored.title === "string" ? stored.title : "",
        genre: typeof stored.genre === "string" ? stored.genre : "奇幻",
        summary: typeof stored.summary === "string" ? stored.summary : "",
        gameType: stored.gameType === "turtleSoup" ? "turtleSoup" : "roleplay",
        turtleSoup: {
          surface: typeof stored.turtleSoup?.surface === "string" ? stored.turtleSoup.surface : "",
          base: typeof stored.turtleSoup?.base === "string" ? stored.turtleSoup.base : "",
          keyPoints: Array.isArray(stored.turtleSoup?.keyPoints) ? stored.turtleSoup.keyPoints.filter((point: unknown) => typeof point === 'string') : [],
          difficulty: ["easy", "medium", "hard"].includes(stored.turtleSoup?.difficulty) ? stored.turtleSoup.difficulty : "medium",
          hintLimit: Number.isInteger(stored.turtleSoup?.hintLimit) ? stored.turtleSoup.hintLimit : 3,
          hintsUsed: 0,
          status: ["not_started", "in_progress", "completed"].includes(stored.turtleSoup?.status) ? stored.turtleSoup.status : "not_started",
        },
        storyLength: stored.storyLength === "short" ? "short" : "long",
        shortContent: typeof stored.shortContent === "string" ? stored.shortContent : "",
        playerIdentities: Array.isArray(stored.playerIdentities) ? stored.playerIdentities.filter((item: PlayerIdentity) => item && typeof item.id === 'string').map((item: PlayerIdentity) => ({ id: item.id, name: typeof item.name === 'string' ? item.name : '', description: typeof item.description === 'string' ? item.description : '' })) : defaultPlayers,
        endingTitle: typeof stored.endingTitle === 'string' ? stored.endingTitle : '', endingText: typeof stored.endingText === 'string' ? stored.endingText : '',
        ...(stored.shortScene ? { shortScene: readScene(stored.shortScene) } : {}),
        ...(Array.isArray(stored.shortCastIds) ? { shortCastIds: stored.shortCastIds.filter((id: unknown) => typeof id === "string") } : {}),
        chapters: Array.isArray(stored.chapters) && stored.chapters.length ? stored.chapters.map((item: unknown) => {
          const value = item && typeof item === "object" ? item as Partial<Chapter> : {};
          return { title: typeof value.title === "string" ? value.title : "", content: typeof value.content === "string" ? value.content : "", ...(Array.isArray(value.castIds) ? { castIds: value.castIds.filter(id => typeof id === "string") } : {}), ...(value.scene ? { scene: readScene(value.scene) } : {}) };
        }) : [{ title: "", content: typeof stored.content === "string" ? stored.content : "" }],
        characterIds: Array.isArray(stored.characterIds) ? stored.characterIds.filter((id: unknown): id is string => typeof id === "string") : [],
        customCharacters: Array.isArray(stored.customCharacters) ? stored.customCharacters.filter((item: unknown) => item && typeof item === "object").map((item: Partial<StoryCharacter>, index: number) => ({
          id: typeof item.id === "string" ? item.id : `custom-${index}`, name: typeof item.name === "string" ? item.name : "",
          description: typeof item.description === "string" ? item.description : "", selected: true,
          ...(typeof item.chatCharacterId === "string" ? { chatCharacterId: item.chatCharacterId } : {}),
        })) : [],
      } : emptyDraft);
    } catch {
      setDraft(emptyDraft);
      if (storyId) { setNotice("作品无法读取，原有数据已保留，请返回作者页面重试。"); return; }
    }
    setReadyUserId(userId);
  }, [userId, storyId, isNew]);

  useEffect(() => {
    if (!userId || readyUserId !== userId) return;
    if (isNew) { setNotice("新作品尚未保存，返回时可选择存入草稿箱。"); return; }
    try {
      persistDraft(draft);
      setNotice("");
    } catch { setNotice("草稿无法保存，请检查浏览器存储权限"); }
  }, [draft, readyUserId, userId, characters, savedCharacters, storyId, isNew]);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateSoup<K extends keyof TurtleSoup>(key: K, value: TurtleSoup[K]) {
    setChapterNotice("");
    setDraft(current => ({ ...current, turtleSoup: { ...current.turtleSoup, [key]: value } }));
  }

  function validSoupCounts() {
    const { hintLimit, hintsUsed } = draft.turtleSoup;
    return Number.isInteger(hintLimit) && hintLimit >= 0 && hintLimit <= 100 && Number.isInteger(hintsUsed) && hintsUsed >= 0 && hintsUsed <= hintLimit;
  }

  function saveSoup() {
    if (!userId || readyUserId !== userId) return;
    if (!validSoupCounts()) { setChapterNotice("提示次数需为整数，已用提示次数不能超过上限（0 至 100）。"); return; }
    try { persistDraft(draft); setChapterNotice(isNew ? "海龟汤已暂存，请点击发布作品或存入草稿箱以保留。" : "海龟汤已保存。"); }
    catch { setChapterNotice("保存失败，当前内容仍保留在编辑器中。"); }
  }

  function toggleCharacter(id: string) {
    update("characterIds", draft.characterIds.includes(id) ? draft.characterIds.filter((item) => item !== id) : [...draft.characterIds, id]);
  }

  function updateChapter(key: "title" | "content", value: string) {
    setChapterNotice("");
    if (isShort) { update("shortContent", value); return; }
    setDraft((current) => ({ ...current, chapters: current.chapters.map((item, index) => index === activeChapter ? { ...item, [key]: value } : item) }));
  }

  function toggleCast(id: string) {
    const ids = selectedCast.includes(id) ? selectedCast.filter(item => item !== id) : [...selectedCast, id];
    if (isShort) update("shortCastIds", ids);
    else setDraft(current => ({ ...current, chapters: current.chapters.map((item, index) => index === activeChapter ? { ...item, castIds: ids } : item) }));
  }

  function updateScene(value: SceneSettings) {
    if (isShort) update('shortScene', value);
    else setDraft(current => ({ ...current, chapters: current.chapters.map((item, index) => index === activeChapter ? { ...item, scene: value } : item) }));
  }

  function addCustomCharacter() {
    setDraft(current => ({ ...current, customCharacters: [...current.customCharacters, { id: crypto.randomUUID(), name: "", description: "", selected: true }] }));
  }

  function updateCustomCharacter(id: string, changes: Partial<Omit<StoryCharacter, "id">>) {
    setDraft(current => ({ ...current, customCharacters: current.customCharacters.map(item => item.id === id ? { ...item, ...changes } : item) }));
  }

  function deleteCustomCharacter(id: string) {
    if (libraryPending.current.has(id)) return;
    setDraft(current => ({ ...current, customCharacters: current.customCharacters.filter(item => item.id !== id) }));
    setChapterNotice("");
  }

  async function addToChatLibrary(character: StoryCharacter) {
    if (!onAddToChatLibrary || libraryPending.current.has(character.id)) return;
    if (!character.name.trim() || !character.description.trim()) {
      setRoleNotices(old => ({ ...old, [character.id]: "请先填写角色姓名和设定。" })); return;
    }
    if (character.chatCharacterId) return;
    libraryPending.current.add(character.id);
    setLibraryBusy(old => ({ ...old, [character.id]: true }));
    try {
      const added = await onAddToChatLibrary(character.name.trim(), character.description.trim());
      updateCustomCharacter(character.id, { chatCharacterId: added.id });
      setRoleNotices(old => ({ ...old, [character.id]: "已加入角色聊天库，可在聊天页使用。后续修改故事角色不会自动修改聊天库副本。" }));
    } catch (reason) { setRoleNotices(old => ({ ...old, [character.id]: reason instanceof Error ? reason.message : "加入失败，请稍后重试。" })); }
    finally { libraryPending.current.delete(character.id); setLibraryBusy(old => ({ ...old, [character.id]: false })); }
  }

  function saveChapter(addNext: boolean) {
    if (!userId || readyUserId !== userId) return;
    if (isShort && addNext) return;
    if (incompleteCustomCharacters) {
      setChapterNotice("请补全自创角色姓名和设定，或删除无需保留的角色。未完成的内容仍可存入草稿箱。");
      return;
    }
    if (addNext && !chapter.content.trim()) {
      setChapterNotice("请先填写本章正文，再添加下一章。");
      return;
    }
    const nextDraft = addNext ? { ...draft, chapters: [...draft.chapters, { title: "", content: "" }] } : draft;
    try {
      persistDraft(nextDraft);
      setChapterNotice(`${isShort ? "正文" : `第 ${activeChapter + 1} 章`}${isNew ? "已暂存，请点击发布作品或存入草稿箱以保留" : "已保存到当前浏览器"}${addNext ? `，已添加第 ${nextDraft.chapters.length} 章。` : "。"}`);
      if (addNext) {
        setDraft(nextDraft);
        setActiveChapter(nextDraft.chapters.length - 1);
      }
    } catch {
      setChapterNotice("保存失败，请检查浏览器存储空间或权限；当前内容仍保留在编辑器中。");
    }
  }

  return <section ref={viewportRef} className="story-creation-page story-creation-scaled" aria-label="故事创作页面">
    <div className="story-creation-canvas" style={{ visibility: canvasScale === null ? "hidden" : "visible", transform: `translate(-50%, -50%) scale(${canvasScale ?? 1})` }}>
    <div className="story-creation-inner">
      <header className="story-creation-header">
        <button type="button" disabled={publishing} onClick={() => isNew ? (hasDraftChanges ? setExitPrompt(true) : onBack()) : storyId && readyUserId === userId ? returnToAuthor() : onBack()}>{storyId ? "← 返回作者页面" : "← 返回故事厅"}</button>
        {storyId && <div className="story-library-save-actions"><button type="button" disabled={publishing || readyUserId !== userId} onClick={() => returnToAuthor("draft")}>存入草稿箱</button><button type="button" disabled={publishing || !onPublishStory || readyUserId !== userId} onClick={() => void publishWork()}>{publishing ? "正在发布…" : "发布作品"}</button></div>}
        <small role="status" aria-live="polite">{notice}</small>
      </header>
      <div className="story-creation-layout" inert={publishing}>
        <main className="story-creation-form">
          <details className="story-creation-block story-settings-block" aria-labelledby="story-settings-title">
          <summary className="story-creation-section-head"><div><h2 id="story-settings-title">故事设定</h2><p>先写下故事的名字与开篇方向</p></div><span className="story-block-chevron" aria-hidden="true">⌄</span></summary>
          <div className="story-creation-field-row">
            <label>故事名称<input value={draft.title} onChange={(event) => update("title", event.target.value)} placeholder="给你的故事起一个名字" maxLength={80} /></label>
            <label>故事类型<select value={draft.genre} onChange={(event) => update("genre", event.target.value)}><option>奇幻</option><option>悬疑</option><option>冒险</option><option>日常</option><option>科幻</option><option>其他</option></select></label>
          </div>
          <label>玩法分类<select aria-label="玩法分类" value={draft.gameType} onChange={event => { update("gameType", event.target.value === "turtleSoup" ? "turtleSoup" : "roleplay"); setChapterNotice(""); }}><option value="roleplay">剧情演绎</option><option value="turtleSoup">海龟汤</option></select></label>
          {!isSoup && <label>故事篇幅<select aria-label="故事篇幅" value={draft.storyLength} onChange={event => { update("storyLength", event.target.value === "short" ? "short" : "long"); setChapterNotice(""); }}><option value="long">长故事</option><option value="short">短故事</option></select></label>}
          <label>故事简介<textarea value={draft.summary} onChange={(event) => update("summary", event.target.value)} placeholder="用几句话介绍故事背景、冲突或目标…" maxLength={500} rows={4} /><small>{draft.summary.length} / 500</small></label>
          {!isSoup && <PlayerIdentityEditor players={draft.playerIdentities} onChange={value => update('playerIdentities', value)} endingTitle={draft.endingTitle} endingText={draft.endingText} onEnding={(title, text) => setDraft(current => ({ ...current, endingTitle: title, endingText: text }))} />}
          </details>
          <details className="story-creation-block story-chapters-block" aria-labelledby="story-chapters-title">
          <summary className="story-creation-section-head"><div><h2 id="story-chapters-title">{isSoup ? "海龟汤设置" : "正文与场景"}</h2><p>{isSoup ? "设置汤面、汤底、难度、提示次数和当前状态；汤底仅作者和管理员可见。" : isShort ? "直接创作故事正文，并选择参演角色。" : "按章节创作，为每章选择参演角色，保存后可添加下一章。"}</p></div><span className="story-block-chevron" aria-hidden="true">⌄</span></summary>
          {isSoup ? <div className="story-soup-fields">
            <label>汤面<textarea aria-label="海龟汤汤面" value={draft.turtleSoup.surface} onChange={event => updateSoup("surface", event.target.value)} maxLength={20000} rows={5} placeholder="向玩家展示的谜题与故事…" /></label>
            <label>汤底（玩家结束或通关后展示）<textarea aria-label="海龟汤汤底" value={draft.turtleSoup.base} onChange={event => updateSoup("base", event.target.value)} maxLength={20000} rows={5} placeholder="填写谜题的完整真相…" /></label>
            <label>必猜关键点（不向玩家公开）<textarea aria-label="海龟汤必猜关键点" value={draft.turtleSoup.keyPoints.join('\n')} onChange={event => updateSoup('keyPoints', event.target.value.split('\n'))} maxLength={10020} rows={4} placeholder="每行一个关键事实，最多20项，每项500字。请与汤底保持一致。" /></label>
            <div className="story-chapter-fields story-soup-meta">
              <label>难度<select aria-label="海龟汤难度" value={draft.turtleSoup.difficulty} onChange={event => updateSoup("difficulty", event.target.value as TurtleSoup["difficulty"])}><option value="easy">简单</option><option value="medium">中等</option><option value="hard">困难</option></select></label>
              <label>当前状态<select aria-label="海龟汤当前状态" value={draft.turtleSoup.status} onChange={event => updateSoup("status", event.target.value as TurtleSoup["status"])}><option value="not_started">未开始</option><option value="in_progress">进行中</option><option value="completed">已结束</option></select></label>
              <label>提示次数上限<input type="number" aria-label="海龟汤提示次数上限" min={0} max={100} step={1} value={draft.turtleSoup.hintLimit < 0 ? "" : draft.turtleSoup.hintLimit} onChange={event => updateSoup("hintLimit", event.target.value === "" ? -1 : Number(event.target.value))} /></label>
              <label>已用提示次数<input type="number" aria-label="海龟汤已用提示次数" value={0} readOnly /><small>每位玩家从0次开始，游戏中自动统计。</small></label>
            </div>
            <div className="story-chapter-actions"><button type="button" disabled={!userId || readyUserId !== userId} onClick={saveSoup}>保存海龟汤</button></div>
          </div> : <>
          {!isShort && <div className="story-chapter-fields">
            <label>选择章节<select value={activeChapter} onChange={(event) => { setActiveChapter(Number(event.target.value)); setChapterNotice(""); }}>{draft.chapters.map((item, index) => <option key={index} value={index}>第 {index + 1} 章{item.title.trim() ? ` · ${item.title}` : ""}</option>)}</select></label>
            <label>章节标题（选填）<input value={chapter.title} onChange={(event) => updateChapter("title", event.target.value)} placeholder={`第 ${activeChapter + 1} 章的标题`} maxLength={80} /></label>
          </div>}
          <fieldset className="story-scene-cast"><legend>{isShort ? "参演角色" : "本章参演角色"}</legend>
            {availableCast.length ? <div className="story-scene-cast-options">{availableCast.map(role => <label key={role.id}><input type="checkbox" aria-label={`参演角色 ${role.name}`} checked={selectedCast.includes(role.id)} onChange={() => toggleCast(role.id)} /><span>{role.name}</span></label>)}</div> : <p>请先在“参与角色”中选择已有角色或新建自创角色。</p>}
          </fieldset>
          <SceneSettingsEditor value={chapter.scene || defaultScene} onChange={updateScene} />
          <label>{isShort ? "私密剧情依据（原正文）" : `第 ${activeChapter + 1} 章私密剧情依据`}<textarea className="story-creation-body-input" value={chapter.content} onChange={(event) => updateChapter("content", event.target.value)} placeholder="写下本场幕后剧情与角色行动依据；不直接向玩家展示。" maxLength={20000} rows={12} /><small>{chapter.content.length} / 20000{!isShort && ` · 共 ${draft.chapters.length} 章`}</small></label>
          <div className="story-chapter-actions">
            <button type="button" disabled={!userId || readyUserId !== userId} onClick={() => saveChapter(false)}>{isShort ? "保存正文" : "保存本章"}</button>
            {!isShort && <button type="button" disabled={!userId || readyUserId !== userId} onClick={() => saveChapter(true)}>保存并添加下一章</button>}
          </div>
          </>}
          <p className="story-chapter-notice" role="status" aria-live="polite">{chapterNotice}</p>
          </details>
        </main>
        <details className="story-creation-side" aria-labelledby="story-participants-title">
          <summary className="story-creation-section-head"><div><h2 id="story-participants-title">参与角色</h2><p>可选择已有角色，也可为这个故事新建自创角色。</p></div><span className="story-block-chevron" aria-hidden="true">⌄</span></summary>
          <details className="story-role-choice">
          <summary><h3>已有角色</h3><span aria-hidden="true">⌄</span></summary>
          {availableCharacters.length ? <div className="story-creation-character-list">{availableCharacters.map((character) => <label key={character.id} className={draft.characterIds.includes(character.id) ? "selected" : ""}><input type="checkbox" checked={draft.characterIds.includes(character.id)} onChange={() => toggleCharacter(character.id)} /><span className="story-creation-avatar">{character.avatar_data ? <img src={character.avatar_data} alt="" /> : character.name.slice(0, 1)}</span><span>{character.name}</span></label>)}</div> : <p className="story-creation-no-character">暂无角色，可稍后再添加。</p>}
          </details>
          <details className="story-role-choice">
          <summary><h3>自创角色</h3><span aria-hidden="true">⌄</span></summary>
          <div className="story-custom-heading"><span className="story-character-subheading">故事专属角色</span><button type="button" onClick={addCustomCharacter}>＋ 新建角色</button></div>
          <p className="story-creation-hint">自创角色默认参与当前故事。填写姓名与设定后，可选择加入角色聊天库；删除仅移除当前故事中的角色。</p>
          <div className="story-custom-list">{draft.customCharacters.map((character, index) => <section className="story-custom-card" key={character.id} aria-label={`自创角色 ${index + 1}`}>
            <div className="story-custom-card-title"><strong>自创角色 {index + 1}</strong><button type="button" disabled={libraryBusy[character.id]} onClick={() => deleteCustomCharacter(character.id)}>删除角色</button></div>
            <label>角色姓名<input aria-label={`自创角色 ${index + 1} 姓名`} value={character.name} onChange={event => updateCustomCharacter(character.id, { name: event.target.value })} placeholder="为角色起个名字" maxLength={80} /></label>
            <label>角色设定（必填）<textarea aria-label={`自创角色 ${index + 1} 设定`} aria-required={true} value={character.description} onChange={event => updateCustomCharacter(character.id, { description: event.target.value })} placeholder="请填写身份、性格、说话方式、背景关系、能力边界与不可违背的原则…" maxLength={3000} rows={4} /></label>
            <button type="button" className="story-add-chat-character" disabled={!onAddToChatLibrary || libraryBusy[character.id] || !!character.chatCharacterId} onClick={() => void addToChatLibrary(character)}>{libraryBusy[character.id] ? "正在加入…" : character.chatCharacterId ? "已加入角色聊天库" : "加入角色聊天库"}</button>
            {roleNotices[character.id] && <p role="status" className="story-creation-hint">{roleNotices[character.id]}</p>}
            {(!character.name.trim() || !character.description.trim()) && <p className="story-creation-hint">请补全姓名与设定后参与演绎。</p>}
          </section>)}</div>
          </details>
        </details>
      </div>
    </div>
    </div>
    {exitPrompt && <StoryExitDialog onSaveDraft={() => returnToAuthor("draft")} onDiscard={onBack} onCancel={() => setExitPrompt(false)} />}
  </section>;
}

function StoryExitDialog({ onSaveDraft, onDiscard, onCancel }: { onSaveDraft: () => void; onDiscard: () => void; onCancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal(); cancelButton.current?.focus();
    return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="story-exit-dialog" aria-labelledby="story-exit-title" aria-describedby="story-exit-message" onCancel={event => { event.preventDefault(); onCancel(); }}>
    <h2 id="story-exit-title">是否存入草稿箱？</h2>
    <p id="story-exit-message">选择“是”保存当前作品到草稿箱；选择“否”退出，本次新建内容将不保存。</p>
    <div><button type="button" onClick={onDiscard}>否，不保存退出</button><button type="button" onClick={onSaveDraft}>是，存入草稿箱</button></div>
    <button type="button" ref={cancelButton} className="story-exit-cancel" onClick={onCancel}>继续编辑</button>
  </dialog>;
}
