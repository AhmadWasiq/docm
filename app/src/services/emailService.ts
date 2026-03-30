import gmailService from "./api/gmailService";
import { GeneratedDocument } from "./documentService";
import { SpecificDocumentType } from "@/config/documentTemplates";

// Interface for email attachments, abstracting from specific Gmail requirements
export interface EmailAttachment {
  filename: string;
  content: string; // Base64 encoded content
  contentType: string; // e.g., 'text/html', 'application/pdf'
}

// Interface for parameters needed to send an email
export interface EmailParams {
  to: string;
  subject: string;
  body: string; // Can be plain text or HTML
  attachments?: EmailAttachment[];
}

class EmailService {
  /**
   * Sends an email using the underlying Gmail service.
   * This acts as a wrapper/abstraction layer.
   * 
   * @param params Email parameters including to, subject, body, and attachments.
   */
  async sendEmail(params: EmailParams): Promise<void> {
    console.log(`Attempting to send email to: ${params.to} with subject: ${params.subject}`);
    try {
      // Map our EmailParams to the structure expected by gmailService.sendEmail
      await gmailService.sendEmail({
        to: params.to,
        subject: params.subject,
        message: params.body, // Assuming gmailService handles HTML/plain text appropriately
        attachments: params.attachments?.map(att => ({
          filename: att.filename,
          content: att.content, // Assuming content is already base64
          contentType: att.contentType,
        }))
      });
      console.log(`Email successfully sent to: ${params.to}`);
    } catch (error) {
      console.error(`Failed to send email to ${params.to}:`, error);
      // Re-throw or handle as needed
      throw new Error(`Failed to send email: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generates and sends a single email containing multiple documents as attachments to the patient.
   * Includes links to view/sign documents online.
   * 
   * @param documents Array of generated documents from DocumentService.
   * @param patientEmail The recipient's email address.
   * @param documentLinks A map where keys are document types and values are the access links.
   */
  async sendDocumentsToPatient(
    documents: GeneratedDocument[],
    patientEmail: string,
    documentLinks: Record<string, string>
  ): Promise<void> {
    if (!documents || documents.length === 0) {
      console.warn("No documents provided to send.");
      return;
    }

    // Build the email body, including the links
    let body = `Cher(e) Patient(e),

Veuillez trouver ci-joint les documents relatifs à votre consultation.

`;

    // Add links section
    body += `Vous pouvez également consulter ces documents en ligne :
`;
    documents.forEach(doc => {
        const link = documentLinks[doc.type];
        if (link) {
            body += `- ${doc.templateConfig.type.replace(/_/g, ' ')}: ${link}
`;
        } else {
            // Fallback if link wasn't generated for some reason
            body += `- ${doc.templateConfig.type.replace(/_/g, ' ')} (Lien non disponible)
`;
        }
    });

    body += `
Cordialement,
L'équipe de la clinique`;

    // Use a subject indicating online access is available
    const subject = `Vos documents de consultation (${documents.length} fichiers) - Accès en ligne disponible`;

    // Prepare attachments (same as before)
    const attachments: EmailAttachment[] = documents.map(doc => ({
      filename: doc.filename,
      content: btoa(unescape(encodeURIComponent(doc.htmlContent))), // Base64 encode HTML
      contentType: 'text/html'
    }));

    // Send the email with attachments and the updated body containing links
    await this.sendEmail({
      to: patientEmail,
      subject: subject,
      body: body,
      attachments: attachments
    });

    console.log(`Sent ${documents.length} documents with access links to ${patientEmail}`);
  }
}

// Export a singleton instance
const emailService = new EmailService();
export default emailService; 