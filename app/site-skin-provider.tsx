"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from "react";
import { getSiteSkin, resolveSkinAsset, skinPreferenceKey, skinVariables, type SiteSkin } from "./site-skins";

type SkinContext = { skin: SiteSkin; error: string; activateAccount: (id: string) => void; selectSkin: (id: string) => void };
const Context = createContext<SkinContext>({ skin: getSiteSkin(), error: "", activateAccount: () => {}, selectSkin: () => {} });

export function SiteSkinProvider({ children }: { children: ReactNode }) {
  const [skin, setSkin] = useState(getSiteSkin);
  const [error, setError] = useState("");
  const owner = useRef("");
  const activateAccount = useCallback((id: string) => {
    owner.current = id;
    setError("");
    try {
      const current = getSiteSkin(id ? localStorage.getItem(skinPreferenceKey(id)) : null);
      setSkin(current);
      if (id) localStorage.setItem(skinPreferenceKey(id), current.id);
    } catch { setSkin(getSiteSkin()); setError("皮肤偏好暂时无法保存，当前使用默认皮肤。"); }
  }, []);
  const selectSkin = useCallback((id: string) => {
    const next = getSiteSkin(id);
    setSkin(next);
    setError("");
    try { if (owner.current) localStorage.setItem(skinPreferenceKey(owner.current), next.id); }
    catch { setError("皮肤已应用，但无法保存偏好；刷新后可能恢复默认皮肤。"); }
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.siteSkin = skin.id;
    // Retire the old partial 'simple' overrides: one selection controls the whole site.
    delete root.dataset.interfaceStyle;
    const variables = skinVariables(skin);
    for (const [key, value] of Object.entries(variables)) root.style.setProperty(key, value);
    return () => { for (const key of Object.keys(variables)) root.style.removeProperty(key); };
  }, [skin]);
  return <Context.Provider value={{ skin, error, activateAccount, selectSkin }}>{children}</Context.Provider>;
}
export function useSiteSkin() { return useContext(Context); }
export function SkinImage({ src, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const { skin } = useSiteSkin();
  return <img {...props} src={typeof src === "string" ? resolveSkinAsset(skin, src) : src} />;
}
