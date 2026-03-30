import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  console.log("delete-google-tokens: Invoked.");

  try {
    // 1. Get User from JWT
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      console.error("delete-google-tokens: Missing or invalid Authorization header.");
      throw new Error("Missing or invalid Authorization header");
    }
    const jwt = authHeader.replace("Bearer ", "");
    
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey);
    const { data: { user }, error: userError } = await userClient.auth.getUser(jwt);

    if (userError || !user) {
      console.error("delete-google-tokens: Invalid JWT or user not found.", userError);
      return new Response(JSON.stringify({ error: "Unauthorized: Invalid user session." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    console.log(`delete-google-tokens: Authenticated user ID: ${user.id}. Attempting to delete tokens.`);

    // 2. Delete token record using Admin client
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const { error: dbError } = await supabaseAdmin
      .from('google_oauth_tokens')
      .delete()
      .eq('user_id', user.id);

    if (dbError) {
      console.error(`delete-google-tokens: DB Error deleting token for user ${user.id}.`, dbError);
      return new Response(JSON.stringify({ error: `Database error: ${dbError.message}` }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Note: delete() doesn't error if no rows match, it just deletes 0 rows.
    // We can consider this successful as the end state (no tokens) is achieved.
    console.log(`delete-google-tokens: Token record deleted (or did not exist) successfully for user ${user.id}.`);
    return new Response(JSON.stringify({ success: true, message: "Google tokens deleted successfully." }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("delete-google-tokens: General error:", error.message);
    const status = error.message.includes('Unauthorized') ? 401 : 500;
    return new Response(JSON.stringify({ error: error.message || 'Internal Server Error' }), {
      status: status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}); 