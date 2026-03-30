import OpenAI from 'openai';
import { ENV } from '@/lib/env';
import { supabase } from '@/integrations/supabase/client';

/**
 * Service for interacting with OpenRouter via Supabase Edge Function
 */
class OpenRouterService {
  private edgeFunctionUrl: string;

  constructor() {
    // Use Vercel API endpoint instead of Supabase Edge Function
    this.edgeFunctionUrl = `/api/openrouter-proxy`;
    
    console.log("OpenRouterService initialized to use Vercel API endpoint");
  }

  /**
   * Gets the current Supabase auth token
   */
  private async getAuthToken(): Promise<string> {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || '';
  }

  /**
   * Analyzes an image using LLaMA 4 model through OpenRouter via Edge Function
   * @param imageData URL or Base64 of the image to analyze
   * @param prompt Prompt to guide the analysis
   * @returns The analysis response from the model
   */
  async analyzeImage(imageData: string, prompt: string): Promise<string> {
    try {
      console.log("Processing image data...");
      
      // Format image URL based on whether it's a URL or Base64
      let imageUrl = imageData;
      if (imageData.startsWith('data:')) {
        // Already a data URL, no need to modify
        console.log("Using provided data URL");
      } else if (!imageData.startsWith('http')) {
        // Assume it's a raw base64 string, convert to data URL
        imageUrl = `data:image/jpeg;base64,${imageData}`;
        console.log("Converted raw base64 to data URL");
      }

      // Get auth token for the request
      const authToken = await this.getAuthToken();

      console.log("Sending request to OpenRouter via Edge Function...");
      const response = await fetch(this.edgeFunctionUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authToken}`
        },
        body: JSON.stringify({
          model: "meta-llama/llama-4-maverick",
          messages: [
            {
              role: "system",
              content: "You are a hair loss specialist and trichologist with expertise in analyzing scalp and hair conditions. Provide detailed analysis of hair loss patterns, severity, and potential treatments."
            },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: prompt
                },
                {
                  type: "image_url",
                  image_url: {
                    url: imageUrl
                  }
                }
              ]
            }
          ],
          max_tokens: 800,
          temperature: 0.2
          // API key is now handled securely in the Edge Function
        })
      });
      
      if (!response.ok) {
        throw new Error(`Edge Function error: ${response.status} ${response.statusText}`);
      }
      
      const data = await response.json();
      console.log("Received response from Edge Function");
      return data.choices[0].message.content || "No analysis was generated.";
    } catch (error) {
      console.error("Image analysis error:", error);
      return `Error analyzing image: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /**
   * Analyzes hair loss severity and recommends treatment
   * @param imageData Base64 or URL of the scalp image
   * @returns Detailed analysis of hair loss condition
   */
  async analyzeHairLoss(imageData: string): Promise<string> {
    const prompt = `Analyze this scalp/hair image for hair loss patterns. Please include:
    1. Identification of the hair loss pattern (e.g., male/female pattern baldness, alopecia areata, etc.)
    2. Assessment of the severity on a scale of 1-10
    3. Estimate of hair density in affected areas
    4. Recommendation for suitable hair transplant technique if appropriate
    5. Approximate graft count needed for treatment if transplant is recommended
    6. Any signs of scalp conditions that might affect treatment`;
    
    return this.analyzeImage(imageData, prompt);
  }
}

export default new OpenRouterService(); 