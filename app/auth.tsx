"use client";
import { createContext, FormEvent, useContext, useEffect, useState } from "react";

import { API_BASE_URL } from "./api-config";
type AuthMode = "login" | "register" | "reset";
type Account = { id: string; email: string; createdAt: string };
const AuthContext = createContext<{ user: Account; logout: () => void } | null>(null);
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthGate");
  return value;
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [checking, setChecking] = useState(true);
  const [user, setUser] = useState<Account | null>(null);
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    const token = localStorage.getItem("role_coplay_token");
    if (!token) { setChecking(false); return; }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    fetch(API_BASE_URL + "/api/auth/me", { headers: { Authorization: "Bearer " + token }, signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => {
        setUser(data.user);
        localStorage.setItem("role_coplay_user_email", data.user.email);
        localStorage.setItem("role_coplay_user_id", data.user.id);
        localStorage.setItem("role_coplay_display_name", data.user.displayName || "");
        localStorage.setItem("role_coplay_avatar", data.user.avatar || "");
        localStorage.setItem("role_coplay_is_admin", String(Boolean(data.user.isAdmin)));
        window.dispatchEvent(new Event("role-auth-changed"));
      })
      .catch(() => {
        localStorage.removeItem("role_coplay_token");
        localStorage.removeItem("role_coplay_user_email");
        localStorage.removeItem("role_coplay_user_id");
        localStorage.removeItem("role_coplay_display_name");
        localStorage.removeItem("role_coplay_avatar");
        localStorage.removeItem("role_coplay_is_admin");
      })
      .finally(() => { window.clearTimeout(timeout); setChecking(false); });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, []);

  function switchMode(next: AuthMode) { setMode(next); setError(""); setNotice(""); setPassword(""); setConfirmPassword(""); setCode(""); }
  function logout() {
    localStorage.removeItem("role_coplay_token");
    localStorage.removeItem("role_coplay_user_email");
    localStorage.removeItem("role_coplay_user_id");
    localStorage.removeItem("role_coplay_display_name");
    localStorage.removeItem("role_coplay_avatar");
    localStorage.removeItem("role_coplay_is_admin");
    setUser(null);
  }
  async function sendCode() {
    setError(""); setNotice("");
    if (!email.trim()) { setError("请先填写邮箱。"); return; }
    setSendingCode(true);
    try {
      const response = await fetch(API_BASE_URL + "/api/auth/send-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, purpose: mode === "reset" ? "account-recovery" : "register" }) });
      const data = await response.json();
      if (!response.ok) setError(data.error || "验证码发送失败。");
      else { setNotice(data.message || "验证码已发送，请查收邮箱。"); setCooldown(60); }
    } catch { setError("无法连接账户服务。"); }
    finally { setSendingCode(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    if (submitting) return;
    if (mode === "reset" && (password.length < 8 || password.length > 128)) { setError("新密码须为 8–128 位。"); return; }
    if (mode === "reset" && password !== confirmPassword) { setError("两次输入的密码不一致。"); return; }
    const endpoint = mode === "reset" ? "/api/auth/reset-password" : mode === "login" ? "/api/auth/login" : "/api/auth/register";
    const payload = mode === "reset" ? { email, code, newPassword: password } : mode === "login" ? { email, password } : { email, code, password };
    setSubmitting(true);
    try {
      const response = await fetch(API_BASE_URL + endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "操作失败，请稍后重试。"); return; }
      if (mode === "reset") { switchMode("login"); setNotice("密码已重置，请使用新密码登录。"); return; }
      localStorage.setItem("role_coplay_token", data.token);
      localStorage.setItem("role_coplay_user_email", data.user.email);
      localStorage.setItem("role_coplay_user_id", data.user.id);
      localStorage.setItem("role_coplay_display_name", data.user.displayName || "");
      localStorage.setItem("role_coplay_avatar", data.user.avatar || "");
      localStorage.setItem("role_coplay_is_admin", String(Boolean(data.user.isAdmin)));
      setUser(data.user);
      window.dispatchEvent(new Event("role-auth-changed"));
    } catch { setError("无法连接账户服务。"); }
    finally { setSubmitting(false); }
  }
  if (checking) return <div className="auth-loading">正在准备你的角色工作区…</div>;
  if (user) return <AuthContext.Provider value={{ user, logout }}>{children}</AuthContext.Provider>;
  return <main className="auth-screen"><div className="auth-orbit orbit-one" /><div className="auth-orbit orbit-two" />
    <section className={"auth-card" + (mode === "reset" ? " auth-reset-card" : "")}>
      <h1>{mode === "reset" ? "重置密码" : "进入角色共演"}</h1>
      <p className="auth-subtitle">{mode === "reset" ? "使用注册邮箱验证身份，设置新密码。" : "创建一段只属于你的对话。"}</p>
      <div className="auth-tabs">
        <button disabled={submitting || sendingCode} className={mode === "login" ? "active" : ""} onClick={() => switchMode("login")}>{mode === "reset" ? "返回登录" : "登录"}</button>
        <button disabled={submitting || sendingCode} className={mode === "register" ? "active" : ""} onClick={() => switchMode("register")}>注册账户</button>
      </div>
      <form onSubmit={submit}>
        <label>邮箱地址<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" autoComplete="email" /></label>
        {mode !== "login" && <label>邮箱验证码<div className="code-row">
          <input required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6 位验证码" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} />
          <button type="button" onClick={sendCode} disabled={sendingCode || cooldown > 0 || submitting}>{sendingCode ? "发送中" : cooldown > 0 ? cooldown + " 秒后重发" : "获取验证码"}</button>
        </div></label>}
        <label>{mode === "reset" ? "新密码" : "登录密码"}<input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode !== "login" ? "至少 8 位密码" : "请输入密码"} autoComplete={mode !== "login" ? "new-password" : "current-password"} /></label>
        {mode === "reset" && <label>确认新密码<input required type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="再次输入新密码" autoComplete="new-password" /></label>}
        {mode === "login" && <button type="button" className="auth-forgot-password" onClick={() => switchMode("reset")} disabled={submitting}>忘记密码？</button>}
        {error && <div className="auth-error" role="alert">{error}</div>}
        {notice && <div className="auth-notice" role="status">{notice}</div>}
        <button className="auth-submit" type="submit" disabled={submitting || sendingCode}>{submitting ? "处理中…" : mode === "reset" ? "重置密码" : mode === "login" ? "登录工作区" : "注册并进入"}</button>
      </form>
      <div className="auth-foot">{mode === "reset" ? "验证码 10 分钟内有效；重置后需重新登录。" : "继续使用即表示你同意角色共演的服务条款"}</div>
    </section>
  </main>;
}
