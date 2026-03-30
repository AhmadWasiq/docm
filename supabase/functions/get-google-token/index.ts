import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID")!;
const GOOGLE_CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET")!;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// TODO: This file uses Base64 encoding (atob/btoa) as a placeholder for encryption.
// This is NOT real encryption — it only encodes/decodes and provides no security.
// Replace with AES-GCM encryption using TOKEN_ENCRYPTION_KEY (as done in gmail-proxy
// and google-calendar-proxy) before handling real user data in production.

// Decryption function (same as other functions)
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

// Encryption function (same as other functions)
async function encryptToken(token: string): Promise<string> {
  try {
    // Simple encryption placeholder - replace with actual encryption logic
    return btoa(token);
  } catch (error) {
    console.error("Token encryption failed:", error);
    throw new Error("Failed to encrypt token.");
  }
}

async function refreshAccessToken(refreshToken: string, userId: string): Promise<string> {
  console.log(`Get Token: Attempting to refresh access token for user ${userId}...`);
  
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
    console.error(`Get Token: Google token refresh failed for user ${userId}:`, tokenData);
    
    if (tokenData.error === 'invalid_grant' || tokenData.error === 'invalid_token') {
      throw new Error('REFRESH_TOKEN_INVALID');
    }
    
    throw new Error(`Google token refresh failed: ${tokenData.error_description || tokenData.error || 'Unknown error'}`);
  }
  
  const newAccessToken = tokenData.access_token;
  const expiresIn = tokenData.expires_in;
  const newExpiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
  const newRefreshToken = tokenData.refresh_token;
  
  // Update the database with new tokens
  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const encryptedNewAccessToken = await encryptToken(newAccessToken);
  
  const updateData: any = {
    encrypted_access_token: encryptedNewAccessToken,
    expires_at: newExpiresAt,
    updated_at: new Date().toISOString()
  };
  
  if (newRefreshToken) {
    const encryptedNewRefreshToken = await encryptToken(newRefreshToken);
    updateData.encrypted_refresh_token = encryptedNewRefreshToken;
  }
  
  const { error: updateError } = await supabaseAdmin
    .from('google_oauth_tokens')
    .update(updateData)
    .eq('user_id', userId);
  
  if (updateError) {
    console.error(`Get Token: Failed to update refreshed token for user ${userId}:`, updateError);
  }
  
  console.log(`Get Token: Successfully refreshed token for user ${userId}`);
  return newAccessToken;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  
  try {
    // 1. Get the authenticated user
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    
    const token = authHeader.replace('Bearer ', '');
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    
    if (userError || !user) {
      console.error('Get Token: User authentication failed:', userError);
      return new Response(JSON.stringify({ error: 'Authentication failed' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    
    console.log(`Get Token: Processing request for user ${user.id}`);
    
    // 2. Get the user's Google token from database
    const { data: tokenRecord, error: dbError } = await supabase
      .from('google_oauth_tokens')
      .select('encrypted_access_token, encrypted_refresh_token, expires_at')
      .eq('user_id', user.id)
      .maybeSingle();
    
    if (dbError) {
      console.error(`Get Token: Database error for user ${user.id}:`, dbError);
      return new Response(JSON.stringify({ error: 'Database error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    
    if (!tokenRecord) {
      console.log(`Get Token: No Google token found for user ${user.id}`);
      return new Response(JSON.stringify({ 
        error: 'Google account not connected',
        code: 'GOOGLE_AUTH_REQUIRED' 
      }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    
    if (!tokenRecord.encrypted_access_token) {
      console.error(`Get Token: No access token found for user ${user.id}`);
      return new Response(JSON.stringify({ 
        error: 'Invalid token record',
        code: 'GOOGLE_AUTH_REQUIRED' 
      }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    
    // 3. Check if token needs refresh (10-minute buffer)
    const now = new Date();
    const expiresAt = new Date(tokenRecord.expires_at);
    const refreshThreshold = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes from now
    const shouldRefresh = refreshThreshold >= expiresAt;
    
    let accessToken: string;
    
    if (shouldRefresh) {
      if (now >= expiresAt) {
        console.warn(`Get Token: Access token expired for user ${user.id}`);
      } else {
        console.log(`Get Token: Access token expires soon for user ${user.id}, refreshing proactively`);
      }
      
      if (!tokenRecord.encrypted_refresh_token) {
        console.error(`Get Token: No refresh token available for user ${user.id}`);
        
        // Delete the incomplete token record
        await supabase
          .from('google_oauth_tokens')
          .delete()
          .eq('user_id', user.id);
        
        return new Response(JSON.stringify({ 
          error: 'No refresh token available. Please reconnect your Google account.',
          code: 'REAUTH_REQUIRED' 
        }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      
      try {
        const refreshToken = await decryptToken(tokenRecord.encrypted_refresh_token);
        accessToken = await refreshAccessToken(refreshToken, user.id);
      } catch (error) {
        console.error(`Get Token: Failed to refresh token for user ${user.id}:`, error);
        
        if (error.message === 'REFRESH_TOKEN_INVALID') {
          // Delete the invalid token record
          await supabase
            .from('google_oauth_tokens')
            .delete()
            .eq('user_id', user.id);
          
          return new Response(JSON.stringify({ 
            error: 'Google account access has been revoked. Please reconnect your Google account.',
            code: 'REAUTH_REQUIRED' 
          }), {
            status: 401,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }
        
        return new Response(JSON.stringify({ 
          error: `Token refresh failed: ${error.message}`,
          code: 'REFRESH_FAILED' 
        }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
    } else {
      // Token is still valid, decrypt and return it
      try {
        accessToken = await decryptToken(tokenRecord.encrypted_access_token);
        console.log(`Get Token: Using valid existing token for user ${user.id}`);
      } catch (error) {
        console.error(`Get Token: Failed to decrypt access token for user ${user.id}:`, error);
        return new Response(JSON.stringify({ 
          error: 'Failed to decrypt access token',
          code: 'DECRYPTION_ERROR' 
        }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
    }
    
    // 4. Return the valid access token
    return new Response(JSON.stringify({ 
      access_token: accessToken,
      expires_at: shouldRefresh ? new Date(Date.now() + 3600 * 1000).toISOString() : tokenRecord.expires_at
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
    
  } catch (error) {
    console.error('Get Token: Unexpected error:', error);
    return new Response(JSON.stringify({ 
      error: `Unexpected error: ${error.message}`,
      code: 'INTERNAL_ERROR' 
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});