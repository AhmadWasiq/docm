/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.42.7';
import { corsHeaders } from '../_shared/cors.ts';

console.log(`handle-consultation-update function booting up!`);

// Define the structure for the consultation record within the webhook payload
interface ConsultationRecord {
  id: string;
  patient_id: string;
  created_by: string; // Assuming this holds the user_id
  status: string;
  transcription: string | null; // Add transcription to the record
  // Add other fields if needed for context later
}

// Define the structure of the expected webhook payload
interface WebhookPayload {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  schema: string;
  record: ConsultationRecord;
  old_record: ConsultationRecord | null;
}

serve(async (req) => {
  console.log(`handle-consultation-update received request. Method: ${req.method}`);

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    console.log('Handling OPTIONS request');
    return new Response('ok', { headers: corsHeaders });
  }

  // Ensure it's a POST request (webhooks are usually POST)
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  try {
    const payload: WebhookPayload = await req.json();
    console.log("Received Payload Type:", payload.type);
    // console.log("Payload:", JSON.stringify(payload)); // Verbose logging

    // We only care about UPDATE operations on the consultations table
    if (payload.type === 'UPDATE' && payload.table === 'consultations') {
      const newRecord = payload.record;
      const oldRecord = payload.old_record;

      console.log(`Consultation Updated: ID=${newRecord.id}, New Status=${newRecord.status}, Old Status=${oldRecord?.status}`);

      const TRANSCRIPTION_STATUS = 'transcribed';
      const COMPLETION_STATUS = 'completed'; // Keep for logging if it occurs, but won't trigger
      let triggerTypeToMatch: string | null = null;

      // Log if a consultation becomes transcribed or its transcription changes, but do not set triggerTypeToMatch.
      const justTranscribed = newRecord.status === TRANSCRIPTION_STATUS && oldRecord?.status !== TRANSCRIPTION_STATUS;
      const transcriptionChanged = newRecord.status === TRANSCRIPTION_STATUS && 
                                 oldRecord?.status === TRANSCRIPTION_STATUS && 
                                 newRecord.transcription !== oldRecord?.transcription;

      if (justTranscribed) {
        console.log(`Consultation ID: ${newRecord.id} just became transcribed. Procedures for 'consultationTranscribed' should be triggered manually if needed.`);
      } else if (transcriptionChanged) {
        console.log(`Consultation ID: ${newRecord.id} had its transcription text changed. Procedures for 'consultationTranscribed' should be triggered manually if needed.`);
      } else if (newRecord.status === COMPLETION_STATUS && oldRecord?.status !== COMPLETION_STATUS) {
        console.log(`Consultation ID: ${newRecord.id} status changed to ${COMPLETION_STATUS}, but this trigger is no longer active for automated procedures.`);
      }

      // Proceed only if one of the trigger conditions was met
      if (triggerTypeToMatch) {
        const userId = newRecord.created_by;
        const patientId = newRecord.patient_id;
        const consultationId = newRecord.id;

        // --- Get portal_access_token directly from the updated record ---
        // This might be null if triggered by 'transcribed' status
        const portalAccessToken = (newRecord as any).portal_access_token;
        if (!portalAccessToken && triggerTypeToMatch === 'consultationCompleted') {
           // Log a warning specifically if the trigger is 'completed' but token is still missing
           console.warn(`Consultation ${consultationId} update triggered for 'completed', but portal_access_token is missing in the webhook payload.`);
        } else if (!portalAccessToken && triggerTypeToMatch === 'consultationTranscribed') {
           // This is expected when triggered early
           console.log(`Consultation ${consultationId} update triggered for 'transcribed', portal_access_token is expectedly missing at this stage.`);
        }
        // --- End Get portal_access_token ---

        if (!userId) {
          console.warn(`Consultation ${consultationId} is missing created_by (user_id). Skipping procedure trigger.`);
          // Return success even if skipped, as the webhook itself was handled
          return new Response(JSON.stringify({ success: true, message: "Webhook processed, but no user ID found to trigger procedures." }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 200,
          });
        }

        // Create Supabase client with service role key to query procedures and invoke function
        const supabaseAdmin = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
          { global: { headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` } } }
        );

        // Find enabled procedures for this user and the *specific* trigger type
        const { data: procedures, error: procError } = await supabaseAdmin
          .from('smart_procedures')
          .select('id')
          .eq('user_id', userId)
          .eq('trigger_type', triggerTypeToMatch) // Match the specific trigger type
          .eq('is_enabled', true);

        if (procError) {
          console.error(`Error fetching smart procedures for user ${userId}:`, procError);
          // Throw error to indicate webhook processing failed partially
          throw new Error(`Failed to fetch procedures: ${procError.message}`);
        }

        if (procedures && procedures.length > 0) {
          console.log(`Found ${procedures.length} procedures to trigger for user ${userId}.`);
          
          // Prepare context for the execution engine
          const executionContext = {
            patientId: patientId,
            consultationId: consultationId,
            portalAccessToken: portalAccessToken || null // Pass the fetched token (or null if missing)
          };

          // Invoke the execution function for each procedure asynchronously
          const invocationPromises = procedures.map(proc => {
            console.log(`Invoking execute-smart-procedure for procedure ID: ${proc.id}`);
            // Use invoke with { noWait: true } if available and desired for fire-and-forget
            // Or handle potential errors from the invoked function if needed
            return supabaseAdmin.functions.invoke('execute-smart-procedure', {
              body: {
                procedure_id: proc.id,
                context: executionContext
              }
            });
          });

          // Wait for all invocations to be initiated (doesn't wait for functions to finish)
          // Log results/errors from the *invocation* calls themselves
          Promise.allSettled(invocationPromises).then(results => {
            results.forEach((result, index) => {
              if (result.status === 'fulfilled') {
                console.log(`Successfully invoked function for procedure ${procedures[index].id}. Response:`, result.value?.data);
              } else {
                console.error(`Failed to invoke function for procedure ${procedures[index].id}:`, result.reason);
              }
            });
          });

        } else {
           console.log(`No enabled procedures found for user ${userId} with trigger ${triggerTypeToMatch}.`);
        }
      } else {
         console.log(`No relevant trigger condition met for Consultation ID: ${newRecord.id} (Status: ${newRecord.status}).`);
      }
    }

    // Default success response if not an applicable update or condition not met
    return new Response(
      JSON.stringify({ success: true, message: "Webhook processed successfully." }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error) {
    console.error("Error in handle-consultation-update:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});