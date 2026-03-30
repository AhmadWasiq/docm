import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

interface RequestBody {
  model?: string;
  messages: Array<{role: string, content: any}>;
  max_tokens?: number;
  temperature?: number;
}

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export async function OPTIONS() {
  return new NextResponse('ok', { headers: corsHeaders });
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  
  // Handle ping request for testing connectivity
  if (url.pathname.endsWith('/ping')) {
    try {
      // Verify authentication
      const authHeader = request.headers.get('Authorization');
      if (!authHeader) {
        return NextResponse.json(
          { error: 'Authentication required' },
          { status: 401, headers: corsHeaders }
        );
      }

      // Get JWT token from Authorization header
      const jwt = authHeader.replace('Bearer ', '');
      if (!jwt) {
        return NextResponse.json(
          { error: 'Invalid Authorization header format' },
          { status: 401, headers: corsHeaders }
        );
      }

      // Check Supabase configuration
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        return NextResponse.json(
          { error: 'Server configuration error' },
          { status: 500, headers: corsHeaders }
        );
      }

      // Verify if OpenRouter API key is configured
      if (!OPENROUTER_API_KEY) {
        return NextResponse.json(
          { 
            error: 'OpenRouter API key not configured on the server',
            status: 'api_key_missing' 
          },
          { status: 500, headers: corsHeaders }
        );
      }

      // Create Supabase client to verify the user
      const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      const { data: { user }, error: userError } = await supabaseClient.auth.getUser(jwt);
      
      if (userError || !user) {
        return NextResponse.json(
          { error: 'Invalid authentication token or user not found' },
          { status: 401, headers: corsHeaders }
        );
      }

      // All checks passed, return success
      return NextResponse.json(
        { 
          status: 'ok',
          message: 'OpenRouter Proxy is properly configured',
          user_id: user.id
        },
        { status: 200, headers: corsHeaders }
      );
    } catch (error) {
      return NextResponse.json(
        { error: error.message || 'Internal Server Error' },
        { status: 500, headers: corsHeaders }
      );
    }
  }
  
  // Regular status endpoint
  return NextResponse.json(
    { message: 'OpenRouter Proxy is running', status: 'ok' },
    { headers: corsHeaders }
  );
}

export async function POST(request: NextRequest) {
  try {
    // Verify authentication
    const authHeader = request.headers.get('Authorization');
    if (!authHeader) {
      return NextResponse.json(
        { error: 'Missing Authorization header. Authentication required.' },
        { status: 401, headers: corsHeaders }
      );
    }

    // Get JWT token from Authorization header
    const jwt = authHeader.replace('Bearer ', '');
    if (!jwt) {
      return NextResponse.json(
        { error: 'Invalid Authorization header format.' },
        { status: 401, headers: corsHeaders }
      );
    }

    // Verify the JWT with Supabase
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      return NextResponse.json(
        { error: 'Missing Supabase configuration.' },
        { status: 500, headers: corsHeaders }
      );
    }

    // Create Supabase client to verify the user
    const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(jwt);
    
    if (userError || !user) {
      console.error("Authentication error:", userError);
      return NextResponse.json(
        { error: 'Invalid authentication token or user not found.' },
        { status: 401, headers: corsHeaders }
      );
    }
    
    // User is authenticated, get the request body
    const body = await request.json() as RequestBody;

    // Get API key from environment
    if (!OPENROUTER_API_KEY) {
      return NextResponse.json(
        { error: 'OpenRouter API key not configured on the server.' },
        { status: 500, headers: corsHeaders }
      );
    }

    // Default model if not provided
    const model = body.model || 'anthropic/claude-3-haiku';
    
    console.log(`Making OpenRouter request with model ${model} for user ${user.id}`);
    
    // Make request to OpenRouter
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': request.headers.get('origin') || 'https://docm-mvp.vercel.app/', 
        'X-Title': 'DocM MVP'
      },
      body: JSON.stringify({
        model,
        messages: body.messages,
        max_tokens: body.max_tokens || 1000,
        temperature: body.temperature || 0.7
      }),
    });

    const data = await response.json();
    
    return NextResponse.json(data, {
      headers: corsHeaders,
      status: response.status,
    });
  } catch (error) {
    console.error("OpenRouter Proxy Error:", error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500, headers: corsHeaders }
    );
  }
} 