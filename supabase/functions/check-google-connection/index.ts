import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

// Environment variables
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY"); // Needed for getUser
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"); // Needed for admin query

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  console.log("check-google-connection (v_table): Invoked.");

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      console.error("check-google-connection (v_table): Missing Authorization header");
      return new Response(JSON.stringify({ isConnected: false, message: "Authorization header missing." }), {
        status: 200, // Return 200, but indicate not connected
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const jwt = authHeader.replace("Bearer ", "");

    // Get user from JWT
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!); 
    const { data: { user }, error: userError } = await userClient.auth.getUser(jwt);

    if (userError || !user) {
      console.error("check-google-connection (v_table): Error getting user from JWT", userError?.message);
      return new Response(JSON.stringify({ isConnected: false, message: "Invalid user session." }), {
        status: 200, // Return 200, but indicate not connected
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    console.log(`check-google-connection (v_table): User ID: ${user.id}`);

    // Check the custom google_oauth_tokens table using Admin Client
    const supabaseAdmin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!); 
    const { data, error: dbError } = await supabaseAdmin
      .from('google_oauth_tokens') 
      .select('user_id') // Select minimal data just to check existence
      .eq('user_id', user.id)
      .maybeSingle();

    if (dbError) {
      console.error("check-google-connection (v_table): DB Error checking table:", dbError);
      // Don't fail the request, just assume not connected
       return new Response(JSON.stringify({ isConnected: false, message: "Database error checking connection." }), {
        status: 200, 
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isConnected = !!data; // Connected if a record exists for the user
    const message = isConnected 
        ? "Google token record found in custom table."
        : "No Google token record found in custom table.";

    console.log(`check-google-connection (v_table): Responding: ${isConnected}, ${message}`);
    return new Response(JSON.stringify({ isConnected: isConnected, message: message }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("check-google-connection (v_table): General error:", error.message);
    return new Response(JSON.stringify({ isConnected: false, error: "Internal Server Error", details: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}); 