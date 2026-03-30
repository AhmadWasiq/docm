import { serve } from "https://deno.land/std@0.168.0/http/server.ts"; // Use correct std version if needed
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// This function is intended to be run by Supabase's scheduler (pg_cron)
// It does not need typical HTTP request/response handling or CORS.

console.log(`Function "resume-waiting-procedures" starting run at ${new Date().toISOString()}`);

// --- Initialize Supabase Admin Client ---
const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

if (!supabaseUrl || !serviceRoleKey) {
  console.error("FATAL: Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
  // Cannot proceed without credentials
  Deno.exit(1);
}

const supabaseAdmin: SupabaseClient = createClient(supabaseUrl, serviceRoleKey);

// --- Main Logic --- 
async function resumeProcedures() {
  console.log("Checking for waiting procedure executions to resume...");
  const now = new Date().toISOString();

  try {
    // 1. Find waiting executions that are due
    const { data: waitingExecutions, error: fetchError } = await supabaseAdmin
      .from('procedure_executions')
      .select('id, procedure_id') // Only select necessary fields
      .eq('status', 'waiting')
      .lte('next_execution_time', now); // Find those whose time is now or passed

    if (fetchError) {
      console.error("Error fetching waiting executions:", fetchError);
      return; // Exit if fetching fails
    }

    if (!waitingExecutions || waitingExecutions.length === 0) {
      console.log("No waiting procedures found due for resumption.");
      return;
    }

    console.log(`Found ${waitingExecutions.length} waiting executions to resume.`);

    // 2. Trigger resumption for each one (asynchronously)
    const resumePromises = waitingExecutions.map(execution => {
      console.log(`Invoking execute-smart-procedure for executionId: ${execution.id}`);
      // Invoke non-blocking - we don't wait for the execution to finish here
      supabaseAdmin.functions.invoke('execute-smart-procedure', {
        body: { 
          executionId: execution.id // Pass executionId to resume 
        }
      })
      .then(({ data, error }) => {
        if (error) {
          console.error(`Error invoking resume for execution ${execution.id}:`, error);
          // Optional: Update the execution record back to 'failed' or log persistently
        } else {
          console.log(`Successfully invoked resume for execution ${execution.id}. Response:`, data);
        }
      })
      .catch(invokeError => {
         console.error(`Unhandled error during invocation for execution ${execution.id}:`, invokeError);
         // Optional: Log persistently
      });
      // Add a small delay between invocations if needed to avoid overwhelming the system
      // await new Promise(resolve => setTimeout(resolve, 100)); 
    });

    // We don't necessarily need to wait for all promises here as they are fire-and-forget
    // await Promise.all(resumePromises); 

    console.log("Finished triggering all due waiting executions.");

  } catch (error) {
    console.error("Critical error in resumeProcedures function:", error);
  }
}

// --- Run the logic --- 
// This part executes when the function is invoked by the scheduler.
resumeProcedures()
  .then(() => {
    console.log(`Function "resume-waiting-procedures" finished run at ${new Date().toISOString()}`);
    // Deno runtime might exit automatically after top-level await resolves
    // Deno.exit(0); // Optionally force exit
  })
  .catch((err) => {
    console.error("Unhandled promise rejection in top-level await:", err);
    // Deno.exit(1); // Optionally force exit with error code
  });

// Note: Supabase scheduled functions don't need `serve`. 
// The script runs from top to bottom when triggered. 