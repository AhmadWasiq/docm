import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Define environment variables type for better TypeScript support
interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  TWILIO_ACCOUNT_SID: string
  TWILIO_AUTH_TOKEN: string
  OPENAI_API_KEY: string
}

// Global variables for WebSocket handling
const activeConnections = new Map<string, {
  openAiWs: WebSocket
  streamSid: string
  configurationId: string
}>()

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, upgrade, connection, sec-websocket-key, sec-websocket-version',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, UPGRADE',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Log every single request for debugging
  console.log('🔍 RAW REQUEST DEBUG:')
  console.log('Method:', req.method)
  console.log('URL:', req.url)
  console.log('Headers:', Object.fromEntries(req.headers.entries()))

  try {
    const url = new URL(req.url)
    const path = url.pathname
    const isWebSocket = req.headers.get('upgrade') === 'websocket'

    console.log('📥 Request received:', req.method, path)
    if (isWebSocket) {
      console.log('🔌 WebSocket upgrade request detected')
    }

    // Initialize Supabase client
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Route to different handlers based on path
    console.log('Request path:', path)
    console.log('Request URL:', req.url)
    
    if (path.includes('/incoming-call')) {
      console.log('🔀 Routing to handleIncomingCall')
      return handleIncomingCall(req, supabase)
    } else if (path.includes('/media-stream')) {
      console.log('🔀 Routing to handleMediaStream')
      
      // If it's not a WebSocket upgrade, return a test response
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        console.log('📡 Non-WebSocket request to media-stream endpoint')
        return new Response(
          JSON.stringify({ 
            message: 'Media stream endpoint is working', 
            method: req.method,
            headers: Object.fromEntries(req.headers.entries())
          }),
          { 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 200 
          }
        )
      }
      
      return handleMediaStream(req, supabase)
    } else {
      console.log('❌ Unknown path received:', path)
      console.log('Request method:', req.method)
      console.log('Request headers:', Object.fromEntries(req.headers.entries()))
      
      return new Response(
        JSON.stringify({ 
          message: 'AI Call Handler is running!',
          path: path,
          method: req.method 
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200 
        }
      )
    }
  } catch (error) {
    console.error('Error in AI call handler:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    )
  }
})

// Handle incoming Twilio calls
async function handleIncomingCall(req: Request, supabase: any) {
  try {
    const body = await req.text()
    const params = new URLSearchParams(body)
    
    const calledNumber = params.get('Called')
    const fromNumber = params.get('From')
    const callSid = params.get('CallSid')

    console.log(`Incoming call: ${fromNumber} → ${calledNumber} (SID: ${callSid})`)

    // Look up clinic configuration by Twilio number
    const { data: config, error } = await supabase
      .from('ai_call_configurations')
      .select('*')
      .eq('twilio_phone_number', calledNumber)
      .eq('status', 'active')
      .single()

    if (error || !config) {
      console.error('No active configuration found for number:', calledNumber)
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>
        <Response>
          <Say voice="Google.en-US-Chirp3-HD-Aoede">Sorry, this number is not configured for AI assistance.</Say>
          <Hangup/>
        </Response>`,
        { 
          headers: { 'Content-Type': 'text/xml' },
          status: 200 
        }
      )
    }

    // Create call session record
    const { data: session, error: sessionError } = await supabase
      .from('ai_call_sessions')
      .insert({
        configuration_id: config.id,
        twilio_call_sid: callSid,
        patient_phone_number: fromNumber,
        call_status: 'in_progress'
      })
      .select()
      .single()

    if (sessionError) {
      console.error('Error creating call session:', sessionError)
    }

    // Generate TwiML response to connect to Vercel WebSocket
    const wsUrl = `wss://www.automedic.dev/api/media-stream`
    
    console.log('🌐 Constructing WebSocket URL:')
    console.log('Fixed WebSocket URL:', wsUrl)
    
    const twimlResponse = `<?xml version="1.0" encoding="UTF-8"?>
      <Response>
        <Say voice="Google.en-US-Chirp3-HD-Aoede">${config.greeting_message || 'Please wait while we connect you to our AI assistant.'}</Say>
        <Pause length="1"/>
        <Say voice="Google.en-US-Chirp3-HD-Aoede">You can start talking now!</Say>
        <Connect>
          <Stream url="${wsUrl}" />
        </Connect>
      </Response>`

    return new Response(twimlResponse, {
      headers: { 'Content-Type': 'text/xml' },
      status: 200
    })

  } catch (error) {
    console.error('Error handling incoming call:', error)
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?>
      <Response>
        <Say voice="Google.en-US-Chirp3-HD-Aoede">Sorry, there was a technical error. Please try again later.</Say>
        <Hangup/>
      </Response>`,
      { 
        headers: { 'Content-Type': 'text/xml' },
        status: 200 
      }
    )
  }
}

// Handle WebSocket media stream
async function handleMediaStream(req: Request, supabase: any) {
  try {
    console.log('🎵 handleMediaStream called!')
    console.log('Request URL:', req.url)
    console.log('WebSocket upgrade headers:', req.headers.get('upgrade'))
    console.log('Connection header:', req.headers.get('connection'))
    console.log('Sec-WebSocket-Key:', req.headers.get('sec-websocket-key'))
    
    // Check if this is actually a WebSocket upgrade request
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      console.error('❌ Not a WebSocket upgrade request!')
      return new Response('Expected WebSocket upgrade', { status: 400 })
    }
    
    console.log('🔄 Attempting WebSocket upgrade...')
    const { socket, response } = Deno.upgradeWebSocket(req)
    console.log('✅ WebSocket upgrade successful')
    
    // Connection-specific state
    let streamSid: string | null = null
    let callSid: string | null = null  // Store callSid for use across events
    let latestMediaTimestamp = 0
    let lastAssistantItem: string | null = null
    let markQueue: string[] = []
    let responseStartTimestampTwilio: number | null = null
    let openAiWs: WebSocket | null = null
    let currentConfig: any = null

    // Constants
    const VOICE = 'alloy'
    const TEMPERATURE = 0.8
    const LOG_EVENT_TYPES = [
      'error',
      'response.content.done',
      'rate_limits.updated',
      'response.done',
      'input_audio_buffer.committed',
      'input_audio_buffer.speech_stopped',
      'input_audio_buffer.speech_started',
      'session.created',
      'session.updated'
    ]

    socket.onopen = () => {
      console.log('📞 WebSocket client connected (Twilio)')
    }

    socket.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data)

        switch (data.event) {
          case 'media':
            latestMediaTimestamp = data.media.timestamp
            if (openAiWs && openAiWs.readyState === WebSocket.OPEN) {
              // Send audio directly to OpenAI (like test-realtime)
              const audioAppend = {
                type: 'input_audio_buffer.append',
                audio: data.media.payload
              }
              openAiWs.send(JSON.stringify(audioAppend))
            }
            break

          case 'start':
            streamSid = data.start.streamSid
            callSid = data.start.callSid  // Store callSid for later use
            console.log('🚀 Incoming stream started:', streamSid)
            console.log('Call SID:', callSid)
            
            // Reset timestamps
            responseStartTimestampTwilio = null
            latestMediaTimestamp = 0

            // Get call details to find configuration
            console.log('📡 Initializing OpenAI connection...')
            await initializeOpenAIConnection(data.start.callSid, supabase)
            break

          case 'mark':
            if (markQueue.length > 0) {
              markQueue.shift()
            }
            break
          
          case 'stop':
            console.log('📞 Call ended, cleaning up...')
            pollingActive = false
            if (openAiWs) {
              await openAiWs.close()
            }
            break

          default:
            console.log('Received non-media event:', data.event)
            break
        }
      } catch (error) {
        console.error('Error parsing WebSocket message:', error)
      }
    }

    // Initialize OpenAI connection for this call
    async function initializeOpenAIConnection(callSid: string, supabase: any) {
      try {
        console.log('Initializing OpenAI connection for call:', callSid)
        
        // Find the call session to get configuration
        const { data: session } = await supabase
          .from('ai_call_sessions')
          .select(`
            *,
            ai_call_configurations (*)
          `)
          .eq('twilio_call_sid', callSid)
          .single()

        if (!session?.ai_call_configurations) {
          console.error('No configuration found for call:', callSid)
          return
        }

        currentConfig = session.ai_call_configurations
        console.log('Found configuration for clinic:', currentConfig.clinic_name)

        // Check OpenAI API key
        const openaiKey = Deno.env.get('OPENAI_API_KEY')
        if (!openaiKey) {
          console.error('OPENAI_API_KEY not found in environment variables')
          return
        }
        console.log('OpenAI API key found, length:', openaiKey.length)

        // Connect to OpenAI Realtime API (using same format as working test-realtime)
        console.log('Connecting to OpenAI Realtime API...')
        const wsUrl = `wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-10-01&temperature=${TEMPERATURE}`
        console.log('WebSocket URL:', wsUrl)
        
        // Connect directly to OpenAI Realtime API (like working test-realtime)
        console.log('🚀 Connecting directly to OpenAI Realtime API...')
        
        try {
          // Create direct WebSocket connection (exactly like test-realtime)
          const wsUrl = `wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-10-01&temperature=${TEMPERATURE}`
          console.log('WebSocket URL:', wsUrl)
          
          // Try basic WebSocket connection first
          openAiWs = new WebSocket(wsUrl)
          console.log('✅ WebSocket created')
          
        } catch (error) {
          console.error('❌ Failed to create WebSocket:', error)
          throw error
        }

        openAiWs.onmessage = (event) => {
          try {
            const response = JSON.parse(event.data)

            if (LOG_EVENT_TYPES.includes(response.type)) {
              console.log(`Received event: ${response.type}`, response)
            }

            if (response.type === 'response.output_audio.delta' && response.delta) {
              const audioDelta = {
                event: 'media',
                streamSid: streamSid,
                media: { payload: response.delta }
              }
              socket.send(JSON.stringify(audioDelta))

              // First delta from new response starts the timer
              if (!responseStartTimestampTwilio) {
                responseStartTimestampTwilio = latestMediaTimestamp
              }

              if (response.item_id) {
                lastAssistantItem = response.item_id
              }

              sendMark()
            }

            if (response.type === 'input_audio_buffer.speech_started') {
              handleSpeechStartedEvent()
            }
          } catch (error) {
            console.error('Error processing OpenAI message:', error)
          }
        }

        openAiWs.onopen = () => {
          console.log('✅ Connected to OpenAI Realtime API')
          setTimeout(() => initializeSession(), 100)
        }

        openAiWs.onclose = (event) => {
          console.log('❌ Disconnected from OpenAI Realtime API')
          console.log('Close event:', { code: event.code, reason: event.reason, wasClean: event.wasClean })
        }

        openAiWs.onerror = (error) => {
          console.error('❌ OpenAI WebSocket error:', error)
          console.error('WebSocket state:', openAiWs?.readyState)
        }

      } catch (error) {
        console.error('Error initializing OpenAI connection:', error)
      }
    }

    // Poll for responses from Vercel OpenAI API
    let pollingActive = false
    
    async function startResponsePolling(sessionId: string) {
      if (pollingActive) return
      pollingActive = true
      
      console.log('🔄 Starting response polling for session:', sessionId)
      
      const poll = async () => {
        if (!pollingActive) return
        
        try {
          const vercelApiUrl = 'https://www.automedic.dev/api/openai-realtime'
          
          const response = await fetch(vercelApiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'get_response',
              sessionId: sessionId
            })
          })
          
          if (response.ok) {
            const result = await response.json()
            if (result.success && result.responses?.length > 0) {
              console.log(`📨 Received ${result.responses.length} responses from Vercel API`)
              
              // Process each response
              for (const openaiResponse of result.responses) {
                await processOpenAIResponse(openaiResponse)
              }
            }
          }
          
        } catch (error) {
          console.error('❌ Error polling for responses:', error)
        }
        
        // Continue polling
        setTimeout(poll, 100) // Poll every 100ms
      }
      
      poll()
    }
    
    // Send audio to Vercel OpenAI API
    async function sendAudioToVercel(sessionId: string, audioData: string) {
      try {
        const vercelApiUrl = 'https://www.automedic.dev/api/openai-realtime'
        
        const response = await fetch(vercelApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'send_audio',
            sessionId: sessionId,
            data: audioData
          })
        })
        
        if (!response.ok) {
          console.error('❌ Failed to send audio to Vercel:', await response.text())
        }
        
      } catch (error) {
        console.error('❌ Error sending audio to Vercel:', error)
      }
    }
    
    // Process OpenAI responses (same logic as before)
    async function processOpenAIResponse(response: any) {
      console.log(`📨 Processing OpenAI response: ${response.type}`)
      
      if (response.type === 'response.audio.delta' && response.delta) {
        const audioData = Buffer.from(response.delta, 'base64')
        sendAudio(audioData)
      }
      
      if (response.type === 'response.done') {
        lastAssistantItem = response.response?.output?.[0]?.id || null
        sendMark()
      }
      
      if (response.type === 'input_audio_buffer.speech_started') {
        handleSpeechStartedEvent()
      }
    }

    // Initialize OpenAI session with clinic-specific configuration
    function initializeSession() {
      const systemMessage = currentConfig?.ai_instructions || 
        'You are a helpful medical receptionist assistant. Be polite, professional, and helpful. Keep responses brief and conversational.'

      const sessionUpdate = {
        type: 'session.update',
        session: {
          model: "gpt-4o-realtime-preview-2024-10-01",
          modalities: ["text", "audio"],
          instructions: systemMessage,
          voice: VOICE,
          input_audio_format: "g711_ulaw",
          output_audio_format: "g711_ulaw",
          input_audio_transcription: {
            model: "whisper-1"
          },
          turn_detection: {
            type: "server_vad",
            threshold: 0.5,
            prefix_padding_ms: 300,
            silence_duration_ms: 500
          },
          tools: [],
          tool_choice: "auto",
          temperature: TEMPERATURE,
        },
      }

      console.log('🔧 Sending session update for clinic:', currentConfig?.clinic_name)
      console.log('Session config:', JSON.stringify(sessionUpdate, null, 2))
      
      if (openAiWs && openAiWs.readyState === WebSocket.OPEN) {
        openAiWs.send(JSON.stringify(sessionUpdate))
        console.log('✅ Session update sent successfully')
      } else {
        console.error('❌ Cannot send session update - WebSocket not open')
      }
    }

    // Handle interruption when caller starts speaking
    function handleSpeechStartedEvent() {
      if (markQueue.length > 0 && responseStartTimestampTwilio !== null) {
        const elapsedTime = latestMediaTimestamp - responseStartTimestampTwilio

        if (lastAssistantItem) {
          const truncateEvent = {
            type: 'conversation.item.truncate',
            item_id: lastAssistantItem,
            content_index: 0,
            audio_end_ms: elapsedTime
          }
          if (openAiWs) {
            openAiWs.send(JSON.stringify(truncateEvent))
          }
        }

        socket.send(JSON.stringify({
          event: 'clear',
          streamSid: streamSid
        }))

        // Reset state
        markQueue = []
        lastAssistantItem = null
        responseStartTimestampTwilio = null
      }
    }

    // Send mark messages to track playback
    function sendMark() {
      if (streamSid) {
        const markEvent = {
          event: 'mark',
          streamSid: streamSid,
          mark: { name: 'responsePart' }
        }
        socket.send(JSON.stringify(markEvent))
        markQueue.push('responsePart')
      }
    }

    socket.onclose = () => {
      console.log('📞 WebSocket client disconnected (Twilio)')
      if (openAiWs && openAiWs.readyState === WebSocket.OPEN) {
        console.log('🔗 Closing OpenAI WebSocket connection')
        openAiWs.close()
      }
    }

    console.log('🚀 Returning WebSocket response')
    return response
  } catch (error) {
    console.error('❌ Error handling media stream:', error)
    console.error('Error stack:', error.stack)
    return new Response(
      JSON.stringify({ error: 'WebSocket upgrade failed', details: error.message }), 
      { 
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    )
  }
}
