import { openAIService } from "../api";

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

// Define mapping of field names to their positions on the PDF
export interface PdfFieldCoordinates {
  fieldName: keyof ConsultationFormData;
  page: number;
  x: number;
  y: number;
  fontSize?: number;
  isBold?: boolean;
}

// Coordinates for the devis.pdf template
const devisFieldCoordinates: PdfFieldCoordinates[] = [
  { fieldName: 'documentDate', page: 0, x: 470, y: 140, fontSize: 10 },
  { fieldName: 'patientLastName', page: 0, x: 150, y: 220, fontSize: 12, isBold: true },
  { fieldName: 'patientFirstName', page: 0, x: 300, y: 220, fontSize: 12 },
  { fieldName: 'patientBirthDate', page: 0, x: 150, y: 245, fontSize: 10 },
  { fieldName: 'patientAddress', page: 0, x: 150, y: 270, fontSize: 10 },
  { fieldName: 'interventionDescription', page: 0, x: 150, y: 330, fontSize: 12, isBold: true },
  { fieldName: 'doctorFee', page: 0, x: 400, y: 390, fontSize: 10 },
  { fieldName: 'anesthetistFee', page: 0, x: 400, y: 415, fontSize: 10 },
  { fieldName: 'nurseFee', page: 0, x: 400, y: 440, fontSize: 10 },
  { fieldName: 'technicalFee', page: 0, x: 400, y: 465, fontSize: 10 },
  { fieldName: 'totalAmount', page: 0, x: 400, y: 500, fontSize: 12, isBold: true },
  { fieldName: 'interventionDate', page: 0, x: 250, y: 550, fontSize: 10 },
];

/**
 * Service for handling PDF form filling operations
 */
class PdfService {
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
   * Fill PDF form with data from the consultation
   * @param pdfTemplate The PDF template to fill
   * @param formData The data to fill the form with
   * @returns Promise with the filled PDF as a Blob
   */
  async fillPdfForm(pdfTemplate: ArrayBuffer, formData: ConsultationFormData): Promise<Blob> {
    try {
      // Try to dynamically import pdf-lib (it's a client-side only library)
      const { PDFDocument } = await import('pdf-lib');
      
      // Load the PDF document
      const pdfDoc = await PDFDocument.load(pdfTemplate);
      const form = pdfDoc.getForm();
      
      // Fill the form fields based on the provided data
      // These field names must match exactly with your PDF form
      Object.entries(formData).forEach(([fieldName, value]) => {
        try {
          const field = form.getTextField(fieldName);
          if (field) {
            field.setText(String(value || ''));
          } else {
            console.warn(`Field ${fieldName} not found in PDF form`);
          }
        } catch (error) {
          console.warn(`Error setting field ${fieldName}:`, error);
        }
      });
      
      // Save and return the filled PDF
      const pdfBytes = await pdfDoc.save();
      return new Blob([pdfBytes], { type: 'application/pdf' });
    } catch (error) {
      console.error("Error filling PDF form:", error);
      throw error;
    }
  }

  /**
   * Helper function that combines extraction and filling
   * @param pdfTemplatePath Path to the PDF template
   * @param transcription The consultation transcription text
   * @returns Promise with the filled PDF as a Blob
   */
  async processConsultationPdf(pdfTemplatePath: string, transcription: string): Promise<Blob> {
    try {
      // 1. Fetch the PDF template
      const templateResponse = await fetch(pdfTemplatePath);
      if (!templateResponse.ok) {
        throw new Error(`Failed to fetch PDF template: ${templateResponse.statusText}`);
      }
      const templateBuffer = await templateResponse.arrayBuffer();
      
      // 2. Extract form data from transcription
      const formData = await this.extractFormDataFromTranscription(transcription);
      
      // 3. Fill the PDF form
      return await this.fillPdfForm(templateBuffer, formData);
    } catch (error) {
      console.error("Error processing consultation PDF:", error);
      throw error;
    }
  }

  /**
   * Debug helper: Get all form field names from a PDF template
   * This is useful for identifying field names in a PDF template
   * @param pdfTemplatePath Path to the PDF template
   * @returns Promise with an array of field names
   */
  async getFormFieldNames(pdfTemplatePath: string): Promise<string[]> {
    try {
      // Fetch the PDF template
      const templateResponse = await fetch(pdfTemplatePath);
      if (!templateResponse.ok) {
        throw new Error(`Failed to fetch PDF template: ${templateResponse.statusText}`);
      }
      const templateBuffer = await templateResponse.arrayBuffer();
      
      // Load the PDF document and get form fields
      const { PDFDocument } = await import('pdf-lib');
      const pdfDoc = await PDFDocument.load(templateBuffer);
      const form = pdfDoc.getForm();
      
      // Get all form fields
      const fields = form.getFields();
      
      // Return array of field names
      return fields.map(field => field.getName());
    } catch (error) {
      console.error("Error getting form field names:", error);
      throw error;
    }
  }

  /**
   * Fill a PDF with data by adding text at specific coordinates
   * This is used when the PDF doesn't have form fields
   * @param pdfTemplate The PDF template
   * @param formData The data to add to the PDF
   * @param fieldCoordinates The coordinates for each field
   * @returns Promise with the filled PDF as a Blob
   */
  async fillPdfWithCoordinates(
    pdfTemplate: ArrayBuffer,
    formData: ConsultationFormData,
    fieldCoordinates: PdfFieldCoordinates[] = devisFieldCoordinates
  ): Promise<Blob> {
    try {
      // Import pdf-lib dynamically
      const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib');
      
      // Load the PDF document
      const pdfDoc = await PDFDocument.load(pdfTemplate);
      
      // Embed fonts
      const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const helveticaBoldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      
      // For each field, add text at the specified coordinates with improved alignment
      for (const field of fieldCoordinates) {
        const { fieldName, page, x, y, fontSize = 10, isBold = false } = field;
        const value = formData[fieldName] || '';

        if (value) {
          const pages = pdfDoc.getPages();
          if (page < pages.length) {
            const page = pages[page];
            const font = isBold ? helveticaBoldFont : helveticaFont;

            // Left-align the text horizontally (since this function doesn't have field dimensions)
            // Use the original x coordinate for left alignment
            const finalX = x;

            page.drawText(value, {
              x: finalX, // Left-aligned horizontally
              y: y - fontSize * 0.2, // Slight adjustment for better baseline alignment
              size: fontSize,
              font: font,
              color: rgb(0, 0, 0),
            });
          }
        }
      }
      
      // Save and return the filled PDF
      const pdfBytes = await pdfDoc.save();
      return new Blob([pdfBytes], { type: 'application/pdf' });
    } catch (error) {
      console.error("Error filling PDF with coordinates:", error);
      throw error;
    }
  }

  /**
   * Helper function that combines extraction and filling for PDFs without form fields
   * @param pdfTemplatePath Path to the PDF template
   * @param transcription The consultation transcription text
   * @returns Promise with the filled PDF as a Blob
   */
  async processStaticPdf(pdfTemplatePath: string, transcription: string): Promise<Blob> {
    try {
      // 1. Fetch the PDF template
      const templateResponse = await fetch(pdfTemplatePath);
      if (!templateResponse.ok) {
        throw new Error(`Failed to fetch PDF template: ${templateResponse.statusText}`);
      }
      const templateBuffer = await templateResponse.arrayBuffer();
      
      // 2. Extract form data from transcription
      const formData = await this.extractFormDataFromTranscription(transcription);
      
      // 3. Fill the PDF using coordinates
      return await this.fillPdfWithCoordinates(templateBuffer, formData);
    } catch (error) {
      console.error("Error processing static PDF:", error);
      throw error;
    }
  }
}

export default new PdfService(); 