// Use Edge Runtime for longer WebSocket timeouts
export const config = {
  runtime: 'edge',
};

export default async function handler(req) {
  console.log('🌐 Media stream handler (Edge Runtime)');

  // Read env safely in Edge/Deno environments
  const OPENAI_API_KEY = (typeof process !== 'undefined' && process.env && process.env.OPENAI_API_KEY)
    || (typeof Deno !== 'undefined' && Deno.env && typeof Deno.env.get === 'function' && Deno.env.get('OPENAI_API_KEY'))
    || null;

  if (!OPENAI_API_KEY) {
    return new Response('OpenAI API key not configured', { status: 500 });
  }

  // Handle WebSocket upgrade
  if (req.headers.get('upgrade') === 'websocket') {
    console.log('📡 WebSocket upgrade requested');
    
    const { socket, response } = Deno.upgradeWebSocket(req);
    
    handleWebSocketConnection(socket);
    
    return response;
  }

  return new Response(JSON.stringify({ 
    message: 'WebSocket Media Stream endpoint ready (Edge Runtime)',
    upgrade: 'Connect with WebSocket for media streaming'
  }), {
    headers: { 'Content-Type': 'application/json' },
  });
}

function handleWebSocketConnection(socket) {
  console.log('📞 WebSocket connection established');
  
  // Connection state
  let streamSid = null;
  let latestMediaTimestamp = 0;
  let lastAssistantItem = null;
  let markQueue = [];
  let responseStartTimestampTwilio = null;
  let openAiReady = false;

  // Create OpenAI WebSocket using subprotocols (Edge cannot set custom headers)
  // Protocols: 'realtime' and 'openai-insecure-api-key.<API_KEY>'
  const openAiWs = new WebSocket(
    `wss://api.openai.com/v1/realtime?model=gpt-realtime&temperature=0.8`,
    [
      'realtime',
      `openai-insecure-api-key.${(typeof process !== 'undefined' && process.env && process.env.OPENAI_API_KEY) || (typeof Deno !== 'undefined' && Deno.env && typeof Deno.env.get === 'function' && Deno.env.get('OPENAI_API_KEY'))}`
    ]
  );

  // Initialize OpenAI session
  const initializeSession = () => {
    const sessionUpdate = {
      type: 'session.update',
      session: {
        type: 'realtime',
        model: "gpt-realtime",
        output_modalities: ["audio"],
        audio: {
          input: { format: { type: 'audio/pcmu' }, turn_detection: { type: "server_vad" } },
          output: { format: { type: 'audio/pcmu' }, voice: 'alloy' },
        },
        instructions: 'You are a helpful medical receptionist assistant. Be polite, professional, and helpful.',
      }
    };

    if (openAiWs.readyState === WebSocket.OPEN) {
      openAiWs.send(JSON.stringify(sessionUpdate));
      console.log('📤 Session update sent to OpenAI');
      openAiReady = true;
    }
  };

  // Handle speech interruption
  const handleSpeechStartedEvent = () => {
    if (markQueue.length > 0 && responseStartTimestampTwilio !== null) {
      const elapsedTime = latestMediaTimestamp - responseStartTimestampTwilio;
      
      if (lastAssistantItem) {
        const truncateEvent = {
          type: 'conversation.item.truncate',
          item_id: lastAssistantItem,
          content_index: 0,
          audio_end_ms: elapsedTime
        };
        openAiWs.send(JSON.stringify(truncateEvent));
      }

      // Clear Twilio buffer
      socket.send(JSON.stringify({
        event: 'clear',
        streamSid: streamSid
      }));

      // Reset state
      markQueue = [];
      lastAssistantItem = null;
      responseStartTimestampTwilio = null;
    }
  };

  // Send initial conversation item if AI should greet first
  const sendInitialConversationItem = () => {
    const initialConversationItem = {
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: 'Greet the user with "Hello! I am your medical receptionist AI assistant. How can I help you today?"'
          }
        ]
      }
    };

    if (openAiWs.readyState === WebSocket.OPEN) {
      openAiWs.send(JSON.stringify(initialConversationItem));
      openAiWs.send(JSON.stringify({ type: 'response.create' }));
      console.log('📝 Sent initial greeting and requested response');
    }
  };

  // Send mark for audio tracking
  const sendMark = () => {
    if (streamSid) {
      const markEvent = {
        event: 'mark',
        streamSid: streamSid,
        mark: { name: 'responsePart' }
      };
      socket.send(JSON.stringify(markEvent));
      markQueue.push('responsePart');
    }
  };

  // OpenAI WebSocket events
  openAiWs.onopen = () => {
    console.log('✅ Connected to OpenAI Realtime API');
    setTimeout(initializeSession, 100);
  };

  openAiWs.onmessage = (event) => {
    try {
      const response = JSON.parse(event.data);
      
      console.log(`📨 OpenAI: ${response.type}`);
      
      // Handle audio response
      if (response.type === 'response.output_audio.delta' && response.delta) {
        const audioDelta = {
          event: 'media',
          streamSid: streamSid,
          media: { payload: response.delta }
        };
        socket.send(JSON.stringify(audioDelta));

        if (!responseStartTimestampTwilio) {
          responseStartTimestampTwilio = latestMediaTimestamp;
        }

        if (response.item_id) {
          lastAssistantItem = response.item_id;
        }
        
        sendMark();
      }

      // Handle speech detection
      if (response.type === 'input_audio_buffer.speech_started') {
        handleSpeechStartedEvent();
      }

      // Note: Removed speech_stopped handling - working version relies purely on server VAD
    } catch (error) {
      console.error('❌ Error processing OpenAI message:', error);
    }
  };

  openAiWs.onclose = (e) => {
    console.log('❌ OpenAI connection closed', e && (e.code || ''), e && (e.reason || ''));
  };

  openAiWs.onerror = (error) => {
    console.error('💥 OpenAI WebSocket error:', error);
  };

  // Twilio WebSocket events
  socket.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      switch (data.event) {
        case 'media':
          latestMediaTimestamp = data.media.timestamp;
          if (openAiWs.readyState === WebSocket.OPEN) {
            openAiWs.send(JSON.stringify({
              type: 'input_audio_buffer.append',
              audio: data.media.payload
            }));
          }
          break;

        case 'start':
          streamSid = data.start.streamSid;
          console.log('🚀 Stream started:', streamSid);
          responseStartTimestampTwilio = null;
          latestMediaTimestamp = 0;
          // Send initial AI greeting after stream starts
          if (openAiReady) {
            setTimeout(() => sendInitialConversationItem(), 250);
          }
          break;

        case 'mark':
          if (markQueue.length > 0) {
            markQueue.shift();
          }
          break;

        case 'stop':
          console.log('📞 Call ended');
          break;
      }
    } catch (error) {
      console.error('❌ Error parsing Twilio message:', error);
    }
  };

  socket.onclose = () => {
    console.log('📞 Twilio disconnected');
    if (openAiWs.readyState === WebSocket.OPEN) {
      openAiWs.close();
    }
  };
}