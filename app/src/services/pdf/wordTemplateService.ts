import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import { saveAs } from 'file-saver';
import { openAIService } from '../api';

// Define interface for the form data
export interface ConsultationFormData {
  documentDate: string;
  interventionDescription: string;
  patientLastName: string;
  patientFirstName: string;
  patientBirthDate: string;
  patientAddress: string;
  doctorFee: string;
  anesthetistFee: string;
  nurseFee: string;
  technicalFee: string;
  totalAmount: string;
  interventionDate: string;
}

/**
 * Service for handling Word document template processing
 */
class WordTemplateService {
  /**
   * Extract structured form data from consultation transcription
   */
  async extractFormDataFromTranscription(transcription: string): Promise<ConsultationFormData> {
    try {
      // Prompt for GPT to extract structured data
      const prompt = `
      Based on this medical consultation transcript, extract the following information in JSON format.
      If information is not available, use placeholder text or leave empty.
      
      Required fields:
      - documentDate: Current date in DD/MM/YYYY format
      - interventionDescription: The medical procedure being planned (e.g., "Microgreffe Capillaire X UF")
      - patientLastName: Patient's last name in uppercase
      - patientFirstName: Patient's first name
      - patientBirthDate: Patient's birth date in DD/MM/YYYY format
      - patientAddress: Patient's full address
      - doctorFee: Doctor's fee, format as "X € TTC"
      - anesthetistFee: Anesthetist's fee, format as "X € TTC"
      - nurseFee: Nursing services fee, format as "X €"
      - technicalFee: Technical fee, format as "X €"
      - totalAmount: The sum of all fees, format as "X €"
      - interventionDate: Scheduled date for the intervention in DD/MM/YYYY format
      
      Return only the JSON object with these fields.
      
      Consultation transcript:
      ${transcription}
      `;
      
      // Call OpenAI to extract the data
      const response = await openAIService.generateText(prompt, "gpt-3.5-turbo");
      
      // Parse the response into the expected format
      try {
        const data = JSON.parse(response) as ConsultationFormData;
        console.log("Extracted form data:", data);
        return data;
      } catch (parseError) {
        console.error("Failed to parse GPT response as JSON:", parseError);
        throw new Error("Failed to extract structured data from transcription");
      }
    } catch (error) {
      console.error("Error extracting form data:", error);
      throw error;
    }
  }

  /**
   * Generate a document from a Word template
   * @param templatePath The path to the Word template
   * @param data The data to fill the template with
   * @returns Promise with the generated document as a Blob
   */
  async generateFromTemplate(templatePath: string, data: ConsultationFormData): Promise<Blob> {
    try {
      // Fetch the template
      console.log('Fetching template from:', templatePath);
      const response = await fetch(templatePath);
      if (!response.ok) {
        throw new Error(`Failed to fetch Word template: ${response.statusText}`);
      }
      
      // Convert the template to ArrayBuffer
      const templateContent = await response.arrayBuffer();
      console.log('Template loaded, size:', templateContent.byteLength, 'bytes');
      
      try {
        // Load the docx template
        const zip = new PizZip(templateContent);
        console.log('Template unzipped successfully');
        
        // Initialize template engine with error handling options
        const doc = new Docxtemplater().loadZip(zip);
        console.log('Docxtemplater initialized');
        
        // Set the template variables
        doc.setData({
          ...data,
          // You can add additional variables or transformations here if needed
        });
        console.log('Template data set');
        
        // Render the document (replace all template variables with their values)
        try {
          doc.render();
          console.log('Template rendered successfully');
        } catch (renderError) {
          console.error('Error rendering template:', renderError);
          throw new Error(
            'Erreur lors du remplacement des variables dans le document. ' +
            'Vérifiez que votre document n\'est pas protégé et contient des balises valides.'
          );
        }
        
        // Get the document as a blob
        const output = doc.getZip().generate({
          type: 'blob',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
        console.log('Document generated successfully');
        
        return output;
      } catch (docxError) {
        console.error('Error processing Word document:', docxError);
        
        // Check for specific error patterns
        const errorMessage = docxError instanceof Error ? docxError.message : String(docxError);
        
        if (errorMessage.includes('Invalid Zip')) {
          throw new Error(
            'Document Word invalide ou protégé. ' +
            'Veuillez vérifier que le document n\'est pas protégé par un mot de passe ' +
            'ou des restrictions de modification.'
          );
        }
        
        throw new Error(
          'Erreur lors du traitement du document Word. ' +
          'Le fichier pourrait être corrompu, protégé ou dans un format incompatible.'
        );
      }
    } catch (error) {
      console.error('Error generating document from template:', error);
      throw error;
    }
  }

  /**
   * Process a consultation transcript and generate a Word document
   * @param templatePath The path to the Word template
   * @param transcription The consultation transcription
   * @returns Promise with the generated document as a Blob
   */
  async processConsultationDocument(templatePath: string, transcription: string): Promise<Blob> {
    try {
      // Extract data from transcription
      const formData = await this.extractFormDataFromTranscription(transcription);
      
      // Generate document from template
      return await this.generateFromTemplate(templatePath, formData);
    } catch (error) {
      console.error('Error processing consultation document:', error);
      throw error;
    }
  }

  /**
   * Download a Word document
   * @param docBlob The document as a Blob
   * @param filename The filename to save as
   */
  downloadDocument(docBlob: Blob, filename: string): void {
    saveAs(docBlob, filename);
  }
}

export default new WordTemplateService(); 