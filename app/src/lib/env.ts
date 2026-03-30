/**
 * Environment variables utility for cross-platform compatibility
 * 
 * This utility handles environment variables across different environments:
 * - Vite development (import.meta.env)
 * - Vercel deployment (process.env)
 * - Browser runtime (fallback, though less secure)
 */

// Function to get environment variables that works across different environments
export function getEnvVar(name: string): string {
  // Try Vite's import.meta.env first (for development)
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[name]) {
    return import.meta.env[name];
  }
  
  // For Vercel and other environments that use process.env
  if (typeof process !== 'undefined' && process.env && process.env[name]) {
    return process.env[name];
  }
  
  // For browser-based environment variables (less secure, but might be needed as fallback)
  if (typeof window !== 'undefined' && window.__ENV_CONFIG__ && window.__ENV_CONFIG__[name]) {
    return window.__ENV_CONFIG__[name];
  }
  
  return '';
}

// Common environment variables used throughout the app
export const ENV = {
  // Supabase
  SUPABASE_URL: getEnvVar('VITE_SUPABASE_URL') || getEnvVar('NEXT_PUBLIC_SUPABASE_URL') || '',
  SUPABASE_ANON_KEY: getEnvVar('VITE_SUPABASE_ANON_KEY') || getEnvVar('NEXT_PUBLIC_SUPABASE_ANON_KEY') || '',
  
  // Google OAuth
  GOOGLE_CLIENT_ID: getEnvVar('VITE_GOOGLE_CLIENT_ID') || getEnvVar('NEXT_PUBLIC_GOOGLE_CLIENT_ID') || '',
  GOOGLE_REDIRECT_URI: getEnvVar('VITE_GOOGLE_REDIRECT_URI') || getEnvVar('NEXT_PUBLIC_GOOGLE_REDIRECT_URI') || '',
  
  // API Keys
  OPENAI_API_KEY: getEnvVar('VITE_OPENAI_API_KEY') || getEnvVar('OPENAI_API_KEY') || '',
  OPENROUTER_API_KEY: getEnvVar('VITE_OPENROUTER_API_KEY') || getEnvVar('OPENROUTER_API_KEY') || '',
  
  // Other
  GMAIL_USER: getEnvVar('VITE_GMAIL_USER') || getEnvVar('GMAIL_USER') || '',
  
  // Environment detection
  IS_PRODUCTION: getEnvVar('NODE_ENV') === 'production' || window.location.hostname !== 'localhost',
}

// Add TypeScript declaration for window object
declare global {
  interface Window {
    __ENV_CONFIG__?: {
      [key: string]: string | undefined;
    };
  }
} 