import {
  SpecificDocumentType,
  DOCUMENT_TEMPLATES,
  DocumentTemplateConfig,
  getTemplateConfig
} from "@/config/documentTemplates";
import { ConsultationFormData } from "./pdf/htmlTemplateService"; // Assuming this type exists and is suitable
import supabaseService from "./api/supabaseService"; // Import supabaseService for PDF operations

/**
 * Interface for the output of the document generation process.
 */
export interface GeneratedDocument {
  type: SpecificDocumentType;
  /** The generated HTML content of the document */
  htmlContent?: string;
  /** The PDF file blob for PDF templates */
  pdfBlob?: Blob;
  /** Flag to indicate if this is a PDF document */
  isPdf?: boolean;
  /** The suggested filename for the document */
  filename: string;
  /** The generated email subject */
  emailSubject: string;
  /** The generated email body */
  emailBody: string;
  /** The original template configuration used */
  templateConfig: DocumentTemplateConfig;
}

class DocumentService {

  /**
   * Generates one or more documents based on consultation data and identified needs.
   * In this version, it generates all configured documents for simplicity.
   * A more advanced version could determine which specific documents are needed based on consultation details.
   * 
   * @param consultationData Data extracted from the consultation transcription.
   * @returns A promise resolving to an array of generated documents.
   */
  async generateDocuments(consultationData: ConsultationFormData): Promise<GeneratedDocument[]> {
    const documents: GeneratedDocument[] = [];
    const patientName = `${consultationData.patientFirstName || 'Patient'} ${consultationData.patientLastName || ''}`.trim();

    // First, fetch all PDF templates with placeholders defined
    const pdfTemplates = await this.getPdfTemplatesWithPlaceholders();
    
    // Determine which document types to generate (currently all)
    // TODO: Add logic here to determine WHICH specific documents are needed based on consultationData
    const typesToGenerate = Object.keys(DOCUMENT_TEMPLATES) as SpecificDocumentType[];

    // First, process HTML templates from document templates config
    for (const type of typesToGenerate) {
      const templateConfig = getTemplateConfig(type);
      if (!templateConfig) {
        console.warn(`No template configuration found for type: ${type}`);
        continue;
      }

      try {
        const htmlContent = await this.generateFromTemplate(templateConfig, consultationData);
        
        // Generate filename (e.g., devis_prp-Dupont-Jean.html)
        const filenameSuffix = `${consultationData.patientLastName || 'Patient'}-${consultationData.patientFirstName || ''}`.replace(/[^a-zA-Z0-9-]/g, '');
        const filename = `${type}-${filenameSuffix || Date.now()}.html`;
        
        // Prepare email content
        const emailVariables = { patientName }; // Add more variables as needed
        const emailSubject = this.replaceVariables(templateConfig.emailSubject, emailVariables);
        const emailBody = this.replaceVariables(templateConfig.emailBody, emailVariables);

        documents.push({
          type,
          htmlContent,
          filename,
          emailSubject,
          emailBody,
          templateConfig,
          isPdf: false
        });
      } catch (error) {
        console.error(`Error generating document of type ${type}:`, error);
        // Optionally, decide whether to continue or throw
      }
    }

    // Then, process PDF templates with placeholders
    for (const pdfTemplate of pdfTemplates) {
      try {
        // Use the template_key as the document type
        const type = pdfTemplate.template_key as SpecificDocumentType;
        
        // Get a basic config or create one if not exists
        let templateConfig = getTemplateConfig(type);
        if (!templateConfig) {
          templateConfig = {
            templateFilename: pdfTemplate.name,
            type: type,
            emailSubject: `Document ${pdfTemplate.name}`,
            emailBody: `Bonjour {patientName},\n\nVeuillez trouver ci-joint votre document ${pdfTemplate.name}.`
          };
        }
        
        // Generate clean filename
        const filename = `${pdfTemplate.name}.pdf`;
        
        // Fill PDF with data
        const pdfBlob = await supabaseService.fillPdfWithPlaceholders(
          pdfTemplate.id,
          consultationData as Record<string, string>,
          filename
        );
        
        // Prepare email content
        const emailVariables = { patientName }; // Add more variables as needed
        const emailSubject = this.replaceVariables(templateConfig.emailSubject, emailVariables);
        const emailBody = this.replaceVariables(templateConfig.emailBody, emailVariables);
        
        documents.push({
          type,
          pdfBlob,
          filename,
          emailSubject,
          emailBody,
          templateConfig,
          isPdf: true
        });
      } catch (error) {
        console.error(`Error generating PDF document from template ${pdfTemplate.name}:`, error);
        // Continue with other templates
      }
    }

    return documents;
  }

  /**
   * Fetches all PDF templates that have placeholders defined.
   * @returns Array of PDF template objects with placeholders
   */
  private async getPdfTemplatesWithPlaceholders(): Promise<any[]> {
    try {
      // Get all document templates
      const templates = await supabaseService.getDocumentTemplatesForUser();
      
      // Filter to only include PDF templates with placeholders
      const pdfTemplatesWithPlaceholders = [];
      
      for (const template of templates) {
        if (template.template_type === 'pdf') {
          // Check if template has placeholder mapping
          const mapping = await supabaseService.getPdfPlaceholderMapping(template.id);
          if (mapping && mapping.placeholders.length > 0) {
            pdfTemplatesWithPlaceholders.push({
              ...template,
              placeholder_mapping: mapping,
              placeholderCount: mapping.placeholders.length
            });
          }
        }
      }
      
      return pdfTemplatesWithPlaceholders;
    } catch (error) {
      console.error("Error fetching PDF templates with placeholders:", error);
      return [];
    }
  }

  /**
   * Generates the HTML content for a single document from its template.
   * 
   * @param templateConfig The configuration for the specific document template.
   * @param data The consultation data to fill the template with.
   * @returns A promise resolving to the filled HTML content as a string.
   */
  private async generateFromTemplate(
    templateConfig: DocumentTemplateConfig,
    data: ConsultationFormData
  ): Promise<string> {
    try {
      console.log(`Fetching template: /templates/${templateConfig.templateFilename}`);
      const response = await fetch(`/templates/${templateConfig.templateFilename}`, {
        cache: 'no-store' // Ensure fresh template on each generation
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch template ${templateConfig.templateFilename}: ${response.statusText}`);
      }

      const templateHtml = await response.text();
      console.log(`Template ${templateConfig.templateFilename} fetched successfully.`);
      
      return this.fillHtmlTemplate(templateHtml, data);
    } catch (error) {
      console.error(`Error fetching or reading template ${templateConfig.templateFilename}:`, error);
      throw error; // Re-throw to be caught by the caller
    }
  }

  /**
   * Replaces placeholders like [placeholder] in an HTML template string with data.
   * 
   * @param templateHtml The HTML template content.
   * @param data The data object with values to insert.
   * @returns The HTML string with placeholders replaced.
   */
  private fillHtmlTemplate(templateHtml: string, data: Record<string, any>): string {
    let filledHtml = templateHtml;
    // Regex to find placeholders like [key], [another_key]
    const placeholderRegex = /\[([a-zA-Z0-9_]+)\]/g;

    filledHtml = filledHtml.replace(placeholderRegex, (match, key) => {
      // If data[key] exists and is not null/undefined, use it, otherwise keep the placeholder or use empty string
      const value = data[key];
      return value !== undefined && value !== null ? String(value) : match; // Keep placeholder if data not found
      // return value !== undefined && value !== null ? String(value) : ''; // Use empty string if data not found
    });

    return filledHtml;
  }

  /**
   * Replaces variables like {variable} in a string (e.g., email subject/body) with data.
   * 
   * @param templateString The string containing variables.
   * @param data The data object with values for the variables.
   * @returns The string with variables replaced.
   */
  private replaceVariables(templateString: string, data: Record<string, string>): string {
    let result = templateString;
    // Regex to find variables like {key}, {another_key}
    const variableRegex = /{([a-zA-Z0-9_]+)}/g;

    result = result.replace(variableRegex, (match, key) => {
      return data[key] !== undefined ? data[key] : match; // Keep variable if data not found
    });

    return result;
  }
}

// Export a singleton instance of the service
const documentService = new DocumentService();
export default documentService; 