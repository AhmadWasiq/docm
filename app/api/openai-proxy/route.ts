import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

interface RequestBody {
  model?: string;
  prompt?: string;
  messages?: Array<{role: string, content: string}>;
  max_tokens?: number;
  temperature?: number;
  endpoint?: string;
  stream?: boolean;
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

async function handleTranscriptionRequest(
  request: NextRequest, 
  userId: string | null, 
  isServiceCall: boolean
) {
  try {
    console.log('Starting transcription request processing');
    const formData = await request.formData();
    console.log('FormData extracted successfully');
    
    // Extract the audio file
    const file = formData.get('file') as File;
    if (!file) {
      return NextResponse.json(
        { error: 'No audio file provided' },
        { status: 400, headers: corsHeaders }
      );
    }

    // Extract parameters
    const model = formData.get('model') as string || 'gpt-4o-transcribe';
    const language = formData.get('language') as string || 'fr';
    const responseFormat = formData.get('response_format') as string || 'json';
    const stream = formData.get('stream') === 'true';
    const temperature = formData.get('temperature') as string || '0.2';

    console.log(`Processing transcription request for ${isServiceCall ? 'service call' : `user ${userId || 'unknown'}`} with model ${model}${stream ? ' (streaming)' : ''}`);

    // Create FormData for OpenAI API
    const openaiFormData = new FormData();
    openaiFormData.append('file', file);
    openaiFormData.append('model', model);
    openaiFormData.append('language', language);
    openaiFormData.append('response_format', responseFormat);
    openaiFormData.append('temperature', temperature);

    // Make request to OpenAI transcription endpoint
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: openaiFormData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`OpenAI transcription error: ${response.status} ${errorText}`);
      return NextResponse.json(
        { error: `OpenAI API error: ${response.status} ${response.statusText}` },
        { status: response.status, headers: corsHeaders }
      );
    }

    // OpenAI transcription endpoint always returns JSON, not streaming
    const data = await response.json();
    
    console.log(`Transcription completed for ${isServiceCall ? 'service call' : `user ${userId || 'unknown'}`}`);
    
    return NextResponse.json(data, {
      headers: corsHeaders,
      status: response.status,
    });

  } catch (error) {
    console.error("Transcription request error:", error);
    console.error("Error details:", error.stack);
    return NextResponse.json(
      { error: error.message || 'Internal transcription error', details: error.stack },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    console.log('OpenAI Proxy POST request received');
    console.log('Request method:', request.method);
    console.log('Request URL:', request.url);
    console.log('Content-Type header:', request.headers.get('Content-Type'));
    
    // Check API key
    if (!OPENAI_API_KEY) {
      return NextResponse.json(
        { error: 'Missing OpenAI API key' },
        { status: 500, headers: corsHeaders }
      );
    }

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      return NextResponse.json(
        { error: 'Missing Supabase configuration' },
        { status: 500, headers: corsHeaders }
      );
    }

    // Authenticate the user
    let userId = null;
    let isServiceCall = false;
    
    const authHeader = request.headers.get('Authorization');
    
    if (!authHeader) {
      // Check if this is a service-to-service call
      if (SUPABASE_SERVICE_ROLE_KEY) {
        console.log('No Authorization header found, treating as internal service call');
        isServiceCall = true;
        userId = 'service';
      } else {
        return NextResponse.json(
          { error: 'Missing Authorization header. Authentication required.' },
          { status: 401, headers: corsHeaders }
        );
      }
    } else {
      // Get JWT token from Authorization header
      const jwt = authHeader.replace('Bearer ', '');
      if (!jwt) {
        return NextResponse.json(
          { error: 'Invalid Authorization header format.' },
          { status: 401, headers: corsHeaders }
        );
      }

      // Check if this is a service role key
      if (jwt === SUPABASE_SERVICE_ROLE_KEY) {
        console.log('Service role authentication detected');
        isServiceCall = true;
        userId = 'service';
      } else {
        // Verify user authentication
        const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        const { data: { user }, error: userError } = await supabaseClient.auth.getUser(jwt);
        
        if (userError || !user) {
          console.error("Authentication error:", userError);
          // If user auth fails but we have service key, try as service call
          if (SUPABASE_SERVICE_ROLE_KEY) {
            console.log('User auth failed, falling back to service call');
            isServiceCall = true;
            userId = 'service';
          } else {
            return NextResponse.json(
              { error: 'Invalid authentication token or user not found.' },
              { status: 401, headers: corsHeaders }
            );
          }
        } else {
          userId = user.id;
          console.log(`Authenticated request from user: ${userId}`);
        }
      }
    }

    // Check if this is a FormData request (for transcription)
    const contentType = request.headers.get('Content-Type');
    const isFormData = contentType && contentType.includes('multipart/form-data');
    
    console.log(`Request Content-Type: ${contentType}, isFormData: ${isFormData}`);

    if (isFormData) {
      console.log('Detected FormData request, routing to transcription handler');
      // Handle transcription requests with FormData
      return await handleTranscriptionRequest(request, userId, isServiceCall);
    }

    // Handle JSON requests (chat/completions, etc.)
    const requestData = await request.json();
    const { endpoint = 'chat/completions', stream = false, ...body } = requestData as RequestBody;

    // Default model if not provided
    const model = body.model || 'gpt-4o-mini';
    
    // Build request payload based on endpoint
    let payload: any = {};
    
    if (endpoint === 'chat/completions') {
      payload = {
        model,
        messages: body.messages || [{ role: "user", content: body.prompt || "" }],
        max_tokens: body.max_tokens || 1000,
        temperature: body.temperature || 0.7,
        stream: stream,
      };
    } else if (endpoint === 'completions') {
      payload = {
        model,
        prompt: body.prompt || "",
        max_tokens: body.max_tokens || 1000,
        temperature: body.temperature || 0.7,
        stream: stream,
      };
    } else {
      // For other endpoints, just pass through all parameters
      payload = {
        model,
        ...body,
        stream: stream,
      };
    }

    console.log(`Making OpenAI request to ${endpoint} with model ${model}${stream ? ' (streaming)' : ''} for ${isServiceCall ? 'service call' : `user ${userId || 'unknown'}`}`);
    
    // Make request to OpenAI
    const response = await fetch(`https://api.openai.com/v1/${endpoint}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    // Handle streaming responses
    if (stream && response.body) {
      // Return the stream directly to the client for standard streaming
      return new NextResponse(response.body, {
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive'
        },
        status: response.status,
      });
    }

    const data = await response.json();
    
    return NextResponse.json(data, {
      headers: corsHeaders,
      status: response.status,
    });
  } catch (error) {
    console.error("OpenAI Proxy Error:", error);
    console.error("Error stack:", error.stack);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error', details: error.stack },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function GET(request: NextRequest) {
  return NextResponse.json(
    { message: 'OpenAI Proxy is running', status: 'ok' },
    { headers: corsHeaders }
  );
} 