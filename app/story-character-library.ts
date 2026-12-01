export async function addStoryCharacterToChatLibrary(api: string, token: string, name: string, traits: string) {
  if (!token) throw new Error("请先登录后再加入角色聊天库。");
  if (!name.trim() || !traits.trim()) throw new Error("请先填写角色姓名和设定。");
  if (name.trim().length > 60) throw new Error("聊天库角色姓名不能超过 60 字，请先缩短姓名。");
  if (traits.trim().length > 2000) throw new Error("聊天库角色设定不能超过 2000 字，请先精简设定。");
  const response = await fetch(api + "/api/characters", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ name: name.trim(), traits: traits.trim(), mode: "original", source: "故事自创角色" }),
  });
  const data = await response.json();
  if (!response.ok || !data.character?.id) throw new Error(data.error || "加入角色聊天库失败，请稍后重试。");
  return data.character;
}
