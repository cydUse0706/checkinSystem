"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Icon } from "./icons";
import { btnPrimary, btnSecondary, fieldInput, fieldLabel } from "./ui";

const MOCK_CODE = "123456";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Panel = "login" | "register" | "forgot";

export default function AuthScreen({
  notice,
  onLogin,
  onRegister,
  onResetPassword,
}: {
  notice?: string | null;
  onLogin: (email: string) => void;
  onRegister: (data: { username: string; email: string; password: string }) => void;
  onResetPassword: (password: string) => void;
}) {
  const [panel, setPanel] = useState<Panel>("login");
  const [banner, setBanner] = useState<string | null>(notice ?? null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");

  function switchPanel(next: Panel) {
    setPanel(next);
    setError("");
    setBanner(null);
    setCode("");
    setPassword("");
    setConfirm("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setBanner(null);
    const trimmedEmail = email.trim();

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("请输入有效的邮箱地址");
      return;
    }

    if (panel === "login") {
      if (password.length < 6) {
        setError("密码至少 6 位");
        return;
      }
      setError("");
      onLogin(trimmedEmail);
      return;
    }

    if (code !== MOCK_CODE) {
      setError("验证码错误或已过期，Mock 阶段请输入 123456");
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
      onRegister({ username: username.trim(), email: trimmedEmail, password });
      return;
    }

    setError("");
    onResetPassword(password);
    switchPanel("login");
    setBanner("密码已重置，请使用新密码登录");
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

          {banner && (
            <p className="mb-4 rounded-[9px] bg-accent-soft px-3 py-2 text-[13px] text-accent" role="status">
              {banner}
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
                  setError("");
                }}
              />
            </label>

            {panel !== "login" && (
              <CodeField
                email={email}
                code={code}
                onCode={(value) => {
                  setCode(value);
                  setError("");
                }}
                onInvalidEmail={() => setError("请先输入有效的邮箱地址")}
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

            <button type="submit" className={`${btnPrimary} w-full`}>
              {panel === "login" ? "登录" : panel === "register" ? "注册并登录" : "重置密码"}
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

          {panel === "login" && (
            <p className="mt-3 text-center text-[11px] text-muted">
              Mock 阶段：邮箱与密码格式通过即可登录
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CodeField({
  email,
  code,
  onCode,
  onInvalidEmail,
}: {
  email: string;
  code: string;
  onCode: (value: string) => void;
  onInvalidEmail: () => void;
}) {
  const [cooldown, setCooldown] = useState(0);
  const [sentTo, setSentTo] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  function send() {
    const trimmed = email.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      onInvalidEmail();
      return;
    }
    setSentTo(trimmed);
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
          disabled={cooldown > 0}
        >
          {cooldown > 0 ? `${cooldown} 秒后重发` : sentTo ? "重新获取" : "获取验证码"}
        </button>
      </div>
      <span className="text-xs text-muted">
        {sentTo
          ? `验证码已发送至 ${sentTo}，10 分钟内有效（Mock 固定为 ${MOCK_CODE}）`
          : `Mock 阶段验证码固定为 ${MOCK_CODE}，10 分钟内有效`}
      </span>
    </div>
  );
}
