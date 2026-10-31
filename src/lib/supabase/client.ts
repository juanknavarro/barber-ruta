import { createClient } from '@supabase/supabase-js';
import { Database } from '@/types/database';

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder-url.supabase.co';
// Sanitize URL: clean /rest/v1 or trailing slashes to prevent PGRST125 duplicate routes error
const supabaseUrl = rawUrl.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey);

export function getSupabaseClient() {
  return supabase;
}
