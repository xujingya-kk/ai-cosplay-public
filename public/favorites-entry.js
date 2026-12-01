(() => {
  const favoriteKey = "role_coplay_announcement_favorites_";

  function getFavoriteIds() {
    const ids = new Set();
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith(favoriteKey)) continue;
      try {
        const values = JSON.parse(localStorage.getItem(key) || "[]");
        if (Array.isArray(values)) values.forEach((id) => typeof id === "string" && ids.add(id));
      } catch {}
    }
    return ids;
  }

  async function openFavorites() {
    const overlay = document.createElement("div");
    overlay.className = "favorites-overlay";
    overlay.innerHTML = '<section class="favorites-panel" role="dialog" aria-modal="true" aria-label="收藏"><header><div><span>个人收藏</span><h2>收藏</h2></div><button type="button" aria-label="关闭">×</button></header><div class="favorites-list">正在加载收藏内容…</div></section>';
    const close = () => overlay.remove();
    overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
    overlay.querySelector("button")?.addEventListener("click", close);
    document.body.appendChild(overlay);

    const list = overlay.querySelector(".favorites-list");
    const ids = getFavoriteIds();
    if (!ids.size) { list.textContent = "暂时没有收藏的公告。"; return; }
    try {
      const token = localStorage.getItem("role_coplay_token") || "";
      const response = await fetch("/api/announcements", { headers: { Authorization: "Bearer " + token } });
      const data = await response.json();
      const items = (data.announcements || []).filter((item) => ids.has(item.id));
      list.innerHTML = items.length ? items.map((item) => '<article><h3></h3><p></p></article>').join("") : "已收藏的公告可能已被删除。";
      if (items.length) list.querySelectorAll("article").forEach((card, index) => {
        card.querySelector("h3").textContent = items[index].title || "未命名公告";
        card.querySelector("p").textContent = items[index].content || "";
      });
    } catch { list.textContent = "收藏内容加载失败，请稍后重试。"; }
  }

  function addFavoritesEntry() {
    const password = document.querySelector(".settings-password");
    if (!password || document.querySelector(".settings-favorites-card")) return;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "settings-card settings-favorites-card";
    card.innerHTML = '<span><strong>☆ 收藏</strong><small>查看已收藏的公告</small></span><b aria-hidden="true">&gt;</b>';
    card.addEventListener("click", openFavorites);
    password.insertAdjacentElement("afterend", card);
  }

  new MutationObserver(addFavoritesEntry).observe(document.documentElement, { childList: true, subtree: true });
  addFavoritesEntry();
})();
