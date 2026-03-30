// Vercel serverless function for OpenAI API proxy
const { createClient } = require('@supabase/supabase-js');

// Environment variables
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Configure Vercel to handle file uploads
export const config = {
  api: {
    bodyParser: false, // Disable body parsing so we can handle FormData
  },
};

async function handleTranscriptionRequest(req, res, userId, isServiceCall) {
  try {
    console.log('Starting transcription request processing');
    
    // Check if OpenAI API key is available
    if (!OPENAI_API_KEY) {
      console.error('OpenAI API key not found in environment variables');
      return res.status(500).json({ 
        error: 'Missing OpenAI API key',
        ...corsHeaders 
      });
    }

    // Extract content type to verify it's multipart/form-data
    const contentType = req.headers['content-type'];
    if (!contentType || !contentType.includes('multipart/form-data')) {
      return res.status(400).json({ 
        error: 'Expected multipart/form-data content type',
        received: contentType,
        ...corsHeaders 
      });
    }

    console.log('Forwarding FormData request to OpenAI transcription API');
    
    // Create a simple FormData proxy by directly forwarding the request
    // Since we disabled bodyParser, we can forward the raw stream
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': contentType,
      },
      body: req, // Forward the raw request stream
      duplex: 'half', // Required when sending a stream as body in Node.js fetch
    });

    console.log(`OpenAI transcription response status: ${response.status}`);

    // Read the response body ONCE
    let responseText;
    try {
      responseText = await response.text();
    } catch (readError) {
      console.error('Failed to read response body:', readError);
      return res.status(500).json({ 
        error: 'Failed to read OpenAI response',
        details: readError.message,
        ...corsHeaders 
      });
    }

    // Handle error responses
    if (!response.ok) {
      console.error('OpenAI transcription error:', responseText);
      return res.status(response.status).json({ 
        error: 'OpenAI transcription failed',
        details: responseText,
        ...corsHeaders 
      });
    }

    // Check if this is a streaming response (starts with "data:")
    if (responseText.trim().startsWith('data:')) {
      console.log('Processing streaming response from OpenAI');
      
      // Parse streaming response to extract final text
      const lines = responseText.split('\n');
      let finalText = '';
      
      for (const line of lines) {
        if (line.startsWith('data: ') && !line.includes('[DONE]')) {
          try {
            const jsonStr = line.substring(6); // Remove "data: " prefix
            const data = JSON.parse(jsonStr);
            
            if (data.type === 'transcript.text.done' && data.text) {
              finalText = data.text;
              break;
            }
          } catch (e) {
            // Skip invalid JSON lines
          }
        }
      }
      
      console.log('Extracted final text:', finalText);
      return res.status(200).json({ 
        text: finalText,
        ...corsHeaders 
      });
    }
    
    // Try to parse as regular JSON
    if (responseText.trim().startsWith('{')) {
      try {
        const result = JSON.parse(responseText);
        console.log('Transcription completed successfully');
        return res.status(200).json({ 
          ...result,
          ...corsHeaders 
        });
      } catch (parseError) {
        console.error('Failed to parse JSON, returning as text:', parseError);
        return res.status(200).json({ 
          text: responseText,
          ...corsHeaders 
        });
      }
    } else {
      // Return as plain text
      console.log('Returning text response');
      return res.status(200).json({ 
        text: responseText,
        ...corsHeaders 
      });
    }

  } catch (error) {
    console.error("Transcription request error:", error);
    console.error("Error details:", error.stack);
    return res.status(500).json({ 
      error: error.message || 'Internal transcription error', 
      details: error.stack,
      ...corsHeaders 
    });
  }
}

export default async function handler(req, res) {
  try {
    console.log('OpenAI Proxy request received');
    console.log('Request method:', req.method);
    console.log('Request URL:', req.url);
    console.log('Content-Type header:', req.headers['content-type']);
    
    // Handle OPTIONS for CORS
    if (req.method === 'OPTIONS') {
      return res.status(200).json({ message: 'CORS preflight', ...corsHeaders });
    }
    
    // Handle GET requests
    if (req.method === 'GET') {
      return res.status(200).json({ 
        message: 'OpenAI Proxy is running', 
        status: 'ok',
        ...corsHeaders 
      });
    }
    
    // Only allow POST requests for actual API calls
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed', ...corsHeaders });
    }

    // Check API key
    if (!OPENAI_API_KEY) {
      return res.status(500).json({ error: 'Missing OpenAI API key', ...corsHeaders });
    }

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      return res.status(500).json({ error: 'Missing Supabase configuration', ...corsHeaders });
    }

    // Authenticate the user
    let userId = null;
    let isServiceCall = false;
    
    const authHeader = req.headers.authorization;
    
    if (!authHeader) {
      // Check if this is a service-to-service call
      if (SUPABASE_SERVICE_ROLE_KEY) {
        console.log('No Authorization header found, treating as internal service call');
        isServiceCall = true;
        userId = 'service';
      } else {
        return res.status(401).json({ error: 'Missing Authorization header. Authentication required.', ...corsHeaders });
      }
    } else {
      // Get JWT token from Authorization header
      const jwt = authHeader.replace('Bearer ', '');
      if (!jwt) {
        return res.status(401).json({ error: 'Invalid Authorization header format.', ...corsHeaders });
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
            return res.status(401).json({ error: 'Invalid authentication token or user not found.', ...corsHeaders });
          }
        } else {
          userId = user.id;
          console.log(`Authenticated request from user: ${userId}`);
        }
      }
    }

    // Check if this is a FormData request (for transcription)
    const contentType = req.headers['content-type'];
    const isFormData = contentType && contentType.includes('multipart/form-data');
    
    console.log(`Request Content-Type: ${contentType}, isFormData: ${isFormData}`);

    if (isFormData) {
      console.log('Detected FormData request, routing to transcription handler');
      // Handle transcription requests with FormData
      return await handleTranscriptionRequest(req, res, userId, isServiceCall);
    }

    // Handle JSON requests (chat/completions, etc.)
    const { endpoint = 'chat/completions', stream = false, ...body } = req.body;

    // Default model if not provided
    const model = body.model || 'gpt-4o-mini';
    
    // Build request payload based on endpoint
    let payload = {};
    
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
      // For streaming, we need to pipe the response
      res.writeHead(response.status, {
        ...corsHeaders,
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      });
      
      // Pipe the stream
      response.body.pipe(res);
      return;
    }

    const data = await response.json();
    
    return res.status(response.status).json({ ...data, ...corsHeaders });
    
  } catch (error) {
    console.error("OpenAI Proxy Error:", error);
    console.error("Error stack:", error.stack);
    return res.status(500).json({ 
      error: error.message || 'Internal Server Error', 
      details: error.stack,
      ...corsHeaders 
    });
  }
} 