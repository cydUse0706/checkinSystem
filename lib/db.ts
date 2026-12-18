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

export async function createTag(client: SupabaseClient, userId: string, name: string): Promise<Tag> {
  const { data, error } = await client
    .from("tags")
    .insert({ user_id: userId, name })
    .select("id, name")
    .single();

  if (error) throw error;
  return data as Tag;
}

export function describeDbError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (message.includes("habits_user_name_unique") || message.includes("duplicate key")) {
    return "已存在同名习惯，请换一个名称";
  }
  if (message.includes("tags_user_name_unique")) {
    return "已存在同名标签";
  }
  return message || "操作失败，请稍后重试";
}
