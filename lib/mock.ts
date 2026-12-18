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
  id: string;
  name: string;
  target: number;
  tagId: string | null;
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
