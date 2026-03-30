import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Session } from '@supabase/supabase-js';
import { ENV } from '@/lib/env';

// Get environment variables from our utility
const clientId = ENV.GOOGLE_CLIENT_ID;
// REMOVED: Client secret is no longer needed client-side
// const clientSecret = import.meta.env.VITE_GOOGLE_CLIENT_SECRET;
const redirectUri = ENV.GOOGLE_REDIRECT_URI || window.location.origin + "/auth/callback";

// Combined scopes for Gmail and Google Calendar
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.events'
].join(' ');

class GoogleAuthService {
  constructor() {
    // Constructor can be empty or perform other setup
  }

  /**
   * [DEPRECATED if using Supabase flow] 
   * Create Google authentication URL with all necessary scopes
   */
  public getAuthUrl(): string {
    console.warn("getAuthUrl is likely deprecated if using supabase.auth.signInWithOAuth");
    const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
    const params = new URLSearchParams({
      client_id: clientId, // Still requires VITE_GOOGLE_CLIENT_ID
      redirect_uri: redirectUri,
      response_type: 'code',
      access_type: 'offline',
      prompt: 'consent',
      scope: SCOPES
    });

    const finalAuthUrl = `${authUrl}?${params.toString()}`;
    console.log("Generated Redirect URI:", redirectUri);
    console.log("Generated Auth URL:", finalAuthUrl);
    return finalAuthUrl;
  }

  /**
   * [DEPRECATED if using Supabase flow]
   * Exchange authorization code for access and refresh tokens via Edge Function
   */
  public async getTokensFromCode(code: string): Promise<any> {
     console.warn("getTokensFromCode is likely deprecated if using supabase.auth.signInWithOAuth");
    try {
      const { data: tokens, error: functionError } = await supabase.functions.invoke('google-auth', {
        body: { action: 'token-exchange', code: code }
      });
      if (functionError) throw new Error(`Edge Function Error: ${functionError.message}`);
      if (tokens.error) throw new Error(`Google API Error: ${tokens.error_description || tokens.error}`);
      // Save to localStorage (original behavior)
      localStorage.setItem('google_access_token', tokens.access_token);
      if (tokens.refresh_token) localStorage.setItem('google_refresh_token', tokens.refresh_token);
      localStorage.setItem('google_expiry_date', (Date.now() + tokens.expires_in * 1000).toString());
      // ... other localStorage sets ... 
      return tokens;
    } catch (error) {
      console.error('Error in getTokensFromCode (DEPRECATED?):', error);
      throw error;
    }
  }

  /**
   * [REMOVED/DEPRECATED] Refresh access token via Edge Function is no longer needed.
   * Supabase session refresh should handle this.
   */
  // public async refreshAccessToken(): Promise<string> { ... }

  /**
   * Gets a valid Google access token using the unified token management system.
   * This now uses the same token source as the backend services.
   */
  public async ensureAccessToken(): Promise<string> {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();

    if (sessionError) {
      console.error("Error getting Supabase session:", sessionError);
      await this.logout();
      throw new Error("Could not get user session. Please log in again.");
    }

    if (!session) {
      console.log("No Supabase session found in ensureAccessToken.");
      await this.logout();
      throw new Error("Authentication required. No session found.");
    }

    try {
      // Use the unified token service that handles refresh automatically
      const { data, error } = await supabase.functions.invoke('get-google-token');
      
      if (error) {
        console.error("Error getting Google token:", error);
        
        // Parse error details
        let errorMessage = error.message || 'Failed to get Google token.';
        try {
          const errorDetails = JSON.parse(error.context?.responseText || '{}');
          errorMessage = errorDetails.error || errorMessage;
          
          // Handle specific error codes
          if (errorDetails.code === 'GOOGLE_AUTH_REQUIRED' || errorDetails.code === 'REAUTH_REQUIRED') {
            await this.logout();
            throw new Error('Your Google account needs to be reconnected. Please sign in again.');
          }
          
        } catch (parseError) {
          // If JSON parsing fails, check status code
          if (error.context?.status === 401) {
            await this.logout();
            throw new Error('Your Google authentication has expired. Please sign in again.');
          }
        }
        
        throw new Error(errorMessage);
      }

      if (data && data.error) {
        console.error("Google token service error:", data.error);
        
        if (data.code === 'GOOGLE_AUTH_REQUIRED' || data.code === 'REAUTH_REQUIRED') {
          await this.logout();
          throw new Error('Your Google account needs to be reconnected. Please sign in again.');
        }
        
        throw new Error(data.error);
      }

      if (!data || !data.access_token) {
        throw new Error('Invalid response from token service');
      }

      console.log("Successfully obtained Google access token from unified service.");
      return data.access_token;
      
    } catch (error) {
      console.error("Failed to get Google access token:", error);
      
      // Fallback to provider_token if available (for backward compatibility during transition)
      if (session.provider_token) {
        console.log("Falling back to provider_token from Supabase session.");
        return session.provider_token;
      }
      
      throw error;
    }
  }

  /**
   * Check if user is currently authorized based on Supabase session.
   */
  public async isAuthorized(): Promise<boolean> {
     // Check Supabase session instead of localStorage
     const { data: { session }, error } = await supabase.auth.getSession();
     if (error || !session) {
       return false;
     }
     // Consider a session with a provider_token as authorized for Google services
     // Optionally, add expiry check here too for stricter validation
     const expiresAt = session.expires_at ? session.expires_at * 1000 : 0;
     return !!session.provider_token && (Date.now() < expiresAt - 60000); 
  }

  /**
   * Logout - clear local storage and sign out from Supabase.
   */
  public async logout(): Promise<void> {
    console.log("GoogleAuthService: Logging out...");
    try {
      // Remove tokens and user info from localStorage
      localStorage.removeItem('google_access_token');
      localStorage.removeItem('google_refresh_token');
      localStorage.removeItem('google_user_info');
      localStorage.removeItem('google_token_expiry');
      localStorage.removeItem('supabase_access_token'); 
      localStorage.removeItem('supabase_refresh_token');
      localStorage.removeItem('supabase_user');
      localStorage.removeItem('supabase_token_expiry'); 

      // Sign out from Supabase
      const { error } = await supabase.auth.signOut();
      if (error) {
        console.error("Error signing out from Supabase during GoogleAuthService logout:", error);
        // We might still want to proceed with clearing local state even if Supabase signout fails
      } else {
        console.log("Successfully signed out from Supabase.");
      }
    } catch (error) {
      console.error("Error during logout:", error);
    }
  }
}

// Export a single instance
const googleAuthService = new GoogleAuthService();
export default googleAuthService;

// Google OAuth flow
export const initiateGoogleAuth = () => {
  const scope = 'email profile https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly';
  const responseType = 'code';
  const accessType = 'offline';
  const prompt = 'consent';

  // Construct the OAuth URL
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.append('client_id', clientId);
  authUrl.searchParams.append('redirect_uri', redirectUri);
  authUrl.searchParams.append('response_type', responseType);
  authUrl.searchParams.append('scope', scope);
  authUrl.searchParams.append('access_type', accessType);
  authUrl.searchParams.append('prompt', prompt);

  // Redirect the user to Google's authorization page
  window.location.href = authUrl.toString();
};

// Function to handle auth callback - will be used in callback page
export const handleAuthCallback = async (code: string) => {
  // We'll handle the token exchange on the server side via Supabase edge function
  // to avoid exposing client secret in frontend code
  try {
    const response = await fetch('/api/auth/google/callback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code, redirectUri }),
    });
    return await response.json();
  } catch (error) {
    console.error('Error exchanging code for token:', error);
    throw error;
  }
}; 