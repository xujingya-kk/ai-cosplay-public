# Role CoPlay Backend

独立的角色聊天 API 服务。

## 启动

1. 复制 .env.example 为 .env
2. 在 .env 中填入 DeepSeek 平台的 DEEPSEEK_API_KEY
3. 运行 npm run dev

默认监听 http://localhost:4000。

## AI 模型

聊天和角色资料生成均使用 DeepSeek 官方接口 `https://api.deepseek.com/chat/completions`。
默认模型为 `deepseek-flash`，官方当前将该名称映射到 DeepSeek-V4.1-Flash-1017。
可在 .env 中设置 `DEEPSEEK_MODEL=deepseek-flash`；修改配置后重启后端。
参考：https://api-docs.deepseek.com/quick_start/agent_integrations/

必须使用 DeepSeek 平台生成的 API Key；旧的 SILICONFLOW_API_KEY 不会用于 DeepSeek 请求。
密钥仅放在本地 backend/.env 中，不要提交到 Git 或填写在前端代码中。
两处调用使用非思考模式，分别保留聊天 1200、角色资料 1400 的输出 token 上限。

前端通过 NEXT_PUBLIC_API_BASE_URL 连接，例如：

NEXT_PUBLIC_API_BASE_URL=http://localhost:4000

# 故事发布

- `GET /api/stories`：登录后读取所有作者的已发布作品，按最近发布时间排序。
- `POST /api/stories`：登录后提交 `{ draftId, data }`；校验名称、正文和角色设定后，将独立快照保存至 `published_stories`。同一作者重复发布同一 `draftId` 会更新原作品，不创建重复卡片，也不能覆盖其他作者作品。
- 草稿仍保存在当前浏览器；自动保存不会更新公开快照，需要作者再次点击“发布作品”。
- `GET /api/stories/:id`：游戏页读取详情。后端按登录身份判断权限；仅作者和 `ADMIN_EMAILS` 配置的管理员收到角色身份介绍与海龟汤汤底，列表和发布响应始终不含这些私密字段，旧版已发布记录也适用。
- `data.gameType` 为 `roleplay`（剧情演绎，兼容旧记录默认值）或 `turtleSoup`（海龟汤）。海龟汤保存 `turtleSoup.surface/base/difficulty/hintLimit/hintsUsed/status`，已用次数不得大于上限；公开快照不包含未启用玩法的正文。
- `GET/POST /api/stories/:id/messages`：海龟汤聊天，记录按登录用户、作品及发布版本隔离。POST 提交 `{ content, requestId }`，重复请求不重复调用模型。经用户明确授权后，服务端将汤面、汤底和该玩家近期提问发送至已配置的 DeepSeek；模型只能返回固定判定，其他输出统一过滤为“无法回答”，不向前端返回汤底或角色身份提示。
- 主持人人设从已发布作品中读取：优先选择故事自创角色“汤汤”，其次已有角色“汤汤”，不存在时沿用首个已有角色/自创角色或通用主持人。前端 `hostName` 与服务端选角使用同一规则。选中的人设会用于 DeepSeek 主持人判断，但不能覆盖防泄底规则及固定回复范围，其他角色的人设不会混入主持人上下文。草稿修改人设后需要重新发布才会影响线上主持人。

## 互动剧情演绎

- 作者可设置 `playerIdentities`、每章 `scene`（短篇为 `shortScene`）及默认 `endingTitle/endingText`。`scene` 包含公开开场 `opening`、目标 `objective`、完成条件 `completionType`（`turns/keyword/choice`）、互动轮数 `minTurns`、后台关键词 `keyword` 和行动 `choices`。选项可配置公开结果、线索及分支结局；结局内容非空时，选择会结束本局。
- 普通玩家的故事列表与详情不返回章节剧本。`GET /api/stories/:id/roleplay` 提供玩家身份和该用户的进度；`POST` 支持 `start/restart/load/turn/choice/advance`，不能由客户端直接指定章节、条件结果或结局。
- 每局保存完整发布快照；重新发布不修改旧游戏。进度、对话、选择、线索及结局保存在 `roleplay_sessions`，历史记录按用户隔离；重开不删除旧局。互动请求携带 `sessionId/revision/requestId`，防止跨用户访问、旧窗口覆盖和重复请求。
- AI 适配器为 `roleplay-host.mjs`；经用户明确授权，服务器已挂接配置的 DeepSeek 模型。只发送当前场景的剧情依据、参演角色人设、玩家公开身份、已发现线索及近期对话，不发送未来章节、未选择的行动结果或未触发结局。服务端校验角色名称和回复格式，按作者条件独立推进；请求失败不改变进度。测试使用内存数据库与模拟模型，不发送真实资料。
