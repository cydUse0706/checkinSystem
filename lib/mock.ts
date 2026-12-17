export type IconName =
  | "check"
  | "grid"
  | "archive"
  | "plus"
  | "more"
  | "water"
  | "book"
  | "run"
  | "moon"
  | "leaf"
  | "pen"
  | "sun"
  | "restore"
  | "trash"
  | "close"
  | "calendar"
  | "chevron"
  | "tag"
  | "hide"
  | "logout";

export type Tag = { id: string; name: string };

export type DayRecord = { count: number; makeup: number };

export type Habit = {
  id: number;
  name: string;
  target: number;
  tagId: string | null;
  icon: IconName;
  days: Record<string, DayRecord>;
};

export const TODAY = startOfDay(new Date());
export const YESTERDAY = addDays(TODAY, -1);
export const MAX_VISIBLE = 10;
export const MAX_HIDDEN = 20;
export const MAX_TAGS = 5;

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, offset: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function dateKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function sameDay(a: Date, b: Date) {
  return dateKey(a) === dateKey(b);
}

export function formatDay(date: Date) {
  const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  return `${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`;
}

export function recordOf(habit: Habit, date: Date): DayRecord {
  return habit.days[dateKey(date)] ?? { count: 0, makeup: 0 };
}

export function isComplete(habit: Habit, date: Date) {
  return recordOf(habit, date).count >= habit.target;
}

export function totalOf(habit: Habit) {
  return Object.values(habit.days).reduce((sum, item) => sum + item.count, 0);
}

export function streakOf(habit: Habit) {
  let cursor = isComplete(habit, TODAY) ? TODAY : addDays(TODAY, -1);
  let streak = 0;
  while (isComplete(habit, cursor) && streak < 400) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function hasWaiting(list: Habit[]) {
  return list.some((habit) => !isComplete(habit, TODAY));
}

export function normalizeName(value: string) {
  return value.trim().toLowerCase();
}

function seedHabit(config: {
  id: number;
  name: string;
  target: number;
  tagId: string | null;
  icon: IconName;
}): Habit {
  const days: Record<string, DayRecord> = {};
  for (let i = 1; i <= 40; i++) {
    const date = addDays(TODAY, -i);
    const rest = (config.id * 13 + i * 7) % 10;
    let count = 0;
    if (rest < 6) count = config.target;
    else if (rest < 8) count = Math.max(0, config.target - 1);
    days[dateKey(date)] = { count, makeup: 0 };
  }
  return { ...config, days };
}

export function seedState() {
  const tags: Tag[] = [
    { id: "t1", name: "健康" },
    { id: "t2", name: "成长" },
  ];

  const habits: Habit[] = [
    seedHabit({ id: 1, name: "喝水", target: 3, tagId: "t1", icon: "water" }),
    seedHabit({ id: 2, name: "阅读 30 分钟", target: 1, tagId: "t2", icon: "book" }),
    seedHabit({ id: 3, name: "运动", target: 1, tagId: "t1", icon: "run" }),
    seedHabit({ id: 4, name: "冥想", target: 2, tagId: null, icon: "moon" }),
  ];

  const hidden: Habit[] = [
    seedHabit({ id: 101, name: "早起", target: 1, tagId: "t2", icon: "sun" }),
    seedHabit({ id: 102, name: "练字", target: 1, tagId: null, icon: "pen" }),
  ];

  const todaySeed: Record<number, number> = { 1: 1, 2: 1, 3: 0, 4: 2 };
  const yesterdaySeed: Record<number, number> = { 1: 1, 2: 1, 3: 1, 4: 2 };

  [...habits, ...hidden].forEach((habit) => {
    habit.days[dateKey(TODAY)] = { count: todaySeed[habit.id] ?? 0, makeup: 0 };
    const yesterday = yesterdaySeed[habit.id];
    if (yesterday !== undefined) {
      habit.days[dateKey(YESTERDAY)] = { count: yesterday, makeup: 0 };
    }
  });

  return { tags, habits, hidden };
}
