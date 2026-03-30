import { toast } from "@/hooks/use-toast";

/**
 * Configuration options for API requests
 */
export interface ApiRequestConfig {
  headers?: Record<string, string>;
  params?: Record<string, string>;
  timeout?: number;
  retries?: number;
}

/**
 * Base API client that handles common functionality
 */
class ApiClient {
  private baseUrl: string;
  private defaultConfig: ApiRequestConfig;

  constructor(baseUrl: string = "", defaultConfig: ApiRequestConfig = {}) {
    this.baseUrl = baseUrl;
    this.defaultConfig = {
      headers: {
        "Content-Type": "application/json",
      },
      timeout: 30000, // 30 second timeout
      retries: 1,     // 1 retry by default
      ...defaultConfig,
    };
  }

  /**
   * Creates the full URL by combining the base URL and the endpoint
   */
  private createUrl(endpoint: string): string {
    // Ensure there's a / between baseUrl and endpoint
    if (this.baseUrl.endsWith("/") && endpoint.startsWith("/")) {
      return `${this.baseUrl}${endpoint.substring(1)}`;
    } else if (!this.baseUrl.endsWith("/") && !endpoint.startsWith("/")) {
      return `${this.baseUrl}/${endpoint}`;
    }
    return `${this.baseUrl}${endpoint}`;
  }

  /**
   * Adds query parameters to a URL
   */
  private addQueryParams(url: string, params?: Record<string, string>): string {
    if (!params) return url;
    
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      queryParams.append(key, value);
    });
    
    const queryString = queryParams.toString();
    if (queryString) {
      return `${url}${url.includes('?') ? '&' : '?'}${queryString}`;
    }
    
    return url;
  }

  /**
   * Helper method to handle retries for failed requests
   */
  private async fetchWithRetry(
    url: string,
    options: RequestInit,
    retries: number
  ): Promise<Response> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.defaultConfig.timeout);
      
      const response = await fetch(url, { 
        ...options, 
        signal: controller.signal 
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok && retries > 0) {
        console.warn(`Request failed with status ${response.status}. Retrying... (${retries} retries left)`);
        return this.fetchWithRetry(url, options, retries - 1);
      }
      
      return response;
    } catch (error) {
      if (retries > 0 && !(error instanceof DOMException && error.name === 'AbortError')) {
        console.warn(`Request error: ${error}. Retrying... (${retries} retries left)`);
        return this.fetchWithRetry(url, options, retries - 1);
      }
      throw error;
    }
  }

  /**
   * Makes a GET request to the specified endpoint
   */
  async get<T>(endpoint: string, config: ApiRequestConfig = {}): Promise<T> {
    try {
      const url = this.addQueryParams(this.createUrl(endpoint), config.params);
      
      const response = await this.fetchWithRetry(
        url,
        {
          method: "GET",
          headers: {
            ...this.defaultConfig.headers,
            ...config.headers,
          },
        },
        config.retries ?? this.defaultConfig.retries ?? 0
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  /**
   * Makes a POST request to the specified endpoint
   */
  async post<T>(endpoint: string, data: any, config: ApiRequestConfig = {}): Promise<T> {
    try {
      const url = this.createUrl(endpoint);
      
      const response = await this.fetchWithRetry(
        url,
        {
          method: "POST",
          headers: {
            ...this.defaultConfig.headers,
            ...config.headers,
          },
          body: JSON.stringify(data),
        },
        config.retries ?? this.defaultConfig.retries ?? 0
      );

      if (!response.ok) {
        // Attempt to read the error response body for more details
        let errorBody = '';
        try {
          errorBody = await response.text(); // Read as text first
          // You could try parsing as JSON too if needed: 
          // const errorJson = JSON.parse(errorBody);
          // errorBody = JSON.stringify(errorJson, null, 2);
        } catch (e) {
          console.warn("Could not read error response body", e);
        }
        // Throw an error that includes the status and the body (if available)
        throw new Error(`HTTP error! status: ${response.status}. Body: ${errorBody}`);
      }

      return await response.json();
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  /**
   * Makes a PUT request to the specified endpoint
   */
  async put<T>(endpoint: string, data: any, config: ApiRequestConfig = {}): Promise<T> {
    try {
      const url = this.createUrl(endpoint);
      
      const response = await this.fetchWithRetry(
        url,
        {
          method: "PUT",
          headers: {
            ...this.defaultConfig.headers,
            ...config.headers,
          },
          body: JSON.stringify(data),
        },
        config.retries ?? this.defaultConfig.retries ?? 0
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  /**
   * Makes a DELETE request to the specified endpoint
   */
  async delete<T>(endpoint: string, config: ApiRequestConfig = {}): Promise<T> {
    try {
      const url = this.createUrl(endpoint);
      
      const response = await this.fetchWithRetry(
        url,
        {
          method: "DELETE",
          headers: {
            ...this.defaultConfig.headers,
            ...config.headers,
          },
        },
        config.retries ?? this.defaultConfig.retries ?? 0
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  /**
   * Handles errors from API requests
   */
  private handleError(error: any): void {
    console.error("API Error:", error);
    
    // Format error message for toast
    let errorMessage = "Une erreur s'est produite lors de la communication avec le serveur";
    
    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        errorMessage = "La requête a expiré. Veuillez réessayer.";
      } else {
        errorMessage = error.message || errorMessage;
      }
    }
    
    toast({
      title: "Erreur API",
      description: errorMessage,
      variant: "destructive",
    });
  }
}

export default ApiClient;
