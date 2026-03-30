import { supabase } from '@/integrations/supabase/client';
import { ENV } from '@/lib/env';

/**
 * Service for real-time transcription using OpenAI's Realtime API with WebSockets
 */
export interface TranscriptionOptions {
  language?: string;
  prompt?: string;
  model?: 'gpt-4o-transcribe' | 'gpt-4o-mini-transcribe' | 'whisper-1';
  noiseReduction?: 'near_field' | 'far_field';
  vadThreshold?: number;
  silenceDurationMs?: number;
  prefixPaddingMs?: number;
  includeLogprobs?: boolean;
}

export type TranscriptionEventCallback = (text: string, isFinal: boolean, eventType: string) => void;

class RealtimeTranscriptionService {
  private ws: WebSocket | null = null;
  private isConnected: boolean = false;
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private onTranscription: TranscriptionEventCallback | null = null;
  private isRecording: boolean = false;
  private audioWorkletNode: AudioWorkletNode | null = null;
  private edgeFunctionUrl: string;
  private clientSecret: string | null = null;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 3;
  private configurationSent: boolean = false;
  private originalOptions: TranscriptionOptions | null = null;
  // @ts-ignore - ScriptProcessorNode is deprecated but needed for Safari compatibility
  private scriptProcessor: any = null; // Using 'any' type to avoid TypeScript errors

  constructor() {
    this.edgeFunctionUrl = `${ENV.SUPABASE_URL}/functions/v1/realtime_transcription`;
    
    if (typeof window !== 'undefined') {
      try {
        // Detect Safari browser
        const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
        
        // Initialize AudioContext with Safari in mind
        // Safari requires standard sample rate values
        // Use webkitAudioContext for older Safari versions
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        
        // Use different settings based on browser
        const contextOptions: AudioContextOptions = {
          latencyHint: 'interactive',
          // Safari < 14.1 might have issues with non-standard sample rates
          sampleRate: isSafari ? 44100 : 16000
        };
        
        this.audioContext = new AudioContextClass(contextOptions);
        
        // Check for suspended state - common in Safari which requires user interaction
        if (this.audioContext.state === 'suspended') {
          console.log('AudioContext is suspended. It will be resumed on user interaction.');
        }
      } catch (e) {
        console.error("Failed to initialize audio context:", e);
      }
    }
  }

  /**
   * Get the current Supabase auth token
   */
  private async getAuthToken(): Promise<string> {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || '';
  }

  /**
   * Start a new transcription session via OpenAI's Realtime API
   */
  async startTranscription(
    options: TranscriptionOptions = {},
    onTranscription: TranscriptionEventCallback
  ): Promise<boolean> {
    if (this.isRecording) {
      console.warn("Transcription already in progress");
      return false;
    }

    try {
      // Reset reconnect attempts
      this.reconnectAttempts = 0;
      this.configurationSent = false;
      
      // Store callback
      this.onTranscription = onTranscription;
      
      // Setup defaults
      const {
        language = "en", // Default to English
        prompt = "",
        model = "gpt-4o-transcribe",
        noiseReduction = "near_field",
        vadThreshold = 0.5,
        silenceDurationMs = 700,
        prefixPaddingMs = 300,
        includeLogprobs = false
      } = options;

      // Get auth token from Supabase
      const token = await this.getAuthToken();
      if (!token) {
        throw new Error("User session not found. Please log in.");
      }

      // First, get client secret from our edge function
      const response = await fetch(`${this.edgeFunctionUrl}/transcription_sessions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to obtain client secret: ${response.status} ${errorText}`);
      }

      const sessionData = await response.json();
      
      // Store the client_secret
      this.clientSecret = sessionData.client_secret;
      const apiKey = sessionData.api_key; // We need this back from the edge function

      if (!this.clientSecret) {
        throw new Error("No client secret received from server");
      }
      
      if (!apiKey) {
        throw new Error("No API key received from server");
      }

      
      // Create WebSocket connection without any API key in URL
      // Instead we'll use the WebSocket subprotocols for authentication
      this.ws = new WebSocket(
        `wss://api.openai.com/v1/realtime?intent=transcription`,
        [
          "realtime",
          `openai-insecure-api-key.${apiKey.trim()}`,
          "openai-beta.realtime-v1"
        ]
      );
      
      // Set up event handlers
      this.ws.onopen = () => {
        this.isConnected = true;
        
        // Send transcription configuration immediately after connection is established
        // The authentication is already handled by the WebSocket subprotocols
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.sendConfiguration({
            language: options.language || "en", 
            prompt: options.prompt || "",
            model: options.model || "gpt-4o-transcribe",
            vadThreshold: options.vadThreshold || 0.5,
            prefixPaddingMs: options.prefixPaddingMs || 300,
            silenceDurationMs: options.silenceDurationMs || 700,
            noiseReduction: options.noiseReduction || "near_field",
            includeLogprobs: options.includeLogprobs || false
          });
        }
      };
      
      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          
          switch (data.type) {
            case "transcription_session.created":
              break;
              
            case "transcription_session.updated":
              // Start audio capture after successful session update
              this.startAudioCapture();
              break;
              
            case "transcript.text.delta":
              if (data.delta !== undefined && this.onTranscription) {
                this.onTranscription(data.delta, false, "delta");
              }
              break;
              
            case "transcript.text.done":
              if (data.text && this.onTranscription) {
                this.onTranscription(data.text, true, "done");
              }
              break;
              
            // Handle OpenAI's newer message types
            case "conversation.item.input_audio_transcription.delta":
              if (data.transcript && this.onTranscription) {
                this.onTranscription(data.transcript, false, "delta");
              }
              break;
              
            case "conversation.item.input_audio_transcription.completed":
              if (data.transcript && this.onTranscription) {
                this.onTranscription(data.transcript, true, "done");
              }
              break;
              
            case "error":
              console.error("WebSocket error message:", data.message, data);
              
              // Log detailed error object if available
              if (data.error) {
                console.error("Error details:", JSON.stringify(data.error));
              }
              
              if (this.onTranscription) {
                this.onTranscription("", true, "error");
              }
              
              // Attempt to reconnect if possible
              if (this.reconnectAttempts < this.maxReconnectAttempts) {
                this.attemptReconnect();
              } else {
                this.cleanup();
              }
              break;
              
            default:
              // For debugging other message types
          }
        } catch (error) {
          console.error("Error processing WebSocket message:", error, event.data);
        }
      };
      
      this.ws.onerror = (event) => {
        console.error("WebSocket error:", event);
      };
      
      this.ws.onclose = (event) => {
        this.isConnected = false;
        this.configurationSent = false;
        
        // Clean up if we were recording
        if (this.isRecording) {
          if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.attemptReconnect();
          } else {
            this.cleanup();
          }
        }
      };
      
      // Wait for WebSocket to connect and authenticate
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error("WebSocket connection timed out"));
        }, 10000);
        
        const checkInterval = setInterval(() => {
          if (!this.ws) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            reject(new Error("WebSocket connection closed"));
            return;
          }
          
          if (this.isConnected) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve(true);
          }
        }, 100);
      });
      
      // Set recording flag - we'll start audio capture after successful session config
      this.isRecording = true;
      return true;
      
    } catch (error) {
      console.error("Failed to start transcription:", error);
      this.cleanup();
      throw error;
    }
  }

  /**
   * Start audio capture after successful session configuration
   */
  private async startAudioCapture() {
    try {
      // Detect Safari browser
      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      
      // Safari requires simpler constraints
      // Advanced constraints can cause issues in Safari
      const audioConstraints = isSafari 
        ? { audio: true } // Simple constraints for Safari
        : {
            audio: {
              channelCount: 1,
              sampleRate: 16000,
              echoCancellation: true,
              noiseSuppression: true
            }
          };
      
      // Request audio with appropriate constraints
      this.mediaStream = await navigator.mediaDevices.getUserMedia(audioConstraints);
      
      // Set up audio processing only if audioContext is available
      if (!this.audioContext) {
        console.error("AudioContext not initialized before capture start");
        throw new Error("AudioContext not initialized");
      }
      
      // Resume the AudioContext if it's suspended (common in Safari)
      if (this.audioContext.state === 'suspended') {
        try {
          await this.audioContext.resume();
          console.log("AudioContext resumed successfully");
        } catch (resumeError) {
          console.error("Failed to resume AudioContext:", resumeError);
          // Continue anyway as it might work in some browsers
        }
      }
      
      // Set up audio processing
      const source = this.audioContext.createMediaStreamSource(this.mediaStream);
      
      // Use AudioWorklet for now as it's more modern and efficient
      await this.setupAudioWorklet(source);
    } catch (error) {
      console.error("Error starting audio capture:", error);
      // Inform user about possible permission issues
      if (this.onTranscription) {
        const errorMsg = error instanceof Error ? error.message : "Unknown error";
        this.onTranscription("Erreur d'accès au microphone: " + errorMsg, true, "error");
      }
      this.cleanup();
    }
  }
  
  /**
   * Set up AudioWorklet for audio processing (async function)
   */
  private async setupAudioWorklet(source: MediaStreamAudioSourceNode): Promise<void> {
    try {
      // Safari may need a separate getUserMedia call here
      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      
      // Avoid duplicate getUserMedia calls which can lead to multiple permission dialogs in Safari
      if (!this.mediaStream) {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      
      if (!this.audioContext) {
        console.error("AudioContext not initialized before capture start");
        return;
      }

      // Ensure AudioContext is running
      if (this.audioContext.state === 'suspended') {
         await this.audioContext.resume();
      }

      // Create new source from the stream if needed
      const audioSource = source || this.audioContext.createMediaStreamSource(this.mediaStream);
      
      // Check if the browser supports AudioWorklet
      if (this.audioContext.audioWorklet) {
        try {
          // Path to the worklet script - adjust if your build process changes it
          const workletURL = new URL('../../workers/audioProcessor.js', import.meta.url).toString();
          await this.audioContext.audioWorklet.addModule(workletURL);
          
          this.audioWorkletNode = new AudioWorkletNode(this.audioContext, 'audio-processor');
          
          // Handle messages (audio buffers) from the worklet
          this.audioWorkletNode.port.onmessage = (event) => {
            if (!this.isRecording || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
              return;
            }
            // event.data should be the ArrayBuffer from the worklet
            const audioDataBuffer = event.data as ArrayBuffer;

            // Convert Float32 ArrayBuffer to Int16 PCM ArrayBuffer
            const float32Array = new Float32Array(audioDataBuffer);
            const pcm16Array = new Int16Array(float32Array.length);
            for (let i = 0; i < float32Array.length; i++) {
              pcm16Array[i] = Math.min(1, float32Array[i]) * 0x7FFF; // Convert and clamp
            }
            const pcm16Buffer = pcm16Array.buffer;

            // Convert to Base64
            const base64Data = this.arrayBufferToBase64(pcm16Buffer);

            // Send via WebSocket
            this.ws.send(JSON.stringify({
              type: "input_audio_buffer.append",
              audio: base64Data,
            }));
          };

          this.audioWorkletNode.port.onmessageerror = (error) => {
            console.error("Error receiving message from audio worklet:", error);
          };

          // Connect the source to the worklet node
          audioSource.connect(this.audioWorkletNode);
          
          console.log("AudioWorklet setup successfully");
        } catch (workletError) {
          console.error("Failed to setup AudioWorklet:", workletError);
          // Fall back to ScriptProcessorNode for older browsers, especially Safari
          this.setupScriptProcessorFallback(audioSource);
        }
      } else {
        console.log("AudioWorklet not supported, using ScriptProcessorNode fallback");
        // Fallback for browsers without AudioWorklet support (older Safari)
        this.setupScriptProcessorFallback(audioSource);
      }
    } catch (error) {
      console.error("Failed to get microphone access or setup audio processing:", error);
      if (this.onTranscription) {
        this.onTranscription("", true, "error");
      }
      this.cleanup();
    }
  }
  
  /**
   * Fallback method for browsers that don't support AudioWorklet
   */
  private setupScriptProcessorFallback(source: MediaStreamAudioSourceNode): void {
    try {
      if (!this.audioContext) return;
      
      console.log("Setting up ScriptProcessorNode fallback");
      
      // Create ScriptProcessorNode (deprecated but works in older browsers)
      const bufferSize = 4096;
      // @ts-ignore - ScriptProcessorNode is deprecated but needed for Safari compatibility
      const scriptProcessor = this.audioContext.createScriptProcessor(
        bufferSize, 
        1, // input channels
        1  // output channels
      );
      
      // Process audio data
      scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
        if (!this.isRecording || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
          return;
        }
        
        // Get the input buffer
        const inputBuffer = audioProcessingEvent.inputBuffer;
        const inputData = inputBuffer.getChannelData(0);
        
        // Convert to Int16 PCM
        const pcm16Array = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          pcm16Array[i] = Math.min(1, inputData[i]) * 0x7FFF; // Convert and clamp
        }
        
        // Convert to Base64
        const base64Data = this.arrayBufferToBase64(pcm16Array.buffer);
        
        // Send via WebSocket
        this.ws.send(JSON.stringify({
          type: "input_audio_buffer.append",
          audio: base64Data,
        }));
      };
      
      // Connect the nodes
      source.connect(scriptProcessor);
      // Connect to destination to avoid garbage collection
      // This is a hack needed for ScriptProcessorNode
      scriptProcessor.connect(this.audioContext.destination);
      
      console.log("ScriptProcessorNode fallback setup complete");
      
      // Store reference to clean up later
      // @ts-ignore - adding custom property
      this.scriptProcessor = scriptProcessor;
    } catch (error) {
      console.error("Failed to setup ScriptProcessorNode fallback:", error);
      if (this.onTranscription) {
        this.onTranscription("", true, "error");
      }
    }
  }

  /**
   * Attempt to reconnect to the WebSocket with exponential backoff (async)
   */
  private async attemptReconnect(): Promise<void> {
    this.reconnectAttempts++;
    console.warn(`WebSocket disconnected. Attempting reconnect ${this.reconnectAttempts}/${this.maxReconnectAttempts}...`);
    
    // Wait a moment before reconnecting (simple delay, consider exponential backoff)
    await new Promise(resolve => setTimeout(resolve, 1000 * this.reconnectAttempts)); 

    try {
      // Attempt to restart the transcription process
      // Re-fetch token and secret, re-establish WebSocket, etc.
      // We need the original options and callback
      if (this.originalOptions && this.onTranscription) {
        console.log("Attempting to re-establish transcription session...");
        await this.startTranscription(this.originalOptions, this.onTranscription);
        console.log("Reconnection attempt successful.");
      } else {
        console.error("Cannot reconnect: Original options or callback missing.");
        this.cleanup();
      }
    } catch (error) {
      console.error(`Reconnect attempt ${this.reconnectAttempts} failed:`, error);
      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        console.error("Max reconnect attempts reached. Giving up.");
        this.cleanup();
        // Notify the UI about the permanent failure
        if(this.onTranscription) {
            this.onTranscription("", true, "error");
        }
      }
    }
  }

  /**
   * Stop the transcription session
   */
  async stopTranscription(): Promise<void> {
    if (!this.isRecording) {
      return;
    }
    this.isRecording = false;
    this.configurationSent = false; // Reset configuration status

    // Signal the worklet to stop processing
    if (this.audioWorkletNode) {
      this.audioWorkletNode.port.postMessage({ command: 'stop' });
    }

    this.cleanup();
  }

  /**
   * Clean up resources and reset state
   */
  private cleanup(): void {
    // Stop audio processing in worklet
    if (this.audioWorkletNode) {
      this.audioWorkletNode.port.postMessage({ command: 'stop' });
      this.audioWorkletNode.port.close();
      this.audioWorkletNode.disconnect();
      this.audioWorkletNode = null;
    }

    // Clean up ScriptProcessorNode fallback if it exists
    // @ts-ignore - accessing custom property
    if (this.scriptProcessor) {
      try {
        // @ts-ignore - accessing custom property
        this.scriptProcessor.disconnect();
        // @ts-ignore - cleaning up custom property
        this.scriptProcessor = null;
        console.log("ScriptProcessorNode fallback cleaned up");
      } catch (error) {
        console.error("Error cleaning up ScriptProcessorNode:", error);
      }
    }

    // Close WebSocket connection if open
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
      }
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      this.ws = null;
    }

    // Stop microphone tracks
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }

    // Reset state variables
    this.isConnected = false;
    this.isRecording = false;
    this.clientSecret = null;
    this.configurationSent = false;

    console.log("Resource cleanup complete");
  }

  /**
   * Convert ArrayBuffer to Base64 string
   */
  private arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  /**
   * Send configuration for the transcription session
   */
  private sendConfiguration(options: TranscriptionOptions): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.error("Cannot send configuration: WebSocket not open");
      return;
    }
    
    // Extract options
    const {
      language,
      prompt,
      model,
      vadThreshold,
      prefixPaddingMs,
      silenceDurationMs,
      noiseReduction,
      includeLogprobs
    } = options;
    
    // Create a configuration object
    const config: any = {
      type: "transcription_session.update",
      session: {
        input_audio_format: "pcm16",
        input_audio_transcription: {
          model: model
        },
        turn_detection: {
          type: "server_vad",
          threshold: vadThreshold,
          prefix_padding_ms: prefixPaddingMs,
          silence_duration_ms: silenceDurationMs,
        },
        input_audio_noise_reduction: {
          type: noiseReduction
        }
      }
    };
    
    // Only add non-empty values
    if (prompt && prompt.trim()) {
      config.session.input_audio_transcription.prompt = prompt;
    }
    
    if (language && language.trim()) {
      config.session.input_audio_transcription.language = language;
    }
    
    // Only add include if logprobs are requested
    if (includeLogprobs) {
      config.include = ["item.input_audio_transcription.logprobs"];
    }
    
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(config));
        this.configurationSent = true; // Mark configuration as sent
        // Store options in case we need to reconnect
        this.originalOptions = options; 
      } catch (error) {
        console.error("Error sending configuration:", error);
        // Handle send error - perhaps close connection and notify UI
        if (this.onTranscription) {
          this.onTranscription("", true, "error"); 
        }
        this.cleanup();
      }
    } else {
      console.warn("WebSocket not open. Cannot send configuration.");
    }
  }
}

export default RealtimeTranscriptionService; 