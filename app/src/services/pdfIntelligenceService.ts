import { openAIService } from '@/services/api';
import supabaseService from '@/services/api/supabaseService';
import reportGenerationService from '@/services/reportGenerationService';
import { supabase } from '@/integrations/supabase/client';
import type { PlaceholderMapping, PdfPlaceholder } from '@/components/pdf/PdfPlaceholderEditor';

/**
 * Service for intelligent PDF placeholder population
 */
class PdfIntelligenceService {
  /**
   * Main function for intelligent PDF population workflow using server-side processing
   */
  async intelligentPdfPopulation(consultationId: string, templateFileId: string) {
    try {
      // Call the server-side fill-pdf-templates function
      const { data, error } = await supabase.functions.invoke('fill-pdf-templates', {
        body: {
          consultationId,
          templateIds: [templateFileId],
        }
      });
      
      if (error) {
        console.error("Error calling fill-pdf-templates function:", error);
        return {
          success: false,
          error: error.message || "Failed to call PDF fill function"
        };
      }
      
      if (!data || !data.success || !data.filled_documents || data.filled_documents.length === 0) {
        return {
          success: false,
          error: data?.filled_documents?.[0]?.error || "No documents were successfully filled"
        };
      }
      
      // Get the first document result (since we only sent one template)
      const filledDoc = data.filled_documents[0];
      
      if (!filledDoc.success) {
        return {
          success: false,
          error: filledDoc.error || "Failed to fill PDF template"
        };
      }
      
      // For the preview UI, we still need to retrieve the mapping data
      // Get the template data from the filled document
      const { data: docData, error: docError } = await supabase
        .from('generated_documents')
        .select('template_data')
        .eq('id', filledDoc.document_id)
        .single();
        
      if (docError || !docData) {
        console.error("Error fetching document template data:", docError);
        return {
          success: false,
          error: docError?.message || "Failed to fetch document data"
        };
      }
      
      return {
        success: true,
        mapping: docData.template_data || {},
        documentId: filledDoc.document_id,
        accessToken: filledDoc.access_token,
        filename: filledDoc.filename
      };
    } catch (error) {
      console.error("Error in intelligent PDF population:", error);
      return {
        success: false,
        error: error.message || "An unknown error occurred"
      };
    }
  }

  /**
   * Generate a populated PDF with the extracted data
   * This now just loads the already-generated PDF from the server
   */
  async generatePopulatedPdf(
    fileId: string,
    data: Record<string, string>
  ): Promise<Blob> {
    try {
      // The PDF is already generated on the server, just get the document data
      const { data: docData, error: docError } = await supabase
        .from('generated_documents')
        .select('storage_path')
        .eq('template_id', fileId)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
        
      if (docError || !docData || !docData.storage_path) {
        throw new Error('Generated document not found or has no storage path');
      }

      // Download the PDF file
      const { data: fileData, error: fileError } = await supabase.storage
        .from('documents')
        .download(docData.storage_path);
      
      if (fileError || !fileData) {
        throw fileError || new Error('Failed to download generated PDF');
      }

      return fileData;
    } catch (error) {
      console.error('Error retrieving generated PDF:', error);
      throw error;
    }
  }

  /**
   * Retrieve and structure consultation data for LLM processing
   */
  async retrieveConsultationDataForLLM(consultationId: string) {
    // Get full consultation with patient data
    const consultation = await supabaseService.getConsultation(consultationId);
    
    if (!consultation) {
      throw new Error(`Consultation not found: ${consultationId}`);
    }
    
    // Format data in a structured way for LLM processing
    const structuredData = {
      consultationDetails: {
        id: consultation.id,
        date: consultation.date,
        diagnosis: consultation.diagnosis || '',
        notes: consultation.notes || '',
        treatment_plan: consultation.treatment_plan || '',
        transcription: consultation.transcription || '',
        status: consultation.status || '',
        appointment_type: consultation.appointment_type || '',
      },
      patientDetails: {
        id: consultation.patient_id,
        name: consultation.patients?.name || '',
        // Add other patient fields as available
      },
      extractedData: {}
    };
    
    // If transcription exists, extract structured data 
    if (consultation.transcription && consultation.transcription.length > 0) {
      try {
        // Use report data extraction (this will extract medical specifics from the transcription)
        const reportData = await reportGenerationService.extractReportDataFromTranscription(
          consultation.transcription,
          consultation.patient_id || ''
        );
        
        structuredData.extractedData = reportData;
      } catch (error) {
        console.error("Failed to extract report data:", error);
        // Continue with what we have
      }
    }
    
    return structuredData;
  }

  /**
   * Get placeholders for a specific PDF template
   */
  async getPlaceholdersForPdf(fileId: string) {
    // Get the placeholder mapping for the specified PDF
    const mapping = await supabaseService.getPdfPlaceholderMapping(fileId);
    
    if (!mapping) {
      throw new Error(`No placeholder mapping found for file ${fileId}`);
    }
    
    return mapping.placeholders.map(p => p.name);
  }

  /**
   * Use LLM to map consultation data to placeholder names
   */
  async mapConsultationDataToPlaceholders(
    consultationData: any,
    placeholderNames: string[]
  ): Promise<Record<string, string>> {
    // This function is now handled server-side
    console.warn("This method is deprecated - mapping is now handled server-side");
    return {};
  }

  /**
   * Handle ambiguous mappings by trying a more specific prompt
   */
  async handleAmbiguousMappings(
    consultationData: any,
    placeholderNames: string[],
    initialMapping: Record<string, string>
  ): Promise<Record<string, string>> {
    // This function is now handled server-side
    console.warn("This method is deprecated - mapping is now handled server-side");
    return initialMapping;
  }
}

// Create and export an instance of the service
const pdfIntelligenceService = new PdfIntelligenceService();
export default pdfIntelligenceService; 