"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Icon } from "./icons";
import { btnPrimary, btnSecondary, fieldInput, fieldLabel } from "./ui";
import { supabase } from "@/lib/supabase";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Panel = "login" | "register" | "forgot";

export default function AuthScreen({
  notice,
  onNotice,
}: {
  notice?: string | null;
  onNotice?: (message: string) => void;
}) {
  const [panel, setPanel] = useState<Panel>("login");
  const [banner, setBanner] = useState<string | null>(notice ?? null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const bannerText = banner ?? notice;

  function switchPanel(next: Panel) {
    setPanel(next);
    setError("");
    setBanner(null);
    setCode("");
    setPassword("");
    setConfirm("");
    setCodeSent(false);
  }

  // 注册：signUp 发送 6 位验证码邮件；找回：resetPasswordForEmail 发送恢复验证码
  async function sendCode(): Promise<string | null> {
    const client = supabase;
    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) return "请输入有效的邮箱地址";
    if (!client) return "Supabase 未配置，请先填写 .env.local";

    if (panel === "register") {
      if (!username.trim()) return "请先填写用户名";
      if (password.length < 6) return "请先设置至少 6 位密码";
      if (password !== confirm) return "两次输入的密码不一致";

      const { data, error: signUpError } = await client.auth.signUp({
        email: trimmedEmail,
        password,
        options: { data: { username: username.trim() } },
      });
      if (signUpError) {
        return signUpError.code === "user_already_exists"
          ? "该邮箱已注册，请直接登录"
          : "验证码发送失败，请稍后重试";
      }
      // 邮箱已注册时 Supabase 返回空 identities，不重复发信
      if (data.user?.identities?.length === 0) return "该邮箱已注册，请直接登录";
      // 关闭邮箱确认时会直接返回会话，页面随之进入看板
      setCodeSent(true);
      return null;
    }

    const { error: resetError } = await client.auth.resetPasswordForEmail(trimmedEmail);
    if (resetError) return "验证码发送失败，请稍后重试";
    setCodeSent(true);
    return null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBanner(null);
    const client = supabase;
    const trimmedEmail = email.trim();

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("请输入有效的邮箱地址");
      return;
    }
    if (!client) {
      setError("Supabase 未配置，请先填写 .env.local");
      return;
    }

    if (panel === "login") {
      if (password.length < 6) {
        setError("密码至少 6 位");
        return;
      }
      setError("");
      setBusy(true);
      const { error: signInError } = await client.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      setBusy(false);
      if (signInError) setError(loginError(signInError.code));
      return;
    }

    if (!codeSent) {
      setError("请先获取邮箱验证码");
      return;
    }
    if (code.length !== 6) {
      setError("请输入 6 位邮箱验证码");
      return;
    }
    if (password.length < 6) {
      setError("密码至少 6 位");
      return;
    }
    if (password !== confirm) {
      setError("两次输入的密码不一致");
      return;
    }

    if (panel === "register") {
      if (!username.trim()) {
        setError("请输入用户名");
        return;
      }
      setError("");
      setBusy(true);
      const { error: verifyError } = await client.auth.verifyOtp({
        email: trimmedEmail,
        token: code,
        type: "signup",
      });
      setBusy(false);
      if (verifyError) setError("验证码错误或已过期，请重新获取");
      return;
    }

    setError("");
    setBusy(true);
    const { error: verifyError } = await client.auth.verifyOtp({
      email: trimmedEmail,
      token: code,
      type: "recovery",
    });
    if (verifyError) {
      setBusy(false);
      setError("验证码错误或已过期，请重新获取");
      return;
    }
    const { error: updateError } = await client.auth.updateUser({ password });
    await client.auth.signOut();
    setBusy(false);
    if (updateError) {
      setError("密码重置失败，请稍后重试");
      return;
    }
    switchPanel("login");
    const message = "密码已重置，请使用新密码登录";
    setBanner(message);
    onNotice?.(message);
  }

  const title = panel === "login" ? "欢迎回来" : panel === "register" ? "创建账号" : "找回密码";
  const subtitle =
    panel === "login"
      ? "登录后继续你的习惯记录"
      : panel === "register"
        ? "从今天开始，记录每一点坚持"
        : "通过注册邮箱验证码重置密码";

  return (
    <div className="grid min-h-screen place-items-center px-5 py-8">
      <div className="w-full max-w-[400px]">
        <div className="mb-7 flex justify-center">
          <div className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight">
            <span className="grid size-[34px] place-items-center rounded-[10px] bg-accent text-white">
              <Icon name="check" className="size-[19px]" />
            </span>
            打卡系统
          </div>
        </div>

        <div className="rounded-[18px] border border-rule bg-surface p-6 shadow-[0_8px_30px_rgba(24,34,28,0.07)] lg:p-[30px]">
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mb-5 mt-1.5 text-sm text-muted">{subtitle}</p>

          {bannerText && (
            <p className="mb-4 rounded-[9px] bg-accent-soft px-3 py-2 text-[13px] text-accent" role="status">
              {bannerText}
            </p>
          )}

          <form className="grid gap-4" onSubmit={submit} noValidate>
            {panel === "register" && (
              <label className="grid gap-2">
                <span className={fieldLabel}>用户名</span>
                <input
                  className={fieldInput}
                  value={username}
                  maxLength={20}
                  autoComplete="nickname"
                  placeholder="看板上展示的名字"
                  onChange={(event) => {
                    setUsername(event.target.value);
                    setError("");
                  }}
                />
              </label>
            )}

            <label className="grid gap-2">
              <span className={fieldLabel}>邮箱</span>
              <input
                className={fieldInput}
                type="email"
                value={email}
                autoComplete="email"
                placeholder="you@example.com"
                onChange={(event) => {
                  setEmail(event.target.value);
                  setCodeSent(false);
                  setError("");
                }}
              />
            </label>

            {panel !== "login" && (
              <CodeField
                key={email}
                email={email}
                code={code}
                onCode={(value) => {
                  setCode(value);
                  setError("");
                }}
                onSend={sendCode}
                onError={setError}
              />
            )}

            <div className="grid gap-2">
              <span className="flex items-center justify-between">
                <span className={fieldLabel}>{panel === "login" ? "密码" : "新密码"}</span>
                {panel === "login" && (
                  <button
                    type="button"
                    className="text-xs font-bold text-accent"
                    onClick={() => switchPanel("forgot")}
                  >
                    忘记密码？
                  </button>
                )}
              </span>
              <input
                className={fieldInput}
                type="password"
                value={password}
                autoComplete={panel === "login" ? "current-password" : "new-password"}
                placeholder="至少 6 位"
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError("");
                }}
              />
            </div>

            {panel !== "login" && (
              <label className="grid gap-2">
                <span className={fieldLabel}>确认{panel === "register" ? "密码" : "新密码"}</span>
                <input
                  className={fieldInput}
                  type="password"
                  value={confirm}
                  autoComplete="new-password"
                  placeholder="再次输入密码"
                  onChange={(event) => {
                    setConfirm(event.target.value);
                    setError("");
                  }}
                />
              </label>
            )}

            {error && <p className="text-xs text-danger">{error}</p>}

            <button type="submit" className={`${btnPrimary} w-full`} disabled={busy}>
              {busy
                ? panel === "login"
                  ? "登录中…"
                  : panel === "register"
                    ? "验证中…"
                    : "提交中…"
                : panel === "login"
                  ? "登录"
                  : panel === "register"
                    ? "注册并登录"
                    : "重置密码"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-muted">
            {panel === "login" ? (
              <>
                还没有账号？{" "}
                <button type="button" className="font-bold text-accent" onClick={() => switchPanel("register")}>
                  创建账号
                </button>
              </>
            ) : (
              <>
                已有账号？{" "}
                <button type="button" className="font-bold text-accent" onClick={() => switchPanel("login")}>
                  返回登录
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

function CodeField({
  email,
  code,
  onCode,
  onSend,
  onError,
}: {
  email: string;
  code: string;
  onCode: (value: string) => void;
  onSend: () => Promise<string | null>;
  onError: (message: string) => void;
}) {
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function send() {
    setSending(true);
    const message = await onSend();
    setSending(false);
    if (message) {
      onError(message);
      return;
    }
    setSentTo(email.trim());
    setCooldown(60);
  }

  return (
    <div className="grid gap-2">
      <span className={fieldLabel}>邮箱验证码</span>
      <div className="flex gap-2">
        <input
          className={fieldInput}
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="6 位数字"
          onChange={(event) => onCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
        />
        <button
          type="button"
          className={`${btnSecondary} h-11 shrink-0 whitespace-nowrap px-3 text-[13px]`}
          onClick={send}
          disabled={sending || cooldown > 0}
        >
          {sending
            ? "发送中…"
            : cooldown > 0
              ? `${cooldown} 秒后重发`
              : sentTo
                ? "重新获取"
                : "获取验证码"}
        </button>
      </div>
      <span className="text-xs text-muted">
        {sentTo
          ? `验证码已发送至 ${sentTo}，10 分钟内有效`
          : "6 位数字验证码，10 分钟内有效"}
      </span>
    </div>
  );
}

function loginError(code?: string) {
  if (code === "email_not_confirmed") return "邮箱尚未验证，请先完成注册验证";
  if (code === "invalid_credentials") return "邮箱或密码不正确";
  return "登录失败，请稍后重试";
}
