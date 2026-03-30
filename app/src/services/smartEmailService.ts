import { supabase } from '@/integrations/supabase/client';

interface EmailTemplate {
  subject: string;
  body: string;
}

interface SmartEmailPopulationRequest {
  emailTemplate: EmailTemplate;
  consultationId?: string;
  patientId?: string;
  additionalContext?: Record<string, any>;
}

interface SmartEmailPopulationResponse {
  success: boolean;
  populatedTemplate?: EmailTemplate;
  error?: string;
}

/**
 * Service for intelligent email template population
 */
class SmartEmailService {
  
  /**
   * Populate email template with smart placeholders using LLM
   */
  async populateEmailTemplate(request: SmartEmailPopulationRequest): Promise<EmailTemplate> {
    try {
      const { data, error } = await supabase.functions.invoke('smart-email-population', {
        body: request
      });
      
      if (error) {
        console.error("Error calling smart-email-population function:", error);
        throw new Error(error.message || "Failed to populate email template");
      }
      
      if (!data || !data.success) {
        throw new Error(data?.error || "Failed to populate email template");
      }
      
      return data.populatedTemplate;
    } catch (error) {
      console.error("Error in smart email population:", error);
      // Return original template as fallback
      return request.emailTemplate;
    }
  }

  /**
   * Process email template with both legacy {placeholders} and smart ((placeholders))
   */
  async processEmailTemplate(
    template: EmailTemplate,
    legacyPlaceholders: Record<string, string> = {},
    consultationId?: string,
    patientId?: string,
    additionalContext?: Record<string, any>
  ): Promise<EmailTemplate> {
    
    // First, handle smart placeholders with LLM
    let processedTemplate = await this.populateEmailTemplate({
      emailTemplate: template,
      consultationId,
      patientId,
      additionalContext
    });
    
    // Then, handle legacy placeholders with simple replacement
    processedTemplate = this.replaceLegacyPlaceholders(processedTemplate, legacyPlaceholders);
    
    return processedTemplate;
  }

  /**
   * Replace legacy {placeholder} and {{placeholder}} syntax
   */
  private replaceLegacyPlaceholders(
    template: EmailTemplate,
    placeholders: Record<string, string>
  ): EmailTemplate {
    let subject = template.subject;
    let body = template.body;
    
    // Handle both {placeholder} and {{placeholder}} formats
    for (const [key, value] of Object.entries(placeholders)) {
      if (value !== undefined && value !== null) {
        // Replace {key} format
        subject = subject.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
        body = body.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
        
        // Replace {{key}} format  
        subject = subject.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
        body = body.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
      }
    }
    
    return { subject, body };
  }

  /**
   * Extract smart placeholders from template text
   */
  extractSmartPlaceholders(text: string): string[] {
    const regex = /\(\(([^)]+)\)\)/g;
    const placeholders: string[] = [];
    let match;
    
    while ((match = regex.exec(text)) !== null) {
      if (!placeholders.includes(match[1].trim())) {
        placeholders.push(match[1].trim());
      }
    }
    
    return placeholders;
  }

  /**
   * Check if template contains smart placeholders
   */
  hasSmartPlaceholders(template: EmailTemplate): boolean {
    const subjectPlaceholders = this.extractSmartPlaceholders(template.subject);
    const bodyPlaceholders = this.extractSmartPlaceholders(template.body);
    return subjectPlaceholders.length > 0 || bodyPlaceholders.length > 0;
  }
}

export const smartEmailService = new SmartEmailService();
export default smartEmailService;
