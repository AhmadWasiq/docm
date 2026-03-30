import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types'; // Corrected import path
import { ENV } from '@/lib/env';

// Check if credentials are available
if (!ENV.SUPABASE_URL) {
  console.error("Missing environment variable: SUPABASE_URL");
}
if (!ENV.SUPABASE_ANON_KEY) {
  console.error("Missing environment variable: SUPABASE_ANON_KEY");
}

// Create and export the Supabase client
// Use the Database type parameter for type safety
// Temporarily remove all optional auth settings
export const supabase = createClient<Database>(ENV.SUPABASE_URL, ENV.SUPABASE_ANON_KEY);

// Add TypeScript declaration for window object
declare global {
  interface Window {
    __SUPABASE_CONFIG__?: {
      VITE_SUPABASE_URL?: string;
      VITE_SUPABASE_ANON_KEY?: string;
      NEXT_PUBLIC_SUPABASE_URL?: string;
      NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
      [key: string]: string | undefined;
    };
  }
}

console.log('Supabase client initialized'); 