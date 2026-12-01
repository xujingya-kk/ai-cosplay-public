import { purpleDreamAssets } from "./skins/purple-dream-assets";

export type SiteSkin = {
  id: string;
  name: string;
  description: string;
  preview: string;
  assets: Record<string, string>;
  colors: Record<string, string>;
};

export const DEFAULT_SKIN_ID = "purple-dream";
export const SITE_SKINS: readonly SiteSkin[] = [{
  id: DEFAULT_SKIN_ID,
  name: "花镜",
  description: "紫色花境与蝴蝶装饰，统一页面背景、卡片、弹窗和图标。",
  preview: purpleDreamAssets["forum-scene"],
  assets: purpleDreamAssets,
  colors: { ink: "#262331", muted: "#9692a5", line: "#eceaf1", plum: "#6552b8", cream: "#fbfaf8" },
}];

export function getSiteSkin(id?: string | null): SiteSkin {
  return SITE_SKINS.find(skin => skin.id === id) || SITE_SKINS[0];
}
export function skinPreferenceKey(userId: string) {
  return "role_coplay_site_skin_" + userId;
}
export function resolveSkinAsset(skin: SiteSkin, source: string) {
  const key = Object.keys(purpleDreamAssets).find(key => purpleDreamAssets[key as keyof typeof purpleDreamAssets] === source);
  return key ? skin.assets[key] || source : source;
}
export function skinVariables(skin: SiteSkin): Record<string, string> {
  return {
    ...Object.fromEntries(Object.entries({ ...purpleDreamAssets, ...skin.assets }).map(([key, path]) => ["--skin-" + key, `url(${JSON.stringify(path)})`])),
    ...Object.fromEntries(Object.entries(skin.colors).map(([key, value]) => ["--" + key, value])),
  };
}
