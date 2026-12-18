"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  fieldInput,
  fieldLabel,
  iconBtn,
  Modal,
} from "./ui";
import {
  MAX_TAGS,
  TODAY,
  YESTERDAY,
  normalizeName,
  recordOf,
  sameDay,
  type Habit,
  type Tag,
} from "@/lib/mock";

export function HabitDialog({
  mode,
  habit,
  tags,
  lockedTagId,
  takenNames,
  onClose,
  onSubmit,
}: {
  mode: "add" | "edit";
  habit?: Habit;
  tags: Tag[];
  lockedTagId: string | null;
  takenNames: { id: string; name: string }[];
  onClose: () => void;
  onSubmit: (data: { name: string; target: number; tagId: string | null }) => void;
}) {
  const [name, setName] = useState(habit?.name ?? "");
  const [target, setTarget] = useState(habit?.target ?? 1);
  const [tagId, setTagId] = useState<string>(habit?.tagId ?? lockedTagId ?? "");
  const [error, setError] = useState("");

  const lockedTag = lockedTagId ? tags.find((tag) => tag.id === lockedTagId) : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入习惯名称");
      return;
    }
    const duplicated = takenNames.some(
      (item) => item.id !== habit?.id && normalizeName(item.name) === normalizeName(trimmed),
    );
    if (duplicated) {
      setError("已存在同名习惯，请换一个名称");
      return;
    }
    if (!Number.isInteger(target) || target < 1) {
      setError("每日目标次数需为大于 0 的整数");
      return;
    }
    onSubmit({ name: trimmed, target, tagId: tagId || null });
  }

  return (
    <Modal title={mode === "edit" ? "编辑习惯" : "新增习惯"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <label className="grid gap-2">
          <span className={fieldLabel}>习惯名称</span>
          <input
            className={fieldInput}
            value={name}
            maxLength={30}
            placeholder="例如：喝水"
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
            autoFocus
          />
          <span className={error ? "text-xs text-danger" : "text-xs text-muted"}>
            {error || "同一账号下名称不可重复"}
          </span>
        </label>

        <div className="grid gap-2">
          <span className={fieldLabel}>每日目标次数</span>
          <div className="grid grid-cols-[42px_1fr_42px] gap-2">
            <button
              type="button"
              className="rounded-[9px] border border-rule text-xl text-accent"
              onClick={() => setTarget((value) => Math.max(1, value - 1))}
              aria-label="减少次数"
            >
              −
            </button>
            <input
              className={`${fieldInput} text-center`}
              type="number"
              min={1}
              max={99}
              value={target}
              onChange={(event) => setTarget(Number(event.target.value))}
            />
            <button
              type="button"
              className="rounded-[9px] border border-rule text-xl text-accent"
              onClick={() => setTarget((value) => Math.min(99, value + 1))}
              aria-label="增加次数"
            >
              +
            </button>
          </div>
          <span className="text-xs text-muted">当天达到目标次数后，计为完成</span>
        </div>

        <label className="grid gap-2">
          <span className={fieldLabel}>标签</span>
          <select
            className={fieldInput}
            value={tagId}
            disabled={Boolean(lockedTag)}
            onChange={(event) => setTagId(event.target.value)}
          >
            <option value="">未分类</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted">
            {lockedTag ? `在「${lockedTag.name}」下创建，标签不可修改` : "可留空，留空归入未分类"}
          </span>
        </label>

        <div className="mt-1 flex justify-end gap-2.5">
          <button type="button" className={btnSecondary} onClick={onClose}>
            取消
          </button>
          <button type="submit" className={btnPrimary}>
            {mode === "edit" ? "保存修改" : "创建习惯"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function TagDialog({
  mode,
  tag,
  tags,
  onClose,
  onSubmit,
}: {
  mode: "add" | "edit";
  tag?: Tag;
  tags: Tag[];
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(tag?.name ?? "");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入标签名称");
      return;
    }
    if (trimmed === "全部标签" || trimmed === "未分类") {
      setError("该名称为系统保留名称");
      return;
    }
    const duplicated = tags.some(
      (item) => item.id !== tag?.id && normalizeName(item.name) === normalizeName(trimmed),
    );
    if (duplicated) {
      setError("已存在同名标签");
      return;
    }
    onSubmit(trimmed);
  }

  return (
    <Modal title={mode === "edit" ? "编辑标签" : "新增标签"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <label className="grid gap-2">
          <span className={fieldLabel}>标签名称</span>
          <input
            className={fieldInput}
            value={name}
            maxLength={10}
            placeholder="例如：健康"
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
            autoFocus
          />
          <span className={error ? "text-xs text-danger" : "text-xs text-muted"}>
            {error || `最多 ${MAX_TAGS} 个标签，名称不可重复`}
          </span>
        </label>
        <div className="flex justify-end gap-2.5">
          <button type="button" className={btnSecondary} onClick={onClose}>
            取消
          </button>
          <button type="submit" className={btnPrimary}>
            {mode === "edit" ? "保存修改" : "创建标签"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AssignDialog({
  habit,
  tags,
  onClose,
  onSave,
}: {
  habit: Habit;
  tags: Tag[];
  onClose: () => void;
  onSave: (tagId: string | null) => void;
}) {
  const [value, setValue] = useState<string>(habit.tagId ?? "");

  return (
    <Modal title="设置标签" onClose={onClose}>
      <p className="mb-4 text-sm text-muted">
        为 <strong className="text-ink">{habit.name}</strong> 选择标签
      </p>
      <div className="grid gap-2">
        <label className="flex items-center gap-2.5 rounded-[9px] border border-rule px-3 py-[11px] hover:bg-hover">
          <input
            type="radio"
            name="assign-tag"
            className="accent-accent"
            checked={value === ""}
            onChange={() => setValue("")}
          />
          <span>未分类</span>
        </label>
        {tags.map((tag) => (
          <label
            key={tag.id}
            className="flex items-center gap-2.5 rounded-[9px] border border-rule px-3 py-[11px] hover:bg-hover"
          >
            <input
              type="radio"
              name="assign-tag"
              className="accent-accent"
              checked={value === tag.id}
              onChange={() => setValue(tag.id)}
            />
            <span>{tag.name}</span>
          </label>
        ))}
      </div>
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" className={btnSecondary} onClick={onClose}>
          取消
        </button>
        <button type="button" className={btnPrimary} onClick={() => onSave(value || null)}>
          保存
        </button>
      </div>
    </Modal>
  );
}

export function TagDeleteDialog({
  tag,
  count,
  onClose,
  onConfirm,
}: {
  tag: Tag;
  count: number;
  onClose: () => void;
  onConfirm: (mode: "none" | "hide" | "delete") => void;
}) {
  const [mode, setMode] = useState<"none" | "hide" | "delete">("none");

  return (
    <Modal title="删除标签" onClose={onClose}>
      <p className="mb-4 text-sm text-muted">
        将删除标签 <strong className="text-ink">{tag.name}</strong>，该标签下有{" "}
        <strong className="text-ink">{count}</strong> 个习惯。
      </p>
      <div className="grid gap-2">
        <label className="flex items-center gap-2.5 rounded-[9px] border border-rule px-3 py-[11px] hover:bg-hover">
          <input
            type="radio"
            name="tag-delete-mode"
            className="accent-accent"
            checked={mode === "hide"}
            onChange={() => setMode("hide")}
          />
          <span>同时隐藏标签内习惯</span>
        </label>
        <label className="flex items-center gap-2.5 rounded-[9px] border border-rule px-3 py-[11px] hover:bg-hover">
          <input
            type="radio"
            name="tag-delete-mode"
            className="accent-accent"
            checked={mode === "delete"}
            onChange={() => setMode("delete")}
          />
          <span>同时删除标签内习惯</span>
        </label>
      </div>
      <p className="mt-3 text-xs text-muted">两项都不选时，仅删除标签，习惯转入「未分类」。</p>
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" className={btnSecondary} onClick={onClose}>
          取消
        </button>
        <button type="button" className={btnDanger} onClick={() => onConfirm(mode)}>
          确认删除
        </button>
      </div>
    </Modal>
  );
}

export function MakeupDialog({
  habit,
  onClose,
  onMakeup,
}: {
  habit: Habit;
  onClose: () => void;
  onMakeup: () => void;
}) {
  const year = YESTERDAY.getFullYear();
  const month = YESTERDAY.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const yesterdayCount = recordOf(habit, YESTERDAY).count;
  const canMakeup = yesterdayCount < habit.target;

  const cells: ReactNode[] = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push(<div key={`blank-${i}`} className="min-h-[46px]" />);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const record = recordOf(habit, date);
    const isYesterday = sameDay(date, YESTERDAY);
    const isFuture = date > YESTERDAY && !sameDay(date, TODAY);
    const isToday = sameDay(date, TODAY);
    const selectable = isYesterday && canMakeup;

    const dots: ReactNode[] = [];
    const shown = Math.min(habit.target, 6);
    const normal = Math.max(0, record.count - record.makeup);
    for (let i = 0; i < shown; i++) {
      const tone = i < normal ? "bg-accent" : i < record.count ? "bg-warn" : "border border-[#c3ccc5]";
      dots.push(<i key={i} className={`block size-[5px] rounded-full ${tone}`} />);
    }
    if (habit.target > shown) {
      dots.push(<i key="rest" className="block size-[5px] rounded-full border border-[#c3ccc5]" />);
    }

    cells.push(
      <button
        key={day}
        type="button"
        disabled={!selectable}
        onClick={onMakeup}
        aria-label={isYesterday ? `补签${day}日` : `${day}日不可补签`}
        className={[
          "flex min-h-[46px] flex-col items-center gap-1 rounded-lg px-0.5 py-[5px] text-xs",
          selectable
            ? "border border-accent bg-accent-soft font-bold text-accent hover:bg-accent-muted"
            : "",
          isYesterday && !selectable ? "border border-rule text-muted" : "",
          !isYesterday ? "text-[#a9b3ac]" : "",
          isFuture ? "opacity-70" : "",
          isToday ? "font-bold" : "",
        ].join(" ")}
      >
        <span>{day}</span>
        <span className="flex max-w-[34px] flex-wrap justify-center gap-[3px]">{dots}</span>
      </button>,
    );
  }

  return (
    <Modal title="补打卡" onClose={onClose}>
      <p className="mb-4 text-sm text-muted">
        <strong className="text-ink">{habit.name}</strong> · 每日 {habit.target} 次 · 昨天{" "}
        {yesterdayCount}/{habit.target}
      </p>
      <div className="rounded-xl border border-rule p-3">
        <div className="mb-2.5 flex items-center justify-between px-1">
          <span className="text-sm font-bold">
            {year} 年 {month + 1} 月
          </span>
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">
            仅昨天可补签
          </span>
        </div>
        <div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted">
          {["日", "一", "二", "三", "四", "五", "六"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">{cells}</div>
      </div>
      <div className="mt-3.5 flex flex-wrap gap-3.5 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <i className="size-[7px] rounded-full bg-accent" />
          已打卡
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-[7px] rounded-full border border-[#c3ccc5]" />
          未打卡
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-[7px] rounded-full bg-warn" />
          补签
        </span>
      </div>
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" className={btnPrimary} onClick={onClose}>
          完成
        </button>
      </div>
    </Modal>
  );
}

export function PasswordDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (current: string, next: string) => Promise<string | null> | string | null;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!current) {
      setError("请输入原密码");
      return;
    }
    if (next.length < 6) {
      setError("新密码至少 6 位");
      return;
    }
    if (next === current) {
      setError("新密码不能与原密码相同");
      return;
    }
    if (next !== confirm) {
      setError("两次输入的新密码不一致");
      return;
    }
    setPending(true);
    const result = await onSubmit(current, next);
    setPending(false);
    if (result) setError(result);
  }

  return (
    <Modal title="修改密码" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <label className="grid gap-2">
          <span className={fieldLabel}>原密码</span>
          <input
            className={fieldInput}
            type="password"
            value={current}
            autoComplete="current-password"
            onChange={(event) => {
              setCurrent(event.target.value);
              setError("");
            }}
            autoFocus
          />
        </label>
        <label className="grid gap-2">
          <span className={fieldLabel}>新密码</span>
          <input
            className={fieldInput}
            type="password"
            value={next}
            autoComplete="new-password"
            placeholder="至少 6 位"
            onChange={(event) => {
              setNext(event.target.value);
              setError("");
            }}
          />
        </label>
        <label className="grid gap-2">
          <span className={fieldLabel}>确认新密码</span>
          <input
            className={fieldInput}
            type="password"
            value={confirm}
            autoComplete="new-password"
            onChange={(event) => {
              setConfirm(event.target.value);
              setError("");
            }}
          />
        </label>
        <span className={error ? "text-xs text-danger" : "text-xs text-muted"}>
          {error || "修改成功后需要重新登录"}
        </span>
        <div className="mt-1 flex justify-end gap-2.5">
          <button type="button" className={btnSecondary} onClick={onClose}>
            取消
          </button>
          <button type="submit" className={btnPrimary} disabled={pending}>
            {pending ? "修改中…" : "确认修改"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger,
  onClose,
  onConfirm,
}: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-1 text-sm text-muted">{message}</p>
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" className={btnSecondary} onClick={onClose}>
          取消
        </button>
        <button type="button" className={danger ? btnDanger : btnPrimary} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function SmallIconButton(props: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      onClick={props.onClick}
      className={`${iconBtn} size-[22px] rounded-md opacity-60 hover:opacity-100 ${
        props.danger ? "hover:bg-danger-soft hover:text-danger" : "hover:bg-accent-soft hover:text-accent"
      }`}
    >
      {props.children}
    </button>
  );
}

