interface PDFGenerationOptions {
  format?: 'A4' | 'A3' | 'Letter';
  printBackground?: boolean;
  margin?: {
    top?: string;
    right?: string;
    bottom?: string;
    left?: string;
  };
}

interface PDFGenerationRequest {
  html: string;
  filename?: string;
  options?: PDFGenerationOptions;
  uploadToStorage?: boolean;
}

interface PDFGenerationResponse {
  success?: boolean;
  message?: string;
  storage_path?: string;
  public_url?: string;
  filename?: string;
}

/**
 * Service for generating PDFs from HTML using Vercel serverless function
 */
class PDFGenerationService {
  private apiEndpoint = '/api/html-to-pdf';

  /**
   * Generate PDF from HTML content
   */
  async generatePDF(request: PDFGenerationRequest): Promise<Blob | PDFGenerationResponse> {
    try {
      const response = await fetch(this.apiEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
      }

      // Check if response is JSON (storage upload) or binary (direct PDF)
      const contentType = response.headers.get('content-type');
      
      if (contentType?.includes('application/json')) {
        // Storage upload response
        return await response.json() as PDFGenerationResponse;
      } else {
        // Direct PDF blob
        return await response.blob();
      }
    } catch (error) {
      console.error('PDF generation error:', error);
      throw error;
    }
  }

  /**
   * Generate and download PDF
   */
  async generateAndDownloadPDF(
    html: string, 
    filename?: string, 
    options?: PDFGenerationOptions
  ): Promise<void> {
    try {
      const result = await this.generatePDF({
        html,
        filename,
        options,
        uploadToStorage: false
      });

      if (result instanceof Blob) {
        // Create download link
        const url = window.URL.createObjectURL(result);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename || 'generated.pdf';
        link.click();
        
        // Cleanup
        window.URL.revokeObjectURL(url);
      } else {
        throw new Error('Expected PDF blob but received JSON response');
      }
    } catch (error) {
      console.error('PDF download error:', error);
      throw error;
    }
  }

  /**
   * Generate PDF and upload to Supabase storage
   */
  async generateAndUploadPDF(
    html: string, 
    filename?: string, 
    options?: PDFGenerationOptions
  ): Promise<PDFGenerationResponse> {
    try {
      const result = await this.generatePDF({
        html,
        filename,
        options,
        uploadToStorage: true
      });

      if (result instanceof Blob) {
        throw new Error('Expected storage response but received PDF blob');
      }

      return result as PDFGenerationResponse;
    } catch (error) {
      console.error('PDF upload error:', error);
      throw error;
    }
  }
}

// Export a singleton instance
export const pdfGenerationService = new PDFGenerationService();
export default pdfGenerationService; 