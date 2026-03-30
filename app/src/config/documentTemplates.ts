/**
 * Defines the specific types of documents that can be generated,
 * corresponding to the template files in /public/templates/
 */
export type SpecificDocumentType = 
  | 'rapport_consultation_initiale'
  | 'rapport_suivi_3_mois'
  | 'devis_greffe_capillaire'
  | 'devis_traitement_prp'
  | 'consentement_prp'
  | 'facture_consultation'
  | 'facture_traitement_prp'
  | 'ordonnance_post_operatoire'
  | 'journal_de_greffe_de_cheveux';

/**
 * Interface defining the configuration for each document template.
 */
export interface DocumentTemplateConfig {
  type: SpecificDocumentType;
  /** The filename of the HTML template in /public/templates/ */
  templateFilename: string;
  /** The subject line for the email sending this document */
  emailSubject: string;
  /** 
   * The body template for the email sending this document.
   * Use placeholders like {patientName} which will be replaced.
   */
  emailBody: string;
}

/**
 * Base configurations without raw content initially.
 */
const TEMPLATE_CONFIGS: Omit<DocumentTemplateConfig, 'getContent'>[] = [
  {
    type: 'rapport_consultation_initiale',
    templateFilename: 'rapport_consultation_initiale.html',
    emailSubject: 'Votre rapport de consultation initiale',
    emailBody: 'Bonjour {patientName},\n\nVoici votre rapport de consultation initiale.\n\nCordialement.',
  },
  {
    type: 'rapport_suivi_3_mois',
    templateFilename: 'rapport_suivi_3_mois.html',
    emailSubject: 'Votre rapport de suivi à 3 mois',
    emailBody: 'Bonjour {patientName},\n\nVoici votre rapport de suivi.\n\nCordialement.',
  },
  {
    type: 'devis_greffe_capillaire',
    templateFilename: 'devis_greffe_capillaire.html',
    emailSubject: 'Votre devis pour une greffe capillaire',
    emailBody: 'Bonjour {patientName},\n\nVoici votre devis détaillé.\n\nCordialement.',
  },
  {
    type: 'devis_traitement_prp',
    templateFilename: 'devis_traitement_prp.html',
    emailSubject: 'Votre devis pour un traitement PRP',
    emailBody: 'Bonjour {patientName},\n\nVoici votre devis détaillé.\n\nCordialement.',
  },
  {
    type: 'consentement_prp',
    templateFilename: 'consentement_prp.html',
    emailSubject: 'Formulaire de consentement PRP',
    emailBody: 'Bonjour {patientName},\n\nVeuillez consulter et signer le formulaire de consentement.\n\nCordialement.',
  },
  {
    type: 'facture_consultation',
    templateFilename: 'facture_consultation.html',
    emailSubject: 'Votre facture de consultation',
    emailBody: 'Bonjour {patientName},\n\nVoici votre facture.\n\nCordialement.',
  },
  {
    type: 'facture_traitement_prp',
    templateFilename: 'facture_traitement_prp.html',
    emailSubject: 'Votre facture de traitement PRP',
    emailBody: 'Bonjour {patientName},\n\nVoici votre facture.\n\nCordialement.',
  },
  {
    type: 'ordonnance_post_operatoire',
    templateFilename: 'ordonnance_post_operatoire.html',
    emailSubject: 'Votre ordonnance post-opératoire',
    emailBody: 'Bonjour {patientName},\n\nVoici votre ordonnance.\n\nCordialement.',
  },
  {
    type: 'journal_de_greffe_de_cheveux',
    templateFilename: 'journal_de_greffe_de_cheveux.html',
    emailSubject: 'Votre journal de greffe de cheveux',
    emailBody: 'Bonjour {patientName},\n\nVoici votre journal de greffe de cheveux.\n\nCordialement.',
  },
];

/**
 * Maps the type to the configuration.
 */
export const DOCUMENT_TEMPLATES: Record<SpecificDocumentType, Omit<DocumentTemplateConfig, 'getContent'>> = 
  TEMPLATE_CONFIGS.reduce((acc, config) => {
    acc[config.type] = config;
    return acc;
  }, {} as Record<SpecificDocumentType, Omit<DocumentTemplateConfig, 'getContent'>>);

/**
 * Helper function to get the base configuration for a specific document type.
 * @param type The specific document type
 * @returns The configuration object or undefined if not found
 */
export function getTemplateConfig(type: SpecificDocumentType): Omit<DocumentTemplateConfig, 'getContent'> | undefined {
  return DOCUMENT_TEMPLATES[type];
}

import { supabase } from "@/integrations/supabase/client"; // Import supabase client

/**
 * Fetches the raw HTML content of a template for the current user from the database.
 * 
 * @param type The specific document type (used as template_key)
 * @returns Promise resolving to the raw HTML string or null if not found/error.
 */
export async function getTemplateContent(type: SpecificDocumentType): Promise<string | null> {
    console.log(`Fetching template content for type: ${type} from database.`);
    
    // Get the current user ID
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      console.error("getTemplateContent: Error getting user:", userError);
      return null; // Cannot fetch template without user
    }

    // Fetch the template content from the database
    const { data, error } = await supabase
      .from('document_templates')
      .select('content')
      .eq('user_id', user.id)
      .eq('template_key', type) // 'type' should match the 'template_key'
      .maybeSingle();

    if (error) {
      console.error(`Error fetching template content for type ${type} and user ${user.id}:`, error);
      // Don't throw if not found (PGRST116), maybeSingle handles this
      if (error.code !== 'PGRST116') { 
         // Rethrow other errors
         throw error; 
      }
      // Template not found for this user is treated as null return
    }
    
    if (!data || typeof data.content !== 'string') {
        console.warn(`Template content not found or invalid in DB for type: ${type}, user: ${user.id}`);
        // Fallback behavior: Return a default message or null?
        // Returning null for now, the caller needs to handle this.
        return null; 
    }
    
    // Return the HTML content
    return data.content;
}

// Original interface might need adjustment if getContent is added
export interface DocumentTemplateConfig {
  type: SpecificDocumentType;
  templateFilename: string; // Keep filename for reference (maybe remove later?)
  emailSubject: string;
  emailBody: string;
  // Optional: Add a function to get content directly if preferred
  // getContent?: () => Promise<string | null>; 
} 