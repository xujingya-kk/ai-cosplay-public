import type { Metadata } from "next";
import "./skins/purple-dream.css";
import "./site-skin-picker.css";
import { SiteSkinProvider } from "./site-skin-provider";
export const metadata: Metadata = { title: "角色共演 · AI 角色聊天", description: "创建一个角色，开始一段只属于你的对话。" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN" data-site-skin="purple-dream" suppressHydrationWarning><body><SiteSkinProvider>{children}</SiteSkinProvider></body></html>; }
