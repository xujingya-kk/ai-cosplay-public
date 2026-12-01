"use client";
import { SkinImage, useSiteSkin } from "./site-skin-provider";
import SiteSkinPicker from "./site-skin-picker";
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { getChatDateDividers } from "./chat-dates";
import { AuthGate } from "./auth";
import AdminOverviewCard from "./admin-overview-card";
import SettingsDetailPage from "./settings-detail-page";
import LikedPostsPage from "./liked-posts-page";
import AccountProfilePage from "./account-profile-page";
import StoryAuthorPage from "./story-author-page";
import { publishStory, type PublishedStory } from "./published-stories";
import StoryGamePage from "./story-game-page";
import { addStoryCharacterToChatLibrary } from "./story-character-library";
import StoryHallCanvas from "./story-hall-canvas";
import StoryHallCard from "./story-hall-card";
import { loadPublishedStories, rankStories, setStoryEngagement, type EngagementPatch } from './story-engagement';
import ForumPostDetail from "./forum-post-detail";
import DeleteFriendDialog from "./delete-friend-dialog";
import CharacterAvatarDialog from "./character-avatar-dialog";
import { useFriendPresence } from "./use-friend-presence";

type Mode = "original" | "existing";
type Character = { id: string; name: string; mode: Mode; source_category?: string; source: string; author?: string; verified_profile?: string; traits: string; adaptation_mode?: "official" | "fan"; fan_source?: string; fan_setting?: string; use_official_base?: number; avatar_data?: string; created_at?: string; last_chat_at?: string | null };
type Message = { id?: string; role: "user" | "assistant"; content: string; time: string; speaker_id?: string; speaker_name?: string; sender_id?: string; created_at?: string };
type GroupChat = { chat_key: string; member_ids: string[]; name?: string; created_at: string; updated_at: string };
type Friend = { id: string; email: string; display_name: string; avatar_data: string; remark_name?: string; added_at?: string; is_friend?: boolean; request_status?: string };
type FriendRequest = { id: string; status: string; created_at: string; user_id: string; email: string; display_name: string; avatar_data: string };
type CommunityItem = { id: string; user_id?: string; content: string; created_at: string; display_name: string; email: string; avatar_data: string; pinned?: boolean | number; title?: string; image_data?: string; like_count?: number; comment_count?: number; liked_by_me?: number | boolean };
type ForumComment = { id: string; parent_id?: string | null; content: string; created_at: string; user_id: string; display_name: string; email: string; avatar_data: string };
type UnreadSummary = { direct: Record<string, number>; chats: Record<string, number>; announcements: number; forum: number };
type SidebarSearchScope = "chat" | "contacts" | "announcements" | "forum";
type GameScript = { id: string; title: string; subtitle: string; setting: string; objective: string; roles: string[]; stages: Array<{ title: string; text: string; clue: string }> };
const initial: Message[] = [];
import { API_BASE_URL } from "./api-config";
const quickEmojis = ["😀", "😄", "😊", "🥰", "😂", "😭", "🤔", "😮", "😎", "👍", "👏", "🎉", "❤️", "✨", "🌙", "☕"];
const gameScripts: GameScript[] = [
  { id: "fog-harbor", title: "雾港来信", subtitle: "悬疑 · 信任", setting: "暴雨封港的夜晚，一封没有署名的信将所有人引向旧灯塔。失踪的守塔人留下了最后一句谜语。", objective: "找出信件真正的收件人，并决定是否公开真相。", roles: ["守密者", "调查者", "归来者"], stages: [{ title: "第一幕：潮声", text: "码头的钟声比平日早了一刻。灯塔下，一枚刻有陌生纹章的钥匙静静躺在雨水里。", clue: "钥匙齿痕与旧灯塔的地下室锁孔吻合。" }, { title: "第二幕：未寄出的信", text: "信封内只有半张航线图，背面用褪色墨水写着：‘别让他先到灯塔。’", clue: "航线图的终点不是港口，而是市政档案室。" }, { title: "终幕：灯塔选择", text: "潮水漫上台阶，真相近在眼前。你们必须决定：守住共同的秘密，或让所有人知道发生过什么。", clue: "守塔人仍然活着，他正在等待一个不会出卖同伴的人。" }] },
  { id: "rain-museum", title: "雨夜馆藏", subtitle: "推理 · 艺术", setting: "闭馆后的美术馆停电，一幅从未公开展出的画像消失了，留下的只有湿漉漉的脚印。", objective: "在天亮前找回画作，并判断谁在说谎。", roles: ["策展人", "修复师", "夜访客"], stages: [{ title: "第一幕：熄灯", text: "应急灯亮起时，展厅中央只剩空画框。玻璃柜上的水痕一路延伸至修复室。", clue: "水痕中混有松节油，偷画者熟悉修复流程。" }, { title: "第二幕：画框背面", text: "画框背面藏着一张被撕去署名的修复记录，日期恰好是三年前的今天。", clue: "记录提到过一幅被替换的赝品。" }, { title: "终幕：晨光", text: "第一束晨光照进穹顶，真画终于出现。但将它交出去，或许会毁掉一个人的一生。", clue: "画作背后的落款证明，真正的作者另有其人。" }] },
  { id: "lantern-city", title: "长安灯影", subtitle: "古风 · 阵营", setting: "上元灯会将至，宫门前的花灯却藏着一份足以改变朝局的名单。", objective: "在灯会结束前保护名单，并找出暗中传递消息的人。", roles: ["执灯人", "巡夜者", "书信官"], stages: [{ title: "第一幕：花灯谜", text: "最华丽的那盏宫灯上写着无人能解的灯谜，灯芯却被人换过。", clue: "灯谜的答案指向城南废弃的驿站。" }, { title: "第二幕：驿站残页", text: "残页记着三次见面时辰，其中一次正与在场某人的不在场证明冲突。", clue: "名单并非名单，而是一条秘密撤离路线。" }, { title: "终幕：万灯同明", text: "烟火升起的瞬间，所有选择都将被看见。你们要把路线交给谁？", clue: "传讯者的真正目的，是救出被困在城中的人。" }] }
];
function stripCharacterNamePrefix(content: string, characterName = "") {
  const name = characterName.trim();
  if (!name) return content.trim();
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return content.trim().replace(new RegExp("^(?:\\*\\*|__)?\\s*" + escapedName + "\\s*[：:]\\s*(?:\\*\\*|__)?\\s*"), "").trim();
}
function friendDisplayName(friend: Friend) { return friend.remark_name?.trim() || friend.display_name || friend.email.split("@")[0]; }

export default function Home() {
  const [friendToDelete, setFriendToDelete] = useState<Friend | null>(null);
  const [characterToDelete, setCharacterToDelete] = useState<Character | null>(null);
  const conversationRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const chatRequestRef = useRef<AbortController | null>(null);
  const chatRequestIdRef = useRef(0);
  const activeConversationRef = useRef("");
  const [characters, setCharacters] = useState<Character[]>([]);
  const [activeCharacterId, setActiveCharacterId] = useState("");
  const [mode, setMode] = useState<Mode>("original");
  const [name, setName] = useState("");
  const [source, setSource] = useState("");
  const [sourceCategory, setSourceCategory] = useState("");
  const [author, setAuthor] = useState("");
  const [traits, setTraits] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [adaptationMode, setAdaptationMode] = useState<"official" | "fan">("official");
  const [fanSource, setFanSource] = useState("");
  const [fanSetting, setFanSetting] = useState("");
  const [useOfficialBase, setUseOfficialBase] = useState(false);
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<Message[]>(initial);
  const messageDateDividers = useMemo(() => getChatDateDividers(messages), [messages]);
  const [loading, setLoading] = useState(false);
  const [panel, setPanel] = useState(false);
  const [groupPanel, setGroupPanel] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [groupSearch, setGroupSearch] = useState("");
  const [group, setGroup] = useState<Character[]>([]);
  const [savedGroups, setSavedGroups] = useState<GroupChat[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<FriendRequest[]>([]);
  const [activeFriendId, setActiveFriendId] = useState("");
  const [friendPanel, setFriendPanel] = useState(false);
  const [friendQuery, setFriendQuery] = useState("");
  const [friendResult, setFriendResult] = useState<Friend | null>(null);
  const [friendError, setFriendError] = useState("");
  const [friendSearching, setFriendSearching] = useState(false);
  const [editingGroupKey, setEditingGroupKey] = useState("");
  const [groupNameDraft, setGroupNameDraft] = useState("");
  const [searched, setSearched] = useState(false);
  const [researching, setResearching] = useState(false);
  const [researchProfile, setResearchProfile] = useState("");
  const [researchConfirmed, setResearchConfirmed] = useState(false);
  const [confirmedResearchProfile, setConfirmedResearchProfile] = useState("");
  const [confirmedResearchKey, setConfirmedResearchKey] = useState("");
  const [researchKey, setResearchKey] = useState("");
  const [researchGuidance, setResearchGuidance] = useState("");
  const [researchNeed, setResearchNeed] = useState("");
  const [referenceText, setReferenceText] = useState("");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [saved, setSaved] = useState(false);
  const [characterError, setCharacterError] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userId, setUserId] = useState("");
  const friendPresence = useFriendPresence(userId, API_BASE_URL);
  const [displayName, setDisplayName] = useState("");
  const [avatar, setAvatar] = useState("");
  const [profilePanel, setProfilePanel] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileAvatar, setProfileAvatar] = useState("");
  const [profileError, setProfileError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminAccounts, setAdminAccounts] = useState<Array<{ id: string; email: string; display_name: string; character_count: number; latest_character_at: string | null }>>([]);
  const [characterProfilePanel, setCharacterProfilePanel] = useState(false);
  const [friendProfilePanel, setFriendProfilePanel] = useState<Friend | null>(null);
  const [friendRemarkDraft, setFriendRemarkDraft] = useState("");
  const [friendRemarkError, setFriendRemarkError] = useState("");
  const [friendCopyNotice, setFriendCopyNotice] = useState({ friendId: "", message: "" });
  const [characterAvatarError, setCharacterAvatarError] = useState("");
  const [avatarEditingCharacter, setAvatarEditingCharacter] = useState<Character | null>(null);
  const [workspaceView, setWorkspaceView] = useState<"chat" | "contacts" | "announcements" | "forum" | "game">("chat");
  const [selectedGameId, setSelectedGameId] = useState(gameScripts[0].id);
  const [gameCastIds, setGameCastIds] = useState<string[]>([]);
  const [gameStarted, setGameStarted] = useState(false);
  const [gameStageIndex, setGameStageIndex] = useState(0);
  const [gameClues, setGameClues] = useState<string[]>([]);
  const [gameLog, setGameLog] = useState<string[]>([]);
  const [gameInviteStep, setGameInviteStep] = useState<"envelope" | "letter" | "lobby">("envelope");
  const [gameStoryQuery, setGameStoryQuery] = useState("");
  const [gameCreationOpen, setGameCreationOpen] = useState(false);
  const [publishedStories, setPublishedStories] = useState<PublishedStory[]>([]);
  const [engagementBusy, setEngagementBusy] = useState<Record<string, boolean>>({});
  const engagementRequests = useRef(new Map<string, AbortController>());
  const engagementOwner = useRef('');
  const engagementRevision = useRef(0);
  useEffect(() => {
    engagementOwner.current = userId; setEngagementBusy({});
    return () => { engagementOwner.current = ''; for (const controller of engagementRequests.current.values()) controller.abort(); engagementRequests.current.clear(); };
  }, [userId]);
  const [publicationError, setPublicationError] = useState("");
  const [readingStory, setReadingStory] = useState<PublishedStory | null>(null);
  useEffect(() => { setReadingStory(null); setPublishedStories([]); }, [userId]);
  useEffect(() => {
    if (!userId) { setPublishedStories([]); return; }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let active = true;
    const revision = engagementRevision.current;
    setPublicationError("");
    void loadPublishedStories(API_BASE_URL, localStorage.getItem('role_coplay_token') || '', userId, controller.signal)
      .then(stories => { if (active && revision === engagementRevision.current) setPublishedStories(stories); })
      .catch(() => { if (active) setPublicationError("已发布作品加载失败，请重新进入故事厅重试。"); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [userId, workspaceView, gameCreationOpen]);
  const [sidebarQueries, setSidebarQueries] = useState<Record<SidebarSearchScope, string>>({ chat: "", contacts: "", announcements: "", forum: "" });
  const [settingsMenu, setSettingsMenu] = useState(false);
  const [settingsDetail, setSettingsDetail] = useState<"favorites" | "likes" | "admin" | "interface" | null>(null);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoritesError, setFavoritesError] = useState("");
  const { activateAccount: activateSkinAccount } = useSiteSkin();
  const [messageReminder, setMessageReminder] = useState(true);
  const [passwordPanel, setPasswordPanel] = useState(false);
  const [passwordMethod, setPasswordMethod] = useState<"current" | "email">("current");
  const [currentPasswordDraft, setCurrentPasswordDraft] = useState("");
  const [passwordCodeDraft, setPasswordCodeDraft] = useState("");
  const [newPasswordDraft, setNewPasswordDraft] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [sendingPasswordCode, setSendingPasswordCode] = useState(false);
  const messageReminderRef = useRef(true);
  const unreadTotalRef = useRef(0);
  const [contactsMenu, setContactsMenu] = useState(false);
  const [contactsMenuPosition, setContactsMenuPosition] = useState({ left: 0, top: 0 });
  const [friendsExpanded, setFriendsExpanded] = useState(true);
  const [contactsExpanded, setContactsExpanded] = useState(true);
  const [groupsExpanded, setGroupsExpanded] = useState(true);
  const [avatarContextMenu, setAvatarContextMenu] = useState<{ character: Character; left: number; top: number } | null>(null);
  const [pendingCharacterId, setPendingCharacterId] = useState("");
  const [mentionMenuOpen, setMentionMenuOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [chatMenu, setChatMenu] = useState(false);
  const [historyPanel, setHistoryPanel] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [chatBackground, setChatBackground] = useState("");
  const [backgroundEditorOpen, setBackgroundEditorOpen] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState("");
  const [announcements, setAnnouncements] = useState<CommunityItem[]>([]);
  const [announcementFavorites, setAnnouncementFavorites] = useState<string[]>([]);
  const storyFavorites = publishedStories.filter(story => story.favorited).map(story => story.id);
  const [favoritesOwner, setFavoritesOwner] = useState("");
  const [favoriteNotice, setFavoriteNoticeValue] = useState("");
  const favoriteNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function setFavoriteNotice(message: string) {
    if (favoriteNoticeTimer.current !== null) clearTimeout(favoriteNoticeTimer.current);
    favoriteNoticeTimer.current = null;
    setFavoriteNoticeValue(message);
    if (message) favoriteNoticeTimer.current = setTimeout(() => {
      setFavoriteNoticeValue("");
      favoriteNoticeTimer.current = null;
    }, 2000);
  }
  useEffect(() => () => {
    if (favoriteNoticeTimer.current !== null) clearTimeout(favoriteNoticeTimer.current);
  }, []);
  useEffect(() => {
    setFavoriteNotice("");
    try {
      const stored: unknown = userId ? JSON.parse(localStorage.getItem("role_coplay_announcement_favorites_" + userId) || "[]") : [];
      setAnnouncementFavorites(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
    } catch { setAnnouncementFavorites([]); }
    setFavoritesOwner(userId);
  }, [userId]);

  async function toggleStoryFavorite(id: string) {
    try {
      await updateStoryEngagement(id, { favorite: !storyFavorites.includes(id) });
    } catch { setFavoriteNotice("收藏保存失败，请稍后重试。"); }
  }

  async function updateStoryEngagement(id: string, patch: EngagementPatch) {
    if (!userId || engagementOwner.current !== userId) throw new Error('请先登录。');
    if (engagementRequests.current.has(id)) throw new Error('正在保存，请稍候。');
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
    engagementRequests.current.set(id, controller); engagementRevision.current++;
    setEngagementBusy(old => ({ ...old, [id]: true }));
    try {
      const stats = await setStoryEngagement(API_BASE_URL, localStorage.getItem('role_coplay_token') || '', id, patch, controller.signal);
      if (!controller.signal.aborted && engagementOwner.current === userId) setPublishedStories(old => old.map(story => story.id === id ? { ...story, ...stats } : story));
    } finally {
      clearTimeout(timer);
      if (engagementRequests.current.get(id) === controller) {
        engagementRequests.current.delete(id);
        if (engagementOwner.current === userId) setEngagementBusy(old => ({ ...old, [id]: false }));
      }
    }
  }

  function toggleAnnouncementFavorite(id: string) {
    if (!userId || favoritesOwner !== userId) return;
    const saved = announcementFavorites.includes(id);
    const next = saved ? announcementFavorites.filter((item) => item !== id) : [...announcementFavorites, id];
    try {
      localStorage.setItem("role_coplay_announcement_favorites_" + userId, JSON.stringify(next));
      setAnnouncementFavorites(next);
      setFavoriteNotice(saved ? "已取消收藏" : "已收藏（保存在当前浏览器）");
    } catch { setFavoriteNotice("收藏保存失败，请检查浏览器存储权限后重试。"); }
  }
  const [selectedAnnouncementId, setSelectedAnnouncementId] = useState("");
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementContent, setAnnouncementContent] = useState("");
  const [announcementError, setAnnouncementError] = useState("");
  const [forumPosts, setForumPosts] = useState<CommunityItem[]>([]);
  const [selectedForumPostId, setSelectedForumPostId] = useState("");
  const [forumContent, setForumContent] = useState("");
  const [forumImage, setForumImage] = useState("");
  const [forumError, setForumError] = useState("");
  const [openCommentsPostId, setOpenCommentsPostId] = useState("");
  const [commentsByPost, setCommentsByPost] = useState<Record<string, ForumComment[]>>({});
  const [commentsLoadingPostId, setCommentsLoadingPostId] = useState("");
  const [commentsErrorByPost, setCommentsErrorByPost] = useState<Record<string, string>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [shareNoticePostId, setShareNoticePostId] = useState("");
  const [unread, setUnread] = useState<UnreadSummary>({ direct: {}, chats: {}, announcements: 0, forum: 0 });
  const draftName = useMemo(() => name.trim() || "未命名角色", [name]);
  const activeCharacter = characters.find((item) => item.id === activeCharacterId) || characters[0];
  const activeFriend = friends.find((item) => item.id === activeFriendId);
  const selectedFriendContact = selectedContactId.startsWith("friend:") ? friends.find((item) => item.id === selectedContactId.slice(7)) : undefined;
  const selectedContact: Character | Friend | undefined = selectedFriendContact || (selectedContactId.startsWith("character:") ? characters.find((item) => item.id === selectedContactId.slice(10)) : undefined);
  const currentChatKey = group.length ? "group:" + group.map((item) => item.id).sort().join(",") : (activeFriend ? "friend:" + activeFriend.id : (activeCharacter ? "character:" + activeCharacter.id : ""));
  const currentUserName = displayName || userEmail.split("@")[0] || "我";
  const selectedGame = gameScripts.find((item) => item.id === selectedGameId) || gameScripts[0];
  const hallStories = publishedStories.map(story => ({ ...story, subtitle: story.genre + " · " + story.authorName, setting: story.summary || story.chapters.find(ch => ch.content)?.content.slice(0, 150) || "" }));
  const visibleGameStories = hallStories.filter((item) => item.title.toLocaleLowerCase("zh-CN").includes(gameStoryQuery.trim().toLocaleLowerCase("zh-CN")));
  const rankedStories = rankStories(publishedStories).slice(0, 3);
  const gameCast = characters.filter((item) => gameCastIds.includes(item.id));
  const currentGameStage = selectedGame.stages[Math.min(gameStageIndex, selectedGame.stages.length - 1)];
  const currentGroupChat = savedGroups.find((item) => item.chat_key === currentChatKey);
  const defaultGroupTitle = group.map(function (item) { return item.name; }).concat(currentUserName).join("、") + "（" + (group.length + 1) + "）";
  const chatTitle = group.length ? (currentGroupChat?.name || defaultGroupTitle) : (activeFriend ? friendDisplayName(activeFriend) : (activeCharacter?.name || draftName));
  const replyingCharacter = group.length ? group[messages.filter((item) => item.role === "assistant" && item.speaker_id).length % group.length] : activeCharacter;
  const mentionCandidates = group.filter((item) => !mentionQuery || item.name.toLowerCase().includes(mentionQuery.toLowerCase()));
  const filteredHistory = historyQuery.trim() ? messages.filter((message) => message.content.toLowerCase().includes(historyQuery.trim().toLowerCase())) : messages;
  const sidebarSearchScope: SidebarSearchScope = workspaceView === "contacts" ? "contacts" : workspaceView === "announcements" ? "announcements" : workspaceView === "forum" ? "forum" : "chat";
  const sidebarQuery = sidebarQueries[sidebarSearchScope];
  const normalizedSidebarQuery = sidebarQuery.trim().toLocaleLowerCase("zh-CN");
  const sidebarNameMatches = (value: string) => !normalizedSidebarQuery || value.toLocaleLowerCase("zh-CN").includes(normalizedSidebarQuery);
  const visibleChatFriends = friends.filter((friend) => sidebarNameMatches(friendDisplayName(friend)));
  const visibleChatCharacters = characters.filter((character) => sidebarNameMatches(character.name));
  const visibleChatGroups = savedGroups.filter((groupChat) => {
    const members = groupChat.member_ids.map((id) => characters.find((item) => item.id === id)).filter(Boolean) as Character[];
    const title = groupChat.name || members.map((item) => item.name).concat(currentUserName).join("、");
    return members.length >= 2 && sidebarNameMatches(title);
  });
  const visibleAnnouncements = sortAnnouncements(announcements).filter((announcement) => sidebarNameMatches(announcement.title || ""));
  const visibleForumPosts = forumPosts.filter((post) => sidebarNameMatches(post.display_name || post.email.split("@")[0]));
  const detailedForumPost = forumPosts.find((post) => post.id === openCommentsPostId);
  function characterInitial(characterName: string) {
    const first = characterName.trim().charAt(0);
    if (/^[A-Za-z]$/.test(first)) return first.toUpperCase();
    const boundaries = [["A","阿"],["B","芭"],["C","擦"],["D","搭"],["E","蛾"],["F","发"],["G","噶"],["H","哈"],["J","击"],["K","喀"],["L","垃"],["M","妈"],["N","拿"],["O","噢"],["P","啪"],["Q","期"],["R","然"],["S","撒"],["T","塌"],["W","挖"],["X","昔"],["Y","压"],["Z","匝"]];
    let result = "#";
    for (const [letter, boundary] of boundaries) if (first.localeCompare(boundary, "zh-CN-u-co-pinyin") >= 0) result = letter;
    return result;
  }
  const sortedContacts = [
    ...characters.map((item) => ({ kind: "character" as const, id: item.id, name: item.name, avatar_data: item.avatar_data })),
    ...friends.map((item) => ({ kind: "friend" as const, id: item.id, name: friendDisplayName(item), avatar_data: item.avatar_data }))
  ].sort((a, b) => {
    const initialCompare = characterInitial(a.name).localeCompare(characterInitial(b.name));
    return initialCompare || a.name.localeCompare(b.name, "zh-CN-u-co-pinyin");
  });
  const sortedFriends = sortedContacts.filter((item) => item.kind === "friend" && sidebarNameMatches(item.name));
  const sortedCharacters = sortedContacts.filter((item) => item.kind === "character" && sidebarNameMatches(item.name));
  const directoryGroups = savedGroups.map((groupChat) => ({ groupChat, members: groupChat.member_ids.map((id) => characters.find((item) => item.id === id)).filter(Boolean) as Character[] })).filter(({ groupChat, members }) => members.length >= 2 && sidebarNameMatches(groupChat.name || members.map((item) => item.name).concat(currentUserName).join("、")));
  const firstDirectoryContactId = sortedFriends[0] ? sortedFriends[0].kind + ":" + sortedFriends[0].id : (sortedCharacters[0] ? sortedCharacters[0].kind + ":" + sortedCharacters[0].id : "");
  const totalChatUnread = Object.values(unread.direct).reduce((sum, count) => sum + count, 0) + Object.values(unread.chats).reduce((sum, count) => sum + count, 0);

  // Every friend in the directory uses the same decorative profile shell, while
  // this draft is refreshed from the friend that is currently selected.
  useEffect(() => {
    if (!selectedFriendContact) return;
    setFriendRemarkDraft(selectedFriendContact.remark_name || "");
    setFriendRemarkError("");
  }, [selectedFriendContact?.id, selectedFriendContact?.remark_name]);

  useEffect(() => {
    if (!researchGuidance && researchNeed) setResearchNeed("");
    if (!researchGuidance && researchProfile) {
      if (researchConfirmed) { setConfirmedResearchProfile(researchProfile); setConfirmedResearchKey(researchKey); }
      setResearchProfile("");
      setResearchKey("");
    }
  }, [researchGuidance, researchNeed, researchProfile, researchConfirmed, researchKey]);

  useEffect(() => {
    if (workspaceView === "game") setGameInviteStep("envelope");
  }, [workspaceView]);

  function toggleGameCast(characterId: string) {
    if (gameStarted) return;
    setGameCastIds((ids) => ids.includes(characterId) ? ids.filter((id) => id !== characterId) : ids.concat(characterId));
  }
  function startGame() {
    if (gameCast.length < 2) return;
    setGameStarted(true);
    setGameStageIndex(0);
    setGameClues([]);
    setGameLog(["剧本开始：" + selectedGame.title, "本局由 " + gameCast.map((item) => item.name).join("、") + " 参与演绎。"]) 
  }
  function collectGameClue() {
    if (!currentGameStage || gameClues.includes(currentGameStage.clue)) return;
    setGameClues((clues) => clues.concat(currentGameStage.clue));
    setGameLog((log) => log.concat("发现线索：" + currentGameStage.clue));
  }
  function advanceGameStage() {
    if (gameStageIndex >= selectedGame.stages.length - 1) {
      setGameLog((log) => log.concat("推理阶段已开启：请与同伴讨论你们的结论。"));
      return;
    }
    const nextStage = selectedGame.stages[gameStageIndex + 1];
    setGameStageIndex((index) => index + 1);
    setGameLog((log) => log.concat("进入" + nextStage.title + "。"));
  }
  function leaveGame() {
    setGameStarted(false);
    setGameStageIndex(0);
    setGameClues([]);
    setGameLog([]);
  }

  useEffect(() => {
    async function syncAccount() {
      setUserEmail(localStorage.getItem("role_coplay_user_email") || "");
      setUserId(localStorage.getItem("role_coplay_user_id") || "");
      setDisplayName(localStorage.getItem("role_coplay_display_name") || "");
      setAvatar(localStorage.getItem("role_coplay_avatar") || "");
      setIsAdmin(localStorage.getItem("role_coplay_is_admin") === "true");
      const token = localStorage.getItem("role_coplay_token");
      if (token) {
        try {
          const response = await fetch(API_BASE_URL + "/api/characters", { headers: { Authorization: "Bearer " + token } });
          if (response.ok) {
            const loadedCharacters = (await response.json()).characters as Character[];
            setCharacters(loadedCharacters);
            const groupsResponse = await fetch(API_BASE_URL + "/api/groups", { headers: { Authorization: "Bearer " + token } });
            if (groupsResponse.ok) setSavedGroups((await groupsResponse.json()).groups || []);
            const friendsResponse = await fetch(API_BASE_URL + "/api/friends", { headers: { Authorization: "Bearer " + token } });
            if (friendsResponse.ok) setFriends((await friendsResponse.json()).friends || []);
            const requestsResponse = await fetch(API_BASE_URL + "/api/friend-requests", { headers: { Authorization: "Bearer " + token } });
            if (requestsResponse.ok) setIncomingFriendRequests((await requestsResponse.json()).requests || []);
            if (loadedCharacters.length) openCharacter(loadedCharacters[0]);
          }
        } catch {}
      }
    }
    syncAccount();
    window.addEventListener("role-auth-changed", syncAccount);
    return () => window.removeEventListener("role-auth-changed", syncAccount);
  }, []);
  useEffect(() => {
    setBackgroundEditorOpen(false);
    if (!currentChatKey || !userId) { setChatBackground(""); return; }
    setChatBackground(localStorage.getItem("role_coplay_chat_background_" + userId + "_" + currentChatKey) || "");
  }, [currentChatKey, userId]);
  useEffect(() => {
    if (!userId) return;
    setMessageReminder(localStorage.getItem("role_coplay_message_reminder_" + userId) !== "no");
  }, [userId]);
  useEffect(() => {
    activateSkinAccount(userId);
  }, [activateSkinAccount, userId]);
  useEffect(() => {
    messageReminderRef.current = messageReminder;
    if (userId) localStorage.setItem("role_coplay_message_reminder_" + userId, messageReminder ? "yes" : "no");
  }, [messageReminder, userId]);
  useEffect(() => {
    if (!settingsMenu || !isAdmin) return;
    const token = localStorage.getItem("role_coplay_token");
    fetch(API_BASE_URL + "/api/admin/character-overview", { headers: { Authorization: "Bearer " + token } }).then((response) => response.ok ? response.json() : null).then((data) => { if (data) setAdminAccounts(data.accounts || []); }).catch(() => {});
  }, [settingsMenu, isAdmin]);
  useEffect(() => {
    if (settingsDetail !== "favorites" || !userId) return;
    const token = localStorage.getItem("role_coplay_token");
    let cancelled = false;
    setFavoritesLoading(true);
    setFavoritesError("");
    fetch(API_BASE_URL + "/api/announcements", { headers: { Authorization: "Bearer " + token } })
      .then((response) => { if (!response.ok) throw new Error("加载失败"); return response.json(); })
      .then((data) => { if (!cancelled) setAnnouncements(data.announcements || []); })
      .catch(() => { if (!cancelled) setFavoritesError("收藏内容加载失败，请稍后重试。"); })
      .finally(() => { if (!cancelled) setFavoritesLoading(false); });
    return () => { cancelled = true; };
  }, [settingsDetail, userId]);
  useEffect(() => { setGroupNameDraft(currentGroupChat?.name || ""); }, [currentChatKey, currentGroupChat?.name]);
  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation) conversation.scrollTop = conversation.scrollHeight;
  }, [messages, loading, currentChatKey]);
  useEffect(() => {
    if (!activeFriendId) return;
    loadFriendMessages(activeFriendId);
    const timer = window.setInterval(() => loadFriendMessages(activeFriendId, true), 2000);
    return () => window.clearInterval(timer);
  }, [activeFriendId]);
  useEffect(() => {
    const timer = window.setInterval(() => { refreshFriendRequests(); refreshFriends(); }, 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (activeFriendId && !friends.some((friend) => friend.id === activeFriendId)) { setActiveFriendId(""); setMessages([]); }
  }, [friends, activeFriendId]);
  useEffect(() => {
    refreshUnread();
    const timer = window.setInterval(refreshUnread, 3000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (workspaceView !== "announcements" && workspaceView !== "forum") return;
    const token = localStorage.getItem("role_coplay_token");
    const endpointPath = workspaceView === "announcements" ? "/api/announcements" : "/api/forum/posts";
    fetch(API_BASE_URL + endpointPath, { headers: { Authorization: "Bearer " + token } }).then((response) => response.json()).then((data) => {
      if (workspaceView === "announcements") setAnnouncements(data.announcements || []);
      else setForumPosts(data.posts || []);
      refreshUnread();
    }).catch(() => {});
  }, [workspaceView]);
  useEffect(() => {
    if (window.location.hash.startsWith("#forum-post-")) setWorkspaceView("forum");
  }, []);
  useEffect(() => {
    if (workspaceView !== "forum" || !forumPosts.length || !window.location.hash.startsWith("#forum-post-")) return;
    window.setTimeout(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }, [workspaceView, forumPosts]);
  async function logoutAccount() {
    const token = localStorage.getItem("role_coplay_token");
    if (token) { try { await fetch(API_BASE_URL + "/api/auth/logout", { method: "POST", headers: { Authorization: "Bearer " + token } }); } catch {} }
    localStorage.removeItem("role_coplay_token");
    localStorage.removeItem("role_coplay_user_email");
    localStorage.removeItem("role_coplay_user_id");
    localStorage.removeItem("role_coplay_display_name");
    localStorage.removeItem("role_coplay_avatar");
    localStorage.removeItem("role_coplay_is_admin");
    window.location.reload();
  }
  async function openProfile() {
    setProfileName(displayName || userEmail.split("@")[0] || "用户");
    setProfileAvatar(avatar);
    setProfileError("");
    setProfilePanel(true);
    if (isAdmin) {
      const token = localStorage.getItem("role_coplay_token");
      try {
        const response = await fetch(API_BASE_URL + "/api/admin/character-overview", { headers: { Authorization: "Bearer " + token } });
        if (response.ok) setAdminAccounts((await response.json()).accounts);
      } catch {}
    }
  }
  async function sendPasswordChangeCode() {
    setPasswordError(""); setPasswordNotice(""); setSendingPasswordCode(true);
    try {
      const response = await fetch(API_BASE_URL + "/api/auth/send-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: userEmail, purpose: "password-reset" }) });
      const data = await response.json();
      if (!response.ok) setPasswordError(data.error || "验证码发送失败。");
      else setPasswordNotice(data.devCode ? "开发模式验证码：" + data.devCode : "验证码已发送至注册邮箱。");
    } catch { setPasswordError("无法连接账户服务。"); }
    finally { setSendingPasswordCode(false); }
  }
  async function submitPasswordChange() {
    setPasswordError(""); setPasswordNotice("");
    try {
      const response = await fetch(API_BASE_URL + "/api/auth/password", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("role_coplay_token") }, body: JSON.stringify({ currentPassword: passwordMethod === "current" ? currentPasswordDraft : "", code: passwordMethod === "email" ? passwordCodeDraft : "", newPassword: newPasswordDraft }) });
      const data = await response.json();
      if (!response.ok) setPasswordError(data.error || "密码修改失败。");
      else { setPasswordNotice("密码已修改，请使用新密码登录。"); setCurrentPasswordDraft(""); setPasswordCodeDraft(""); setNewPasswordDraft(""); }
    } catch { setPasswordError("无法连接账户服务。"); }
  }
  function chooseAvatar(file?: File) {
    if (!file) return;
    if (file.size > 1000000) { setProfileError("头像不能超过 1MB。"); return; }
    const reader = new FileReader();
    reader.onload = () => { setProfileAvatar(String(reader.result || "")); setProfileError(""); };
    reader.readAsDataURL(file);
  }
  async function saveProfile() {
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ displayName: profileName, avatar: profileAvatar }) });
      const data = await response.json();
      if (!response.ok) { setProfileError(data.error || "资料保存失败。"); return; }
      setDisplayName(data.user.displayName); setAvatar(data.user.avatar);
      localStorage.setItem("role_coplay_display_name", data.user.displayName || "");
      localStorage.setItem("role_coplay_avatar", data.user.avatar || "");
      window.dispatchEvent(new Event("role-auth-changed"));
      setProfilePanel(false);
    } catch { setProfileError("无法连接账户服务。"); }
  }
  async function persistChatMessage(chatKey: string, message: Message) {
    const token = localStorage.getItem("role_coplay_token");
    try { await fetch(API_BASE_URL + "/api/chats/" + encodeURIComponent(chatKey) + "/messages", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(message) }); } catch {}
  }
  async function refreshUnread() {
    const token = localStorage.getItem("role_coplay_token");
    if (!token) return;
    try { const response = await fetch(API_BASE_URL + "/api/unread", { headers: { Authorization: "Bearer " + token } }); if (response.ok) { const nextUnread = await response.json() as UnreadSummary; const total = Object.values(nextUnread.direct).reduce((sum, count) => sum + count, 0) + Object.values(nextUnread.chats).reduce((sum, count) => sum + count, 0) + nextUnread.announcements + nextUnread.forum; if (messageReminderRef.current && unreadTotalRef.current > 0 && total > unreadTotalRef.current && "Notification" in window && Notification.permission === "granted") new Notification("角色共演", { body: "你有新的未读消息" }); unreadTotalRef.current = total; setUnread(nextUnread); } } catch {}
  }
  async function markChatRead(chatKey: string) {
    const token = localStorage.getItem("role_coplay_token");
    if (!token || !chatKey) return;
    try { await fetch(API_BASE_URL + "/api/read", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ channelKey: chatKey }) }); await refreshUnread(); } catch {}
  }
  function moveCharacterToTop(characterId: string) {
    setCharacters(function (old) {
      const character = old.find((item) => item.id === characterId);
      return character ? [character, ...old.filter((item) => item.id !== characterId)] : old;
    });
  }
  async function loadOrCreateChat(chatKey: string, rolePayload: Character | { groupRoles: Character[] }) {
    const token = localStorage.getItem("role_coplay_token");
    activeConversationRef.current = chatKey;
    setMessages([]);
    setLoading(true);
    try {
      const historyResponse = await fetch(API_BASE_URL + "/api/chats/" + encodeURIComponent(chatKey) + "/messages", { headers: { Authorization: "Bearer " + token } });
      if (activeConversationRef.current !== chatKey) return;
      if (historyResponse.status === 401) { logoutAccount(); return; }
      if (historyResponse.ok) {
        const history = (await historyResponse.json()).messages as Message[];
        if (activeConversationRef.current !== chatKey) return;
        await refreshUnread();
        if (activeConversationRef.current !== chatKey) return;
        if (history.length) { setMessages(history); return; }
      }
      const greetingCharacter = "groupRoles" in rolePayload ? rolePayload.groupRoles[0] : rolePayload;
      const response = await fetch(API_BASE_URL + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ messages: [{ role: "user", content: "请完全按照你的角色设定，以角色本人身份自然地向我打招呼并主动开启一段对话。不要解释设定，也不要说自己是AI。" }], role: greetingCharacter }) });
      if (activeConversationRef.current !== chatKey) return;
      const data = await response.json();
      const greeting: Message = { role: "assistant", content: data.content || "……", time: "刚刚", created_at: new Date().toISOString(), speaker_id: greetingCharacter.id, speaker_name: greetingCharacter.name };
      setMessages([greeting]);
      if (response.ok) { await persistChatMessage(chatKey, greeting); await markChatRead(chatKey); }
    } catch { if (activeConversationRef.current === chatKey) setMessages([{ role: "assistant", content: "暂时无法载入聊天记录，请稍后重试。", time: "刚刚", created_at: new Date().toISOString() }]); }
    finally { if (activeConversationRef.current === chatKey) setLoading(false); }
  }
  async function openCharacter(character: Character) {
    cancelPendingReply();
    setActiveCharacterId(character.id);
    setActiveFriendId("");
    setGroup([]);
    setChatMenu(false);
    await loadOrCreateChat("character:" + character.id, character);
  }
  async function openGroupChat(groupChat: GroupChat) {
    cancelPendingReply();
    const members = groupChat.member_ids.map((id) => characters.find((item) => item.id === id)).filter(Boolean) as Character[];
    if (members.length < 2) return;
    setGroup(members); setActiveCharacterId(members[0].id); setActiveFriendId(""); setChatMenu(false);
    await loadOrCreateChat(groupChat.chat_key, { groupRoles: members });
  }
  async function loadFriendMessages(friendId: string, silent = false) {
    const token = localStorage.getItem("role_coplay_token");
    const conversationKey = "friend:" + friendId;
    if (!silent) setLoading(true);
    try { const response = await fetch(API_BASE_URL + "/api/direct-chats/" + encodeURIComponent(friendId) + "/messages", { headers: { Authorization: "Bearer " + token } }); if (response.ok) { const friendMessages = (await response.json()).messages || []; if (activeConversationRef.current !== conversationKey) return; setMessages(friendMessages); await refreshUnread(); } } catch {}
    finally { if (!silent && activeConversationRef.current === conversationKey) setLoading(false); }
  }
  async function openFriendChat(friend: Friend) {
    cancelPendingReply();
    activeConversationRef.current = "friend:" + friend.id;
    setActiveFriendId(friend.id); setActiveCharacterId(""); setGroup([]); setChatMenu(false); setMessages([]);
    await loadFriendMessages(friend.id);
  }
  function openFriendProfile(friend: Friend) {
    setFriendProfilePanel(friend); setFriendRemarkDraft(friend.remark_name || ""); setFriendRemarkError("");
  }
  function cancelPendingReply() {
    chatRequestIdRef.current += 1;
    chatRequestRef.current?.abort();
    chatRequestRef.current = null;
    setLoading(false);
    setPendingCharacterId("");
  }
  async function saveFriendRemark(friend: Friend) {
    const token = localStorage.getItem("role_coplay_token");
    setFriendRemarkError("");
    try {
      const response = await fetch(API_BASE_URL + "/api/friends/" + encodeURIComponent(friend.id), { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ remarkName: friendRemarkDraft }) });
      const data = await response.json();
      if (!response.ok) { setFriendRemarkError(data.error || "昵称修改失败。"); return; }
      setFriends((old) => old.map((item) => item.id === friend.id ? data.friend : item));
      // Refresh an already-open profile without opening one from the directory.
      setFriendProfilePanel((current) => current?.id === friend.id ? data.friend : current);
    } catch { setFriendRemarkError("无法连接后端服务。"); }
  }
  async function refreshFriendRequests() {
    const token = localStorage.getItem("role_coplay_token");
    if (!token) return;
    try { const response = await fetch(API_BASE_URL + "/api/friend-requests", { headers: { Authorization: "Bearer " + token } }); if (response.ok) setIncomingFriendRequests((await response.json()).requests || []); } catch {}
  }
  async function refreshFriends() {
    const token = localStorage.getItem("role_coplay_token");
    if (!token) return;
    try { const response = await fetch(API_BASE_URL + "/api/friends", { headers: { Authorization: "Bearer " + token } }); if (response.ok) setFriends((await response.json()).friends || []); } catch {}
  }
  function deleteFriendAccount(friend: Friend) { setFriendToDelete(friend); }
  async function performDeleteFriendAccount(friend: Friend) {
    const token = localStorage.getItem("role_coplay_token");
    if (!token) throw new Error("登录已失效，请重新登录后再试。");
    try {
      const response = await fetch(API_BASE_URL + "/api/friends/" + encodeURIComponent(friend.id), { method: "DELETE", headers: { Authorization: "Bearer " + token } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "删除朋友失败。");
      const remainingFriends = friends.filter((item) => item.id !== friend.id);
      setFriends(remainingFriends);
      setFriendProfilePanel(null);
      if (activeFriendId === friend.id) { setActiveFriendId(""); setMessages([]); }
      setSelectedContactId(characters[0] ? "character:" + characters[0].id : (remainingFriends[0] ? "friend:" + remainingFriends[0].id : ""));
      if (userId) localStorage.removeItem("role_coplay_chat_background_" + userId + "_friend:" + friend.id);
    } catch (reason) { throw new Error(reason instanceof Error ? reason.message : "无法连接后端服务。"); }
  }
  function openFriendPanel() { setFriendQuery(""); setFriendResult(null); setFriendError(""); setFriendPanel(true); setContactsMenu(false); setSettingsMenu(false); refreshFriendRequests(); }
  async function searchFriendAccount() {
    if (!friendQuery.trim()) return;
    setFriendSearching(true); setFriendError(""); setFriendResult(null);
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/friends/search", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ query: friendQuery }) });
      const data = await response.json();
      if (!response.ok) { setFriendError(data.error || "没有找到该用户。"); return; }
      setFriendResult(data.user);
    } catch { setFriendError("无法连接账户服务。"); }
    finally { setFriendSearching(false); }
  }
  async function addFriendAccount() {
    if (!friendResult || friendResult.is_friend || friendResult.request_status === "pending") return;
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/friends", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ friendId: friendResult.id }) });
      const data = await response.json();
      if (!response.ok) { setFriendError(data.error || "添加朋友失败。"); return; }
      setFriendResult({ ...friendResult, request_status: data.status || "pending" });
    } catch { setFriendError("无法连接账户服务。"); }
  }
  async function respondFriendRequest(request: FriendRequest, action: "accept" | "reject") {
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/friend-requests/" + encodeURIComponent(request.id), { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ action }) });
      const data = await response.json();
      if (!response.ok) return;
      setIncomingFriendRequests((old) => old.filter((item) => item.id !== request.id));
      if (action === "accept") setFriends(data.friends || []);
    } catch {}
  }
  function openGroupMembersPanel() {
    setSelectedIds(group.map((item) => item.id)); setEditingGroupKey(currentChatKey); setGroupPanel(true); setChatMenu(false);
  }
  async function saveGroupName() {
    if (!group.length || !currentChatKey) return;
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/groups", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ memberIds: group.map((item) => item.id), name: groupNameDraft }) });
      if (!response.ok) return;
      const saved = (await response.json()).group as GroupChat;
      setSavedGroups((old) => old.map((item) => item.chat_key === saved.chat_key ? { ...item, name: saved.name, updated_at: saved.updated_at } : item));
    } catch {}
  }
  async function dissolveGroup() {
    if (!group.length || !currentChatKey) return;
    if (!window.confirm("确定要解散这个群聊吗？群聊和聊天记录将被永久删除。")) return;
    const chatKey = currentChatKey;
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/groups/" + encodeURIComponent(chatKey), { method: "DELETE", headers: { Authorization: "Bearer " + token } });
      const data = await response.json();
      if (!response.ok) { window.alert(data.error || "解散群聊失败。"); return; }
      setSavedGroups((old) => old.filter((item) => item.chat_key !== chatKey));
      setChatMenu(false); setGroup([]); setMessages([]); setText(""); setEditingGroupKey("");
      const fallback = characters[0];
      if (fallback) { setActiveCharacterId(fallback.id); await loadOrCreateChat("character:" + fallback.id, fallback); }
    } catch { window.alert("无法连接账户服务。"); }
  }
  function openAvatarContextMenu(event: MouseEvent, character?: Character) {
    if (!group.length || !character) return;
    event.preventDefault(); event.stopPropagation();
    setAvatarContextMenu({ character, left: Math.min(event.clientX, window.innerWidth - 170), top: Math.min(event.clientY, window.innerHeight - 70) });
  }
  function mentionCharacter(character: Character) {
    setText((old) => (old && !/\s$/.test(old) ? old + " " : old) + "@" + character.name + " ");
    setAvatarContextMenu(null); setMentionMenuOpen(false);
    requestAnimationFrame(() => composerRef.current?.focus());
  }
  function updateComposerText(value: string) {
    setText(value);
    const match = value.match(/(?:^|\s)@([^@\s]*)$/);
    if (group.length && match) { setMentionQuery(match[1]); setMentionActiveIndex(0); setMentionMenuOpen(true); }
    else setMentionMenuOpen(false);
  }
  function chooseMention(character: Character) {
    setText((old) => old.replace(/@[^@\s]*$/, "@" + character.name + " "));
    setMentionMenuOpen(false); setMentionQuery("");
    requestAnimationFrame(() => composerRef.current?.focus());
  }
  function insertEmoji(emoji: string) {
    setText((old) => old + emoji);
    setEmojiPickerOpen(false);
    requestAnimationFrame(() => composerRef.current?.focus());
  }
  async function openFavoriteAnnouncement(announcementId: string) {
    const token = localStorage.getItem("role_coplay_token");
    const response = await fetch(API_BASE_URL + "/api/announcements", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.announcements)) throw new Error(data.error || "无法跳转，请稍后重试。");
    if (!data.announcements.some((item: CommunityItem) => item.id === announcementId)) throw new Error("该公告已被删除，无法跳转。");
    setAnnouncements(data.announcements);
    setSelectedAnnouncementId(announcementId);
    setSettingsDetail(null);
    setSettingsMenu(false);
    setProfilePanel(false);
    setWorkspaceView("announcements");
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("announcement-" + announcementId)?.scrollIntoView({ block: "start", behavior: "smooth" })));
  }
  function selectAnnouncement(announcementId: string) {
    setSelectedAnnouncementId(announcementId);
    setAnnouncements((old) => {
      const selected = old.find((item) => item.id === announcementId);
      return selected ? [selected, ...old.filter((item) => item.id !== announcementId)] : old;
    });
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".announcement-list-scroll")?.scrollTo({ top: 0, behavior: "smooth" }));
  }
  async function openLikedPost(postId: string) {
    const token = localStorage.getItem("role_coplay_token");
    const response = await fetch(API_BASE_URL + "/api/forum/posts", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "无法跳转，请稍后重试。");
    if (!Array.isArray(data.posts)) throw new Error("无法跳转，帖子数据异常。");
    const post = data.posts.find((item: CommunityItem) => item.id === postId);
    if (!post) throw new Error("该帖子已被删除，无法跳转。");
    setForumPosts(data.posts);
    setSettingsDetail(null);
    setSettingsMenu(false);
    setProfilePanel(false);
    setWorkspaceView("forum");
    await openForumPostDetail(post);
  }
  function selectForumPost(postId: string) {
    setOpenCommentsPostId("");
    setSelectedForumPostId(postId);
    setForumPosts((old) => {
      const selected = old.find((item) => item.id === postId);
      return selected ? [selected, ...old.filter((item) => item.id !== postId)] : old;
    });
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".forum-list-scroll")?.scrollTo({ top: 0, behavior: "smooth" }));
  }
  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (mentionMenuOpen && mentionCandidates.length) {
      if (event.key === "ArrowDown") { event.preventDefault(); setMentionActiveIndex((old) => (old + 1) % mentionCandidates.length); return; }
      if (event.key === "ArrowUp") { event.preventDefault(); setMentionActiveIndex((old) => (old - 1 + mentionCandidates.length) % mentionCandidates.length); return; }
      if (event.key === "Enter" || event.key === "Tab") { event.preventDefault(); chooseMention(mentionCandidates[mentionActiveIndex] || mentionCandidates[0]); return; }
      if (event.key === "Escape") { event.preventDefault(); setMentionMenuOpen(false); return; }
    }
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); }
  }
  function openCharacterProfile(character: Character) {
    setActiveCharacterId(character.id);
    setCharacterAvatarError("");
    setCharacterProfilePanel(true);
  }
  async function saveCharacterAvatar(character: Character, avatarData: string) {
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/characters/" + encodeURIComponent(character.id) + "/avatar", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ avatar: avatarData }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "头像保存失败。");
      setCharacters((old) => old.map((item) => item.id === character.id ? data.character : item));
      setCharacterAvatarError("");
    } catch (reason) { throw new Error(reason instanceof Error ? reason.message : "无法连接后端服务。"); }
  }
  function deleteCharacter(character: Character) { setCharacterToDelete(character); }
  async function performDeleteCharacter(character: Character) {
    const token = localStorage.getItem("role_coplay_token");
    if (!token) throw new Error("登录已失效，请重新登录后再试。");
    try {
      const response = await fetch(API_BASE_URL + "/api/characters/" + encodeURIComponent(character.id), { method: "DELETE", headers: { Authorization: "Bearer " + token } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "角色删除失败。");
      const remaining = characters.filter((item) => item.id !== character.id);
      const deletedFromCurrentChat = activeCharacterId === character.id || group.some((item) => item.id === character.id);
      setCharacters(remaining);
      setSelectedContactId(remaining[0] ? "character:" + remaining[0].id : (friends[0] ? "friend:" + friends[0].id : ""));
      setSavedGroups((old) => old.filter((item) => !item.member_ids.includes(character.id)));
      setCharacterAvatarError("");
      setCharacterProfilePanel(false);
      if (deletedFromCurrentChat) {
        cancelPendingReply();
        activeConversationRef.current = "";
        setActiveCharacterId(""); setActiveFriendId(""); setGroup([]); setMessages([]);
        if (remaining[0]) await openCharacter(remaining[0]);
        else if (friends[0]) await openFriendChat(friends[0]);
      }
    } catch (reason) { throw new Error(reason instanceof Error ? reason.message : "无法连接后端服务。"); }
  }

  async function searchCharacter() {
    if (!name.trim() || !sourceCategory || !source.trim() || (sourceCategory === "小说" && !author.trim())) return;
    setResearching(true); setSearched(false); setResearchConfirmed(false); setResearchProfile(""); setResearchKey(""); setConfirmedResearchProfile(""); setConfirmedResearchKey(""); setResearchGuidance("正在检索并阅读角色资料，这可能需要一点时间…"); setResearchNeed("");
    try {
      const token = localStorage.getItem("role_coplay_token");
      const response = await fetch(API_BASE_URL + "/api/character-research", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ name, sourceCategory, source, author, referenceText, referenceUrl }) });
      const data = await response.json();
      if (!response.ok || !data.found) { setResearchGuidance(data.guidance || data.error || "未能检索到该角色资料。"); setResearchNeed(data.needs || ""); return; }
      setResearchProfile(data.profile || ""); setResearchKey(data.researchKey || ""); setSearched(true); setResearchGuidance(data.modelKnowledgeFallback ? "外部资料暂时不可访问，已由模型按角色名与来源进行身份核验并整理档案，请仔细确认后再保存。" : "资料已阅读并整理完成，请确认档案内容后再保存角色。");
    } catch { setResearchGuidance("检索角色资料时无法连接服务，请稍后重试。"); }
    finally { setResearching(false); }
  }
  function chooseReferenceFile(file?: File) {
    if (!file) return;
    if (file.size > 800000) { setResearchGuidance("原文文件不能超过 800KB，请上传相关章节的 TXT/MD 文件。"); return; }
    const reader = new FileReader();
    reader.onload = () => { setReferenceText(String(reader.result || "")); setResearchGuidance("已读取原文材料，请再次点击“检索角色资料”。"); };
    reader.readAsText(file);
  }
  async function saveCharacter() {
    if (!name.trim()) { setCharacterError("请填写角色名字。"); return; }
    if (mode === "existing" && !sourceCategory) { setCharacterError("请选择角色种类。"); return; }
    if (mode === "existing" && !source.trim()) { setCharacterError(sourceCategory === "真人" ? "请填写该真人所属的公司名称，用于区分同名人物。" : "请填写角色来源。"); return; }
    if (mode === "existing" && sourceCategory === "小说" && !author.trim()) { setCharacterError("请填写小说作者，用于锁定正确的原著和角色设定。"); return; }
    const approvedProfile = confirmedResearchProfile || researchProfile;
    const approvedResearchKey = confirmedResearchKey || researchKey;
    if (mode === "existing" && (!searched || !researchConfirmed || !approvedProfile || !approvedResearchKey)) { setCharacterError("请先检索并确认角色档案，确认后才能保存已有角色。"); return; }
    if (mode === "existing" && characters.some((item) => item.mode === "existing" && item.name.trim().toLocaleLowerCase("zh-CN") === name.trim().toLocaleLowerCase("zh-CN") && (item.source_category || "") === sourceCategory && item.source.trim().toLocaleLowerCase("zh-CN") === source.trim().toLocaleLowerCase("zh-CN") && (item.author || "").trim().toLocaleLowerCase("zh-CN") === author.trim().toLocaleLowerCase("zh-CN"))) { setCharacterError("该已有角色已经添加。请先删除旧角色，再重新添加。"); return; }
    if (mode === "existing" && adaptationMode === "fan" && !fanSource.trim() && !fanSetting.trim()) { setCharacterError("请选择二创出处或直接填写二创角色设定。"); return; }
    setCharacterError("");
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/characters", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ name, mode, sourceCategory, source, author, verifiedProfile: approvedProfile, researchKey: approvedResearchKey, traits, adaptationMode, fanSource, fanSetting, useOfficialBase }) });
      const data = await response.json();
      if (response.status === 401) { setCharacterError("登录状态已过期，正在返回登录页…"); setTimeout(logoutAccount, 700); return; }
      if (!response.ok) { setCharacterError(data.error || "角色保存失败，请稍后重试。"); return; }
      setCharacters(function (old) { return old.concat(data.character); });
      setSaved(true); setPanel(false); openCharacter(data.character);
    } catch { setCharacterError("无法连接后端服务，请确认服务正在运行。"); }
  }
  function openRolePanel() { setSaved(false); setSearched(false); setResearching(false); setResearchProfile(""); setResearchConfirmed(false); setResearchKey(""); setConfirmedResearchProfile(""); setConfirmedResearchKey(""); setResearchGuidance(""); setResearchNeed(""); setReferenceText(""); setReferenceUrl(""); setCharacterError(""); setAdvancedOpen(false); setAdaptationMode("official"); setFanSource(""); setFanSetting(""); setUseOfficialBase(false); setName(""); setSourceCategory(""); setSource(""); setAuthor(""); setTraits(""); setPanel(true); }
  function toggleSelection(id: string) { setSelectedIds(function (old) { return old.includes(id) ? old.filter(function (item) { return item !== id; }) : old.concat(id); }); }
  async function finishGroup() { if (selectedIds.length < 2) return; const selectedGroup = characters.filter(function (item) { return selectedIds.includes(item.id); }); const memberIds = selectedGroup.map((item) => item.id).sort(); const chatKey = "group:" + memberIds.join(","); const previousChatKey = editingGroupKey; const previousGroup = savedGroups.find((item) => item.chat_key === previousChatKey); const now = new Date().toISOString(); setGroup(selectedGroup); setGroupPanel(false); setEditingGroupKey(""); const optimisticGroup: GroupChat = { chat_key: chatKey, member_ids: memberIds, name: previousGroup?.name || "", created_at: previousGroup?.created_at || now, updated_at: now }; setSavedGroups((old) => [optimisticGroup, ...old.filter((item) => item.chat_key !== chatKey && item.chat_key !== previousChatKey)]); const token = localStorage.getItem("role_coplay_token"); try { const response = await fetch(API_BASE_URL + "/api/groups", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ memberIds, name: previousGroup?.name || "", previousChatKey }) }); if (response.ok) { const saved = (await response.json()).group as GroupChat; setSavedGroups((old) => [saved, ...old.filter((item) => item.chat_key !== saved.chat_key)]); } } catch {} loadOrCreateChat(chatKey, { groupRoles: selectedGroup }); }
  async function send() {
    if (!text.trim()) return;
    setMentionMenuOpen(false);
    const sentAt = new Date();
    const now = sentAt.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    if (activeFriend) {
      const content = text.trim();
      setMessages((old) => old.concat({ role: "user", content, time: now, created_at: sentAt.toISOString(), sender_id: userId })); setText(""); setLoading(true);
      const token = localStorage.getItem("role_coplay_token");
      try { await fetch(API_BASE_URL + "/api/direct-chats/" + encodeURIComponent(activeFriend.id) + "/messages", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ content }) }); await loadFriendMessages(activeFriend.id, true); }
      finally { setLoading(false); }
      return;
    }
    chatRequestRef.current?.abort();
    const requestController = new AbortController();
    const requestId = chatRequestIdRef.current + 1;
    chatRequestIdRef.current = requestId;
    chatRequestRef.current = requestController;
    const next = messages.concat({ role: "user", content: text.trim(), time: now, created_at: sentAt.toISOString() });
    const userMessage = next[next.length - 1];
    setMessages(next); setText(""); setLoading(true);
    if (!group.length && activeCharacter) moveCharacterToTop(activeCharacter.id);
    const mentionedCharacters = group.length ? group.filter((item) => text.includes("@" + item.name)) : [];
    const shuffledGroup = group.slice().sort(() => Math.random() - 0.5);
    const randomReplyCount = group.length ? 1 + Math.floor(Math.random() * group.length) : 1;
    const respondingCharacters = group.length ? (mentionedCharacters.length ? mentionedCharacters : shuffledGroup.slice(0, randomReplyCount)) : (activeCharacter ? [activeCharacter] : []);
    setPendingCharacterId(respondingCharacters.map((item) => item.id).join(","));
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("role_coplay_token") : "";
      if (currentChatKey) await persistChatMessage(currentChatKey, userMessage);
      if (group.length) { const nowIso = new Date().toISOString(); setSavedGroups((old) => old.map((item) => item.chat_key === currentChatKey ? { ...item, updated_at: nowIso } : item).sort((a, b) => b.updated_at.localeCompare(a.updated_at))); try { await fetch(API_BASE_URL + "/api/groups", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ memberIds: group.map((item) => item.id) }) }); } catch {} }
      const requestMessages = next.slice(-30).map(function (item) { const cleanContent = stripCharacterNamePrefix(item.content, item.speaker_name); return { role: item.role, content: item.speaker_name ? item.speaker_name + "：" + cleanContent : cleanContent }; });
      const assistantMessages: Message[] = [];
      for (const respondingCharacter of respondingCharacters) {
        const rolePayload = { ...respondingCharacter, groupChat: group.length > 0, directlyMentioned: mentionedCharacters.some((item) => item.id === respondingCharacter.id) };
        const requestBody = JSON.stringify({ messages: requestMessages, role: rolePayload });
        let result: Response | undefined;
        let data: { content?: string; error?: string } = {};
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            result = await fetch(API_BASE_URL + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: requestBody, signal: requestController.signal });
            const raw = await result.text();
            try { data = JSON.parse(raw); } catch { throw new Error("聊天服务返回格式无效"); }
            if (result.status >= 500 && attempt === 0) continue;
            break;
          } catch (error) { if (requestController.signal.aborted || attempt === 1) throw error; }
        }
        if (requestId !== chatRequestIdRef.current || requestController.signal.aborted) return;
        if (!result) throw new Error("聊天服务无响应");
        if (result.status === 401) { logoutAccount(); return; }
        const assistantContent = stripCharacterNamePrefix(data.content || data.error || "模型暂时无法响应，请稍后重试。", respondingCharacter.name);
        const assistantMessage: Message = { role: "assistant", content: assistantContent, time: "刚刚", created_at: new Date().toISOString(), speaker_id: respondingCharacter.id, speaker_name: respondingCharacter.name };
        assistantMessages.push(assistantMessage);
        if (result.ok && currentChatKey) await persistChatMessage(currentChatKey, assistantMessage);
      }
      if (assistantMessages.length) setMessages(function (old) { return old.concat(assistantMessages); });
      if (assistantMessages.length && currentChatKey) await markChatRead(currentChatKey);
    } catch (error) {
      if ((error as Error).name !== "AbortError" && requestId === chatRequestIdRef.current) setMessages(function (old) { return old.concat({ role: "assistant", content: "连接暂时中断，已自动重试但仍未恢复，请稍后再试。", time: "刚刚", created_at: new Date().toISOString() }); });
    }
    finally { if (requestId === chatRequestIdRef.current) { chatRequestRef.current = null; setLoading(false); setPendingCharacterId(""); } }
  }
  function addTrait(value: string) { setTraits(function (old) { return old + (old ? "、" : "") + value; }); }
  function renderCharacterProfile(character: Character | Friend, showBack = false) {
    if ("email" in character) return renderFriendProfile(character);
    return <div className="contact-profile-card">{showBack && <button className="character-profile-back" onClick={() => setCharacterProfilePanel(false)}><span>‹</span> 返回</button>}<div className="contact-profile-kicker">角色资料</div><div className="contact-profile-avatar">{character.avatar_data ? <img src={character.avatar_data} alt={character.name + "头像"} /> : character.name.slice(0, 1)}</div><h2>{character.name}</h2><span className="contact-type">{character.mode === "existing" ? "已有角色" : "原创角色"}</span><div className="contact-profile-rows"><div><span>角色种类</span><strong>{character.source_category || (character.mode === "existing" ? "未分类" : "原创角色")}</strong></div><div><span>角色来源</span><strong>{character.source || "原创设定"}</strong></div>{character.source_category === "小说" && <div><span>小说作者</span><strong>{character.author || "未填写"}</strong></div>}<div><span>演绎方式</span><strong>{character.mode === "existing" ? (character.adaptation_mode === "fan" ? "二创形象设定" : "严格官方设定") : "用户原创设定"}</strong></div><div><span>角色 ID</span><strong>{character.id}</strong></div></div>{characterAvatarError && <div className="auth-error contact-profile-error">{characterAvatarError}</div>}<div className="contact-profile-actions"><button type="button" className="edit-character-avatar" onClick={() => { setCharacterAvatarError(""); setAvatarEditingCharacter(character); }}><span className="edit-character-avatar-label">修改角色头像</span></button><button className="delete-character-button" onClick={() => deleteCharacter(character)}>删除角色</button></div></div>;
  }
  async function copyFriendField(friendId: string, label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFriendCopyNotice({ friendId, message: `${label}已复制` });
    } catch {
      setFriendCopyNotice({ friendId, message: `复制失败，请手动选择并复制${label}` });
    }
  }

  function renderFriendProfile(friend: Friend, showBack = false) {
    const friendName = friendDisplayName(friend);
    return <div className="contact-profile-card friend-profile-card">{showBack && <button className="character-profile-back" onClick={() => setFriendProfilePanel(null)}><span>‹</span> 返回</button>}<div className="contact-profile-kicker">用户资料</div><div className="contact-profile-avatar friend-profile-avatar">{friend.avatar_data ? <img src={friend.avatar_data} alt={friendName + "头像"} /> : friendName.slice(0, 1).toUpperCase()}</div><h2>{friendName}</h2><span className="contact-type">用户好友</span><div className="friend-remark-editor"><label>好友昵称<input value={friendRemarkDraft} onChange={(event) => setFriendRemarkDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") saveFriendRemark(friend); }} placeholder={friend.display_name || friend.email.split("@")[0]} maxLength={40} /></label><button onClick={() => saveFriendRemark(friend)}>保存昵称</button></div>{friendRemarkError && <div className="auth-error contact-profile-error">{friendRemarkError}</div>}<div className="contact-profile-rows"><div><span>账号名称</span><strong>{friend.display_name || friend.email.split("@")[0]}</strong><button type="button" className="friend-copy-button" aria-label="复制账号名称" title="复制账号名称" onClick={() => copyFriendField(friend.id, "账号名称", friend.display_name || friend.email.split("@")[0])}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="7" width="13" height="14" rx="2" /><path d="M8 7V3h13v14h-4" /></svg></button></div><div><span>邮箱</span><strong>{friend.email}</strong><button type="button" className="friend-copy-button" aria-label="复制邮箱" title="复制邮箱" onClick={() => copyFriendField(friend.id, "邮箱", friend.email)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="7" width="13" height="14" rx="2" /><path d="M8 7V3h13v14h-4" /></svg></button></div><div><span>用户 ID</span><strong>{friend.id}</strong><button type="button" className="friend-copy-button" aria-label="复制用户 ID" title="复制用户 ID" onClick={() => copyFriendField(friend.id, "用户 ID", friend.id)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="7" width="13" height="14" rx="2" /><path d="M8 7V3h13v14h-4" /></svg></button></div><div><span>好友状态</span><strong>已互相添加</strong></div></div><div className="contact-profile-actions"><button className="friend-message-button" onClick={() => { setFriendProfilePanel(null); setWorkspaceView("chat"); openFriendChat(friend); }}>发送消息</button><button className="delete-friend-button" onClick={() => deleteFriendAccount(friend)}>删除朋友</button></div><p className="friend-copy-notice" role="status" aria-live="polite">{friendCopyNotice.friendId === friend.id ? friendCopyNotice.message : ""}</p><p className="delete-friend-hint">删除朋友会同时彻底清除双方全部聊天记录</p></div>;
  }
  async function deleteCurrentChatHistory() {
    if (!currentChatKey || !window.confirm("确定删除当前聊天的全部记录吗？删除后无法恢复。")) return;
    const token = localStorage.getItem("role_coplay_token");
    try {
      const endpoint = activeFriend
        ? "/api/direct-chats/" + encodeURIComponent(activeFriend.id) + "/messages"
        : "/api/chats/" + encodeURIComponent(currentChatKey) + "/messages";
      const response = await fetch(API_BASE_URL + endpoint, { method: "DELETE", headers: { Authorization: "Bearer " + token } });
      if (!response.ok) return;
      setMessages([]); setChatMenu(false); setHistoryPanel(false);
    } catch {}
  }
  async function saveChatBackground(value: string) {
    if (!currentChatKey || !userId) throw new Error("请先选择一个聊天。");
    const key = "role_coplay_chat_background_" + userId + "_" + currentChatKey;
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch { throw new Error("无法保存背景，请检查浏览器存储空间或权限。"); }
    setChatBackground(value);
  }
  function communityTime(value: string) {
    return new Date(value).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  function sortAnnouncements(items: CommunityItem[]) {
    return [...items].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.created_at.localeCompare(a.created_at));
  }
  const [announcementBusy, setAnnouncementBusy] = useState<string | null>(null);
  const [announcementToDelete, setAnnouncementToDelete] = useState<CommunityItem | null>(null);
  async function manageAnnouncement(item: CommunityItem, action: "pin" | "delete") {
    if (!isAdmin || announcementBusy) {
      if (action === "delete") throw new Error(!isAdmin ? "只有管理员可以删除公告。" : "正在处理公告，请稍后重试。");
      return;
    }
    setAnnouncementBusy(item.id);
    try {
      const response = await fetch(API_BASE_URL + "/api/announcements/" + encodeURIComponent(item.id), {
        method: action === "delete" ? "DELETE" : "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("role_coplay_token") },
        ...(action === "pin" ? { body: JSON.stringify({ pinned: !item.pinned }) } : {})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "操作失败，请重试。");
      setAnnouncements(old => action === "delete" ? old.filter(a => a.id !== item.id) : sortAnnouncements(old.map(a => a.id === item.id ? { ...a, pinned: data.pinned } : a)));
      setFavoriteNotice(action === "delete" ? "公告已删除" : data.pinned ? "公告已置顶" : "已取消置顶");
    } catch (error) {
      const message = error instanceof Error ? error.message : "无法连接后端服务。";
      if (action === "delete") throw new Error(message);
      setFavoriteNotice(message);
    }
    finally { setAnnouncementBusy(null); }
  }
  function renderAnnouncementActions(item: CommunityItem) {
    const saved = announcementFavorites.includes(item.id);
    return <div className="announcement-actions">
      {isAdmin && <button type="button" title={item.pinned ? "取消置顶" : "置顶公告"} aria-label={item.pinned ? "取消置顶" : "置顶公告"} aria-pressed={!!item.pinned} disabled={!!announcementBusy} onClick={() => manageAnnouncement(item, "pin")}><SkinImage src="/announcement-pin.png" alt="" /><span>{item.pinned ? "已置顶" : "置顶"}</span></button>}
      <button type="button" title={saved ? "取消收藏" : "收藏公告"} aria-label={saved ? "取消收藏公告" : "收藏公告"} aria-pressed={saved} disabled={!userId || favoritesOwner !== userId} onClick={() => toggleAnnouncementFavorite(item.id)}><SkinImage src="/announcement-favorite.png" alt="" /><span>{saved ? "已收藏" : "收藏"}</span></button>
      {isAdmin && <button type="button" title="删除公告" aria-label="删除公告" disabled={!!announcementBusy} onClick={() => setAnnouncementToDelete(item)}><SkinImage src="/announcement-delete.png" alt="" /><span>删除</span></button>}
    </div>;
  }
  async function publishAnnouncement() {
    const token = localStorage.getItem("role_coplay_token");
    setAnnouncementError("");
    try {
      const response = await fetch(API_BASE_URL + "/api/announcements", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ title: announcementTitle, content: announcementContent }) });
      const data = await response.json();
      if (!response.ok) { setAnnouncementError(data.error || "公告发布失败。"); return; }
      setAnnouncements((old) => [data.announcement, ...old]); setAnnouncementTitle(""); setAnnouncementContent("");
    } catch { setAnnouncementError("无法连接后端服务。"); }
  }
  function chooseForumImage(file?: File) {
    if (!file) return;
    if (file.size > 1000000) { setForumError("帖子图片不能超过 1MB。"); return; }
    const reader = new FileReader();
    reader.onload = () => { setForumImage(String(reader.result || "")); setForumError(""); };
    reader.readAsDataURL(file);
  }
  async function publishForumPost() {
    const token = localStorage.getItem("role_coplay_token");
    setForumError("");
    try {
      const response = await fetch(API_BASE_URL + "/api/forum/posts", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ content: forumContent, image: forumImage }) });
      const data = await response.json();
      if (!response.ok) { setForumError(data.error || "帖子发布失败。"); return; }
      setForumPosts((old) => [data.post, ...old]); setForumContent(""); setForumImage("");
    } catch { setForumError("无法连接后端服务。"); }
  }
  async function toggleForumLike(post: CommunityItem) {
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/forum/posts/" + encodeURIComponent(post.id) + "/like", { method: "POST", headers: { Authorization: "Bearer " + token } });
      const data = await response.json();
      if (!response.ok) return;
      setForumPosts((old) => old.map((item) => item.id === post.id ? { ...item, liked_by_me: data.liked, like_count: data.like_count } : item));
    } catch {}
  }
  async function openForumPostDetail(post: CommunityItem) {
    setOpenCommentsPostId(post.id);
    setSelectedForumPostId(post.id);
    setForumError("");
    setCommentsLoadingPostId(post.id);
    setCommentsErrorByPost((old) => ({ ...old, [post.id]: "" }));
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/forum/posts/" + encodeURIComponent(post.id) + "/comments", { headers: { Authorization: "Bearer " + token } });
      if (!response.ok) throw new Error("评论加载失败，请重试。");
      const data = await response.json();
      setCommentsByPost((old) => ({ ...old, [post.id]: data.comments || [] }));
    } catch { setCommentsErrorByPost((old) => ({ ...old, [post.id]: "评论加载失败，请重试。" })); }
    finally { setCommentsLoadingPostId((current) => current === post.id ? "" : current); }
  }
  async function publishForumComment(post: CommunityItem, parentId?: string): Promise<boolean> {
    const content = (commentDrafts[post.id] || "").trim();
    if (!content) return false;
    const token = localStorage.getItem("role_coplay_token");
    setForumError("");
    try {
      const response = await fetch(API_BASE_URL + "/api/forum/posts/" + encodeURIComponent(post.id) + "/comments", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ content, parentId }) });
      const data = await response.json();
      if (!response.ok) { setForumError(data.error || "评论发送失败，请重试。"); return false; }
      setCommentsByPost((old) => ({ ...old, [post.id]: [...(old[post.id] || []), data.comment] }));
      setCommentDrafts((old) => ({ ...old, [post.id]: "" }));
      setForumPosts((old) => old.map((item) => item.id === post.id ? { ...item, comment_count: Number(item.comment_count || 0) + 1 } : item));
      return true;
    } catch { setForumError("评论发送失败，请重试。"); return false; }
  }
  const [postToDelete, setPostToDelete] = useState<CommunityItem | null>(null);
  function deleteForumPost(post: CommunityItem) {
    setPostToDelete(post);
  }
  async function performDeleteForumPost(post: CommunityItem) {
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/forum/posts/" + encodeURIComponent(post.id), { method: "DELETE", headers: { Authorization: "Bearer " + token } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "帖子删除失败，请稍后重试。");
      setForumPosts((old) => old.filter((item) => item.id !== post.id));
      setCommentsByPost((old) => { const next = { ...old }; delete next[post.id]; return next; });
      if (openCommentsPostId === post.id) setOpenCommentsPostId("");
      setForumError("");
    } catch (error) { throw new Error(error instanceof Error ? error.message : "无法连接论坛服务，帖子删除失败。"); }
  }
  async function deleteForumComment(post: CommunityItem, comment: ForumComment) {
    const token = localStorage.getItem("role_coplay_token");
    try {
      const response = await fetch(API_BASE_URL + "/api/forum/comments/" + encodeURIComponent(comment.id), { method: "DELETE", headers: { Authorization: "Bearer " + token } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setForumError(data.error || "评论删除失败，请稍后重试。"); return; }
      const deletedIds = new Set<string>(Array.isArray(data.deleted_ids) ? data.deleted_ids : [comment.id]);
      setCommentsByPost((old) => ({ ...old, [post.id]: (old[post.id] || []).filter((item) => !deletedIds.has(item.id)).map((item) => item.parent_id === comment.id ? { ...item, parent_id: data.reparented_to || null } : item) }));
      setForumPosts((old) => old.map((item) => item.id === post.id ? { ...item, comment_count: Math.max(0, Number(item.comment_count || 0) - deletedIds.size) } : item));
      setForumError("");
    } catch { setForumError("无法连接论坛服务，评论删除失败。"); }
  }
  async function shareForumPost(post: CommunityItem) {
    const url = window.location.origin + window.location.pathname + "#forum-post-" + post.id;
    const shareData = { title: "角色社区帖子", text: post.content.slice(0, 120) || "查看这条角色社区帖子", url };
    try {
      if (navigator.share) await navigator.share(shareData);
      else { await navigator.clipboard.writeText(url); setShareNoticePostId(post.id); window.setTimeout(() => setShareNoticePostId(""), 1800); }
    } catch (error) {
      if ((error as Error).name !== "AbortError") { try { await navigator.clipboard.writeText(url); setShareNoticePostId(post.id); window.setTimeout(() => setShareNoticePostId(""), 1800); } catch {} }
    }
  }

  return <AuthGate><main className="app-shell" onClick={() => setAvatarContextMenu(null)}>
    {friendToDelete && <DeleteFriendDialog name={friendDisplayName(friendToDelete)} onCancel={() => setFriendToDelete(null)} onConfirm={() => performDeleteFriendAccount(friendToDelete)} />}
    {characterToDelete && <DeleteFriendDialog kind="character" name={characterToDelete.name} onCancel={() => setCharacterToDelete(null)} onConfirm={() => performDeleteCharacter(characterToDelete)} />}
    {postToDelete && <DeleteFriendDialog kind="post" name="" onCancel={() => setPostToDelete(null)} onConfirm={() => performDeleteForumPost(postToDelete)} />}
    {isAdmin && announcementToDelete && <DeleteFriendDialog kind="announcement" name={announcementToDelete.title || "未命名公告"} onCancel={() => setAnnouncementToDelete(null)} onConfirm={() => manageAnnouncement(announcementToDelete, "delete")} />}
    <nav className="nav-rail" aria-label="主导航"><div className="rail-brand">✦</div><button className={workspaceView === "chat" && !profilePanel ? "active" : ""} onClick={() => { setProfilePanel(false); setWorkspaceView("chat"); setSettingsMenu(false); setSettingsDetail(null); }} title="聊天">◉{totalChatUnread > 0 && <span className="nav-unread-badge">{totalChatUnread > 99 ? "99+" : totalChatUnread}</span>}</button><button className={workspaceView === "contacts" && !profilePanel ? "active" : ""} onClick={() => { setProfilePanel(false); setWorkspaceView("contacts"); setSelectedContactId(firstDirectoryContactId); setSettingsMenu(false); setSettingsDetail(null); }} title="通讯录">♙</button><button className={workspaceView === "announcements" && !profilePanel ? "active" : ""} onClick={() => { setProfilePanel(false); setWorkspaceView("announcements"); setSettingsMenu(false); setSettingsDetail(null); }} title="公告">♢{unread.announcements > 0 && <span className="nav-unread-badge">{unread.announcements > 99 ? "99+" : unread.announcements}</span>}</button><button className={workspaceView === "forum" && !profilePanel ? "active" : ""} onClick={() => { setProfilePanel(false); setWorkspaceView("forum"); setSettingsMenu(false); setSettingsDetail(null); }} title="论坛">▤{unread.forum > 0 && <span className="nav-unread-badge">{unread.forum > 99 ? "99+" : unread.forum}</span>}</button><button className={workspaceView === "game" && !profilePanel ? "active" : ""} onClick={() => { setProfilePanel(false); setWorkspaceView("game"); setSettingsMenu(false); setSettingsDetail(null); }} title="游戏">◇</button><button className={settingsMenu || settingsDetail ? "active" : ""} onClick={() => { setProfilePanel(false); setSettingsDetail(null); setSettingsMenu(true); }} title="设置">⚙</button></nav>
    <aside className="sidebar">
      {workspaceView !== "game" && <div className="search-box"><span>⌕</span><input value={sidebarQuery} onChange={(event) => setSidebarQueries((queries) => ({ ...queries, [sidebarSearchScope]: event.target.value }))} placeholder={workspaceView === "announcements" ? "搜索公告标题" : workspaceView === "forum" ? "搜索用户名称" : "搜索用户、角色或群聊"} aria-label={workspaceView === "announcements" ? "搜索公告标题" : workspaceView === "forum" ? "搜索用户名称" : "搜索用户、角色或群聊"} /></div>}
      {workspaceView === "chat" ? <>
      <div className="side-section"><div className="section-label">联系人 <button className="contacts-add-button" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); setContactsMenuPosition({ left: Math.max(8, Math.min(rect.left + rect.width / 2 - 166, window.innerWidth - 228)), top: Math.max(8, Math.min(rect.bottom - 12, window.innerHeight - 228)) }); setContactsMenu(!contactsMenu); }} title="联系人操作">＋</button></div>
        {characters.length === 0 && <div className="empty-contacts">点击“添加角色”创建第一个角色</div>}
{visibleChatFriends.map((friend) => <div className={"character-card friend-contact-card " + (currentChatKey === "friend:" + friend.id ? "active" : "")} key={friend.id} role="button" tabIndex={0} onClick={() => openFriendChat(friend)}><span className="avatar friend-avatar">{friend.avatar_data ? <img src={friend.avatar_data} alt={friendDisplayName(friend) + "头像"} /> : friendDisplayName(friend).slice(0, 1).toUpperCase()}</span><div><strong>{friendDisplayName(friend)}</strong><small>用户朋友</small></div>{Number(unread.direct[friend.id] || 0) > 0 && <span className="conversation-unread-badge">{unread.direct[friend.id]}</span>}<i className={"dot presence-dot " + (friendPresence[friend.id] === true ? "is-online" : friendPresence[friend.id] === false ? "is-offline" : "is-unknown")} title={friendPresence[friend.id] === true ? "在线" : friendPresence[friend.id] === false ? "离线" : "状态未知"} aria-label={friendPresence[friend.id] === true ? "在线" : friendPresence[friend.id] === false ? "离线" : "状态未知"} /></div>)}
        {visibleChatGroups.map(function (groupChat) { const members = groupChat.member_ids.map((id) => characters.find((item) => item.id === id)).filter(Boolean) as Character[]; const title = groupChat.name || members.map((item) => item.name).concat(currentUserName).join("、"); return <div className={"character-card group-chat-card " + (currentChatKey === groupChat.chat_key ? "active" : "")} key={groupChat.chat_key} role="button" tabIndex={0} onClick={() => openGroupChat(groupChat)}><span className="group-avatar-stack">{members.slice(0, 4).map((item) => <span key={item.id}>{item.avatar_data ? <img src={item.avatar_data} alt="" /> : item.name.slice(0, 1)}</span>)}</span><div><strong>{title}</strong><small>{members.length + 1} 人群聊</small></div>{Number(unread.chats[groupChat.chat_key] || 0) > 0 && <span className="conversation-unread-badge">{unread.chats[groupChat.chat_key]}</span>}</div>; })}
        {visibleChatCharacters.map(function (item) { return <div className={"character-card " + (currentChatKey === "character:" + item.id ? "active" : "")} key={item.id} role="button" tabIndex={0} onClick={() => openCharacter(item)}><button className="avatar plum character-avatar-button" onClick={(event) => { event.stopPropagation(); openCharacterProfile(item); }}>{item.avatar_data ? <img src={item.avatar_data} alt={item.name + "头像"} /> : item.name.slice(0, 1)}</button><div><strong>{item.name}</strong><small>{item.mode === "existing" ? "已有角色" : "原创角色"}</small></div>{Number(unread.chats["character:" + item.id] || 0) > 0 && <span className="conversation-unread-badge">{unread.chats["character:" + item.id]}</span>}</div>; })}
      </div>
      </> : workspaceView === "contacts" ? <div className="contacts-directory"><button className="directory-section-toggle" onClick={() => setFriendsExpanded((open) => !open)}><span>朋友 <em>{sortedFriends.length}</em></span><b>{friendsExpanded ? "⌃" : "⌄"}</b></button>{friendsExpanded && <div className="directory-section-list">{sortedFriends.length ? sortedFriends.map((item, index) => { const initial = characterInitial(item.name); const contactKey = "friend:" + item.id; const showInitial = index === 0 || characterInitial(sortedFriends[index - 1].name) !== initial; return <div key={contactKey}>{showInitial && <div className="contact-initial">{initial}</div>}<button className={"directory-contact " + (selectedContactId === contactKey ? "active" : "")} onClick={() => setSelectedContactId(contactKey)}><span className="avatar friend-avatar">{item.avatar_data ? <img src={item.avatar_data} alt={item.name + "头像"} /> : item.name.slice(0, 1)}</span><span className="directory-contact-copy"><strong>{item.name}</strong><small>用户好友</small></span></button></div>; }) : <div className="directory-empty">暂无朋友</div>}</div>}<button className="directory-section-toggle group-directory-toggle" onClick={() => setContactsExpanded((open) => !open)}><span>联系人 <em>{sortedCharacters.length}</em></span><b>{contactsExpanded ? "⌃" : "⌄"}</b></button>{contactsExpanded && <div className="directory-section-list">{sortedCharacters.length ? sortedCharacters.map((item, index) => { const initial = characterInitial(item.name); const contactKey = "character:" + item.id; const showInitial = index === 0 || characterInitial(sortedCharacters[index - 1].name) !== initial; return <div key={contactKey}>{showInitial && <div className="contact-initial">{initial}</div>}<button className={"directory-contact " + (selectedContactId === contactKey ? "active" : "")} onClick={() => setSelectedContactId(contactKey)}><span className="avatar plum">{item.avatar_data ? <img src={item.avatar_data} alt={item.name + "头像"} /> : item.name.slice(0, 1)}</span><span className="directory-contact-copy"><strong>{item.name}</strong><small>AI 角色</small></span></button></div>; }) : <div className="directory-empty">暂无联系人</div>}</div>}<button className="directory-section-toggle group-directory-toggle" onClick={() => setGroupsExpanded((open) => !open)}><span>群聊 <em>{directoryGroups.length}</em></span><b>{groupsExpanded ? "⌃" : "⌄"}</b></button>{groupsExpanded && <div className="directory-section-list">{directoryGroups.length ? directoryGroups.map(({ groupChat, members }) => { const title = groupChat.name || members.map((item) => item.name).concat(currentUserName).join("、"); return <button className="directory-contact directory-group-contact" key={groupChat.chat_key} onClick={() => { setWorkspaceView("chat"); openGroupChat(groupChat); }}><span className="group-avatar-stack">{members.slice(0, 4).map((item) => <span key={item.id}>{item.avatar_data ? <img src={item.avatar_data} alt="" /> : item.name.slice(0, 1)}</span>)}</span><span className="directory-contact-copy"><strong>{title}</strong><small>{members.length + 1} 人群聊</small></span>{Number(unread.chats[groupChat.chat_key] || 0) > 0 && <span className="conversation-unread-badge">{unread.chats[groupChat.chat_key]}</span>}</button>; }) : <div className="directory-empty">暂无群聊</div>}</div>}</div> : <div className="community-sidebar"><span>{workspaceView === "announcements" ? "♢" : workspaceView === "forum" ? "▤" : "◇"}</span><strong>{workspaceView === "announcements" ? "公告" : workspaceView === "forum" ? "论坛" : "游戏"}</strong><p>{workspaceView === "announcements" ? "查看平台公告与重要通知。" : workspaceView === "forum" ? "分享想法、创作和角色讨论。" : "游戏中心已开启，具体玩法将陆续加入。"}</p></div>}
      {workspaceView === "announcements" && <div className="announcement-directory"><div className="announcement-directory-title">公告 <span>{visibleAnnouncements.length}</span></div>{visibleAnnouncements.length ? visibleAnnouncements.map((item) => <button className={"announcement-directory-item " + (selectedAnnouncementId === item.id ? "active" : "")} key={item.id} onClick={() => selectAnnouncement(item.id)}><strong>{item.title}</strong><small>{communityTime(item.created_at)}</small></button>) : <div className="directory-empty">未找到公告</div>}</div>}
      {workspaceView === "forum" && <div className="forum-directory"><div className="announcement-directory-title">帖子 <span>{visibleForumPosts.length}</span></div>{visibleForumPosts.length ? visibleForumPosts.map((item) => <button className={"forum-directory-item " + (selectedForumPostId === item.id ? "active" : "")} key={item.id} onClick={() => selectForumPost(item.id)}><strong>{item.content.trim() || "[图片帖子]"}</strong><small>{item.display_name || item.email.split("@")[0]} · {communityTime(item.created_at)}</small></button>) : <div className="directory-empty">未找到用户的帖子</div>}</div>}
    </aside>

    {contactsMenu && workspaceView === "chat" && <div className="contacts-add-menu contacts-add-menu-floating" style={{ left: contactsMenuPosition.left, top: contactsMenuPosition.top }}><button disabled={characters.length < 2} onClick={() => { setSelectedIds([]); setEditingGroupKey(""); setGroupPanel(true); setContactsMenu(false); }}><span>◯</span>发起群聊</button><button onClick={() => { openRolePanel(); setContactsMenu(false); }}><span>♙</span>添加角色</button><button onClick={openFriendPanel}><span>♧</span>添加朋友{incomingFriendRequests.length ? "（" + incomingFriendRequests.length + "）" : ""}</button></div>}
    {avatarContextMenu && <div className="avatar-context-menu" style={{ left: avatarContextMenu.left, top: avatarContextMenu.top }} onClick={(event) => event.stopPropagation()}><button onClick={() => mentionCharacter(avatarContextMenu.character)}><span>@</span>{avatarContextMenu.character.name}</button></div>}

    {workspaceView === "chat" ? <section className="chat-panel">
      {characters.length === 0 && friends.length === 0 ? <div className="blank-chat" /> : <>
      <header className="chat-header"><div><div className="eyebrow">{group.length ? "多人群聊" : (activeFriend ? "正在与朋友对话" : "正在与角色对话")}</div><h1>{chatTitle}</h1></div><div className="header-actions"><span className="status">{activeFriend ? <><i className={"presence-dot " + (friendPresence[activeFriend.id] === true ? "is-online" : friendPresence[activeFriend.id] === false ? "is-offline" : "is-unknown")} />{friendPresence[activeFriend.id] === true ? "在线" : friendPresence[activeFriend.id] === false ? "离线" : "状态未知"}</> : group.length ? "群聊" : "AI 角色"}</span><button className="chat-more-button" onClick={() => setChatMenu(!chatMenu)}>···</button>{chatMenu && <div className={"chat-actions-menu " + (group.length ? "group-chat-actions-menu" : "")}>{group.length > 0 && <div className="group-menu-settings"><div className="group-menu-members">{group.map((item) => <button className="group-menu-member" key={item.id} onClick={() => { openCharacterProfile(item); setChatMenu(false); }}><span>{item.avatar_data ? <img src={item.avatar_data} alt={item.name + "头像"} /> : item.name.slice(0, 1)}</span><small>{item.name}</small></button>)}<button className="group-menu-add" onClick={openGroupMembersPanel}><span>＋</span><small>添加</small></button></div><label className="group-name-field"><strong>群聊名称</strong><input value={groupNameDraft} onChange={(event) => setGroupNameDraft(event.target.value)} onBlur={saveGroupName} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); saveGroupName(); event.currentTarget.blur(); } }} placeholder={defaultGroupTitle} maxLength={80} /><small>修改后，将在群内通知其他成员</small></label></div>}<button onClick={() => { setHistoryQuery(""); setHistoryPanel(true); setChatMenu(false); }}><span>⌕</span>查找聊天记录</button><button className="danger" onClick={deleteCurrentChatHistory}><span>⌫</span>删除聊天记录</button>{group.length > 0 && <button className="danger" onClick={dissolveGroup}><span>⊗</span>解散群聊</button>}<button type="button" onClick={() => { setChatMenu(false); setBackgroundEditorOpen(true); }}><span>▧</span>修改当前聊天背景</button></div>}</div></header>
      <div ref={conversationRef} className={"conversation " + (chatBackground ? "custom-chat-background" : "")} style={chatBackground ? { "--custom-chat-image": "linear-gradient(#ffffffc9,#ffffffc9),url(" + chatBackground + ")" } as React.CSSProperties : undefined}><div className="scene-note"><span>✧</span><p>{group.length ? "群聊中的每个角色都会依据各自设定参与对话。" : (activeFriend ? "你们已经是好友，现在可以进行真实用户聊天。" : "点击左侧“添加角色”创建角色，创建 2 个角色后即可发起群聊。")}</p></div>
        {messages.map(function (item, index) { const speaker = item.role === "assistant" && !activeFriend ? (group.length ? group.find((character) => character.id === item.speaker_id) : activeCharacter) : undefined; return <Fragment key={item.id || item.time + index}>{messageDateDividers[index] && <div className="date-divider">{messageDateDividers[index]}</div>}<div className={"message-row " + item.role}>{item.role === "assistant" ? (activeFriend ? <button className="avatar friend-avatar friend-avatar-button" onClick={() => openFriendProfile(activeFriend)}>{activeFriend.avatar_data ? <img src={activeFriend.avatar_data} alt={friendDisplayName(activeFriend) + "头像"} /> : friendDisplayName(activeFriend).slice(0, 1).toUpperCase()}</button> : <button className="avatar plum character-avatar-button" disabled={!speaker} onClick={() => speaker && openCharacterProfile(speaker)} onContextMenu={(event) => openAvatarContextMenu(event, speaker)}>{speaker?.avatar_data ? <img src={speaker.avatar_data} alt={speaker.name + "头像"} /> : (speaker?.name || item.speaker_name || "群").slice(0, 1)}</button>) : <div className="avatar user-avatar">{avatar ? <img src={avatar} alt="我的头像" /> : "你"}</div>}<div className="bubble-wrap"><div className="message-meta"><strong>{item.role === "assistant" ? (activeFriend ? friendDisplayName(activeFriend) : (speaker?.name || item.speaker_name || "群聊")) : currentUserName}</strong><span>{item.time}</span></div><div className="bubble">{item.content.split("\n").map(function (line, lineIndex) { return <span key={lineIndex}>{line}<br /></span>; })}</div></div></div></Fragment>; })}
        {loading && !activeFriend && <div className="message-row assistant">{(() => { const pendingCharacter = group.find((item) => item.id === pendingCharacterId) || replyingCharacter; return <button className="avatar plum character-avatar-button" disabled={!pendingCharacter} onClick={() => pendingCharacter && openCharacterProfile(pendingCharacter)}>{pendingCharacter?.avatar_data ? <img src={pendingCharacter.avatar_data} alt={pendingCharacter.name + "头像"} /> : (pendingCharacter?.name || "角").slice(0, 1)}</button>; })()}<div className="bubble typing"><span /><span /><span /></div></div>}
      </div>
      <div className="composer-wrap"><div className="composer">{mentionMenuOpen && group.length > 0 && <div className="mention-suggestions" role="listbox">{mentionCandidates.length ? mentionCandidates.map((item, index) => <button className={index === mentionActiveIndex ? "active" : ""} key={item.id} onMouseDown={(event) => { event.preventDefault(); chooseMention(item); }}><span>{item.avatar_data ? <img src={item.avatar_data} alt="" /> : item.name.slice(0, 1)}</span><strong>{item.name}</strong></button>) : <div className="mention-empty">没有匹配的群成员</div>}</div>}<textarea ref={composerRef} value={text} onChange={(event) => updateComposerText(event.target.value)} onKeyDown={handleComposerKeyDown} placeholder={"和" + chatTitle + "说点什么..."} rows={1} /><div className="composer-tools"><div className="emoji-tool"><button type="button" className="emoji-button" aria-label="选择表情" onClick={() => setEmojiPickerOpen((open) => !open)}>☻</button>{emojiPickerOpen && <div className="emoji-picker" role="dialog" aria-label="表情选择器">{quickEmojis.map((emoji) => <button type="button" key={emoji} onClick={() => insertEmoji(emoji)} aria-label={"插入 " + emoji}>{emoji}</button>)}</div>}<span>{loading && !activeFriend ? "发送新问题会停止上一条回答" : "Shift + Enter 换行"}</span></div><button className="send-button" onClick={send} disabled={!text.trim()}>↑</button></div></div><div className="disclaimer">AI 可能会犯错。角色共演仅供娱乐与创作使用。</div></div>
      </>}
    </section> : workspaceView === "contacts" ? <section className="contact-detail">{selectedContact ? renderCharacterProfile(selectedContact) : <div className="blank-chat" />}</section> : workspaceView === "announcements" ? <section className="community-page"><header className="community-header"><div><div className="eyebrow">平台动态</div><h1>公告</h1></div><span>只有管理员可以发布</span></header><div className="community-feed"><div className="announcement-favorite-notice" role="status" aria-live="polite">{favoriteNotice}</div>{isAdmin && <section className="community-composer announcement-composer"><strong>发布新公告</strong><input value={announcementTitle} onChange={(event) => setAnnouncementTitle(event.target.value)} placeholder="公告标题" maxLength={80} /><textarea value={announcementContent} onChange={(event) => setAnnouncementContent(event.target.value)} placeholder="填写公告内容…" rows={4} />{announcementError && <div className="auth-error">{announcementError}</div>}<button onClick={publishAnnouncement} disabled={!announcementTitle.trim() || !announcementContent.trim()}>发布公告</button></section>}<div className="announcement-list-scroll" role="region" aria-label="已发布公告" tabIndex={0}>{announcements.length ? sortAnnouncements(announcements).map((item) => <article className="announcement-card" id={"announcement-" + item.id} key={item.id}>{renderAnnouncementActions(item)}<div className="community-author"><span className="community-avatar">{item.avatar_data ? <img src={item.avatar_data} alt="管理员头像" /> : (item.display_name || item.email || "管").slice(0, 1)}</span><div><strong>{item.display_name || item.email.split("@")[0]}</strong><small>管理员 · {communityTime(item.created_at)}</small></div></div><h2>{item.title}</h2><p>{item.content}</p></article>) : <div className="community-empty">暂时没有公告</div>}</div></div></section> : <section className="community-page forum-page"><header className="community-header"><div><div className="eyebrow">角色社区</div><h1>论坛</h1></div><span>所有用户都可以发布</span></header><div className="community-feed"><section className="community-composer forum-composer"><div className="community-author"><span className="community-avatar">{avatar ? <img src={avatar} alt="我的头像" /> : (displayName || userEmail || "我").slice(0, 1)}</span><strong>{displayName || userEmail.split("@")[0] || "用户"}</strong></div><textarea value={forumContent} onChange={(event) => setForumContent(event.target.value)} placeholder="分享此刻的想法、角色讨论或创作…" rows={4} />{forumImage && <div className="forum-image-preview"><img src={forumImage} alt="帖子图片预览" /><button onClick={() => setForumImage("")}>×</button></div>}{forumError && <div className="auth-error">{forumError}</div>}<div className="forum-compose-actions"><label>▧ 图片<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => chooseForumImage(event.target.files?.[0])} /></label><button onClick={publishForumPost} disabled={!forumContent.trim() && !forumImage}>发布</button></div></section><div className="forum-list-scroll" role="region" aria-label="已发布帖子" tabIndex={0}>{forumPosts.length ? forumPosts.map((item) => <article className="forum-post" id={"forum-post-" + item.id} key={item.id}><div className="community-author"><span className="community-avatar">{item.avatar_data ? <img src={item.avatar_data} alt={item.display_name + "头像"} /> : (item.display_name || item.email || "用").slice(0, 1)}</span><div><strong>{item.display_name || item.email.split("@")[0]}</strong><small>{communityTime(item.created_at)}</small></div></div><div className="forum-post-body" tabIndex={0} aria-label="帖子内容">{item.content && <p>{item.content}</p>}{item.image_data && <img className="forum-post-image" src={item.image_data} alt="帖子配图" />}{openCommentsPostId === item.id && <section className="forum-comments"><div className="forum-comment-list">{(commentsByPost[item.id] || []).length ? (commentsByPost[item.id] || []).map((comment) => <div className="forum-comment" key={comment.id}><span className="community-avatar">{comment.avatar_data ? <img src={comment.avatar_data} alt="" /> : (comment.display_name || comment.email || "用").slice(0, 1)}</span><div><strong>{comment.display_name || comment.email.split("@")[0]}</strong><small>{communityTime(comment.created_at)}</small><p>{comment.content}</p>{(isAdmin || comment.user_id === userId) && <button className="community-delete-button comment-delete-button" onClick={() => deleteForumComment(item, comment)}>删除</button>}</div></div>) : <div className="forum-comment-empty">还没有评论，来发表第一条吧</div>}</div><div className="forum-comment-composer"><input value={commentDrafts[item.id] || ""} onChange={(event) => setCommentDrafts((old) => ({ ...old, [item.id]: event.target.value }))} onKeyDown={(event) => { if (event.key === "Enter") publishForumComment(item); }} placeholder="写下你的评论…" maxLength={1000} /><button onClick={() => publishForumComment(item)} disabled={!(commentDrafts[item.id] || "").trim()}>发送</button></div></section>}</div><div className="forum-post-actions">
<button className={item.liked_by_me ? "liked" : ""} title={item.liked_by_me ? "取消喜欢" : "喜欢"} aria-label={item.liked_by_me ? "取消喜欢" : "喜欢"} aria-pressed={!!item.liked_by_me} onClick={() => toggleForumLike(item)}><SkinImage src="/forum-like.png" alt="" />{Number(item.like_count || 0) > 0 && <span className="forum-action-count">{item.like_count}</span>}</button>
<button title="查看评论" aria-label="查看评论" onClick={() => openForumPostDetail(item)}><SkinImage src="/forum-comment.png" alt="" />{Number(item.comment_count || 0) > 0 && <span className="forum-action-count">{item.comment_count}</span>}</button>
<button title={shareNoticePostId === item.id ? "链接已复制" : "分享"} aria-label={shareNoticePostId === item.id ? "链接已复制" : "分享"} onClick={() => shareForumPost(item)}><SkinImage src="/forum-share.png" alt="" />{shareNoticePostId === item.id && <span className="forum-action-count" role="status">✓</span>}</button>
{(isAdmin || item.user_id === userId) && <button title="删除帖子" aria-label="删除帖子" onClick={() => deleteForumPost(item)}><SkinImage src="/forum-delete.png" alt="" /></button>}
</div></article>) : <div className="community-empty">还没有帖子，来发布第一条吧</div>}</div></div></section>}

    {workspaceView === "forum" && detailedForumPost && <ForumPostDetail
      post={detailedForumPost}
      comments={commentsByPost[detailedForumPost.id] || []}
      loading={commentsLoadingPostId === detailedForumPost.id}
      loadError={commentsErrorByPost[detailedForumPost.id] || ""}
      actionError={forumError}
      draft={commentDrafts[detailedForumPost.id] || ""}
      currentUserId={userId}
      isAdmin={isAdmin}
      formatTime={communityTime}
      onBack={() => { setOpenCommentsPostId(""); setForumError(""); }}
      onRetry={() => openForumPostDetail(detailedForumPost)}
      onDraftChange={(value) => setCommentDrafts((old) => ({ ...old, [detailedForumPost.id]: value }))}
      onSubmit={(parentId) => publishForumComment(detailedForumPost, parentId)}
      onDeleteComment={(comment) => deleteForumComment(detailedForumPost, comment)}
    />}

    {workspaceView === "game" && <section className="game-page"><header className="game-header"><div><div className="eyebrow">角色共演 · 情景演绎</div><h1>{gameStarted ? selectedGame.title : "剧本杀游戏厅"}</h1></div>{gameStarted && <button onClick={leaveGame}>结束本局</button>}</header>{!gameStarted ? <div className="game-lobby"><section className="game-intro"><span>◇</span><div><strong>情景演绎</strong><p>选择剧本与参与角色，让每位角色依照既有设定进入故事、搜证并共同推理。</p></div></section><div className="game-layout"><section className="game-script-list"><div className="game-section-head"><strong>选择剧本</strong><small>3 个场景</small></div>{gameScripts.map((script) => <button className={selectedGame.id === script.id ? "selected" : ""} key={script.id} onClick={() => { setSelectedGameId(script.id); setGameStarted(false); setGameStageIndex(0); setGameClues([]); setGameLog([]); }}><span>✦</span><div><strong>{script.title}</strong><small>{script.subtitle}</small></div></button>)}</section><section className="game-brief"><div className="game-brief-top"><span className="game-symbol">{selectedGame.title.slice(0, 1)}</span><div><span className="game-kicker">本局剧本</span><h2>{selectedGame.title}</h2><small>{selectedGame.subtitle}</small></div></div><p>{selectedGame.setting}</p><div className="game-objective"><strong>本局目标</strong><span>{selectedGame.objective}</span></div><div className="game-role-tags">{selectedGame.roles.map((role) => <span key={role}>{role}</span>)}</div></section><section className="game-cast"><div className="game-section-head"><div><strong>选择参与角色</strong><small>至少选择 2 位角色</small></div><em>{gameCast.length} / {characters.length}</em></div><div className="game-cast-list">{characters.length ? characters.map((character) => <button className={gameCastIds.includes(character.id) ? "selected" : ""} key={character.id} onClick={() => toggleGameCast(character.id)}><span className="avatar plum">{character.avatar_data ? <img src={character.avatar_data} alt="" /> : character.name.slice(0, 1)}</span><span><strong>{character.name}</strong><small>{character.mode === "existing" ? "已有角色" : "原创角色"}</small></span><i>{gameCastIds.includes(character.id) ? "✓" : "＋"}</i></button>) : <div className="game-no-cast">请先在通讯录中添加至少两位角色。</div>}</div><button className="game-start-button" disabled={gameCast.length < 2} onClick={startGame}>开始情景演绎</button></section></div></div> : <div className="game-session"><aside className="game-case"><div className="game-case-label">案件进度</div>{selectedGame.stages.map((stage, index) => <div className={index === gameStageIndex ? "active" : index < gameStageIndex ? "done" : ""} key={stage.title}><i>{index < gameStageIndex ? "✓" : index + 1}</i><span>{stage.title}</span></div>)}<div className="game-case-divider" /><div className="game-case-label">参与角色</div>{gameCast.map((character) => <div className="game-cast-mini" key={character.id}><span className="avatar plum">{character.avatar_data ? <img src={character.avatar_data} alt="" /> : character.name.slice(0, 1)}</span><strong>{character.name}</strong></div>)}</aside><main className="game-stage"><div className="game-stage-label">{currentGameStage.title}</div><h2>{selectedGame.title}</h2><p>{currentGameStage.text}</p><div className="game-stage-actions"><button className="clue" onClick={collectGameClue} disabled={gameClues.includes(currentGameStage.clue)}>{gameClues.includes(currentGameStage.clue) ? "已获得本幕线索" : "⌕ 搜查现场"}</button><button onClick={() => setGameLog((log) => log.concat("你邀请所有角色围绕当前线索发表看法。"))}>◌ 询问同伴</button><button onClick={advanceGameStage}>{gameStageIndex >= selectedGame.stages.length - 1 ? "◇ 进入推理" : "继续下一幕 →"}</button></div><div className="game-log"><strong>演绎记录</strong>{gameLog.map((entry, index) => <p key={index}>{entry}</p>)}</div></main><aside className="game-clues"><div className="game-section-head"><strong>线索册</strong><small>{gameClues.length} / {selectedGame.stages.length}</small></div>{gameClues.length ? gameClues.map((clue, index) => <div className="game-clue" key={clue}><span>{index + 1}</span><p>{clue}</p></div>) : <div className="game-clue-empty">点击“搜查现场”获取本幕线索。</div>}<div className="game-rule">角色将始终依据创建时的既有设定参与演绎。</div></aside></div>}</section>}
{settingsMenu && !settingsDetail && <section className="settings-popover" aria-label="设置"><header className="settings-page-head"><div><div className="eyebrow">个人偏好</div><h1>设置</h1><p>管理界面风格、提醒与账户安全。</p></div></header><button type="button" className="settings-card settings-favorites-card settings-interface-card" onClick={() => { setSettingsMenu(false); setSettingsDetail("interface"); }}><span><strong>界面切换</strong><small>选择你偏好的工作区样式</small></span><b aria-hidden="true">&gt;</b></button><section className="settings-card"><div><strong>消息提醒</strong><small>{messageReminder ? "新消息会显示提醒" : "新消息提醒已关闭"}</small></div><button className={"settings-switch " + (messageReminder ? "on" : "")} aria-pressed={messageReminder} onClick={() => { const next = !messageReminder; setMessageReminder(next); if (next && "Notification" in window && Notification.permission === "default") Notification.requestPermission(); }}><i /></button></section><section className="settings-card settings-password"><div><strong>密码修改</strong><small>可使用原密码或邮箱验证码验证身份</small></div><button className="settings-action" onClick={() => { setPasswordPanel((open) => !open); setPasswordError(""); setPasswordNotice(""); }}>{passwordPanel ? "收起" : "修改密码"}</button>{passwordPanel && <div className="settings-password-form"><div className="settings-choice"><button className={passwordMethod === "current" ? "selected" : ""} onClick={() => setPasswordMethod("current")}>原密码验证</button><button className={passwordMethod === "email" ? "selected" : ""} onClick={() => setPasswordMethod("email")}>邮箱验证</button></div>{passwordMethod === "current" ? <input type="password" value={currentPasswordDraft} onChange={(event) => setCurrentPasswordDraft(event.target.value)} placeholder="输入原密码" autoComplete="current-password" /> : <div className="settings-code-row"><input value={passwordCodeDraft} onChange={(event) => setPasswordCodeDraft(event.target.value)} placeholder="输入 6 位邮箱验证码" inputMode="numeric" /><button onClick={sendPasswordChangeCode} disabled={sendingPasswordCode}>{sendingPasswordCode ? "发送中" : "获取验证码"}</button></div>}<input type="password" value={newPasswordDraft} onChange={(event) => setNewPasswordDraft(event.target.value)} placeholder="设置至少 8 位的新密码" autoComplete="new-password" />{passwordError && <div className="auth-error">{passwordError}</div>}{passwordNotice && <div className="auth-notice">{passwordNotice}</div>}<button className="settings-save-password" onClick={submitPasswordChange} disabled={!newPasswordDraft || (passwordMethod === "current" ? !currentPasswordDraft : !passwordCodeDraft)}>确认修改</button></div>}</section><button type="button" className="settings-card settings-favorites-card" onClick={() => { setSettingsMenu(false); setSettingsDetail("favorites"); }}><span><strong>☆ 收藏</strong><small>查看已收藏的内容</small></span><b aria-hidden="true">&gt;</b></button><button type="button" className="settings-card settings-favorites-card" onClick={() => { setSettingsMenu(false); setSettingsDetail("likes"); }}><span><strong>♡ 喜欢</strong><small>查看喜欢的帖子</small></span><b aria-hidden="true">&gt;</b></button>{isAdmin && <AdminOverviewCard onOpen={() => { setSettingsMenu(false); setSettingsDetail("admin"); }} />}</section>}
    {settingsDetail && settingsDetail !== "likes" && settingsDetail !== "interface" && (settingsDetail !== "admin" || isAdmin) && <SettingsDetailPage page={settingsDetail} onBack={() => { setSettingsDetail(null); setSettingsMenu(true); }} favoriteIds={announcementFavorites} announcements={announcements} favoritesLoading={favoritesLoading} favoritesError={favoritesError} onOpenAnnouncement={openFavoriteAnnouncement} onRemoveFavorite={toggleAnnouncementFavorite} storyFavoriteIds={storyFavorites} stories={hallStories} onRemoveStoryFavorite={toggleStoryFavorite} accounts={adminAccounts} />}
    {settingsDetail === "interface" && <section className="settings-detail-page settings-interface-page" aria-label="界面切换页面"><div className="settings-detail-inner"><header className="settings-detail-header"><button type="button" className="settings-detail-back" onClick={() => { setSettingsDetail(null); setSettingsMenu(true); }}>← 返回设置</button></header><SiteSkinPicker /></div></section>}
    {settingsDetail === "likes" && <LikedPostsPage key={userId} apiBase={API_BASE_URL} userId={userId} onOpenPost={openLikedPost} onBack={() => { setSettingsDetail(null); setSettingsMenu(true); }} />}
    {friendPanel && <div className="modal-backdrop" onClick={() => setFriendPanel(false)}><section className="friend-modal" onClick={(event) => event.stopPropagation()}><div className="friend-modal-content"><header><h2>添加朋友</h2><button aria-label="关闭添加朋友" onClick={() => setFriendPanel(false)}>×</button></header><div className="friend-search-row"><div><span>⌕</span><input autoFocus value={friendQuery} onChange={(event) => setFriendQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") searchFriendAccount(); }} placeholder="输入对方的用户 ID 或邮箱" /></div><button onClick={searchFriendAccount} disabled={!friendQuery.trim() || friendSearching}>{friendSearching ? "搜索中" : "搜索"}</button></div><div className="friend-modal-scroll">{friendError && <div className="friend-search-error">{friendError}</div>}{friendResult && <div className="friend-search-result"><span className="friend-result-avatar">{friendResult.avatar_data ? <img src={friendResult.avatar_data} alt={friendResult.display_name + "头像"} /> : (friendResult.display_name || friendResult.email).slice(0, 1).toUpperCase()}</span><div><strong>{friendResult.display_name || friendResult.email.split("@")[0]}</strong><small>{friendResult.email}</small><small>ID：{friendResult.id}</small></div><button onClick={addFriendAccount} disabled={friendResult.is_friend || friendResult.request_status === "pending"}>{friendResult.is_friend ? "已添加" : (friendResult.request_status === "pending" ? "等待同意" : "申请添加")}</button></div>}<div className="incoming-friend-requests"><div className="friend-request-title"><strong>收到的好友申请</strong><span>{incomingFriendRequests.length}</span></div>{incomingFriendRequests.length ? incomingFriendRequests.map((request) => <div className="friend-request-item" key={request.id}><span className="friend-result-avatar">{request.avatar_data ? <img src={request.avatar_data} alt={request.display_name + "头像"} /> : (request.display_name || request.email).slice(0, 1).toUpperCase()}</span><div><strong>{request.display_name || request.email.split("@")[0]}</strong><small>{request.email}</small></div><button onClick={() => respondFriendRequest(request, "reject")}>拒绝</button><button className="accept" onClick={() => respondFriendRequest(request, "accept")}>同意</button></div>) : <div className="friend-request-empty">暂无新的好友申请</div>}</div></div></div></section></div>}
    {historyPanel && <div className="modal-backdrop" onClick={() => setHistoryPanel(false)}><section className="chat-history-modal" onClick={(event) => event.stopPropagation()}><div className="chat-history-head"><div><div className="eyebrow">聊天记录</div><h2>查找与 {chatTitle} 的聊天</h2></div><button onClick={() => setHistoryPanel(false)}>×</button></div><div className="chat-history-search"><span>⌕</span><input autoFocus value={historyQuery} onChange={(event) => setHistoryQuery(event.target.value)} placeholder="输入关键词查找全部聊天记录" /></div><div className="chat-history-results">{filteredHistory.length ? filteredHistory.map((message, index) => <div className={"chat-history-item " + message.role} key={message.time + index}><div><strong>{message.role === "user" ? "你" : chatTitle}</strong><span>{message.time}</span></div><p>{message.content}</p></div>) : <div className="empty-chat-history">{historyQuery ? "没有找到相关聊天记录" : "当前没有聊天记录"}</div>}</div></section></div>}
    {characterProfilePanel && activeCharacter && <section className="character-profile-panel decorated-character-panel" aria-label="角色资料"><div className="character-dialog-frame">{renderCharacterProfile(activeCharacter, true)}</div></section>}
    {avatarEditingCharacter && <CharacterAvatarDialog name={avatarEditingCharacter.name} avatar={avatarEditingCharacter.avatar_data} onClose={() => setAvatarEditingCharacter(null)} onSave={value => saveCharacterAvatar(avatarEditingCharacter, value)} />}
    {backgroundEditorOpen && <CharacterAvatarDialog kind="background" name={chatTitle} avatar={chatBackground} onClose={() => setBackgroundEditorOpen(false)} onSave={saveChatBackground} />}
    {friendProfilePanel && <section className="character-profile-panel friend-profile-panel decorated-friend-panel" aria-label="好友资料"><div className="friend-dialog-frame">{renderFriendProfile(friendProfilePanel, true)}</div></section>}
    {characterError && panel && <div className="character-error-toast">{characterError}</div>}
    {profilePanel && <AccountProfilePage name={profileName} avatar={profileAvatar} email={userEmail} userId={userId} isAdmin={isAdmin} error={profileError} onNameChange={setProfileName} onAvatarChange={chooseAvatar} onSave={saveProfile} onBack={() => setProfilePanel(false)} onLogout={logoutAccount} />}

    {panel && <div className="modal-backdrop" onClick={() => setPanel(false)}><aside className="settings-panel role-modal" onClick={function (e) { e.stopPropagation(); }}><div className="role-dialog-content"><div className="settings-head"><div><div className="eyebrow">添加朋友 · 角色设定</div><h2>让 AI 成为谁？</h2></div><button aria-label="关闭角色设定" onClick={() => setPanel(false)}>×</button></div><div className="role-dialog-scroll"><div className="mode-toggle"><button className={mode === "original" ? "selected" : ""} onClick={() => setMode("original")}>原创角色<span>由你定义一切</span></button><button className={mode === "existing" ? "selected" : ""} onClick={() => setMode("existing")}>已有角色<span>从网络了解角色</span></button></div><label>角色名字<input value={name} onChange={function (e) { setName(e.target.value); }} placeholder="例如：暮鸦" /></label>{mode === "existing" ? <><div className="source-fields"><label>种类<select value={sourceCategory} onChange={(event) => { setSourceCategory(event.target.value); if (event.target.value !== "小说") setAuthor(""); setSearched(false); setCharacterError(""); }}><option value="">请选择角色种类</option><option value="真人">真人</option><option value="游戏">游戏</option><option value="动漫">动漫</option><option value="小说">小说</option><option value="电视剧">电视剧</option></select></label><label>{sourceCategory === "真人" ? "公司名称" : "来源"}<input value={source} onChange={function (e) { setSource(e.target.value); setSearched(false); }} placeholder={sourceCategory === "真人" ? "请填写所属公司，例如：某某娱乐" : "例如：原神、王者荣耀"} /></label>{sourceCategory === "小说" && <label>作者<input value={author} onChange={(event) => { setAuthor(event.target.value); setSearched(false); }} placeholder="请填写小说作者" /></label>}</div><button className="search-button" onClick={searchCharacter} disabled={!name || !sourceCategory || !source || (sourceCategory === "小说" && !author)}>⌕ {searched ? "已完成检索" : "检索角色资料"}</button><div className="info-card"><span>✦</span><p>{sourceCategory === "真人" ? (searched ? "已按姓名和公司联合检索公开资料；AI 会综合可核验的网络信息模拟其公开形象。" : "请填写公司名称用于区分同名人物；检索和演绎只采用姓名与公司均匹配的公开资料。") : (sourceCategory === "小说" ? (searched ? "已按小说名、作者和角色名联合检索原著资料，AI 将依据原著中的人物描写、对白、性格与特征演绎。" : "请填写小说名与作者；AI 只依据该作者原著中的角色形象、说话方式、性格和特征演绎。") : (searched ? "已按填写的来源检索该角色的官方设定、剧情和台词，并据此理解其说话方式、性格与形象。" : "AI 会依据你填写的作品来源，检索并核验该角色在原作中的剧情、台词、说话方式、性格与形象。"))}</p></div></> : <><label>角色性格与定位<textarea value={traits} onChange={function (e) { setTraits(e.target.value); }} placeholder="描述角色的性格、说话方式、做事习惯，以及你希望 TA 如何与你互动..." rows={5} /><span className="char-count">{traits.length} / 500</span></label><div className="suggestions"><span>快速添加</span><button onClick={() => addTrait("温柔但有边界感")}>温柔但有边界感</button><button onClick={() => addTrait("毒舌幽默")}>毒舌幽默</button><button onClick={() => addTrait("沉稳可靠")}>沉稳可靠</button></div></>}{mode === "existing" && <><button className="advanced" onClick={() => setAdvancedOpen(!advancedOpen)}><span>高级设定 <em>可选</em></span><span>{advancedOpen ? "⌃" : "⌄"}</span></button>{advancedOpen && <div className="advanced-panel"><p>选择角色演绎时是否接受二创性格及形象。默认仅采用官方设定。</p><label className={"adaptation-option " + (adaptationMode === "official" ? "selected" : "")}><input type="radio" name="adaptation" checked={adaptationMode === "official"} onChange={() => setAdaptationMode("official")} /><span><strong>只接受官方角色设定</strong><small>以官方设定为准；资料不足时结合该角色的官方剧情、故事和台词丰富形象。</small></span></label><label className={"adaptation-option " + (adaptationMode === "fan" ? "selected" : "")}><input type="radio" name="adaptation" checked={adaptationMode === "fan"} onChange={() => setAdaptationMode("fan")} /><span><strong>接受其他二创形象设定</strong><small>使用可检索的二创出处，或由你直接提供角色设定。</small></span></label>{adaptationMode === "fan" && <div className="fan-settings"><label>二创形象出处<input value={fanSource} onChange={(e) => setFanSource(e.target.value)} placeholder="作品、作者或可检索的网址/名称" /></label><div className="field-divider">或</div><label>直接填写二创设定<textarea value={fanSetting} onChange={(e) => setFanSetting(e.target.value)} placeholder="填写二创角色的性格、形象和行为方式..." rows={4} /></label><div className="official-base"><span>是否需要以官方设定为基础？</span><div><button className={useOfficialBase ? "selected" : ""} onClick={() => setUseOfficialBase(true)}>需要</button><button className={!useOfficialBase ? "selected" : ""} onClick={() => setUseOfficialBase(false)}>不需要</button></div></div></div>}</div>}</>}</div><button className="save-button" onClick={saveCharacter}>{saved ? "✓ 设定已保存" : "保存角色并添加"}</button><p className="settings-foot">角色会出现在左侧联系人列表中，创建两个角色后即可发起群聊。</p></div></aside></div>}
    {panel && mode === "existing" && (researching || researchProfile || researchNeed) && <div className="modal-backdrop research-backdrop"><section className="research-dialog"><button className="research-close" onClick={() => setResearchGuidance("")}>×</button><div className="eyebrow">角色资料核验</div><h2>{researching ? "正在阅读角色资料" : researchProfile ? "请确认角色档案" : researchNeed === "unverified" ? "无法确认角色档案" : "需要补充阅读材料"}</h2>{researching ? <p className="research-wait">模型正在依据“{source}”{author ? "（" + author + "）" : ""}检索并阅读角色资料，请稍候…</p> : researchProfile ? <><p className="research-hint">请核对生平、性格、关系和说话习惯；确认后才可以保存角色。</p><pre className="research-profile-text">{researchProfile}</pre><label className="research-confirm"><input type="checkbox" checked={researchConfirmed} onChange={(event) => setResearchConfirmed(event.target.checked)} />我已阅读并确认以上角色档案无误</label><button className="research-done" disabled={!researchConfirmed} onClick={() => setResearchGuidance("")}>确认档案</button></> : <><p className="research-hint">{researchGuidance}</p>{researchNeed === "unverified" ? <div className="research-exit"><p>若退出，本次角色不会被录入，也不会保留任何待确认档案。</p><button className="research-done" onClick={() => { setPanel(false); setSearched(false); setResearchNeed(""); setResearchGuidance(""); setResearchProfile(""); setResearchKey(""); setResearchConfirmed(false); }}>确认退出，不录入角色</button><button className="research-return" onClick={() => { setResearchNeed(""); setResearchGuidance(""); }}>返回修改资料</button></div> : <>{researchNeed === "novel-file" && <><label className="research-material">上传小说原文（TXT / MD）<input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={(event) => chooseReferenceFile(event.target.files?.[0])} /></label><div className="research-material-divider">或提供可访问的小说/章节链接</div><label className="research-material">小说或章节访问链接<input value={referenceUrl} onChange={(event) => setReferenceUrl(event.target.value)} placeholder="https://…" /></label></>}{researchNeed === "source-link" && <label className="research-material">作品或角色资料访问链接<input value={referenceUrl} onChange={(event) => setReferenceUrl(event.target.value)} placeholder="https://…" /></label>}{researchNeed === "game-profile" && <label className="research-material">角色定位、生平与性格<textarea value={referenceText} onChange={(event) => setReferenceText(event.target.value)} placeholder="定位、阵营/身份、主要经历、性格与说话方式…" rows={5} /></label>}<button className="research-done" onClick={searchCharacter}>补充后重新检索</button></>}</>}</section></div>}
    {groupPanel && <div className="modal-backdrop" onClick={() => { setGroupPanel(false); setEditingGroupKey(""); }}><section className="group-modal" onClick={function (e) { e.stopPropagation(); }}><div className="group-left"><div className="group-title"><h2>{editingGroupKey ? "添加群成员" : "发起群聊"}</h2><span>{selectedIds.length} / {characters.length} 已选择</span></div><div className="group-search">⌕ <input placeholder="搜索联系人" aria-label="搜索群聊联系人" value={groupSearch} onChange={event => setGroupSearch(event.target.value)} /></div><div className="group-list">{characters.filter(item => item.name.toLocaleLowerCase().includes(groupSearch.trim().toLocaleLowerCase())).map(function (item) { return <button className={"group-contact " + (selectedIds.includes(item.id) ? "checked" : "")} key={item.id} onClick={() => toggleSelection(item.id)}><span className="check">{selectedIds.includes(item.id) ? "✓" : ""}</span><div className="avatar plum">{item.name.slice(0, 1)}</div><strong>{item.name}</strong></button>; })}</div></div><div className="group-right"><div className="group-title"><h2>{editingGroupKey ? "添加群成员" : "发起群聊"}</h2><span>{selectedIds.length >= 2 ? "已选择 " + selectedIds.length + " 个角色" : "请选择至少 2 个角色"}</span></div><div className="selected-list">{characters.filter(function (item) { return selectedIds.includes(item.id); }).map(function (item) { return <div className="selected-character" key={item.id}><div className="avatar plum">{item.name.slice(0, 1)}</div><span>{item.name}</span><button onClick={() => toggleSelection(item.id)}>×</button></div>; })}</div><div className="group-actions"><button className="cancel-button" onClick={() => { setGroupPanel(false); setEditingGroupKey(""); }}>取消</button><button className="finish-button" disabled={selectedIds.length < 2} onClick={finishGroup}>完成</button></div></div></section></div>}
    {workspaceView === "game" && gameInviteStep !== "lobby" && <section className="game-invitation" aria-label="游戏邀请函">{gameInviteStep === "envelope" ? <button className="game-envelope" onClick={() => setGameInviteStep("letter")} aria-label="打开游戏邀请信"><img src="/game-invitation-envelope-canvas.png?v=restored-original" alt="紫鸢花装饰的游戏邀请信封" /></button> : <article className="game-letter"><SkinImage src="/game-invitation-letter-full.png" alt="尊敬的冒险家游戏邀请信" /><button className="game-ready" onClick={() => setGameInviteStep("lobby")} aria-label="已准备，进入游戏厅" /><button className="game-think" onClick={() => setGameInviteStep("envelope")} aria-label="再想想，返回信封" /></article>}</section>}
    {workspaceView === "game" && gameInviteStep === "lobby" && !gameCreationOpen && !readingStory && <StoryHallCanvas>
      <header className="story-search"><span>⌕</span><input value={gameStoryQuery} onChange={event => setGameStoryQuery(event.target.value)} placeholder="搜索故事名称" aria-label="搜索故事名称" /></header>
      <section className="story-ranking"><div className="story-section-heading"><div><span>故事排行榜</span><small>按热度排序</small></div><em>TOP 3</em></div><div className="story-ranking-list">{rankedStories.map((story, index) => <button type="button" key={story.id} onClick={() => setReadingStory(story)}><b>{index + 1}</b><span>{story.title}<small>热度 {story.heat || 0}</small></span></button>)}{!publishedStories.length && <p className="story-ranking-empty">暂无已发布故事</p>}</div></section>
      <main className="story-feed"><div className="story-feed-head"><div><strong>全部故事</strong><small>{publicationError || (gameStoryQuery ? "搜索结果" : "最新发布在最上方")}</small></div><span>{visibleGameStories.length} 个故事</span></div>
        <div className="story-card-scroll" tabIndex={0} aria-label="故事卡片列表">{visibleGameStories.length ? visibleGameStories.map((story, index) => <StoryHallCard key={story.id} story={story} index={index} userId={userId} saved={!!story.favorited} onOpen={setReadingStory} onFavorite={() => toggleStoryFavorite(story.id)} onVote={vote => updateStoryEngagement(story.id, { vote })} pending={!!engagementBusy[story.id]} />) : <div className="story-empty">{gameStoryQuery ? "没有找到相符的故事" : publicationError || "暂无已发布故事，开始创作你的第一篇故事吧"}</div>}</div>
      </main><footer className="story-creator-entry"><div><strong>创作入口</strong><small>写下你的故事，邀请角色共同演绎。</small></div><button type="button" onClick={() => setGameCreationOpen(true)} aria-label="开始创作">开始创作</button></footer>
    </StoryHallCanvas>}
    {workspaceView === "game" && readingStory && <StoryGamePage key={userId + ":" + readingStory.id} storyId={readingStory.id} userId={userId} onBack={() => setReadingStory(null)} />}
    {workspaceView === "game" && gameInviteStep === "lobby" && gameCreationOpen && <StoryAuthorPage userId={userId} characters={characters} onPublishStory={async (id, data) => { const story = await publishStory(API_BASE_URL, localStorage.getItem("role_coplay_token") || "", id, data); setPublishedStories(old => [story, ...old.filter(item => item.id !== story.id)]); }} onPublished={() => { setGameStoryQuery(""); setGameCreationOpen(false); }} onAddToChatLibrary={async (name, traits) => { const added: Character = await addStoryCharacterToChatLibrary(API_BASE_URL, localStorage.getItem("role_coplay_token") || "", name, traits); setCharacters(old => [added, ...old.filter(item => item.id !== added.id)]); return added; }} onBack={() => setGameCreationOpen(false)} />}
    <button className="rail-account-avatar" onClick={() => { if (profilePanel) setProfilePanel(false); else void openProfile(); }} title={profilePanel ? "返回工作区" : "打开个人资料"} aria-label={profilePanel ? "返回工作区" : "打开个人资料"} aria-expanded={profilePanel}>{avatar ? <img src={avatar} alt="用户头像" /> : (displayName || userEmail || "用").slice(0, 1).toUpperCase()}</button>
  </main></AuthGate>;
}
