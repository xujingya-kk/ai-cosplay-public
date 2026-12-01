export function normalizeRoleplayDefinition(value, chapters) {
  const text = (value, limit, label) => {
    if (value !== undefined && typeof value !== 'string') throw new Error(label + '格式无效。');
    if ((value || '').length > limit) throw new Error(label + '超出长度限制。');
    return (value || '').trim();
  };
  const identities = value.playerIdentities ?? [{ id: 'player', name: '旅人', description: '进入故事的玩家。' }];
  if (!Array.isArray(identities) || !identities.length || identities.length > 20) throw new Error('请设置 1 至 20 个可选玩家身份。');
  const playerIdentities = identities.map(item => ({ id: text(item?.id, 100, '身份标识'), name: text(item?.name, 60, '玩家身份名称'), description: text(item?.description, 500, '公开身份介绍') }));
  if (playerIdentities.some(item => !item.id || !item.name) || new Set(playerIdentities.map(item => item.id)).size !== playerIdentities.length) throw new Error('玩家身份名称不能为空，标识不能重复。');
  const result = chapters.map((chapter, index) => {
    const scene = (value.storyLength === 'short' ? value.shortScene : value.chapters?.[index]?.scene) || {};
    const completionType = scene.completionType || 'turns';
    if (!['turns', 'keyword', 'choice'].includes(completionType)) throw new Error('场景完成条件无效。');
    const minTurns = scene.minTurns ?? 2;
    if (!Number.isInteger(minTurns) || minTurns < 1 || minTurns > 100) throw new Error('完成场景需要的互动轮数应为 1 至 100。');
    const keyword = text(scene.keyword, 100, '目标关键词');
    const choices = scene.choices || [];
    if (!Array.isArray(choices) || choices.length > 20) throw new Error('每个场景最多设置 20 个行动选项。');
    const normalizedChoices = choices.map(choice => ({ id: text(choice?.id, 100, '选项标识'), label: text(choice?.label, 100, '行动选项'), result: text(choice?.result, 2000, '公开行动结果'), clue: text(choice?.clue, 500, '获得线索'), endingTitle: text(choice?.endingTitle, 100, '分支结局标题'), endingText: text(choice?.endingText, 5000, '分支结局内容') }));
    if (normalizedChoices.some(choice => !choice.id || !choice.label) || new Set(normalizedChoices.map(choice => choice.id)).size !== normalizedChoices.length) throw new Error('请补全行动选项，选项标识不能重复。');
    if (completionType === 'keyword' && !keyword) throw new Error('关键词条件需要填写目标关键词。');
    if (completionType === 'choice' && !choices.length) throw new Error('选择条件需要至少一个行动选项。');
    return { ...chapter, scene: { opening: text(scene.opening, 5000, '公开开场') || '故事开始了。你来到当前场景，可以发言或采取行动。', objective: text(scene.objective, 500, '公开场景目标') || '探索当前场景，推动故事发展。', completionType, minTurns, keyword, choices: normalizedChoices } };
  });
  return { playerIdentities, chapters: result, ending: { title: text(value.endingTitle, 100, '结局标题') || '故事完结', text: text(value.endingText, 5000, '结局内容') || '你完成了这段故事。' } };
}

export function sceneDefinition(snapshot, index) {
  const chapter = snapshot.chapters[index];
  return chapter.scene ? chapter : { ...chapter, scene: { opening: '故事开始了。你来到当前场景，可以发言或采取行动。', objective: '探索当前场景，推动故事发展。', completionType: 'turns', minTurns: 2, keyword: '', choices: [] } };
}
