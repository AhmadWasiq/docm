// Vercel API endpoint for handling incoming calls
export default function handler(req, res) {
  console.log('📞 Incoming call handler called');

  // Set proper headers for TwiML response
  res.setHeader('Content-Type', 'text/xml');
  
  // Get the host from the request to construct WebSocket URL
  const host = req.headers.host || 'www.automedic.dev';
  
  const twimlResponse = `<?xml version="1.0" encoding="UTF-8"?>
    <Response>
        <Say voice="Polly.Joanna">Please wait while we connect your call to the A. I. voice assistant, powered by Twilio and the Open A I Realtime API</Say>
        <Pause length="1"/>
        <Say voice="Polly.Joanna">O.K. you can start talking!</Say>
        <Connect>
            <Stream url="wss://${host}/api/media-stream" />
        </Connect>
    </Response>`;

  console.log('📤 Sending TwiML response with WebSocket URL:', `wss://${host}/api/media-stream`);
  res.status(200).send(twimlResponse);
}
