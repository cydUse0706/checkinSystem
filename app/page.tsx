"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import AuthScreen from "@/components/auth";
import Dashboard from "@/components/dashboard";
import { supabase } from "@/lib/supabase";

type Account = { id: string; username: string; email: string };

// 直接从登录会话生成展示用户，不再为用户名多等一次 profiles 查询
function toAccount(session: Session): Account {
  const fallback = session.user.email?.split("@")[0] ?? "用户";
  return {
    id: session.user.id,
    username: (session.user.user_metadata?.username as string | undefined) || fallback,
    email: session.user.email ?? "",
  };
}

export default function Home() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const client = supabase;

  if (!client) {
    return (
      <div className="grid min-h-screen place-items-center px-5">
        <div className="w-full max-w-[440px] rounded-[18px] border border-rule bg-surface p-6 text-sm text-muted">
          <strong className="mb-2 block text-base text-ink">Supabase 尚未配置</strong>
          请复制 <code>.env.example</code> 为 <code>.env.local</code>，填入项目 URL 与匿名 key 后重启开发服务。
        </div>
      </div>
    );
  }

  if (session === undefined) {
    return <div className="grid min-h-screen place-items-center text-sm text-muted">正在加载…</div>;
  }

  if (!session) {
    return <AuthScreen notice={notice} onNotice={setNotice} />;
  }

  const currentUser = toAccount(session);

  async function handleLogout() {
    if (!client) return;
    setNotice(null);
    try {
      const { error } = await client.auth.signOut();
      // 服务端注销失败时至少清掉本地会话，避免刷新后又回到登录态
      if (error) await client.auth.signOut({ scope: "local" });
    } finally {
      setSession(null);
    }
  }

  return (
    <Dashboard
      user={currentUser}
      onLogout={handleLogout}
      onChangePassword={async (current, next) => {
        // Supabase 无独立旧密码校验接口，先用一次静默登录验证原密码
        const { error: verifyError } = await client.auth.signInWithPassword({
          email: currentUser.email,
          password: current,
        });
        if (verifyError) return "原密码不正确";
        const { error } = await client.auth.updateUser({ password: next });
        if (error) return "修改失败，请稍后重试";
        await client.auth.signOut();
        setNotice("密码已修改，请重新登录");
        return null;
      }}
    />
  );
}
