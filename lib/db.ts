import type { SupabaseClient } from "@supabase/supabase-js";
import type { DayRecord, Habit, Tag } from "@/lib/mock";

type HabitRow = {
  id: string;
  name: string;
  target_count: number;
  tag_id: string | null;
  is_hidden: boolean;
};

type CheckInRow = {
  habit_id: string;
  check_date: string;
  kind: "check" | "makeup";
};

const HABIT_COLUMNS = "id, name, target_count, tag_id, is_hidden";

function toHabit(row: HabitRow, days: Record<string, DayRecord>): Habit {
  return {
    id: row.id,
    name: row.name,
    target: row.target_count,
    tagId: row.tag_id,
    days,
  };
}

export type Workspace = {
  tags: Tag[];
  habits: Habit[];
  hidden: Habit[];
};

// 读取当前登录用户的标签、习惯与打卡记录（权限由数据库 RLS 兜底）
// 三个查询并行执行，登录后只需一次网络往返
export async function fetchWorkspace(client: SupabaseClient): Promise<Workspace> {
  const [tagResult, habitResult, checkInResult] = await Promise.all([
    client.from("tags").select("id, name").is("deleted_at", null).order("created_at", { ascending: true }),
    client.from("habits").select(HABIT_COLUMNS).is("deleted_at", null).order("created_at", { ascending: true }),
    // 累计打卡需要完整历史，只取 3 个字段，单用户数据量很小
    client.from("check_ins").select("habit_id, check_date, kind"),
  ]);

  const failure = tagResult.error ?? habitResult.error ?? checkInResult.error;
  if (failure) throw new Error(failure.message);

  const daysByHabit = new Map<string, Record<string, DayRecord>>();
  for (const row of (checkInResult.data ?? []) as CheckInRow[]) {
    const days = daysByHabit.get(row.habit_id) ?? {};
    const record = days[row.check_date] ?? { count: 0, makeup: 0 };
    days[row.check_date] = {
      count: record.count + 1,
      makeup: record.makeup + (row.kind === "makeup" ? 1 : 0),
    };
    daysByHabit.set(row.habit_id, days);
  }

  const habits: Habit[] = [];
  const hidden: Habit[] = [];
  for (const row of (habitResult.data ?? []) as HabitRow[]) {
    const habit = toHabit(row, daysByHabit.get(row.id) ?? {});
    if (row.is_hidden) hidden.push(habit);
    else habits.push(habit);
  }

  return { tags: (tagResult.data ?? []) as Tag[], habits, hidden };
}

export async function createHabit(
  client: SupabaseClient,
  userId: string,
  input: { name: string; target: number; tagId: string | null },
): Promise<Habit> {
  const { data, error } = await client
    .from("habits")
    .insert({
      user_id: userId,
      name: input.name,
      target_count: input.target,
      tag_id: input.tagId,
    })
    .select(HABIT_COLUMNS)
    .single();

  if (error) throw error;
  return toHabit(data as HabitRow, {});
}

// 编辑习惯：名称、每日目标次数与所属标签；重名与标签归属由数据库约束兜底
export async function updateHabit(
  client: SupabaseClient,
  habitId: string,
  input: { name: string; target: number; tagId: string | null },
): Promise<void> {
  const { error } = await client
    .from("habits")
    .update({ name: input.name, target_count: input.target, tag_id: input.tagId })
    .eq("id", habitId);
  if (error) throw error;
}

// 隐藏或恢复：只切换 is_hidden，hidden_at 与数量上限由数据库触发器维护
export async function setHabitHidden(
  client: SupabaseClient,
  habitId: string,
  hidden: boolean,
): Promise<void> {
  const { error } = await client.from("habits").update({ is_hidden: hidden }).eq("id", habitId);
  if (error) throw error;
}

// 删除习惯为软删除，写 deleted_at 后不再展示且释放名称与名额
export async function deleteHabit(client: SupabaseClient, habitId: string): Promise<void> {
  const { error } = await client
    .from("habits")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", habitId);
  if (error) throw error;
}

// 打卡：写入今天的一条正常打卡；日期由界面传入，服务端触发器校验是否为今天且未超过目标
export async function checkInHabit(
  client: SupabaseClient,
  userId: string,
  habitId: string,
  date: string,
): Promise<void> {
  const { error } = await client
    .from("check_ins")
    .insert({ habit_id: habitId, user_id: userId, check_date: date, kind: "check" });
  if (error) throw error;
}

// 补打卡：仅昨天可补，每次 1 条，类型记为 makeup
export async function makeupHabit(
  client: SupabaseClient,
  userId: string,
  habitId: string,
  date: string,
): Promise<void> {
  const { error } = await client
    .from("check_ins")
    .insert({ habit_id: habitId, user_id: userId, check_date: date, kind: "makeup" });
  if (error) throw error;
}

// 取消当天最近一次正常打卡；没有可取消的记录时返回 false
// 补签记录与历史记录按数据库策略不可删除
export async function cancelCheckIn(
  client: SupabaseClient,
  habitId: string,
  date: string,
): Promise<boolean> {
  const { data, error } = await client
    .from("check_ins")
    .select("id")
    .eq("habit_id", habitId)
    .eq("check_date", date)
    .eq("kind", "check")
    .order("checked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return false;

  const { error: deleteError } = await client.from("check_ins").delete().eq("id", data.id);
  if (deleteError) throw deleteError;
  return true;
}

// 更换或清除习惯标签，tagId 为 null 即转入未分类
export async function assignHabitTag(
  client: SupabaseClient,
  habitId: string,
  tagId: string | null,
): Promise<void> {
  const { error } = await client.from("habits").update({ tag_id: tagId }).eq("id", habitId);
  if (error) throw error;
}

export async function createTag(client: SupabaseClient, userId: string, name: string): Promise<Tag> {
  const { data, error } = await client
    .from("tags")
    .insert({ user_id: userId, name })
    .select("id, name")
    .single();

  if (error) throw error;
  return data as Tag;
}

// 标签改名，标签内习惯按 tag_id 关联，自动跟随新名称
export async function updateTag(client: SupabaseClient, tagId: string, name: string): Promise<void> {
  const { error } = await client.from("tags").update({ name }).eq("id", tagId);
  if (error) throw error;
}

export type TagDeleteMode = "none" | "hide" | "delete";

// 删除标签（软删除）并按所选方式处理标签内习惯
// none=仅删标签，习惯转未分类；hide=先隐藏指定习惯，其余转未分类；delete=连同标签内习惯一起软删除
export async function deleteTag(
  client: SupabaseClient,
  tagId: string,
  mode: TagDeleteMode,
  hideIds: string[] = [],
): Promise<void> {
  if (mode === "hide" && hideIds.length > 0) {
    const { error } = await client.from("habits").update({ is_hidden: true }).in("id", hideIds);
    if (error) throw error;
  }

  if (mode === "delete") {
    const { error } = await client
      .from("habits")
      .update({ deleted_at: new Date().toISOString() })
      .eq("tag_id", tagId)
      .is("deleted_at", null);
    if (error) throw error;
  } else {
    // 标签删除前先把习惯的归属清空，避免引用已删除的标签
    const { error } = await client
      .from("habits")
      .update({ tag_id: null })
      .eq("tag_id", tagId)
      .is("deleted_at", null);
    if (error) throw error;
  }

  const { error } = await client
    .from("tags")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", tagId);
  if (error) throw error;
}

export function describeDbError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  // 标签重名的报错同时含 duplicate key，需先于习惯重名判断
  if (message.includes("tags_user_name_unique")) {
    return "已存在同名标签";
  }
  if (message.includes("habits_user_name_unique") || message.includes("duplicate key")) {
    return "已存在同名习惯，请换一个名称";
  }
  return message || "操作失败，请稍后重试";
}
