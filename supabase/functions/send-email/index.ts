/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { encode as base64Encode } from 'https://deno.land/std@0.168.0/encoding/base64.ts';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

// --- Environment Variables ---
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

// --- Main Serve Function ---
serve(async (req) => {
  console.log(`[${new Date().toISOString()}] Send Email: Function Invoked. Method: ${req.method}`);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Parse request body
    const requestBody = await req.json();
    const { to, subject, html, from_name, reply_to, attachments, userId, consultationId, patientId } = requestBody;

    // Validate required fields
    if (!to || !subject || !html) {
      return new Response(
        JSON.stringify({ error: 'Required fields missing: to, subject, and html are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if userId is provided in the request
    if (!userId) {
      console.error("Send Email: No userId provided in request");
      return new Response(
        JSON.stringify({ error: 'userId is required in the request payload' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Create admin client
    const supabaseAdmin = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);

    // Apply smart email population if consultation or patient data is provided
    let processedSubject = subject;
    let processedHtml = html;
    
    if (consultationId || patientId) {
      try {
        const { data: smartData, error: smartError } = await supabaseAdmin.functions.invoke('smart-email-population', {
          body: {
            emailTemplate: { subject, body: html },
            consultationId,
            patientId
          }
        });
        
        if (!smartError && smartData?.success && smartData?.populatedTemplate) {
          processedSubject = smartData.populatedTemplate.subject;
          processedHtml = smartData.populatedTemplate.body;
          console.log('Send Email: Applied smart population successfully');
        } else {
          console.log('Send Email: Smart population failed or not available, using original template');
        }
      } catch (error) {
        console.error('Send Email: Error applying smart population:', error);
        // Continue with original content if smart population fails
      }
    }

    // Prepare email using Gmail API
    let emailBuilder = [];
    
    // Add headers
    emailBuilder.push(`From: "${from_name || 'DocM System'}" <noreply@docm.health>`);
    emailBuilder.push(`To: ${to}`);
    if (requestBody.cc) emailBuilder.push(`Cc: ${requestBody.cc}`);
    if (requestBody.bcc) emailBuilder.push(`Bcc: ${requestBody.bcc}`);
    emailBuilder.push(`Subject: ${processedSubject}`);
    
    // Create a boundary for multipart
    const boundary = `docm-boundary-${crypto.randomUUID()}`;
    emailBuilder.push('MIME-Version: 1.0');
    emailBuilder.push(`Content-Type: multipart/mixed; boundary=${boundary}`);
    emailBuilder.push('');
    
    // Add HTML part
    emailBuilder.push(`--${boundary}`);
    emailBuilder.push('Content-Type: text/html; charset=UTF-8');
    emailBuilder.push('Content-Transfer-Encoding: 7bit');
    emailBuilder.push('');
    emailBuilder.push(processedHtml);
    
    // Add attachments if any
    if (attachments && attachments.length > 0) {
      for (const attachment of attachments) {
        emailBuilder.push(`--${boundary}`);
        emailBuilder.push(`Content-Type: ${attachment.mimeType || 'application/octet-stream'}`);
        emailBuilder.push(`Content-Disposition: attachment; filename="${attachment.filename}"`);
        emailBuilder.push(`Content-Transfer-Encoding: ${attachment.encoding || 'base64'}`);
        emailBuilder.push('');
        emailBuilder.push(attachment.content);
      }
    }
    
    // Close the boundary
    emailBuilder.push(`--${boundary}--`);
    
    // Construct the raw email
    const emailRaw = emailBuilder.join('\r\n');
    
    // Encode the raw email using TextEncoder and base64Encode
    // This properly handles Unicode characters
    const encoder = new TextEncoder();
    const emailBytes = encoder.encode(emailRaw);
    const rawBase64 = base64Encode(emailBytes)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    
    // Call Gmail proxy to send email with the provided userId
    const { data: emailResult, error: emailError } = await supabaseAdmin.functions.invoke('gmail-proxy', {
      body: {
        action: 'sendMessage',
        payload: {
          userId: userId, // Use the userId from the request
          raw: rawBase64
        }
      }
    });
    
    if (emailError) {
      console.error("Send Email: Error calling Gmail proxy:", emailError);
      return new Response(
        JSON.stringify({ error: 'Failed to send email via Gmail API', details: emailError }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    console.log(`Send Email: Email sent successfully to ${to}`);
    
    // Return success response
    return new Response(
      JSON.stringify({ success: true, message: 'Email sent successfully', data: emailResult }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
    
  } catch (error) {
    console.error("Send Email: Function General Error:", error);
    return new Response(
      JSON.stringify({ error: error.message || 'Internal Server Error in send-email function' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}); 