import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { decode } from "https://deno.land/std@0.168.0/encoding/base64.ts"; // Added for decryption

// Interfaces (consider sharing these from a common types location if possible)
interface EmailAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  attachmentId: string;
}

interface EmailMessage {
  id: string;
  threadId: string;
  snippet: string;
  subject?: string;
  from?: string;
  to?: string;
  cc?: string;
  date?: string;
  bodyHtml?: string;
  bodyText?: string;
  attachments?: EmailAttachment[];
  messageIdHeader?: string;
  referencesHeader?: string;
}

interface EmailData {
  to: string | string[];
  subject: string;
  body?: string;
  html?: string;
  // Attachments might be complex to handle in edge functions, simplify for now
}

interface EmailResponderConfig {
  user_id: string; // Need user ID to fetch credentials
  systemPrompt: string;
}

// --- Environment Variables (Set in Supabase Secrets) ---
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
const GMAIL_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID");
const GMAIL_CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const GMAIL_USER_EMAIL = Deno.env.get("GMAIL_USER_EMAIL"); // Added for filtering
const ENCRYPTION_KEY_BASE64 = Deno.env.get("TOKEN_ENCRYPTION_KEY"); // Added for decryption

// CORS headers for all responses
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

// --- Crypto Setup (Added for Decryption) ---
let cryptoKey: CryptoKey | null = null;

async function getCryptoKey(): Promise<CryptoKey> {
  if (cryptoKey) return cryptoKey;
  if (!ENCRYPTION_KEY_BASE64) {
      throw new Error("TOKEN_ENCRYPTION_KEY environment variable is not set.");
  }
  try {
      // The key must be securely managed and match the expected format for AES-GCM (e.g., 256-bit)
      const keyData = Uint8Array.from(atob(ENCRYPTION_KEY_BASE64), c => c.charCodeAt(0));
      cryptoKey = await crypto.subtle.importKey(
          "raw",
          keyData,
          { name: "AES-GCM", length: 256 },
          true, // Should be false if not exporting
          ["encrypt", "decrypt"] // Needs decrypt permission
      );
      return cryptoKey;
  } catch (e) {
      console.error("Failed to import crypto key:", e);
      throw new Error("Failed to initialize encryption key. Ensure TOKEN_ENCRYPTION_KEY is a valid Base64 encoded AES-256 key.");
  }
}

async function decryptToken(encryptedBase64Token: string): Promise<string> {
  if (!encryptedBase64Token) {
    console.warn("Attempted to decrypt an empty token.");
    return ""; 
  }
  try {
    const key = await getCryptoKey();
    const combined = decode(encryptedBase64Token); // Use base64 decode
    const iv = combined.slice(0, 12); // Extract the 12-byte IV
    const ciphertext = combined.slice(12); // Extract the ciphertext

    const decryptedData = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv,
      },
      key,
      ciphertext
    );

    return new TextDecoder().decode(decryptedData);
  } catch (error) {
    console.error("Failed to decrypt token:", error);
    // Depending on the error, you might want to throw or return null/empty
    // If decryption fails, the token is likely invalid or the key is wrong.
    throw new Error("Token decryption failed."); 
  }
}

// --- Timezone Helper (UTC for Supabase Functions) ---
function getCurrentUtcTime() {
  const now = new Date();
  const day = now.getUTCDay(); // 0 = Sunday, 6 = Saturday
  const hours = now.getUTCHours();
  const minutes = now.getUTCMinutes();
  // Return time as minutes since midnight UTC for easy comparison
  const currentTimeInMinutes = hours * 60 + minutes;
  return { day, currentTimeInMinutes };
}

function timeStringToMinutes(timeStr: string | null): number | null {
  if (!timeStr) return null;
  const parts = timeStr.match(/^(\d{2}):(\d{2})/); // Match HH:MM at the start
  if (!parts) return null;
  const hours = parseInt(parts[1], 10);
  const minutes = parseInt(parts[2], 10);
  if (isNaN(hours) || isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null; // Invalid format
  }
  return hours * 60 + minutes;
}

// --- Email Parsing Helper ---
function extractSenderInfo(fromHeader: string | undefined): { email: string | null; domain: string | null } {
  if (!fromHeader) return { email: null, domain: null };
  const emailMatch = fromHeader.match(/<([^>]+)>/); // Extract email from <>
  const email = emailMatch ? emailMatch[1].toLowerCase() : fromHeader.toLowerCase();
  const domainMatch = email.match(/@(.+)/);
  const domain = domainMatch ? domainMatch[1] : null;
  return { email, domain };
}

// --- Gmail API Logic (Adapted) ---
// Function to refresh Google Access Token
async function refreshGoogleToken(refreshToken: string): Promise<string | null> {
  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET) {
    console.error('Gmail client credentials missing in environment variables.');
    return null;
  }
  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: GMAIL_CLIENT_ID,
        client_secret: GMAIL_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    if (!response.ok) {
      const errorData = await response.json();
      console.error('Failed to refresh Google token:', response.status, errorData);
      return null;
    }
    const tokens = await response.json();
    return tokens.access_token;
  } catch (error) {
    console.error('Error refreshing Google token:', error);
    return null;
  }
}

// Function to fetch unread emails (Implemented)
async function getUnreadGmailEmails(accessToken: string, maxResults: number = 5): Promise<EmailMessage[]> {
  console.log("Fetching unread emails...");
  try {
    const listResponse = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=is:unread&maxResults=${maxResults}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!listResponse.ok) {
      throw new Error(`Failed to list unread emails: ${listResponse.status} ${listResponse.statusText}`);
    }

    const listResult = await listResponse.json();
    if (!listResult.messages || listResult.messages.length === 0) {
      return [];
    }

    const emailPromises = listResult.messages.map(async (msg: { id: string, threadId: string }) => {
      try {
        const detailResponse = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=full`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );

        if (!detailResponse.ok) {
          console.error(`Failed to fetch email details for ${msg.id}: ${detailResponse.status}`);
          return null; 
        }

        const emailDetail = await detailResponse.json();
        const headers = emailDetail.payload?.headers || [];
        const subject = headers.find((h: any) => h.name.toLowerCase() === 'subject')?.value || '';
        const from = headers.find((h: any) => h.name.toLowerCase() === 'from')?.value || '';
        const to = headers.find((h: any) => h.name.toLowerCase() === 'to')?.value || '';
        const cc = headers.find((h: any) => h.name.toLowerCase() === 'cc')?.value || '';
        const date = headers.find((h: any) => h.name.toLowerCase() === 'date')?.value || '';
        const messageIdHeader = headers.find((h: any) => h.name.toLowerCase() === 'message-id')?.value || '';
        const referencesHeader = headers.find((h: any) => h.name.toLowerCase() === 'references')?.value || '';

        let bodyHtml = '';
        let bodyText = '';
        // Simplified attachment handling for now - just noting existence if needed later
        // const attachments: EmailAttachment[] = []; 

        const processParts = (parts: any[]) => {
          if (!parts) return;
          parts.forEach((part: any) => {
            if (part.mimeType === 'text/html' && part.body?.data) {
              bodyHtml = new TextDecoder().decode(Uint8Array.from(atob(part.body.data.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
            } else if (part.mimeType === 'text/plain' && part.body?.data) {
              bodyText = new TextDecoder().decode(Uint8Array.from(atob(part.body.data.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
            }
            // TODO: Add attachment parsing if needed
            if (part.parts) {
              processParts(part.parts);
            }
          });
        };

        if (emailDetail.payload) {
            if (emailDetail.payload.mimeType?.includes('multipart/') && emailDetail.payload.parts) {
              processParts(emailDetail.payload.parts);
            } else if (emailDetail.payload.body?.data) {
               const bodyData = emailDetail.payload.body.data.replace(/-/g, '+').replace(/_/g, '/');
               const decodedBody = new TextDecoder().decode(Uint8Array.from(atob(bodyData), c => c.charCodeAt(0)));
               if (emailDetail.payload.mimeType === 'text/html') {
                 bodyHtml = decodedBody;
               } else {
                 bodyText = decodedBody;
               }
            }
        }

        return {
          id: msg.id,
          threadId: msg.threadId,
          snippet: emailDetail.snippet || '',
          subject,
          from,
          to,
          cc,
          date,
          bodyHtml,
          bodyText,
          // attachments, // Add back if implemented
          messageIdHeader,
          referencesHeader,
        };
      } catch (error) {
        console.error(`Error processing email ${msg.id}:`, error);
        return null;
      }
    });

    const emailDetails = await Promise.all(emailPromises);
    return emailDetails.filter(email => email !== null) as EmailMessage[];

  } catch (error) {
    console.error('Error fetching unread emails:', error);
    return []; 
  }
}

// Helper to convert string to Base64URL
function base64UrlEncode(str: string): string {
    const base64 = btoa(unescape(encodeURIComponent(str)));
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Function to send a reply (Implemented)
async function sendGmailReply(accessToken: string, threadId: string, originalMessage: EmailMessage, replyData: EmailData): Promise<boolean> {
   console.log(`Sending reply for thread ${threadId} to ${replyData.to}`);
   try {
      const from = Deno.env.get("GMAIL_USER_EMAIL"); // Use a configured sender email if needed, or rely on API default
      if (!from) console.warn("GMAIL_USER_EMAIL not set, Gmail API will use authenticated user.");

      const to = Array.isArray(replyData.to) ? replyData.to.join(',') : replyData.to;
      const subject = replyData.subject || `Re: ${originalMessage.subject || ''}`;
      const body = replyData.body || '';
      // Simple HTML conversion (replace newlines with <br>)
      const htmlBody = replyData.html || body.replace(/\n/g, '<br>');

      const originalMessageIdHeader = originalMessage.messageIdHeader ? 
        (originalMessage.messageIdHeader.startsWith('<') ? originalMessage.messageIdHeader : `<${originalMessage.messageIdHeader}>`) 
        : '';
      
      let references = originalMessage.referencesHeader || '';
      if (originalMessageIdHeader) {
          references = references ? `${references} ${originalMessageIdHeader}` : originalMessageIdHeader;
      }
      
      const boundary = `boundary_--${Math.random().toString(36).substring(2)}`;
      
      let emailContent = from ? `From: ${from}\r\n` : ''; // Gmail API sets From if not provided
      emailContent += `To: ${to}\r\n`;
      // Simple CC handling (assuming replyData.to contains all recipients if array)
      // TODO: Add proper CC handling if needed
      emailContent += `Subject: ${subject}\r\n`;
      if (originalMessageIdHeader) emailContent += `In-Reply-To: ${originalMessageIdHeader}\r\n`;
      if (references) emailContent += `References: ${references}\r\n`;
      emailContent += 'MIME-Version: 1.0\r\n';
      emailContent += `Content-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n`;
      
      // Text version
      emailContent += `--${boundary}\r\n`;
      emailContent += 'Content-Type: text/plain; charset="UTF-8"\r\n\r\n';
      emailContent += body;
      emailContent += '\r\n\r\n';
      
      // HTML version
      emailContent += `--${boundary}\r\n`;
      emailContent += 'Content-Type: text/html; charset="UTF-8"\r\n\r\n';
      emailContent += htmlBody;
      emailContent += '\r\n\r\n';
      
      emailContent += `--${boundary}--`;
      
      const encodedEmail = base64UrlEncode(emailContent);
      
      const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          raw: encodedEmail,
          threadId: threadId 
        }),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`Failed to send reply: ${response.status} ${response.statusText} - ${errorBody}`);
        return false;
      }
      console.log('Reply sent successfully.');
      return true;
   } catch (error) {
     console.error('Error sending reply:', error);
     return false;
   }
}

// Function to mark email as read (Implemented)
async function markGmailAsRead(accessToken: string, messageId: string): Promise<boolean> {
   console.log(`Marking ${messageId} as read.`);
   try {
       const response = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            removeLabelIds: ['UNREAD']
          }),
        }
      );
      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`Failed to mark message as read: ${response.status} ${response.statusText} - ${errorBody}`);
        return false;
      }
      console.log(`Message ${messageId} marked as read.`);
      return true;
   } catch (error) {
     console.error(`Error marking message ${messageId} as read:`, error);
     return false;
   }
}

// --- OpenAI API Logic (Adapted) ---
async function generateOpenAIReply(prompt: string): Promise<string | null> {
  if (!OPENAI_API_KEY) {
    console.error('OpenAI API key missing.');
    return null;
  }
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini", // Or your preferred model
        messages: [{ role: "user", content: prompt }],
        max_tokens: 150,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('OpenAI API error:', response.status, errorData);
      return null;
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content?.trim() || null;

  } catch (error) {
     console.error('Error calling OpenAI:', error);
     return null;
  }
}

// --- NEW: Function to forward email --- 
async function forwardGmailEmail(accessToken: string, originalMessage: EmailMessage, forwardingAddress: string): Promise<boolean> {
  console.log(`Forwarding email ${originalMessage.id} to ${forwardingAddress}`);
  try {
    const from = Deno.env.get("GMAIL_USER_EMAIL"); 
    if (!from) {
        console.error("GMAIL_USER_EMAIL not set, cannot forward email properly.");
        return false;
    }

    const subject = `Fwd: ${originalMessage.subject || '(no subject)'}`;
    
    // Construct the body, including original headers and content
    let body = `-------- Forwarded Message --------\n`;
    body += `Subject: ${originalMessage.subject || '(no subject)'}\n`;
    body += `Date: ${originalMessage.date || ''}\n`;
    body += `From: ${originalMessage.from || ''}\n`;
    body += `To: ${originalMessage.to || ''}\n`;
    if (originalMessage.cc) body += `Cc: ${originalMessage.cc}\n`;
    body += '-----------------------------------\n\n';
    body += originalMessage.bodyText || originalMessage.snippet || '(No text body available)';

    // For simplicity, we send only plain text forward. HTML forwarding is complex.
    // A more robust solution might use the raw message RFC822 data if available.
    
    // Use the existing base64UrlEncode helper
    const boundary = `boundary_--${Math.random().toString(36).substring(2)}`;
    let emailContent = `From: ${from}\r\n`;
    emailContent += `To: ${forwardingAddress}\r\n`;
    emailContent += `Subject: =?utf-8?B?${base64UrlEncode(subject)}?=\r\n`; // Ensure subject encoding
    emailContent += 'MIME-Version: 1.0\r\n';
    emailContent += `Content-Type: text/plain; charset="UTF-8"\r\n\r\n`;
    emailContent += body;
    emailContent += '\r\n';

    const encodedEmail = base64UrlEncode(emailContent);

    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: encodedEmail }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`Failed to forward email: ${response.status} ${response.statusText} - ${errorBody}`);
      return false;
    }
    console.log(`Email ${originalMessage.id} forwarded successfully to ${forwardingAddress}.`);
    return true;

  } catch (error) {
    console.error('Error forwarding email:', error);
    return false;
  }
}

// --- Main Edge Function Logic ---
serve(async (req) => {
  // Force log at the very beginning
  console.log(`[${new Date().toISOString()}] email-responder-cron: Function Invoked. Method: ${req.method}`);

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('', { headers: corsHeaders });
  }

  // 1. Check if invoked correctly
  console.log('Email Responder Cron Function Invoked');
  const requestBody = await req.json().catch(() => ({})); 
  // Log the received body *before* trying to access agent_config_id
  console.log('Received request body:', JSON.stringify(requestBody)); 
  // Expect agent_config_id to be passed, which relates to a user and the specific agent instance
  const agentConfigId = requestBody.agent_config_id; 

  if (!agentConfigId) {
      console.error('Missing agent_config_id in request body.');
      return new Response('Missing agent_config_id parameter', { status: 400 });
  }

  // 2. Create Supabase client with Service Role Key
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Supabase URL or Service Role Key missing.');
    return new Response('Server configuration error', { status: 500 });
  }
  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    // 3. Fetch Agent Config (including block list fields)
    console.log(`Fetching config for agent_config_id: ${agentConfigId}`);
    const { data: agentConfigData, error: agentConfigError } = await supabaseAdmin
      .from('agent_configurations')
      .select('*, sender_block_list_enabled, sender_block_list') // Use * and explicitly list new fields
      .eq('id', agentConfigId)
      .eq('agent_type', 'email-responder')
      .single();

    if (agentConfigError) {
      console.error('Error fetching agent configuration:', agentConfigError);
      return new Response('Failed to fetch agent configuration', { status: 500 });
    }

    if (!agentConfigData) {
        console.error(`Agent configuration not found for ID: ${agentConfigId}`);
        return new Response('Agent configuration not found', { status: 404 });
    }
    
    if (!agentConfigData.is_enabled) {
        console.log(`Agent ${agentConfigId} is disabled. Skipping execution.`);
        return new Response(JSON.stringify({ message: 'Agent disabled' }), { headers: { 'Content-Type': 'application/json' } });
    }

    const userId = agentConfigData.user_id;
    const systemPrompt = agentConfigData.system_prompt;
    const ignoreKeywords = agentConfigData.ignore_keywords || [];
    const clinicSignature = agentConfigData.clinic_signature || '';
    const responseTone = agentConfigData.response_tone || 'professional';
    const opHoursEnabled = agentConfigData.operating_hours_enabled || false;
    const opStartTime = agentConfigData.operating_start_time;
    const opEndTime = agentConfigData.operating_end_time;
    const opDays = agentConfigData.operating_days || [];
    const outOfHoursPrompt = agentConfigData.out_of_hours_prompt || '';
    const forwardingEnabled = agentConfigData.forwarding_enabled || false;
    const forwardingKeywords = agentConfigData.forwarding_keywords || [];
    const forwardingEmailAddress = agentConfigData.forwarding_email_address;
    const blockListEnabled = agentConfigData.sender_block_list_enabled || false;
    const blockList = (agentConfigData.sender_block_list || []).map(item => item.toLowerCase()); // Ensure list is lowercased

    if (!userId || !systemPrompt) {
      console.error(`User ID or system prompt missing in agent config ${agentConfigId}`);
      return new Response('Incomplete agent configuration', { status: 400 });
    }

    // 4. Fetch User's ENCRYPTED Refresh Token from Supabase DB (CHANGED)
    console.log(`Fetching Google encrypted token for user: ${userId}`);
    const { data: tokenData, error: tokenError } = await supabaseAdmin
      .from('google_oauth_tokens') // CHANGED table name
      .select('encrypted_refresh_token') // CHANGED column name
      .eq('user_id', userId)
      // No provider needed if this table only stores Google tokens
      .single();

    if (tokenError) {
      console.error('Error fetching user encrypted token:', tokenError); // Updated log message
      // Handle potential "0 rows" error from the query here
      if (tokenError.code === 'PGRST116') {
        console.error(`Google token record not found in google_oauth_tokens for user ${userId}`);
        return new Response('User Google token not found in expected table.', { status: 404 });
      }
      return new Response('Failed to fetch user token data', { status: 500 });
    }

    if (!tokenData || !tokenData.encrypted_refresh_token) {
      console.error(`Encrypted Google refresh token not found or is null for user ${userId}`);
      return new Response('User Google token data missing or invalid.', { status: 404 });
    }

    const encryptedToken = tokenData.encrypted_refresh_token;

    // 5. Decrypt Refresh Token using AES-GCM (NEW STEP)
    console.log(`Decrypting refresh token for user ${userId}...`);
    let refreshToken: string | null = null;
    try {
      refreshToken = await decryptToken(encryptedToken);
      if (!refreshToken) {
        // Handle case where decryption results in empty string but no error thrown
        throw new Error("Decryption resulted in an empty token."); 
      }
      console.log(`Successfully decrypted refresh token for user ${userId}`);
    } catch (decryptionError) {
        console.error('Refresh token decryption failed:', decryptionError);
        // Provide a more specific error message if decryption fails
        return new Response(`Failed to decrypt token: ${decryptionError.message}`, { status: 500 });
    }
    
    // Check again after decryption attempt, just in case decryptToken didn't throw
    if (!refreshToken) {
        console.error('Refresh token is null after decryption attempt.');
        return new Response('Token decryption resulted in null', { status: 500 });
    }

    // 6. Refresh Google Access Token (using the decrypted token)
    const accessToken = await refreshGoogleToken(refreshToken); // Pass the decrypted token here
    if (!accessToken) {
      console.error('Failed to get valid Google access token using decrypted refresh token.');
      return new Response('Gmail authentication failed (refresh)', { status: 500 });
    }
    console.log('Successfully refreshed Google access token using decrypted token.');

    // 7. Get Unread Emails
    const unreadEmails = await getUnreadGmailEmails(accessToken, 5);
    console.log(`Found ${unreadEmails.length} unread emails.`);
    if (unreadEmails.length === 0) {
        return new Response(JSON.stringify({ message: 'No unread emails' }), { headers: { 'Content-Type': 'application/json' } });
    }

    // 8. Process Emails
    let emailsProcessed = 0;
    for (const email of unreadEmails) {
      // --- NEW: Check Forwarding Rules (PRIORITY 1) --- 
      let shouldForward = false;
      if (forwardingEnabled && forwardingKeywords.length > 0 && forwardingEmailAddress) {
        const emailLowerSubject = (email.subject || '').toLowerCase();
        const emailLowerBody = (email.bodyText || email.snippet || '').toLowerCase();
        
        for (const keyword of forwardingKeywords) {
          if (!keyword) continue;
          const lowerKeyword = keyword.toLowerCase();
          if (emailLowerSubject.includes(lowerKeyword) || emailLowerBody.includes(lowerKeyword)) {
            console.log(`Email ${email.id} matches forwarding keyword: "${keyword}".`);
            shouldForward = true;
            break;
          }
        }
      }
      
      if (shouldForward) {
        const forwardSuccess = await forwardGmailEmail(accessToken, email, forwardingEmailAddress!);
        if (forwardSuccess) {
          await markGmailAsRead(accessToken, email.id); // Mark as read after successful forward
          emailsProcessed++; // Count forwarded email as processed
        } else {
          console.error(`Failed to forward email ${email.id}. It will remain unread for now.`);
          // Optionally, add specific error handling or retries here
        }
        continue; // Skip all other processing for this email
      }
      // --- End Check Forwarding Rules ---

      // --- NEW: Check Sender Block List (PRIORITY 2) --- 
      let isBlocked = false;
      if (blockListEnabled && blockList.length > 0) {
          const { email: senderEmail, domain: senderDomain } = extractSenderInfo(email.from);
          
          if (senderEmail) { // Only check if we could extract an email
              for (const blockEntry of blockList) {
                  if (blockEntry.startsWith('@')) { // Check domain block
                      if (senderDomain && senderDomain === blockEntry.substring(1)) {
                          isBlocked = true;
                          console.log(`Skipping email ${email.id} from ${senderEmail} due to blocked domain: ${blockEntry}`);
                          break;
                      }
                  } else { // Check exact email block
                      if (senderEmail === blockEntry) {
                          isBlocked = true;
                          console.log(`Skipping email ${email.id} due to blocked sender: ${blockEntry}`);
                          break;
                      }
                  }
              }
          }
      }
      
      if (isBlocked) {
          await markGmailAsRead(accessToken, email.id); // Mark as read even if blocked
          continue; // Skip to the next email
      }
      // --- End Check Sender Block List ---

      // --- NEW: Check Operating Hours --- 
      let isOutsideOperatingHours = false;
      if (opHoursEnabled) {
        const { day: currentDay, currentTimeInMinutes } = getCurrentUtcTime();
        const startTimeMinutes = timeStringToMinutes(opStartTime);
        const endTimeMinutes = timeStringToMinutes(opEndTime);
        
        // Basic validation: need start time, end time, and at least one day selected
        if (startTimeMinutes !== null && endTimeMinutes !== null && opDays.length > 0) {
          const isOperatingDay = opDays.includes(currentDay);
          let isWithinTime = false;
          // Handle overnight case (e.g., 22:00 to 06:00)
          if (startTimeMinutes > endTimeMinutes) {
            isWithinTime = currentTimeInMinutes >= startTimeMinutes || currentTimeInMinutes < endTimeMinutes;
          } else {
            isWithinTime = currentTimeInMinutes >= startTimeMinutes && currentTimeInMinutes < endTimeMinutes;
          }
          
          if (!isOperatingDay || !isWithinTime) {
            isOutsideOperatingHours = true;
          }
        } else {
          console.warn(`Operating hours enabled for ${agentConfigId} but configuration is incomplete/invalid. Skipping time check.`);
          // Treat as always open if config is bad but feature is enabled?
          // Or treat as always closed? Let's default to treating as open to avoid blocking emails unexpectedly.
        }
      }

      if (isOutsideOperatingHours) {
        console.log(`Email ${email.id} received outside operating hours.`);
        if (outOfHoursPrompt.trim() !== '') {
          console.log("Sending out-of-hours reply...");
          // Use ONLY the OOO prompt + signature
          let oooReplyBody = outOfHoursPrompt;
          if (clinicSignature && clinicSignature.trim() !== '') {
            oooReplyBody += `\n\n--\n${clinicSignature}`;
          }
          const replyData: EmailData = {
            to: email.from || '',
            subject: `Re: ${email.subject || ''}`,
            body: oooReplyBody,
          };
          const replySent = await sendGmailReply(accessToken, email.threadId, email, replyData);
          if (replySent) {
            console.log(`Out-of-hours reply sent for ${email.id}, marking as read.`);
            await markGmailAsRead(accessToken, email.id);
            emailsProcessed++; // Count OOO replies as processed
          } else {
            console.error(`Failed to send out-of-hours reply for ${email.id}.`);
            // Don't mark as read if send failed
          }
        } else {
          console.log("No out-of-hours prompt configured. Skipping reply and marking as read.");
          await markGmailAsRead(accessToken, email.id);
        }
        continue; // Move to the next email after handling OOO
      }
      // --- End Check Operating Hours ---
      
      // --- NEW: Check Ignore Keywords --- 
      let shouldIgnore = false;
      const emailLowerSubject = (email.subject || '').toLowerCase();
      const emailLowerBody = (email.bodyText || email.snippet || '').toLowerCase(); // Check text body first, then snippet
      
      for (const keyword of ignoreKeywords) {
        if (!keyword) continue; // Skip empty keywords just in case
        const lowerKeyword = keyword.toLowerCase();
        if (emailLowerSubject.includes(lowerKeyword) || emailLowerBody.includes(lowerKeyword)) {
          console.log(`Skipping email ${email.id} due to ignore keyword: "${keyword}"`);
          shouldIgnore = true;
          break; // No need to check other keywords for this email
        }
      }
      
      if (shouldIgnore) {
        await markGmailAsRead(accessToken, email.id); // Mark as read even if ignored
        continue; // Skip to the next email
      }
      // --- End Check Ignore Keywords ---

      const fromAddress = email.from?.match(/<(.*)>/)?.[1] || email.from || '';
      // Skip noreply addresses AND emails sent from the agent's own address
      if (fromAddress.includes('noreply') || (GMAIL_USER_EMAIL && fromAddress.toLowerCase() === GMAIL_USER_EMAIL.toLowerCase())) {
        console.log(`Skipping email from ${email.from} (noreply or self-sent).`);
        await markGmailAsRead(accessToken, email.id);
        continue;
      }
      console.log(`Processing email for AI reply: ${email.subject} from ${email.from}`);

      // 9. Generate AI Response Prompt (with Tone Prefix)
      const emailContent = `Subject: ${email.subject || ''}\nFrom: ${email.from || ''}\nDate: ${email.date || ''}\nBody:\n${email.bodyText || email.snippet}`;
      
      // --- NEW: Add tone prefix based on config --- 
      let tonePrefix = '';
      switch (responseTone) {
        case 'friendly':
          tonePrefix = 'Respond in a friendly and empathetic tone. ';
          break;
        case 'concise':
          tonePrefix = 'Respond in a very concise and direct tone. ';
          break;
        case 'professional': // Default
        default:
          tonePrefix = 'Respond in a professional tone. '; // Explicitly state default
          break;
      }
      // --- End Tone Prefix ---
      
      // Combine tone prefix, system prompt, and email content
      const prompt = `
      ${tonePrefix} ${systemPrompt}
      
      --- Start of Incoming Email ---
      ${emailContent}
      --- End of Incoming Email ---
      
      Based on the system prompt and the email above, generate a suitable reply body only.
      `;

      // 10. Get AI Reply
      let aiReplyBody = await generateOpenAIReply(prompt);
      if (!aiReplyBody) {
        console.warn(`AI generated no reply for ${email.id}. Skipping.`);
        continue;
      }
      console.log(`AI Generated Reply Body for ${email.id}:`, aiReplyBody);

      // --- NEW: Append Signature --- 
      if (clinicSignature && clinicSignature.trim() !== '') {
        aiReplyBody += `\n\n--\n${clinicSignature}`; // Add signature with separator
      }
      // --- End Append Signature ---

      // 11. Send Reply via Gmail
      const replyData: EmailData = {
        to: email.from || '',
        subject: `Re: ${email.subject || ''}`,
        body: aiReplyBody, // Body now includes signature if provided
      };

      const replySent = await sendGmailReply(accessToken, email.threadId, email, replyData);

      // 12. Mark as Read if Sent Successfully
      if (replySent) {
        console.log(`Reply sent for ${email.id}, marking as read.`);
        await markGmailAsRead(accessToken, email.id);
        emailsProcessed++;
      } else {
        console.error(`Failed to send reply for ${email.id}.`);
      }
      await new Promise(resolve => setTimeout(resolve, 500)); // Small delay
    }

    return new Response(JSON.stringify({ message: `Processed ${emailsProcessed} emails.` }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200
    });

  } catch (error) {
    console.error('Error in Email Responder Edge Function:', error);
    return new Response(`Internal Server Error: ${error.message}`, { 
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
})

/* 
Remaining TODOs:
- Handle token storage during Google OAuth flow.
- Set up pg_cron schedule dynamically (likely needs another function).
- Create Supabase function/endpoint for frontend to enable/disable pg_cron schedule.
- Update frontend toggleAutomation to call the management function.
- Refine error handling and logging (especially around Vault permissions).
- Implement better email filtering logic.
*/ 