"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";
import {
  AssignDialog,
  ConfirmDialog,
  HabitDialog,
  MakeupDialog,
  PasswordDialog,
  TagDeleteDialog,
  TagDialog,
  SmallIconButton,
} from "./dialogs";
import { Toast, btnPrimary, btnSecondary, iconBtn } from "./ui";
import {
  assignHabitTag,
  cancelCheckIn,
  checkInHabit,
  createHabit,
  createTag,
  deleteHabit,
  deleteTag,
  describeDbError,
  fetchWorkspace,
  makeupHabit,
  setHabitHidden,
  updateHabit,
  updateTag,
} from "@/lib/db";
import { supabase } from "@/lib/supabase";
import {
  MAX_HIDDEN,
  MAX_TAGS,
  MAX_VISIBLE,
  TODAY,
  YESTERDAY,
  dateKey,
  formatDay,
  hasWaiting,
  isComplete,
  recordOf,
  streakOf,
  totalOf,
  type Habit,
  type Tag,
} from "@/lib/mock";

type Filter = "all" | "pending" | "done";

// 乐观更新的临时 id：用模块级自增，避免在组件内调用时间函数
let tempSeq = 0;
function nextTempId() {
  tempSeq += 1;
  return `temp-${tempSeq}`;
}

type DialogState =
  | { kind: "habit"; mode: "add" | "edit"; habitId?: string }
  | { kind: "tag"; mode: "add" | "edit"; tagId?: string }
  | { kind: "assign"; habitId: string }
  | { kind: "tagDelete"; tagId: string }
  | { kind: "makeup"; habitId: string }
  | { kind: "confirm"; action: "hide" | "delete"; habitId: string }
  | { kind: "password" }
  | null;

export default function Dashboard({
  user,
  onLogout,
  onChangePassword,
}: {
  user: { id: string; username: string; email: string };
  onLogout: () => void;
  onChangePassword: (current: string, next: string) => Promise<string | null>;
}) {
  const [tags, setTags] = useState<Tag[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [hidden, setHidden] = useState<Habit[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"dashboard" | "hidden">("dashboard");
  const [activeTag, setActiveTag] = useState("all");
  const [filter, setFilter] = useState<Filter>("pending");
  const [tagsCollapsed, setTagsCollapsed] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    fetchWorkspace(supabase)
      .then((workspace) => {
        if (cancelled) return;
        setTags(workspace.tags);
        setHabits(workspace.habits);
        setHidden(workspace.hidden);
      })
      .catch(() => {
        if (!cancelled) setToast("数据加载失败，请刷新重试");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const tagOf = (habit: Habit) => tags.find((tag) => tag.id === habit.tagId) ?? null;
  const habitsOfTag = (tagId: string | null) =>
    habits.filter((habit) => (habit.tagId ?? null) === tagId);

  const scope = habits.filter((habit) => {
    if (activeTag === "none") return !habit.tagId;
    if (activeTag !== "all") return habit.tagId === activeTag;
    return true;
  });
  const scopedComplete = scope.filter((habit) => isComplete(habit, TODAY)).length;
  const waiting = scope.length - scopedComplete;
  const globalWaiting = habits.filter((habit) => !isComplete(habit, TODAY)).length;

  const list = scope.filter((habit) => {
    const complete = isComplete(habit, TODAY);
    if (filter === "done") return complete;
    if (filter === "pending") return !complete;
    return true;
  });

  const pageTitle =
    activeTag === "all" ? "今天" : activeTag === "none" ? "未分类" : tags.find((tag) => tag.id === activeTag)?.name ?? "今天";

  const findHabit = (id: string) => [...habits, ...hidden].find((habit) => habit.id === id);

  function updateHabitLocal(id: string, updater: (habit: Habit) => Habit) {
    setHabits((current) => current.map((habit) => (habit.id === id ? updater(habit) : habit)));
  }

  async function addCheckin(id: string) {
    if (!supabase) return;
    const client = supabase;
    const habit = habits.find((item) => item.id === id);
    if (!habit || isComplete(habit, TODAY)) return;
    if (recordOf(habit, TODAY).count + 1 >= habit.target) setToast(`「${habit.name}」今日已完成`);
    await commit(
      () =>
        updateHabitLocal(id, (item) => {
          const record = recordOf(item, TODAY);
          if (record.count >= item.target) return item;
          return {
            ...item,
            days: { ...item.days, [dateKey(TODAY)]: { ...record, count: record.count + 1 } },
          };
        }),
      () => checkInHabit(client, user.id, id, dateKey(TODAY)),
    );
  }

  async function cancelCheckin(id: string) {
    if (!supabase) return;
    const client = supabase;
    const habit = habits.find((item) => item.id === id);
    if (!habit) return;
    if (recordOf(habit, TODAY).count === 0) return;
    await commit(
      () =>
        updateHabitLocal(id, (item) => {
          const record = recordOf(item, TODAY);
          if (record.count === 0) return item;
          return {
            ...item,
            days: { ...item.days, [dateKey(TODAY)]: { ...record, count: record.count - 1 } },
          };
        }),
      async () => {
        const removed = await cancelCheckIn(client, id, dateKey(TODAY));
        if (!removed) throw new Error("没有可取消的打卡记录，请刷新后重试");
      },
    );
  }

  async function makeup(id: string) {
    if (!supabase) return;
    const client = supabase;
    const habit = findHabit(id);
    if (!habit) return;
    const record = recordOf(habit, YESTERDAY);
    if (record.count >= habit.target) return;
    setToast(
      record.count + 1 >= habit.target ? "昨天已补满，连续记录已更新" : "已补签 1 次",
    );
    await commit(
      () => {
        const apply = (item: Habit) => {
          const current = recordOf(item, YESTERDAY);
          if (item.id !== id || current.count >= item.target) return item;
          return {
            ...item,
            days: {
              ...item.days,
              [dateKey(YESTERDAY)]: {
                ...current,
                count: current.count + 1,
                makeup: current.makeup + 1,
              },
            },
          };
        };
        setHabits((current) => current.map(apply));
        setHidden((current) => current.map(apply));
      },
      () => makeupHabit(client, user.id, id, dateKey(YESTERDAY)),
    );
  }

  // 乐观更新：先改界面再落库，失败时回滚到操作前的数据并提示
  async function commit(apply: () => void, request: () => Promise<unknown>): Promise<boolean> {
    const snapshot = { tags, habits, hidden };
    apply();
    try {
      await request();
      return true;
    } catch (error) {
      setTags(snapshot.tags);
      setHabits(snapshot.habits);
      setHidden(snapshot.hidden);
      setToast(describeDbError(error));
      return false;
    }
  }

  async function submitHabit(data: { name: string; target: number; tagId: string | null }) {
    if (dialog?.kind !== "habit" || !supabase) return;
    const client = supabase;
    setDialog(null);
    setView("dashboard");

    if (dialog.mode === "edit" && dialog.habitId) {
      const id = dialog.habitId;
      setToast("习惯已更新");
      await commit(
        // 目标次数下调后，今日进度按新目标即时重判
        () =>
          setHabits((current) =>
            current.map((habit) => {
              if (habit.id !== id) return habit;
              const record = recordOf(habit, TODAY);
              const clamped = {
                ...record,
                count: Math.min(record.count, data.target),
                makeup: Math.min(record.makeup, data.target),
              };
              return { ...habit, name: data.name, target: data.target, tagId: data.tagId, days: { ...habit.days, [dateKey(TODAY)]: clamped } };
            }),
          ),
        () => updateHabit(client, id, data),
      );
      return;
    }

    const tempId = nextTempId();
    setToast("习惯已创建");
    await commit(
      () => setHabits((current) => [...current, { id: tempId, name: data.name, target: data.target, tagId: data.tagId, days: {} }]),
      async () => {
        const created = await createHabit(client, user.id, data);
        // 用真实 id 替换临时卡片，保留等待期间产生的本地打卡
        setHabits((current) => current.map((habit) => (habit.id === tempId ? { ...created, days: habit.days } : habit)));
      },
    );
  }

  async function submitTag(name: string) {
    if (dialog?.kind !== "tag" || !supabase) return;
    const client = supabase;
    setDialog(null);

    if (dialog.mode === "edit" && dialog.tagId) {
      const id = dialog.tagId;
      setToast("标签已改名，习惯自动跟随");
      await commit(
        () => setTags((current) => current.map((tag) => (tag.id === id ? { ...tag, name } : tag))),
        () => updateTag(client, id, name),
      );
      return;
    }

    const tempId = nextTempId();
    setToast("标签已创建");
    await commit(
      () => setTags((current) => [...current, { id: tempId, name }]),
      async () => {
        const tag = await createTag(client, user.id, name);
        setTags((current) => current.map((item) => (item.id === tempId ? tag : item)));
        setActiveTag((current) => (current === tempId ? tag.id : current));
      },
    );
  }

  async function confirmTagDelete(mode: "none" | "hide" | "delete") {
    if (dialog?.kind !== "tagDelete" || !supabase) return;
    const client = supabase;
    const tagId = dialog.tagId;
    const affected = habits.filter((habit) => habit.tagId === tagId);
    // 批量隐藏逐条处理，超出已隐藏上限的部分留在看板并转入未分类
    const room = Math.max(0, MAX_HIDDEN - hidden.length);
    const toHide = mode === "hide" ? affected.slice(0, room) : [];
    const hideIds = new Set(toHide.map((habit) => habit.id));
    const skipped = affected.length - toHide.length;
    const total = affected.length + hidden.filter((habit) => habit.tagId === tagId).length;

    setDialog(null);
    setToast(
      mode === "delete"
        ? `标签与 ${total} 个习惯已删除，无法恢复`
        : mode === "hide"
          ? skipped > 0
            ? `已隐藏 ${toHide.length} 个习惯，${skipped} 个超过上限未处理`
            : toHide.length > 0
              ? `标签已删除，${toHide.length} 个习惯已隐藏`
              : "标签已删除，习惯转入未分类"
          : "标签已删除，习惯转入未分类",
    );

    await commit(
      () => {
        setTags((current) => current.filter((tag) => tag.id !== tagId));
        if (activeTag === tagId) setActiveTag("all");
        if (mode === "hide") {
          setHabits((current) =>
            current
              .filter((habit) => !hideIds.has(habit.id))
              .map((habit) => (habit.tagId === tagId ? { ...habit, tagId: null } : habit)),
          );
          setHidden((current) => [
            ...current.map((habit) => (habit.tagId === tagId ? { ...habit, tagId: null } : habit)),
            ...toHide.map((habit) => ({ ...habit, tagId: null })),
          ]);
        } else if (mode === "delete") {
          setHabits((current) => current.filter((habit) => habit.tagId !== tagId));
          setHidden((current) => current.filter((habit) => habit.tagId !== tagId));
        } else {
          setHabits((current) =>
            current.map((habit) => (habit.tagId === tagId ? { ...habit, tagId: null } : habit)),
          );
          setHidden((current) =>
            current.map((habit) => (habit.tagId === tagId ? { ...habit, tagId: null } : habit)),
          );
        }
      },
      () => deleteTag(client, tagId, mode, toHide.map((habit) => habit.id)),
    );
  }

  async function confirmHabitAction() {
    if (dialog?.kind !== "confirm" || !supabase) return;
    const client = supabase;
    const { action, habitId } = dialog;
    if (action === "hide") {
      if (hidden.length >= MAX_HIDDEN) {
        setDialog(null);
        setToast("已隐藏习惯已达 20 个，暂时无法隐藏");
        return;
      }
      const target = habits.find((habit) => habit.id === habitId);
      if (!target) {
        setDialog(null);
        return;
      }
      setDialog(null);
      setToast("习惯已隐藏，可随时恢复");
      await commit(
        () => {
          setHabits((current) => current.filter((habit) => habit.id !== habitId));
          setHidden((current) => [...current, target]);
        },
        () => setHabitHidden(client, habitId, true),
      );
    } else {
      setDialog(null);
      setToast("习惯已删除");
      await commit(
        () => {
          setHabits((current) => current.filter((habit) => habit.id !== habitId));
          setHidden((current) => current.filter((habit) => habit.id !== habitId));
        },
        () => deleteHabit(client, habitId),
      );
    }
  }

  async function restoreHabit(id: string) {
    if (!supabase) return;
    if (habits.length >= MAX_VISIBLE) {
      setToast("未隐藏习惯已达 10 个，暂时无法恢复");
      return;
    }
    const client = supabase;
    const target = hidden.find((habit) => habit.id === id);
    if (!target) return;
    setToast("习惯已恢复");
    await commit(
      () => {
        setHidden((current) => current.filter((habit) => habit.id !== id));
        setHabits((current) => [...current, target]);
      },
      () => setHabitHidden(client, id, false),
    );
  }

  function openAdd() {
    if (habits.length >= MAX_VISIBLE) {
      setToast("未隐藏习惯已达 10 个，请先隐藏或删除一个");
      return;
    }
    setDialog({ kind: "habit", mode: "add" });
  }

  const takenNames = [...habits, ...hidden].map((habit) => ({ id: habit.id, name: habit.name }));
  const activeHabit =
    dialog && "habitId" in dialog && dialog.habitId ? findHabit(dialog.habitId) : undefined;
  const activeTagModel = dialog?.kind === "tagDelete" ? tags.find((tag) => tag.id === dialog.tagId) : undefined;

  if (loading) {
    return <div className="grid min-h-screen place-items-center text-sm text-muted">正在加载你的数据…</div>;
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <aside className="border-b border-rule bg-sidebar px-[18px] py-3.5 lg:sticky lg:top-0 lg:h-screen lg:flex lg:flex-col lg:border-b-0 lg:border-r lg:px-[18px] lg:pb-5 lg:pt-7">
        <div className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight">
          <span className="grid size-[30px] place-items-center rounded-[10px] bg-accent text-white lg:size-[34px]">
            <Icon name="check" className="size-[19px]" />
          </span>
          打卡系统
        </div>

        <nav className="mt-4 flex flex-wrap gap-1.5 lg:mt-10 lg:flex-col lg:gap-1.5" aria-label="主导航">
          <button
            type="button"
            aria-expanded={!tagsCollapsed}
            onClick={() => setTagsCollapsed((value) => !value)}
            className="relative flex w-auto items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-bold text-muted hover:bg-hover hover:text-ink lg:w-full lg:px-3 lg:py-[11px] lg:text-[15px]"
          >
            <Icon name="grid" className="hidden size-5 lg:block" />
            今日看板
            {globalWaiting > 0 && <span className="size-[7px] rounded-full bg-danger" aria-label="有待打卡习惯" />}
            <Icon
              name="chevron"
              className={`absolute right-3 hidden size-4 text-muted transition-transform lg:block ${tagsCollapsed ? "-rotate-90" : ""}`}
            />
          </button>

          <div
            className={`w-full lg:ml-1.5 lg:border-l lg:border-rule lg:pb-1.5 lg:pl-2 ${tagsCollapsed ? "hidden lg:block" : ""}`}
          >
            <div className="flex flex-wrap gap-1 lg:grid lg:gap-0.5">
              <TagRow
                active={view === "dashboard" && activeTag === "all"}
                name="全部标签"
                count={habits.length}
                waiting={hasWaiting(habits)}
                onSelect={() => {
                  setActiveTag("all");
                  setView("dashboard");
                }}
              />
              <TagRow
                active={view === "dashboard" && activeTag === "none"}
                name="未分类"
                count={habitsOfTag(null).length}
                waiting={hasWaiting(habitsOfTag(null))}
                onSelect={() => {
                  setActiveTag("none");
                  setView("dashboard");
                }}
              />
              {tags.map((tag) => {
                const list = habitsOfTag(tag.id);
                return (
                  <TagRow
                    key={tag.id}
                    active={view === "dashboard" && activeTag === tag.id}
                    name={tag.name}
                    count={list.length}
                    waiting={hasWaiting(list)}
                    onSelect={() => {
                      setActiveTag(tag.id);
                      setView("dashboard");
                    }}
                    onEdit={() => setDialog({ kind: "tag", mode: "edit", tagId: tag.id })}
                    onDelete={() => setDialog({ kind: "tagDelete", tagId: tag.id })}
                  />
                );
              })}
              <button
                type="button"
                disabled={tags.length >= MAX_TAGS}
                onClick={() => {
                  if (tags.length >= MAX_TAGS) {
                    setToast("最多只能创建 5 个标签");
                    return;
                  }
                  setDialog({ kind: "tag", mode: "add" });
                }}
                className="flex items-center gap-1.5 rounded-lg border border-dashed border-rule px-2.5 py-1.5 text-xs font-bold text-muted hover:border-accent hover:text-accent disabled:cursor-default disabled:text-[#a9b3ac] lg:w-full lg:px-2 lg:py-[7px]"
              >
                <Icon name="plus" className="size-4" />
                新增标签
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setView("hidden")}
            className={`flex w-auto items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-bold lg:w-full lg:px-3 lg:py-[11px] lg:text-[15px] ${
              view === "hidden" ? "bg-surface text-accent" : "text-muted hover:bg-hover hover:text-ink"
            }`}
          >
            <Icon name="archive" className="hidden size-5 lg:block" />
            已隐藏
            <span className="ml-auto hidden min-w-[22px] rounded-full bg-rule px-1.5 text-center text-xs font-normal text-muted lg:block">
              {hidden.length}
            </span>
          </button>
        </nav>

        <div className="mt-auto hidden pt-4 lg:block">
          <div className="rounded-xl border border-rule bg-surface/70 p-3">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-bold text-white">
                {user.username.slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{user.username}</span>
                <span className="block max-w-[168px] truncate text-xs text-muted">{user.email}</span>
              </span>
            </div>
            <div className="mt-2.5 flex items-center border-t border-rule pt-2">
              <button
                type="button"
                onClick={() => setDialog({ kind: "password" })}
                className="flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 text-xs font-bold text-muted transition-colors hover:bg-hover hover:text-accent"
              >
                <Icon name="pen" className="size-3.5" />
                修改密码
              </button>
              <span className="h-3.5 w-px bg-rule" aria-hidden="true" />
              <button
                type="button"
                onClick={onLogout}
                className="flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 text-xs font-bold text-muted transition-colors hover:bg-danger-soft hover:text-danger"
              >
                <Icon name="logout" className="size-3.5" />
                退出登录
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-[1160px] px-[18px] pb-12 pt-6 lg:px-11 lg:pb-16 lg:pt-10">
        {view === "dashboard" ? (
          <>
            <header className="mb-5 flex items-start justify-between gap-5 lg:items-center">
              <div>
                <p className="mb-1 text-[13px] text-muted">{formatDay(TODAY)}</p>
                <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">{pageTitle}</h1>
              </div>
              <button type="button" className={btnPrimary} onClick={openAdd}>
                <Icon name="plus" className="size-4" />
                新增习惯
              </button>
            </header>

            <div className="mb-4 flex items-center justify-between gap-5 rounded-xl border border-rule bg-surface px-4 py-3.5 lg:px-5 lg:py-4">
              <div>
                <div className="flex items-center gap-2.5 font-bold">
                  {waiting > 0 && <span className="size-[7px] rounded-full bg-danger" />}
                  <span>
                    {scope.length === 0
                      ? activeTag === "all"
                        ? "今天，从第一个习惯开始"
                        : "这个标签下还没有习惯"
                      : waiting === 0
                        ? "已全部完成"
                        : `还有 ${waiting} 项待完成`}
                  </span>
                </div>
                <p className="mt-0.5 hidden text-[13px] text-muted sm:block">
                  {activeTag === "all" ? "达到每日目标，连续记录才会延续" : "汇总统计当前标签下的习惯，不受筛选影响"}
                </p>
              </div>
              <div className="whitespace-nowrap text-sm font-bold">
                <strong className="text-xl text-accent">{scopedComplete}</strong> / {scope.length} 项完成
              </div>
            </div>

            <div className="mb-3.5 flex items-center justify-between gap-3">
              <div className="inline-flex rounded-[10px] border border-rule bg-surface p-[3px]" role="group" aria-label="按完成状态筛选">
                {(
                  [
                    ["all", "全部"],
                    ["pending", "未完成"],
                    ["done", "已完成"],
                  ] as [Filter, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setFilter(value)}
                    aria-pressed={filter === value}
                    className={`rounded-[7px] px-3.5 py-[7px] text-[13px] font-bold ${
                      filter === value ? "bg-accent-muted text-accent" : "text-muted hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[13px] text-muted">共 {list.length} 项</span>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {list.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-rule px-5 py-16 text-center text-muted lg:col-span-2">
                  <strong className="mb-1.5 block text-[15px] text-ink">
                    {filter === "done"
                      ? "还没有已完成的习惯"
                      : scope.length === 0
                        ? "这里还没有习惯"
                        : "今天已全部完成"}
                  </strong>
                  {filter === "done"
                    ? "完成任意一个习惯后会出现在这里。"
                    : scope.length === 0
                      ? "点击右上角「新增习惯」开始记录。"
                      : "当前条件下没有待完成的习惯，可切换到「已完成」查看。"}
                </div>
              ) : (
                list.map((habit) => (
                  <HabitCard
                    key={habit.id}
                    habit={habit}
                    tag={tagOf(habit)}
                    menuOpen={openMenuId === habit.id}
                    onToggleMenu={() => setOpenMenuId(openMenuId === habit.id ? null : habit.id)}
                    onCloseMenu={() => setOpenMenuId(null)}
                    onCheckin={() => addCheckin(habit.id)}
                    onCancel={() => cancelCheckin(habit.id)}
                    onMakeup={() => {
                      setOpenMenuId(null);
                      setDialog({ kind: "makeup", habitId: habit.id });
                    }}
                    onEdit={() => {
                      setOpenMenuId(null);
                      setDialog({ kind: "habit", mode: "edit", habitId: habit.id });
                    }}
                    onHide={() => {
                      setOpenMenuId(null);
                      setDialog({ kind: "confirm", action: "hide", habitId: habit.id });
                    }}
                    onDelete={() => {
                      setOpenMenuId(null);
                      setDialog({ kind: "confirm", action: "delete", habitId: habit.id });
                    }}
                    onAssignTag={() => {
                      setOpenMenuId(null);
                      setDialog({ kind: "assign", habitId: habit.id });
                    }}
                  />
                ))
              )}
            </div>
          </>
        ) : (
          <>
            <header className="mb-5 flex items-start justify-between gap-5 lg:items-center">
              <div>
                <p className="mb-1 text-[13px] text-muted">保留记录，随时恢复</p>
                <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">已隐藏的习惯</h1>
              </div>
              <button type="button" className={btnPrimary} onClick={openAdd}>
                <Icon name="plus" className="size-4" />
                新增习惯
              </button>
            </header>

            <div className="grid gap-3">
              {hidden.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-rule px-5 py-16 text-center text-muted">
                  <strong className="mb-1.5 block text-[15px] text-ink">暂无已隐藏的习惯</strong>
                  隐藏后可以随时恢复。
                </div>
              ) : (
                hidden.map((habit) => {
                  const tag = tagOf(habit);
                  return (
                    <article
                      key={habit.id}
                      className="flex flex-wrap items-center gap-3.5 rounded-xl border border-rule bg-surface px-4 py-4 lg:px-5"
                    >
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base font-bold">{habit.name}</h2>
                        <p className="mt-0.5 text-[13px] text-muted">
                          每日 {habit.target} 次 · 累计 {totalOf(habit)} 次{tag ? ` · ${tag.name}` : ""}
                        </p>
                      </div>
                      <button type="button" className={btnSecondary} onClick={() => restoreHabit(habit.id)}>
                        <Icon name="restore" className="size-4" />
                        恢复
                      </button>
                      <button
                        type="button"
                        aria-label={`删除 ${habit.name}`}
                        className={iconBtn}
                        onClick={() => setDialog({ kind: "confirm", action: "delete", habitId: habit.id })}
                      >
                        <Icon name="trash" />
                      </button>
                    </article>
                  );
                })
              )}
            </div>
          </>
        )}
      </main>

      {openMenuId !== null && (
        <div className="fixed inset-0 z-[5]" onClick={() => setOpenMenuId(null)} aria-hidden="true" />
      )}

      {dialog?.kind === "habit" && (
        <HabitDialog
          mode={dialog.mode}
          habit={dialog.mode === "edit" && dialog.habitId ? findHabit(dialog.habitId) : undefined}
          tags={tags}
          lockedTagId={
            dialog.mode === "add" && activeTag !== "all" && activeTag !== "none" ? activeTag : null
          }
          takenNames={takenNames}
          onClose={() => setDialog(null)}
          onSubmit={submitHabit}
        />
      )}

      {dialog?.kind === "tag" && (
        <TagDialog
          mode={dialog.mode}
          tag={dialog.mode === "edit" && dialog.tagId ? tags.find((tag) => tag.id === dialog.tagId) : undefined}
          tags={tags}
          onClose={() => setDialog(null)}
          onSubmit={submitTag}
        />
      )}

      {dialog?.kind === "assign" && activeHabit && (
        <AssignDialog
          habit={activeHabit}
          tags={tags}
          onClose={() => setDialog(null)}
          onSave={(tagId) => {
            const client = supabase;
            if (!client) return;
            const id = activeHabit.id;
            setDialog(null);
            setToast("标签已更新");
            void commit(
              () => {
                const apply = (habit: Habit) => (habit.id === id ? { ...habit, tagId } : habit);
                setHabits((current) => current.map(apply));
                setHidden((current) => current.map(apply));
              },
              () => assignHabitTag(client, id, tagId),
            );
          }}
        />
      )}

      {dialog?.kind === "tagDelete" && activeTagModel && (
        <TagDeleteDialog
          tag={activeTagModel}
          count={
            habitsOfTag(activeTagModel.id).length +
            hidden.filter((habit) => habit.tagId === activeTagModel.id).length
          }
          onClose={() => setDialog(null)}
          onConfirm={confirmTagDelete}
        />
      )}

      {dialog?.kind === "makeup" && activeHabit && (
        <MakeupDialog
          habit={activeHabit}
          onClose={() => setDialog(null)}
          onMakeup={() => makeup(activeHabit.id)}
        />
      )}

      {dialog?.kind === "confirm" && activeHabit && (
        <ConfirmDialog
          title={dialog.action === "delete" ? "删除习惯" : "隐藏习惯"}
          message={
            dialog.action === "delete" ? (
              <>
                <strong className="text-ink">{activeHabit.name}</strong> 及其历史打卡记录将不再展示，且无法恢复。
              </>
            ) : (
              <>
                <strong className="text-ink">{activeHabit.name}</strong> 将移至已隐藏列表，历史记录保留，可随时恢复。
              </>
            )
          }
          confirmLabel={dialog.action === "delete" ? "确认删除" : "确认隐藏"}
          danger={dialog.action === "delete"}
          onClose={() => setDialog(null)}
          onConfirm={confirmHabitAction}
        />
      )}

      {dialog?.kind === "password" && (
        <PasswordDialog
          onClose={() => setDialog(null)}
          onSubmit={async (current, next) => {
            const message = await onChangePassword(current, next);
            if (message) return message;
            setDialog(null);
            return null;
          }}
        />
      )}

      <Toast message={toast} />
    </div>
  );
}

function TagRow({
  active,
  name,
  count,
  waiting,
  onSelect,
  onEdit,
  onDelete,
}: {
  active: boolean;
  name: string;
  count: number;
  waiting: boolean;
  onSelect: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div
      className={`flex min-w-0 items-center rounded-[8px] lg:w-full ${
        active ? "bg-surface" : "bg-surface lg:bg-transparent hover:bg-hover"
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-left text-xs lg:px-2 lg:py-[7px] lg:text-[13px] ${
          active ? "font-bold text-accent" : "text-muted"
        }`}
      >
        <span className="truncate">{name}</span>
        {waiting && <span className="size-[7px] shrink-0 rounded-full bg-danger" aria-label="有未完成习惯" />}
        <span className="ml-auto hidden pl-1.5 text-xs font-normal text-muted lg:block">{count}</span>
      </button>
      {onEdit && onDelete && (
        <span className="flex gap-px pr-1">
          <SmallIconButton label={`编辑标签 ${name}`} onClick={onEdit}>
            <Icon name="pen" className="size-4" />
          </SmallIconButton>
          <SmallIconButton label={`删除标签 ${name}`} onClick={onDelete} danger>
            <Icon name="trash" className="size-4" />
          </SmallIconButton>
        </span>
      )}
    </div>
  );
}

function HabitCard({
  habit,
  tag,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onCheckin,
  onCancel,
  onMakeup,
  onEdit,
  onHide,
  onDelete,
  onAssignTag,
}: {
  habit: Habit;
  tag: Tag | null;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onCheckin: () => void;
  onCancel: () => void;
  onMakeup: () => void;
  onEdit: () => void;
  onHide: () => void;
  onDelete: () => void;
  onAssignTag: () => void;
}) {
  const today = recordOf(habit, TODAY).count;
  const complete = today >= habit.target;
  const percent = Math.min(100, Math.round((today / habit.target) * 100));

  return (
    <article className="relative min-w-0 rounded-[18px] border border-rule bg-surface p-4 lg:p-5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-start gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-base font-bold">
              {habit.name}
              {!complete && <span className="size-[7px] rounded-full bg-danger" aria-label="今日待完成" />}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <span>每日 {habit.target} 次</span>
              {tag && (
                <span className="rounded-full bg-accent-soft px-2 py-px text-xs text-accent">{tag.name}</span>
              )}
            </p>
          </div>
        </div>

        <div className="group/menu relative">
          <button
            type="button"
            className={iconBtn}
            aria-label="更多操作"
            aria-expanded={menuOpen}
            onClick={onToggleMenu}
          >
            <Icon name="more" />
          </button>
          <div
            className={`absolute right-0 top-[38px] z-[6] w-[148px] rounded-[10px] border border-rule bg-surface p-1.5 shadow-[0_8px_30px_rgba(24,34,28,0.07)] ${
              menuOpen ? "block" : "hidden group-hover/menu:block group-focus-within/menu:block"
            }`}
          >
            <MenuButton onClick={onMakeup} icon="calendar" label="补打卡" />
            <MenuButton onClick={onEdit} icon="pen" label="编辑习惯" />
            <MenuButton onClick={onHide} icon="hide" label="隐藏习惯" />
            <MenuButton onClick={onDelete} icon="trash" label="删除习惯" danger />
            <div className="my-1 h-px bg-rule" />
            <MenuButton onClick={onAssignTag} icon="tag" label="新增/修改标签" />
          </div>
        </div>
      </div>

      <div className="my-5 flex gap-[22px]">
        <div>
          <span className="block text-xl font-bold leading-tight">{streakOf(habit)} 天</span>
          <span className="mt-1 block text-xs text-muted">当前连续</span>
        </div>
        <div>
          <span className="block text-xl font-bold leading-tight">{totalOf(habit)} 次</span>
          <span className="mt-1 block text-xs text-muted">累计打卡</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-rule pt-4">
        <div>
          <span className="text-xs text-muted">
            今日 {today}/{habit.target}
          </span>
          <div className="mt-1.5 h-[5px] w-[92px] overflow-hidden rounded-full bg-rule">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${percent}%` }} />
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {today > 0 && (
            <button type="button" onClick={onCancel} className="p-1 text-[13px] text-muted hover:text-accent">
              撤销
            </button>
          )}
          <button
            type="button"
            onClick={onCheckin}
            disabled={complete}
            className={complete ? `${btnPrimary} min-h-10 px-3` : `${btnSecondary} min-h-10 px-3`}
          >
            <Icon name={complete ? "check" : "plus"} className="size-4" />
            {complete ? "已完成" : "打卡"}
          </button>
        </div>
      </div>

      {menuOpen && <button type="button" tabIndex={-1} aria-hidden="true" className="hidden" onClick={onCloseMenu} />}
    </article>
  );
}

function MenuButton({
  onClick,
  icon,
  label,
  danger,
}: {
  onClick: () => void;
  icon: "calendar" | "pen" | "hide" | "trash" | "tag";
  label: string;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-[7px] px-[9px] py-2 text-left text-[13px] ${
        danger ? "text-danger hover:bg-danger-soft" : "text-muted hover:bg-hover hover:text-ink"
      }`}
    >
      <Icon name={icon} className="size-4" />
      {label}
    </button>
  );
}
