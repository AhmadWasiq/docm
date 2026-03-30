
import ApiClient from "./apiClient";
import { openAIService } from ".";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Document = Database["public"]["Tables"]["documents"]["Row"];

/**
 * Types for document operations
 */
interface DocumentGenerationRequest {
  template: string;
  data: Record<string, any>;
  format: "pdf" | "docx";
}

interface DocumentGenerationResponse {
  documentUrl: string;
  documentId: string;
}

/**
 * Service for generating and managing documents
 */
class DocumentService {
  private apiClient: ApiClient;

  constructor() {
    // In a real implementation, this would point to your document generation service
    this.apiClient = new ApiClient("/api/documents");
  }

  /**
   * Generates a document based on a template and data
   */
  async generateDocument(
    template: string,
    data: Record<string, any>,
    format: "pdf" | "docx" = "pdf"
  ): Promise<DocumentGenerationResponse> {
    const request: DocumentGenerationRequest = {
      template,
      data,
      format,
    };

    try {
      // First, try to use the API client
      return await this.apiClient.post<DocumentGenerationResponse>("/generate", request);
    } catch (error) {
      console.error("Document generation error:", error);
      
      // Generate a document ID
      const documentId = `doc-${Date.now()}`;
      
      // Simulate a document URL
      const documentUrl = `https://example.com/documents/${documentId}.${format}`;
      
      // If a patient ID and consultation ID are provided in the data, save to Supabase
      if (data.patient?.id && data.consultation?.id) {
        try {
          const documentData = {
            id: documentId,
            patient_id: data.patient.id,
            consultation_id: data.consultation.id,
            name: `${template} - ${new Date().toLocaleDateString()}`,
            type: template,
            url: documentUrl
          };
          
          await supabase
            .from("documents")
            .insert(documentData);
            
        } catch (dbError) {
          console.error("Error saving document to database:", dbError);
        }
      }
      
      // Return a simulated response
      return {
        documentUrl,
        documentId,
      };
    }
  }

  /**
   * Generates a medical report using OpenAI and document service
   */
  async generateMedicalReport(patientData: any, consultationData: any): Promise<DocumentGenerationResponse> {
    try {
      // First, ensure we have a report content (use OpenAI if not provided)
      const reportContent = consultationData.reportContent || 
        await openAIService.generateMedicalReport(consultationData.transcription);
      
      // Then, use the document service to generate a formatted document
      return this.generateDocument("medical-report", {
        patient: patientData,
        consultation: {
          ...consultationData,
          reportContent,
          id: consultationData.id || `consult-${Date.now()}`
        },
      });
    } catch (error) {
      console.error("Medical report generation error:", error);
      throw error;
    }
  }

  /**
   * Generates a prescription
   */
  async generatePrescription(patientData: any, medicationData: any): Promise<DocumentGenerationResponse> {
    return this.generateDocument("prescription", {
      patient: patientData,
      medications: medicationData,
    });
  }

  /**
   * Gets a document by ID
   */
  async getDocument(documentId: string): Promise<{ documentUrl: string }> {
    try {
      // Try to get the document from Supabase first
      const { data, error } = await supabase
        .from("documents")
        .select("url")
        .eq("id", documentId)
        .single();
      
      if (data && data.url) {
        return { documentUrl: data.url };
      }
      
      // If not in database or no URL, try the API
      return await this.apiClient.get<{ documentUrl: string }>(`/${documentId}`);
    } catch (error) {
      console.error("Error fetching document:", error);
      // Fallback response
      return {
        documentUrl: `https://example.com/documents/${documentId}.pdf`
      };
    }
  }
}

export default new DocumentService();
