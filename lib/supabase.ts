import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// 环境变量缺失时保持为 null，由页面提示配置，避免构建直接失败
export const supabase = url && key ? createClient(url, key) : null;
