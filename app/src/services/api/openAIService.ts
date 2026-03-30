import ApiClient from "./apiClient";
// Import the shared client
import { supabase } from '@/integrations/supabase/client';
import { ENV } from '@/lib/env';
// import { createClient } from '@supabase/supabase-js'; // Remove unused import

/**
 * Types for OpenAI API requests and responses
 */
interface TranscriptionRequest {
  file: Blob;
  model: string;
  language?: string;
  prompt?: string;
  response_format?: string;
  temperature?: number;
}

interface TranscriptionResponse {
  text: string;
}

interface CompletionRequest {
  model: string;
  messages: Array<{
    role: string;
    content: string;
  }>;
  max_tokens?: number;
  temperature?: number;
}

interface CompletionResponse {
  choices: Array<{
    message: {
      content: string;
    };
    index: number;
  }>;
}

interface StreamResponse {
  choices: Array<{
    delta: {
      content?: string;
    };
  }>;
}

/**
 * Service for interacting with the OpenAI API via Supabase Edge Function
 */
class OpenAIService {
  private edgeFunctionUrl: string;

  constructor() {
    // Use Vercel API endpoint instead of Supabase Edge Function
    this.edgeFunctionUrl = `/api/openai-proxy`;
    console.log("OpenAIService initialized to use Vercel API endpoint");
  }

  /**
   * Get the current Supabase auth token
   */
  private async getAuthToken(): Promise<string> {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || '';
  }

  /**
   * Transcribes audio to text using OpenAI's Transcription API via Edge Function
   */
  async transcribeAudio(audioBlob: Blob, language: string = "fr"): Promise<TranscriptionResponse> {
    try {
      // Get the current session token
      const token = await this.getAuthToken();
      if (!token) {
        throw new Error("User session not found. Please log in.");
      }

      // Create FormData object for uploading the audio
      const formData = new FormData();
      formData.append("file", audioBlob, "audio.webm");
      formData.append("model", "gpt-4o-transcribe");
      formData.append("language", language);
      formData.append("response_format", "json");
      formData.append("temperature", "0.2"); // Lower for more accurate transcription

      // Call the Edge Function with proper authentication
      const response = await fetch(`${this.edgeFunctionUrl}`, {
        method: "POST",
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData,
      });

      if (!response.ok) {
        let errorMessage = `API error: ${response.status} ${response.statusText}`;
        try {
          const errorData = await response.json();
          errorMessage += ` - ${JSON.stringify(errorData)}`;
        } catch (e) {
          // Ignore errors parsing error response
        }
        throw new Error(errorMessage);
      }

      return response.json() as Promise<TranscriptionResponse>;
    } catch (error) {
      console.error("Transcription error:", error);
      throw error;
    }
  }

  /**
   * Stream transcription for real-time feedback, using Supabase Edge Function
   */
  async streamTranscription(
    audioChunk: ArrayBuffer | Blob | File, 
    onChunkReceived: (text: string, isFinal: boolean) => void,
    language: string = "fr"
  ): Promise<void> {
    try {
      // Get authentication token
      const token = await this.getAuthToken();
      if (!token) {
        throw new Error("User session not found. Please log in.");
      }
      
      // Create FormData to send the audio chunk
      const formData = new FormData();
      
      // Detect Safari browser for specific handling
      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      
      // Handle different input types
      if (audioChunk instanceof File) {
        formData.append("file", audioChunk);
      } else if (audioChunk instanceof Blob) {
        // Special handling for Safari - make sure the MIME type is supported
        if (isSafari) {
          // Create a new Blob with a MIME type Safari understands
          const safariFriendlyBlob = new Blob([audioChunk], { type: 'audio/mp4' });
          formData.append("file", safariFriendlyBlob, "audio.mp4");
        } else {
          formData.append("file", audioChunk, "audio.webm");
        }
      } else if (audioChunk instanceof ArrayBuffer) {
        // For ArrayBuffer, create a blob with the appropriate MIME type
        if (isSafari) {
          formData.append("file", new Blob([audioChunk], { type: 'audio/mp4' }), "audio.mp4");
        } else {
          formData.append("file", new Blob([audioChunk]), "audio.webm");
        }
      } else {
        throw new Error("Unsupported audio chunk type");
      }
      
      // Add required parameters
      formData.append("model", "gpt-4o-transcribe");
      formData.append("language", language);
      formData.append("response_format", "json");
      formData.append("stream", "true");
      
      // Make request to the Edge Function
      const response = await fetch(`${this.edgeFunctionUrl}`, {
        method: "POST",
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData,
      });

      if (!response.ok) {
        let errorMessage = `API error: ${response.status} ${response.statusText}`;
        try {
          const errorData = await response.json();
          errorMessage += ` - ${JSON.stringify(errorData)}`;
        } catch (e) {
          // Ignore errors parsing error response
        }
        throw new Error(errorMessage);
      }

      // Process the streamed response
      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Failed to get reader from response");
      }

      const textDecoder = new TextDecoder();
      let partialData = '';
      let fullText = '';

      // Process stream chunks
      const processStream = async () => {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          
          const chunk = textDecoder.decode(value);
          partialData += chunk;
          
          // Split by lines and process each line
          const lines = partialData.split('\n').filter(line => line.trim() !== '');
          partialData = '';
          
          for (const line of lines) {
            // Check if line is a data line
            if (line.startsWith('data:')) {
              const jsonStr = line.substring(5).trim();
              if (jsonStr === '[DONE]') continue;
              
              try {
                const data = JSON.parse(jsonStr);
                
                // Handle the GPT-4o-transcribe format
                if (data.type === "transcript.text.delta" && data.delta !== undefined) {
                  // Send the incremental text update
                  onChunkReceived(data.delta, false);
                  fullText += data.delta;
                } 
                else if (data.type === "transcript.text.done" && data.text) {
                  // Send the final complete text
                  onChunkReceived(data.text, true);
                }
                // Fallback for regular (non-transcript) streaming format
                else if (data.choices && data.choices[0]?.delta?.content) {
                  const content = data.choices[0].delta.content;
                  onChunkReceived(content, false);
                  fullText += content;
                }
                // Handle direct text response
                else if (data.text) {
                  onChunkReceived(data.text, true);
                }
              } catch (e) {
                console.error("Error parsing JSON from stream:", e, jsonStr);
                // Keep the line in partialData if it's not complete JSON
                partialData += line + '\n';
              }
            } else {
              // Keep non-data lines in partialData
              partialData += line + '\n';
            }
          }
        }
        
        // Final callback if we haven't sent a final event
        if (fullText && !partialData.includes('"type":"transcript.text.done"')) {
          onChunkReceived(fullText, true);
        }
      };

      await processStream();

    } catch (error) {
      console.error("Stream transcription error:", error);
      throw error;
    }
  }

  /**
   * Stream transcription from a complete audio file, using Supabase Edge Function
   * This is optimized for processing complete recordings rather than real-time chunks
   */
  async streamTranscriptionFromFile(
    audioBlob: Blob | File | ArrayBuffer, 
    onTranscriptionUpdate: (text: string, isFinal: boolean) => void,
    language: string = "fr"
  ): Promise<void> {
    try {
      // Get the current session token
      const token = await this.getAuthToken();
      if (!token) {
        throw new Error("User session not found. Please log in.");
      }

      // Detect Safari browser for specific handling
      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

      // Create FormData
      const formData = new FormData();
      
      // Handle different input types
      if (audioBlob instanceof File) {
        formData.append("file", audioBlob);
      } else if (audioBlob instanceof Blob) {
        // Special handling for Safari - make sure the MIME type is supported
        if (isSafari) {
          // Create a new Blob with a MIME type Safari understands
          const safariFriendlyBlob = new Blob([audioBlob], { type: 'audio/mp4' });
          formData.append("file", new File([safariFriendlyBlob], "recording.mp4", { type: 'audio/mp4' }));
        } else {
          formData.append("file", new File([audioBlob], "recording.webm", { type: audioBlob.type }));
        }
      } else if (audioBlob instanceof ArrayBuffer) {
        // For ArrayBuffer, create a blob with the appropriate MIME type
        if (isSafari) {
          formData.append("file", new Blob([audioBlob], { type: 'audio/mp4' }), "recording.mp4");
        } else {
          formData.append("file", new Blob([audioBlob]), "recording.webm");
        }
      } else {
        throw new Error("Unsupported audio format");
      }
      
      // Add required parameters
      formData.append("model", "gpt-4o-transcribe");
      formData.append("language", language);
      formData.append("response_format", "json");
      formData.append("stream", "true"); // Enable streaming for real-time updates
      
      // Call the Edge Function with proper headers for file upload
      const response = await fetch(`${this.edgeFunctionUrl}`, {
        method: "POST",
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        body: formData
      });

      if (!response.ok) {
        let errorMessage = `API error: ${response.status} ${response.statusText}`;
        try {
          const errorData = await response.json();
          errorMessage += ` - ${JSON.stringify(errorData)}`;
        } catch (e) {
          // Ignore errors parsing error response
        }
        throw new Error(errorMessage);
      }

      // Check Content-Type to determine if it's a streaming response
      const contentType = response.headers.get('Content-Type');
      
      // If it's a JSON response (non-streaming), handle it directly
      if (contentType && contentType.includes('application/json')) {
        const result = await response.json();
        if (result.text) {
          onTranscriptionUpdate(result.text, true);
          return;
        }
      }
      
      // Process as a streaming response
      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Failed to get reader from response");
      }

      const textDecoder = new TextDecoder();
      let partialData = '';
      let fullText = '';

      // Process stream chunks
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const chunk = textDecoder.decode(value);
        partialData += chunk;
        
        // Split by lines and process each line
        const lines = partialData.split('\n').filter(line => line.trim() !== '');
        let remainingLines = '';
        
        for (const line of lines) {
          // Process data lines
          if (line.startsWith('data:')) {
            const jsonStr = line.substring(5).trim();
            if (jsonStr === '[DONE]') continue;
            
            try {
              const data = JSON.parse(jsonStr);
              
              // Handle the GPT-4o-transcribe format
              if (data.type === "transcript.text.delta" && data.delta !== undefined) {
                onTranscriptionUpdate(data.delta, false);
                fullText += data.delta;
              } 
              else if (data.type === "transcript.text.done" && data.text) {
                onTranscriptionUpdate(data.text, true);
              }
              // Fallback for other streaming formats
              else if (data.choices && data.choices[0]?.delta?.content) {
                const content = data.choices[0].delta.content;
                onTranscriptionUpdate(content, false);
                fullText += content;
              }
              // Handle direct text format
              else if (data.text) {
                onTranscriptionUpdate(data.text, true);
              }
            } catch (e) {
              // Keep incomplete JSON for the next iteration
              remainingLines += line + '\n';
            }
          } else {
            // Keep non-data lines
            remainingLines += line + '\n';
          }
        }
        
        partialData = remainingLines;
      }
      
      // Final callback if we haven't sent a final event
      if (fullText && !partialData.includes('"type":"transcript.text.done"')) {
        onTranscriptionUpdate(fullText, true);
      }
      
    } catch (error) {
      console.error("File transcription error:", error);
      throw error;
    }
  }

  /**
   * Generate text using OpenAI's chat completions API via Supabase Edge Function
   */
  async generateText(prompt: string, model: string = "gpt-4.1-2025-04-14"): Promise<string> {
    try {
      // Get authentication token
      const token = await this.getAuthToken();
      if (!token) {
        throw new Error("User session not found. Please log in.");
      }

      const response = await fetch(this.edgeFunctionUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          max_tokens: 2000,
          temperature: 0.7,
        }),
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      return data.choices[0].message.content;
    } catch (error) {
      console.error("Text generation error:", error);
      throw error;
    }
  }

  /**
   * Generate medical report based on transcription
   */
  async generateMedicalReport(transcription: string): Promise<string> {
    const prompt = `
    Tu es un médecin dermatologue expérimenté, spécialisé dans les problèmes capillaires. Tu vas rédiger un compte-rendu médical complet basé sur la transcription suivante d'une consultation. Ton compte-rendu doit être professionnel, structuré, et écrit en français médical correct.

    Voici la transcription de la consultation:
    ${transcription}

    Synthétise les informations en incluant:
    - Informations patient (âge, sexe, antécédents pertinents)
    - Motif de consultation
    - Examen clinique et observations
    - Diagnostic ou hypothèses diagnostiques
    - Plan de traitement proposé
    - Recommandations et suivi

    Utilise un format médical professionnel, avec des sections claires et une terminologie précise. Si certaines informations manquent dans la transcription, ne les invente pas.
    `;

    return this.generateText(prompt);
  }
}

export default OpenAIService;
