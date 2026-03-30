// Follow this setup guide to integrate the Deno language server with your editor:
// https://deno.land/manual/getting_started/setup_your_environment
// This enables autocomplete, go to definition, etc.

// Setup type definitions for built-in Supabase Runtime APIs
import "jsr:@supabase/functions-js/edge-runtime.d.ts"

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { decode, encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";

// CORS headers for all functions
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

interface CalendarRequestBody {
  action: 'listEvents' | 'createEvent' | 'updateEvent' | 'deleteEvent' | 'updateEventStatus'; // Added updateEventStatus
  payload?: any; // Specific payload depends on the action
}

// Note: SUPABASE_URL and SUPABASE_ANON_KEY are automatically available
// in the Deno environment for Edge Functions.
// We need SUPABASE_SERVICE_ROLE_KEY to securely fetch the provider token.
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const ENCRYPTION_KEY_BASE64 = Deno.env.get("TOKEN_ENCRYPTION_KEY"); // Get from Supabase Vault
const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID");
const GOOGLE_CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET");

let cryptoKey: CryptoKey | null = null;

// --- Input Validation & Crypto Setup ---
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !ENCRYPTION_KEY_BASE64 || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.error("Calendar Proxy Error: Missing critical environment variables (incl. TOKEN_ENCRYPTION_KEY, GOOGLE_CLIENT_ID/SECRET).");
}

async function getCryptoKey(): Promise<CryptoKey> {
  if (cryptoKey) return cryptoKey;
  if (!ENCRYPTION_KEY_BASE64) {
      throw new Error("TOKEN_ENCRYPTION_KEY environment variable is not set.");
  }
  try {
      // Use decode from std library for Base64
      const keyData = decode(ENCRYPTION_KEY_BASE64);
      // Check key length for AES-256
      if (keyData.byteLength !== 32) {
           throw new Error("Invalid key length. TOKEN_ENCRYPTION_KEY must be a Base64 encoded 32-byte (256-bit) key.");
      }
      cryptoKey = await crypto.subtle.importKey(
          "raw",
          keyData,
          { name: "AES-GCM", length: 256 },
          true, // extractable
          ["encrypt", "decrypt"]
      );
      return cryptoKey;
  } catch (e) {
      console.error("Failed to import crypto key:", e);
      throw new Error(`Failed to initialize encryption key. ${e.message}`);
  }
}

// --- Encryption Function (AES-GCM) ---
async function encryptToken(token: string): Promise<string> {
  if (!token) {
    console.warn("encryptToken called with empty input.");
    return "";
  }
  const key = await getCryptoKey();
  const iv = crypto.getRandomValues(new Uint8Array(12)); // Generate random IV for each encryption
  const encodedToken = new TextEncoder().encode(token);

  try {
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv },
      key,
      encodedToken
    );

    // Prepend IV to ciphertext and encode as Base64
    const combined = new Uint8Array(iv.length + ciphertext.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(ciphertext), iv.length);
    
    // Use encode from std library
    return encode(combined); 
  } catch (error) {
    console.error("Encryption failed:", error);
    throw new Error(`Failed to encrypt token: ${error.message}`);
  }
}

// --- Decryption Function (AES-GCM) ---
async function decryptToken(encryptedTokenBase64: string): Promise<string> {
  if (!encryptedTokenBase64) {
      console.warn("decryptToken called with empty input.");
      return ""; // Or throw an error if an empty token is unexpected
  }
  const key = await getCryptoKey();

  try {
    const combined = decode(encryptedTokenBase64); // Use base64 decode from std
    if (combined.byteLength <= 12) {
        throw new Error("Invalid encrypted token format: too short.");
    }
    const iv = combined.slice(0, 12); // Standard GCM IV size is 12 bytes
    const ciphertext = combined.slice(12);

    const decryptedData = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv
      },
      key,
      ciphertext
    );

    return new TextDecoder().decode(decryptedData);
  } catch (error) {
    console.error("Decryption failed:", error);
    // Log more details if possible, but avoid logging sensitive data
    if (error instanceof DOMException && error.name === 'OperationError') {
        // This often indicates a bad key or corrupted data
        throw new Error("Failed to decrypt token: OperationError (likely incorrect key or data).");
    }
    throw new Error(`Failed to decrypt token: ${error.message}`);
  }
}

// --- Token Refresh Function ---
async function refreshAccessToken(refreshToken: string, userId: string, supabaseAdmin: any): Promise<string> {
  console.log(`Calendar Proxy: Attempting to refresh access token for user ${userId}...`);
  const tokenUrl = 'https://oauth2.googleapis.com/token';
  
  let response: Response;
  let tokenData: any;
  
  // Add retry logic for transient network errors
  const maxRetries = 3;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
          response = await fetch(tokenUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                  client_id: GOOGLE_CLIENT_ID!,
                  client_secret: GOOGLE_CLIENT_SECRET!,
                  refresh_token: refreshToken,
                  grant_type: 'refresh_token',
              }),
          });
          
          tokenData = await response.json();
          break; // Success, exit retry loop
          
      } catch (networkError) {
          console.warn(`Calendar Proxy: Network error on refresh attempt ${attempt}/${maxRetries}:`, networkError);
          if (attempt === maxRetries) {
              throw new Error(`Network error during token refresh after ${maxRetries} attempts: ${networkError.message}`);
          }
          // Wait before retrying (exponential backoff)
          await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
      }
  }

  if (!response!.ok) {
      console.error("Calendar Proxy Error: Google token refresh failed.", tokenData);
      
      // Handle specific error cases
      if (tokenData.error === 'invalid_grant' || tokenData.error === 'invalid_token') {
          console.error(`Calendar Proxy: Refresh token invalid/revoked for user ${userId}. Cleaning up token record.`);
          
          // Delete the invalid token record to force re-authentication
          const { error: deleteError } = await supabaseAdmin
              .from('google_oauth_tokens')
              .delete()
              .eq('user_id', userId);
              
          if (deleteError) {
              console.error(`Calendar Proxy: Failed to delete invalid token record for user ${userId}:`, deleteError);
          } else {
              console.log(`Calendar Proxy: Deleted invalid token record for user ${userId}. User will need to re-authenticate.`);
          }
          
          throw new Error('Google account access has been revoked. Please reconnect your Google account.');
      }
      
      throw new Error(`Google token refresh failed: ${tokenData.error_description || tokenData.error || 'Unknown error'}`);
  }

  const newAccessToken = tokenData.access_token;
  const expiresIn = tokenData.expires_in;
  const newExpiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
  
  // Handle potential new refresh token from Google
  const newRefreshToken = tokenData.refresh_token;

  console.log(`Calendar Proxy: Token refreshed successfully for user ${userId}. Updating database...`);

  // Encrypt the new access token
  const encryptedNewAccessToken = await encryptToken(newAccessToken);
  
  // Prepare update object
  const updateData: any = {
      encrypted_access_token: encryptedNewAccessToken, 
      expires_at: newExpiresAt,
      updated_at: new Date().toISOString()
  };
  
  // Include new refresh token if provided by Google
  if (newRefreshToken) {
      console.log(`Calendar Proxy: Google provided new refresh token for user ${userId}, updating it as well.`);
      const encryptedNewRefreshToken = await encryptToken(newRefreshToken);
      updateData.encrypted_refresh_token = encryptedNewRefreshToken;
  }

  // Update the database
  const { error: dbUpdateError } = await supabaseAdmin
      .from('google_oauth_tokens')
      .update(updateData)
      .eq('user_id', userId);

  if (dbUpdateError) {
      console.error(`Calendar Proxy: Failed to update refreshed token in DB for user ${userId}:`, dbUpdateError);
      // Log error but proceed with the new token for this request
  }

  console.log(`Calendar Proxy: Database updated with refreshed token for user ${userId}.`);
  return newAccessToken; // Return the new plaintext token for immediate use
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  console.log("--- google-calendar-proxy function START ---"); // ADDED FOR DEBUGGING
  console.log(`Request Method: ${req.method}`); // ADDED FOR DEBUGGING
  // Log headers safely - avoid logging sensitive ones like Authorization directly in production
  try {
    const headersObject = {};
    for (const [key, value] of req.headers.entries()) {
      // Avoid logging potentially sensitive headers in production logs
      if (key.toLowerCase() !== 'authorization' && key.toLowerCase() !== 'cookie') { 
        headersObject[key] = value;
      }
    }
    console.log(`Request Headers (filtered): ${JSON.stringify(headersObject)}`); // ADDED FOR DEBUGGING
  } catch (e) {
    console.error("Error logging headers:", e);
  }

  console.log("Calendar Proxy: Received request."); // Log start

  try {
    // 1. Get User from JWT
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.error("Calendar Proxy Error: Missing or invalid Authorization header.");
      throw new Error('Missing or invalid Authorization header');
    }
    const jwt = authHeader.split(' ')[1];
    console.log(`Calendar Proxy: Received JWT (first 10 chars): ${jwt.substring(0, 10)}...`);

    const supabaseClient = createClient(SUPABASE_URL!, Deno.env.get("SUPABASE_ANON_KEY")!); 
    console.log("Calendar Proxy: Attempting to get user from JWT...");
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(jwt);

    if (userError || !user) {
      console.error("Calendar Proxy Error: Invalid JWT or user not found.", userError);
      // Log the specific error from Supabase auth
      const errorDetail = userError ? userError.message : 'User is null';
      return new Response(JSON.stringify({ error: `Unauthorized: ${errorDetail}` }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    console.log(`Calendar Proxy: Authenticated user ID: ${user.id}`);

    // 2. Get the request body
    let action: CalendarRequestBody['action'];
    let payload: CalendarRequestBody['payload'];
    try {
        const body = await req.json();
        action = body.action;
        payload = body.payload;
        if (!action) {
            throw new Error("Missing 'action' in request body.");
        }
    } catch (e) {
        console.error("Calendar Proxy Error: Failed to parse request body.", e);
        return new Response(JSON.stringify({ error: `Bad Request: ${e.message}` }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }
    console.log(`Calendar Proxy: Processing action '${action}' for user ${user.id}`);

    // 3. Retrieve and decrypt the user's Google token from the database
    const supabaseAdmin = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
        auth: {
            // Prevent storing user sessions on the admin client
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
        }
    });
    console.log(`Calendar Proxy: Fetching Google token record for user ${user.id}...`);
    const { data: tokenRecord, error: dbError } = await supabaseAdmin
      .from('google_oauth_tokens')
      .select('encrypted_access_token, encrypted_refresh_token, expires_at') // Select needed fields
      .eq('user_id', user.id)
      .maybeSingle(); // Use maybeSingle to handle null result gracefully

    if (dbError) {
        console.error(`Calendar Proxy: DB Error fetching token for user ${user.id}.`, dbError);
        return new Response(JSON.stringify({ error: `Database error: ${dbError.message}` }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }

    if (!tokenRecord) {
        // This is an expected case if the user hasn't connected Google yet
        console.log(`Calendar Proxy: No Google token record found for user ${user.id}. User needs to authenticate.`);
        return new Response(JSON.stringify({ error: 'Google account not connected.', code: 'GOOGLE_AUTH_REQUIRED' }), {
            status: 401, // Unauthorized or maybe 403 Forbidden, 401 seems appropriate
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }

    if (!tokenRecord.encrypted_access_token) {
        // This case indicates data inconsistency
        console.error(`Calendar Proxy: Token record found for user ${user.id}, but encrypted_access_token is missing or null.`);
        // Potentially log the record ID or user ID for investigation
        return new Response(JSON.stringify({ error: 'Stored access token is missing or invalid. Please reconnect Google account.' }), {
            status: 500, // Internal server error state
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }

    console.log(`Calendar Proxy: Token record found for user ${user.id}. Attempting to decrypt access token...`);
    let accessToken = "";
    try {
        accessToken = await decryptToken(tokenRecord.encrypted_access_token);
        console.log(`Calendar Proxy: Access token decrypted successfully for user ${user.id}.`);
    } catch (decryptionError) {
        console.error(`Calendar Proxy: Failed to decrypt access token for user ${user.id}.`, decryptionError);
        // Consider if the user should re-authenticate or if it's a server issue
        return new Response(JSON.stringify({ error: `Failed to decrypt token: ${decryptionError.message}` }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }

    // 4. Check Token Expiry and Refresh if Necessary
    const now = new Date();
    const expiresAt = tokenRecord.expires_at ? new Date(tokenRecord.expires_at) : null;

    // Proactive refresh: refresh token if it expires within the next 10 minutes
    const refreshThreshold = new Date(now.getTime() + 10 * 60 * 1000); // 10 minutes from now
    const shouldRefresh = expiresAt && refreshThreshold >= expiresAt;

    if (shouldRefresh) {
        if (now >= expiresAt) {
            console.warn(`Calendar Proxy: Access token for user ${user.id} has expired (Expires: ${expiresAt.toISOString()}, Now: ${now.toISOString()}). Attempting refresh...`);
        } else {
            console.log(`Calendar Proxy: Access token for user ${user.id} expires soon (within 10 minutes). Proactively refreshing...`);
        }
      
        if (!tokenRecord.encrypted_refresh_token) {
            console.error(`Calendar Proxy: Token refresh needed, but no refresh token found for user ${user.id}.`);
            
            // Delete the incomplete token record to force re-authentication
            const { error: deleteError } = await supabaseAdmin
                .from('google_oauth_tokens')
                .delete()
                .eq('user_id', user.id);
                
            if (deleteError) {
                console.error(`Calendar Proxy: Failed to delete incomplete token record for user ${user.id}:`, deleteError);
            }
            
            return new Response(JSON.stringify({ error: 'No refresh token available. Please reconnect your Google account.', code: 'REAUTH_REQUIRED' }), {
                status: 401,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        try {
            const refreshToken = await decryptToken(tokenRecord.encrypted_refresh_token);
            if (!refreshToken) {
                throw new Error("Decrypted refresh token is empty.");
            }
            // Attempt to refresh the token
            accessToken = await refreshAccessToken(refreshToken, user.id, supabaseAdmin);
            console.log(`Calendar Proxy: Token refresh successful for user ${user.id}. Proceeding with action.`);
            // The new accessToken is now ready for use in step 5
        } catch (refreshError) {
            console.error(`Calendar Proxy: Token refresh process failed for user ${user.id}:`, refreshError);
            // Determine status code based on error message
            const isReauthError = refreshError.message.includes('invalid or revoked') || 
                               refreshError.message.includes('invalid_grant') ||
                               refreshError.message.includes('access has been revoked');
            return new Response(JSON.stringify({ 
                error: refreshError.message, 
                code: isReauthError ? 'REAUTH_REQUIRED' : 'TOKEN_REFRESH_FAILED' 
            }), {
                status: isReauthError ? 401 : 500, // 401 if user needs to re-auth, 500 otherwise
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }
      
    } else if (!expiresAt) {
        console.warn(`Calendar Proxy: Token for user ${user.id} has no expiration date set. Assuming it's valid.`);
    } else {
        console.log(`Calendar Proxy: Access token for user ${user.id} is still valid (expires at ${expiresAt.toISOString()}).`);
    }

    // 5. Perform Google Calendar API action based on request
    let googleApiResponse: Response | null = null;
    const googleApiBaseUrl = 'https://www.googleapis.com/calendar/v3';

    switch (action) {
      case 'listEvents': {
        const { calendarId = 'primary', timeMin, timeMax, maxResults = 50 } = payload || {};
        const params = new URLSearchParams({ maxResults: maxResults.toString() });
        if (timeMin) params.append('timeMin', timeMin); // Expecting ISO string
        if (timeMax) params.append('timeMax', timeMax); // Expecting ISO string

        console.log(`Calendar Proxy: Calling Google API listEvents for user ${user.id}`);
        googleApiResponse = await fetch(
          `${googleApiBaseUrl}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        );
        console.log(`Calendar Proxy: Google API response status for listEvents: ${googleApiResponse?.status}`);
        break;
      }
      case 'createEvent': {
        const { calendarId = 'primary', eventData } = payload || {};
        if (!eventData) {
          throw new Error("Missing 'eventData' in payload for createEvent action.");
        }
        // eventData should conform to Google Calendar API's event resource structure
        // e.g., { summary: 'Event Title', start: { dateTime: 'YYYY-MM-DDTHH:MM:SSZ', timeZone: 'Europe/Paris' }, end: { ... } }
        console.log(`Calendar Proxy: Calling Google API createEvent for user ${user.id} on calendar ${calendarId}`);
        console.log(`Calendar Proxy: Event data for creation: ${JSON.stringify(eventData)}`);

        googleApiResponse = await fetch(
          `${googleApiBaseUrl}/calendars/${encodeURIComponent(calendarId)}/events`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(eventData),
          }
        );
        console.log(`Calendar Proxy: Google API response status for createEvent: ${googleApiResponse?.status}`);
        break;
      }
      case 'updateEvent': {
        const { calendarId = 'primary', eventId, eventData } = payload || {};
        if (!eventId) {
          throw new Error("Missing 'eventId' in payload for updateEvent action.");
        }
        if (!eventData) {
          throw new Error("Missing 'eventData' in payload for updateEvent action.");
        }
        console.log(`Calendar Proxy: Calling Google API updateEvent for user ${user.id}, event ${eventId}`);
        googleApiResponse = await fetch(
          `${googleApiBaseUrl}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
          {
            method: 'PUT',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(eventData),
          }
        );
        console.log(`Calendar Proxy: Google API response status for updateEvent: ${googleApiResponse?.status}`);
        break;
      }
      case 'deleteEvent': {
        const { calendarId = 'primary', eventId } = payload || {};
        if (!eventId) {
          throw new Error("Missing 'eventId' in payload for deleteEvent action.");
        }
        console.log(`Calendar Proxy: Calling Google API deleteEvent for user ${user.id}, event ${eventId}`);
        googleApiResponse = await fetch(
          `${googleApiBaseUrl}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
          {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        );
        // Google API returns 204 No Content on successful deletion, which means googleApiResponse.json() will fail.
        console.log(`Calendar Proxy: Google API response status for deleteEvent: ${googleApiResponse?.status}`);
        if (googleApiResponse?.status === 204) {
            return new Response(JSON.stringify({ message: 'Event deleted successfully' }), {
                status: 200, // Return 200 OK to client, as 204 might not have body
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }
        // If not 204, then it might be an error or unexpected response, proceed to normal error handling below.
        break;
      }
      case 'updateEventStatus': {
        const { calendarId = 'primary', eventId, newStatus } = payload || {};
        if (!eventId) {
          throw new Error("Missing 'eventId' in payload for updateEventStatus action.");
        }
        if (!newStatus) {
          throw new Error("Missing 'newStatus' in payload for updateEventStatus action.");
        }

        // Map frontend status to Google Calendar status
        let googleStatus;
        switch (newStatus) {
          case 'confirmed':
            googleStatus = 'confirmed';
            break;
          case 'cancelled':
            googleStatus = 'cancelled';
            break;
          case 'pending': // and potentially 'rescheduled', 'completed' from our app
          default:
            googleStatus = 'tentative';
            break;
        }

        console.log(`Calendar Proxy: Calling Google API updateEventStatus for user ${user.id}, event ${eventId}, to status ${googleStatus}`);
        googleApiResponse = await fetch(
          `${googleApiBaseUrl}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
          {
            method: 'PATCH', // Use PATCH to update specific fields like status
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ status: googleStatus }),
          }
        );
        console.log(`Calendar Proxy: Google API response status for updateEventStatus: ${googleApiResponse?.status}`);
        break;
      }
      default:
        throw new Error(`Unsupported calendar action: ${action}`);
    }

    // 6. Process and return Google API response
    if (!googleApiResponse) {
       throw new Error("Google API call was not made.");
    }

    const googleApiData = await googleApiResponse.json();

    if (!googleApiResponse.ok) {
      console.error(`Calendar Proxy: Google API Error (${googleApiResponse.status}) for action ${action}:`, googleApiData);
      // Forward the status code from Google API
      return new Response(JSON.stringify({ 
          error: `Google API Error: ${googleApiData?.error?.message || googleApiResponse.statusText}`, 
          details: googleApiData?.error?.errors 
      }), {
        status: googleApiResponse.status, // Important to forward the original status (e.g., 403)
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    
    console.log(`Calendar Proxy: Action ${action} successful for user ${user.id}`);
    return new Response(JSON.stringify(googleApiData), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error("Calendar Proxy Function General Error:", error);
    // Distinguish between auth errors and other errors
    const status = error.message.includes('Unauthorized') || error.message.includes('token not found') || error.message.includes('not connected') ? 401 : 500;
    return new Response(JSON.stringify({ error: error.message || 'Internal Server Error' }), {
      status: status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

/* To invoke locally:

  1. Run `supabase start` (see: https://supabase.com/docs/reference/cli/supabase-start)
  2. Make an HTTP request:

  curl -i --location --request POST 'http://127.0.0.1:0/functions/v1/google-calendar-proxy' \
    --header 'Authorization: Bearer ' \
    --header 'Content-Type: application/json' \
    --data '{"name":"Functions"}'

*/
