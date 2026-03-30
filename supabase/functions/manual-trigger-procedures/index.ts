/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.42.7';
import { corsHeaders } from '../_shared/cors.ts';

console.log('manual-trigger-procedures function booting up!');

interface RequestPayload {
  consultationId: string;
}

serve(async (req) => {
  console.log('manual-trigger-procedures received request. Method: ' + req.method);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const payload: RequestPayload = await req.json();
    const { consultationId } = payload;

    if (!consultationId) {
      return new Response(JSON.stringify({ error: 'Missing consultationId in request body' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log('Manual trigger requested for consultation ID: ' + consultationId);

    const supabaseAdmin: SupabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { global: { headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` } } }
    );

    // 1. Fetch the consultation to get user_id, patient_id, and portal_access_token
    const { data: consultation, error: consError } = await supabaseAdmin
      .from('consultations')
      .select('id, created_by, patient_id, portal_access_token') // Changed user_id to created_by
      .eq('id', consultationId)
      .single();

    if (consError) {
      console.error('Error fetching consultation ' + consultationId + ':', consError);
      throw new Error('Failed to fetch consultation: ' + consError.message);
    }
    if (!consultation) {
      throw new Error('Consultation ' + consultationId + ' not found.');
    }
    if (!consultation.created_by) { // Changed user_id to created_by
      console.warn('Consultation ' + consultationId + ' is missing created_by (user_id). Cannot trigger procedures.'); // Changed user_id to created_by
      return new Response(JSON.stringify({ success: false, message: 'Consultation missing created_by (user_id).' }), { // Changed user_id to created_by
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400, // Bad request as the consultation is incomplete for this operation
      });
    }
    if (!consultation.patient_id) {
        console.warn('Consultation ' + consultationId + ' is missing patient_id. Cannot trigger procedures.');
        return new Response(JSON.stringify({ success: false, message: 'Consultation missing patient_id.' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 400,
        });
      }

    const userId = consultation.created_by; // Changed user_id to created_by
    const patientId = consultation.patient_id;
    const portalAccessToken = consultation.portal_access_token; // Can be null

    // 2. Find enabled procedures with appropriate trigger types for this user
    const { data: procedures, error: procError } = await supabaseAdmin
      .from('smart_procedures')
      .select('id, trigger_type')
      .eq('user_id', userId)
      .in('trigger_type', ['consultationTranscribed', 'afterConsultation'])
      .eq('is_enabled', true);

    if (procError) {
      console.error('Error fetching smart procedures for user ' + userId + ':', procError);
      throw new Error('Failed to fetch procedures: ' + procError.message);
    }

    if (!procedures || procedures.length === 0) {
      console.log('No enabled procedures found for user ' + userId + '.');
      return new Response(JSON.stringify({ success: true, message: 'No active procedures to trigger for this event.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      });
    }

    console.log('Found ' + procedures.length + ' procedures to manually trigger for user ' + userId + ' and consultation ' + consultationId + '.');
    // Log each procedure's trigger type to help debug
    procedures.forEach(proc => {
      console.log(`Procedure ${proc.id} has trigger_type: ${proc.trigger_type}`);
    });

    // 3. Invoke 'execute-smart-procedure' for each found procedure
    const executionContext = {
      patientId: patientId,
      consultationId: consultationId,
      portalAccessToken: portalAccessToken || null, // Pass the fetched token
    };

    const invocationPromises = procedures.map(proc => {
      console.log('Manually invoking execute-smart-procedure for procedure ID: ' + proc.id);
      return supabaseAdmin.functions.invoke('execute-smart-procedure', {
        body: {
          procedure_id: proc.id,
          context: executionContext,
        },
      });
    });

    // Await all invocations and log results
    const results = await Promise.allSettled(invocationPromises);
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        console.log('Successfully invoked function for procedure ' + procedures[index].id + '. Response:', result.value?.data);
        if(result.value?.error) {
            console.error('Error from invoked function for procedure ' + procedures[index].id + ':', result.value.error);
        }
      } else {
        console.error('Failed to invoke function for procedure ' + procedures[index].id + ':', result.reason);
      }
    });
    
    const allSuccessfulInvocations = results.every(r => r.status === 'fulfilled' && !r.value?.error);

    if (!allSuccessfulInvocations) {
        console.warn("One or more procedure invocations failed or returned an error.");
         return new Response(JSON.stringify({ 
            success: false, 
            message: 'Procedures triggered. Some invocations may have failed or returned errors. Check logs.',
            details: results 
        }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 207, // Multi-Status
        });
    }

    return new Response(JSON.stringify({ success: true, message: `${procedures.length} procedures manually triggered.`, details: results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });

  } catch (error) {
    console.error('Error in manual-trigger-procedures:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}); 