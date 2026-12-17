"use client";

import { useState } from "react";
import AuthScreen from "@/components/auth";
import Dashboard from "@/components/dashboard";

type Account = { username: string; email: string };

export default function Home() {
  const [account, setAccount] = useState<Account | null>(null);
  const [password, setPassword] = useState("password");
  const [notice, setNotice] = useState<string | null>(null);

  if (!account) {
    return (
      <AuthScreen
        notice={notice}
        onLogin={(email) => {
          setNotice(null);
          setAccount({ username: email.split("@")[0], email });
        }}
        onRegister={({ username, email, password: created }) => {
          setPassword(created);
          setNotice(null);
          setAccount({ username, email });
        }}
        onResetPassword={(next) => setPassword(next)}
      />
    );
  }

  return (
    <Dashboard
      user={account}
      onLogout={() => {
        setNotice(null);
        setAccount(null);
      }}
      onChangePassword={(current, next) => {
        if (current !== password) return false;
        setPassword(next);
        setNotice("密码已修改，请重新登录");
        setAccount(null);
        return true;
      }}
    />
  );
}
