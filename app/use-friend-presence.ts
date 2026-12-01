"use client";
import { useEffect, useState } from "react";

export function useFriendPresence(userId: string, api: string) {
  const [snapshot, setSnapshot] = useState<{ owner: string; friends: Record<string, boolean> } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let pending = false;
    let controller: AbortController | undefined;
    async function refresh() {
      if (pending || stopped) return;
      const token = localStorage.getItem("role_coplay_token");
      if (!token || !navigator.onLine) { setSnapshot(null); return; }
      pending = true;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 10000);
      try {
        const response = await fetch(api + "/api/presence", {
          method: "POST", headers: { Authorization: "Bearer " + token },
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error("Presence unavailable");
        const data = await response.json();
        if (!data.friends || typeof data.friends !== "object" || Array.isArray(data.friends)
          || Object.values(data.friends).some(value => typeof value !== "boolean")) throw new Error("Invalid presence");
        if (!stopped) setSnapshot({ owner: userId, friends: data.friends });
      } catch { if (!stopped) setSnapshot(null); }
      finally { window.clearTimeout(timeout); pending = false; }
    }
    const offline = () => { controller?.abort(); setSnapshot(null); };
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    void refresh();
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", offline);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true; controller?.abort(); window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [userId, api]);
  return snapshot?.owner === userId ? snapshot.friends : {};
}
