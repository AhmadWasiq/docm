import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID")!;
const GOOGLE_CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET")!;

// Encryption/decryption functions (same as other functions)
async function decryptToken(encryptedTokenBase64: string): Promise<string> {
  try {
    const encryptedToken = atob(encryptedTokenBase64);
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    
    // Simple decryption placeholder - replace with actual encryption logic
    return decoder.decode(encoder.encode(encryptedToken));
  } catch (error) {
    console.error("Token decryption failed:", error);
    throw new Error("Failed to decrypt token.");
  }
}

async function encryptToken(token: string): Promise<string> {
  try {
    // Simple encryption placeholder - replace with actual encryption logic
    return btoa(token);
  } catch (error) {
    console.error("Token encryption failed:", error);
    throw new Error("Failed to encrypt token.");
  }
}

async function refreshGoogleAccessToken(refreshToken: string, userId: string): Promise<{ accessToken: string; expiresAt: string; newRefreshToken?: string } | null> {
  console.log(`Proactive Refresh: Attempting to refresh access token for user ${userId}...`);
  
  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    
    const tokenData = await response.json();
    
    if (!response.ok) {
      console.error(`Proactive Refresh: Token refresh failed for user ${userId}:`, tokenData);
      
      // Handle specific error cases
      if (tokenData.error === 'invalid_grant' || tokenData.error === 'invalid_token') {
        console.error(`Proactive Refresh: Refresh token invalid/revoked for user ${userId}`);
        return null; // Signal that this token should be deleted
      }
      
      throw new Error(`Google token refresh failed: ${tokenData.error_description || tokenData.error || 'Unknown error'}`);
    }
    
    const newAccessToken = tokenData.access_token;
    const expiresIn = tokenData.expires_in;
    const newExpiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
    const newRefreshToken = tokenData.refresh_token; // May be undefined
    
    console.log(`Proactive Refresh: Token refreshed successfully for user ${userId}`);
    
    return {
      accessToken: newAccessToken,
      expiresAt: newExpiresAt,
      newRefreshToken: newRefreshToken
    };
    
  } catch (error) {
    console.error(`Proactive Refresh: Error refreshing token for user ${userId}:`, error);
    throw error;
  }
}

serve(async (req) => {
  console.log(`[${new Date().toISOString()}] Proactive Google Token Refresh: Function Invoked`);
  
  try {
    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    
    // 1. Find all tokens that expire within the next 15 minutes
    const refreshThreshold = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 minutes from now
    
    console.log(`Proactive Refresh: Looking for tokens expiring before ${refreshThreshold}`);
    
    const { data: expiringTokens, error: fetchError } = await supabaseAdmin
      .from('google_oauth_tokens')
      .select('user_id, encrypted_refresh_token, expires_at')
      .lt('expires_at', refreshThreshold)
      .not('encrypted_refresh_token', 'is', null);
    
    if (fetchError) {
      console.error('Proactive Refresh: Error fetching expiring tokens:', fetchError);
      return new Response(`Database error: ${fetchError.message}`, { status: 500 });
    }
    
    if (!expiringTokens || expiringTokens.length === 0) {
      console.log('Proactive Refresh: No tokens need refreshing at this time');
      return new Response(JSON.stringify({ 
        message: 'No tokens need refreshing', 
        checked_at: new Date().toISOString() 
      }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    console.log(`Proactive Refresh: Found ${expiringTokens.length} tokens to refresh`);
    
    let refreshedCount = 0;
    let errorCount = 0;
    let deletedCount = 0;
    
    // 2. Refresh each token
    for (const tokenRecord of expiringTokens) {
      try {
        console.log(`Proactive Refresh: Processing user ${tokenRecord.user_id}`);
        
        // Decrypt the refresh token
        const refreshToken = await decryptToken(tokenRecord.encrypted_refresh_token);
        
        // Attempt to refresh
        const refreshResult = await refreshGoogleAccessToken(refreshToken, tokenRecord.user_id);
        
        if (refreshResult === null) {
          // Token is invalid, delete the record
          console.log(`Proactive Refresh: Deleting invalid token record for user ${tokenRecord.user_id}`);
          const { error: deleteError } = await supabaseAdmin
            .from('google_oauth_tokens')
            .delete()
            .eq('user_id', tokenRecord.user_id);
            
          if (deleteError) {
            console.error(`Proactive Refresh: Failed to delete invalid token for user ${tokenRecord.user_id}:`, deleteError);
          } else {
            deletedCount++;
          }
          continue;
        }
        
        // Encrypt the new access token
        const encryptedNewAccessToken = await encryptToken(refreshResult.accessToken);
        
        // Prepare update data
        const updateData: any = {
          encrypted_access_token: encryptedNewAccessToken,
          expires_at: refreshResult.expiresAt,
          updated_at: new Date().toISOString()
        };
        
        // Include new refresh token if provided
        if (refreshResult.newRefreshToken) {
          console.log(`Proactive Refresh: Google provided new refresh token for user ${tokenRecord.user_id}`);
          const encryptedNewRefreshToken = await encryptToken(refreshResult.newRefreshToken);
          updateData.encrypted_refresh_token = encryptedNewRefreshToken;
        }
        
        // Update the database
        const { error: updateError } = await supabaseAdmin
          .from('google_oauth_tokens')
          .update(updateData)
          .eq('user_id', tokenRecord.user_id);
        
        if (updateError) {
          console.error(`Proactive Refresh: Failed to update token for user ${tokenRecord.user_id}:`, updateError);
          errorCount++;
        } else {
          console.log(`Proactive Refresh: Successfully refreshed token for user ${tokenRecord.user_id}`);
          refreshedCount++;
        }
        
      } catch (error) {
        console.error(`Proactive Refresh: Error processing user ${tokenRecord.user_id}:`, error);
        errorCount++;
      }
    }
    
    const summary = {
      message: 'Proactive token refresh completed',
      processed_at: new Date().toISOString(),
      total_tokens_checked: expiringTokens.length,
      successfully_refreshed: refreshedCount,
      errors: errorCount,
      deleted_invalid: deletedCount
    };
    
    console.log('Proactive Refresh Summary:', summary);
    
    return new Response(JSON.stringify(summary), {
      headers: { 'Content-Type': 'application/json' }
    });
    
  } catch (error) {
    console.error('Proactive Refresh: Unexpected error:', error);
    return new Response(`Unexpected error: ${error.message}`, { status: 500 });
  }
});