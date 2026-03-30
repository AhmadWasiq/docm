/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.42.7';

// Define CORS headers directly in the file instead of importing
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

console.log('trigger-post-transcription-review function booting up!');

// Type for the expected request payload
interface RequestPayload {
  consultationId: string;
  pdfTemplateIds?: string[]; // Add support for specific PDF template IDs
  questionnaireIds?: string[]; // Add support for specific questionnaire IDs
  emailTemplateId?: string; // Add support for specific email template ID
}

// Type for the portal content config stored in settings
interface PortalContentConfigItem {
  type: 'document' | 'questionnaire';
  templateId: string;
}

// Type for the relevant clinic settings
interface WorkflowSettings {
  user_id: string; // Need the user ID to fetch settings
  post_transcription_enabled?: boolean;
  post_transcription_email_template_id?: string | null;
  post_transcription_portal_content?: PortalContentConfigItem[] | null;
}

// Basic placeholder replacer (copied from execute-smart-procedure)
const populatePlaceholders = (text: string | null, context: Record<string, any>): string => {
    if (!text) return '';
    let populatedText = text;
    for (const key in context) {
      const regex = new RegExp(`\\[${key}\\]`, 'g');
      populatedText = populatedText.replace(regex, context[key] ?? '');
    }
    populatedText = populatedText.replace(/\\\[.*?\\\]/g, ''); // Remove any remaining placeholders
    return populatedText;
}

serve(async (req) => {
  console.log('trigger-post-transcription-review received request. Method: ' + req.method);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let userId: string | null = null;
  let patientId: string | null = null;
  let consultationId: string | null = null;

  try {
    const payload: RequestPayload = await req.json();
    consultationId = payload.consultationId;
    // Get PDF template IDs from the request, if provided
    const requestPdfTemplateIds = payload.pdfTemplateIds || [];
    // Get Questionnaire IDs from the request, if provided
    const requestQuestionnaireIds = payload.questionnaireIds || [];
    // Get Email Template ID from the request, if provided
    const requestEmailTemplateId = payload.emailTemplateId;

    if (!consultationId) {
      throw new Error('Missing consultationId in request body');
    }

    console.log('Post-transcription review trigger requested for consultation ID: ' + consultationId);

    const supabaseAdmin: SupabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { global: { headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` } } }
    );

    // 1. Fetch Consultation to get created_by (userId), patient_id, portal_access_token
    const { data: consultation, error: consError } = await supabaseAdmin
      .from('consultations')
      .select('id, created_by, patient_id, portal_access_token, date') // Fetch date for context
      .eq('id', consultationId)
      .single();

    if (consError) throw new Error('Failed to fetch consultation: ' + consError.message);
    if (!consultation) throw new Error('Consultation ' + consultationId + ' not found.');
    if (!consultation.created_by) throw new Error('Consultation ' + consultationId + ' is missing created_by (user_id).');
    if (!consultation.patient_id) throw new Error('Consultation ' + consultationId + ' is missing patient_id.');

    userId = consultation.created_by;
    patientId = consultation.patient_id;
    const portalAccessToken = consultation.portal_access_token;

    // 2. Fetch Clinic Settings for this specific workflow
    const { data: settings, error: settingsError } = await supabaseAdmin
      .from('clinic_settings')
      .select('user_id, post_transcription_enabled, post_transcription_email_template_id, post_transcription_portal_content')
      .eq('user_id', userId)
      .maybeSingle(); // Use maybeSingle as settings might not exist

    if (settingsError) throw new Error('Failed to fetch clinic settings: ' + settingsError.message);

    const workflowSettings = settings as WorkflowSettings | null;

    // 3. Check if workflow is enabled and configured
    if (!workflowSettings?.post_transcription_enabled) {
        console.log('Post-transcription review workflow is disabled for user ' + userId);
        return new Response(JSON.stringify({ success: true, message: 'Workflow disabled.' }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200
        });
    }
    // Use requestEmailTemplateId if provided, otherwise use from settings
    const emailTemplateIdToUse = requestEmailTemplateId || workflowSettings.post_transcription_email_template_id;

    if (!emailTemplateIdToUse) {
        console.log('Post-transcription email template not configured for user ' + userId + ' and not provided in request.');
        return new Response(JSON.stringify({ success: false, message: 'Email template not configured.' }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 // Bad request - configuration missing
        });
    }

    const portalContentConfig = workflowSettings.post_transcription_portal_content || []; // Default to empty array

    // 4. Fetch required data for population (Patient, Email Template)
    const [patientResult, emailTemplateResult] = await Promise.all([
        supabaseAdmin.from('patients').select('name, email').eq('id', patientId).single(),
        supabaseAdmin.from('email_templates').select('subject, body').eq('id', emailTemplateIdToUse).eq('user_id', userId).single() // Use emailTemplateIdToUse
    ]);

    if (patientResult.error) throw new Error('Failed to fetch patient: ' + patientResult.error.message);
    if (!patientResult.data) throw new Error('Patient ' + patientId + ' not found.');
    if (emailTemplateResult.error) throw new Error('Failed to fetch email template: ' + emailTemplateResult.error.message);
    if (!emailTemplateResult.data) throw new Error('Email template ' + emailTemplateIdToUse + ' not found or not accessible.');

    const patient = patientResult.data!;
    const emailTemplate = emailTemplateResult.data!;

    if (!patient.email) {
        throw new Error('Patient ' + patientId + ' is missing an email address.');
    }

    // 5. Prepare Context & Populate Email
    // Basic context for email - enhance if email template needs more
    const emailContext = {
        patientName: patient?.name || 'Patient',
        patientEmail: patient.email,
        consultationDate: consultation?.date ? new Date(consultation.date).toLocaleDateString('fr-FR') : 'Date inconnue',
        clinicName: workflowSettings?.clinic_name || 'Votre Clinique'
    };

    const populatedSubject = populatePlaceholders(emailTemplate.subject, emailContext);
    let populatedBody = populatePlaceholders(emailTemplate.body, emailContext);

    // 6. Handle Portal Link & Content
    if (populatedBody.includes('[patientPortalLink]')) {
        let portalLink = '';
        let finalToken = portalAccessToken;
        
        // Collect document IDs to be included in this portal link
        const documentIds: string[] = [];
        // Collect questionnaire IDs to be included in this portal link
        const questionnaireIds: string[] = [...requestQuestionnaireIds]; // Initialize with requestQuestionnaireIds
        
        // Determine which PDF templates to process
        let pdfTemplateIds: string[] = [];
        
        // If specific PDF template IDs were provided in the request, use those
        if (requestPdfTemplateIds.length > 0) {
            pdfTemplateIds = requestPdfTemplateIds;
            console.log(`Using ${pdfTemplateIds.length} PDF templates from request`);
        } 
        // Otherwise, use PDF templates from portal content config
        else if (portalContentConfig.length > 0 && requestQuestionnaireIds.length === 0) { // Only use config if questionnaires not from request
            console.log('Processing content items from settings...');
            
            // Extract PDF template IDs from portal content config
            const pdfsFromConfig = portalContentConfig
                .filter(item => item.type === 'document')
                .map(item => item.templateId);
                
            // Filter to ensure they are PDF templates
            const { data: templateData } = await supabaseAdmin
                .from('document_templates')
                .select('id, template_type')
                .in('id', pdfsFromConfig)
                .eq('template_type', 'pdf');
                
            if (templateData && templateData.length > 0) {
                pdfTemplateIds = templateData.map(t => t.id);
                console.log(`Found ${pdfTemplateIds.length} PDF templates from settings`);
            }
            
            // Add questionnaire IDs from portal content config (only if not provided in request)
            if (requestQuestionnaireIds.length === 0) {
              questionnaireIds.push(
                  ...portalContentConfig
                      .filter(item => item.type === 'questionnaire')
                      .map(item => item.templateId)
              );
              if (questionnaireIds.length > 0) {
                  console.log(`Found ${questionnaireIds.length} questionnaire templates from settings`);
              }
            }
        }
        
        // Process PDF templates if we have any
        if (pdfTemplateIds.length > 0) {
            console.log(`Processing ${pdfTemplateIds.length} PDF templates...`);
            
            // REMOVED VALIDATION: No longer checking for placeholder mappings.
            // ALL selected documents will be included.
            const validTemplateIds = pdfTemplateIds; // All selected templates are considered valid for inclusion

            if (validTemplateIds.length > 0) {
                console.log(`Attempting to generate and link ${validTemplateIds.length} PDF documents.`);
                try {
                    // Call the fill-pdf-templates function with only valid templates
                    const { data: pdfResult, error: pdfError } = await supabaseAdmin.functions.invoke('fill-pdf-templates', {
                        body: {
                            consultationId,
                            templateIds: validTemplateIds,
                            patientId,
                            userId
                        }
                    });
                    
                    if (pdfError) {
                        console.error('Error calling fill-pdf-templates:', pdfError);
                    } else if (pdfResult?.filled_documents) {
                        // Extract successful document IDs
                        const successfulDocs = pdfResult.filled_documents
                            .filter(doc => doc.success && doc.document_id)
                            .map(doc => doc.document_id);
                            
                        console.log(`Successfully filled ${successfulDocs.length} PDF documents`);
                        console.log(`Document IDs: ${JSON.stringify(successfulDocs)}`);
                        
                        // Add the generated document IDs to the array
                        documentIds.push(...successfulDocs);
                        
                        // Log the updated document IDs array
                        console.log(`Updated documentIds array: ${JSON.stringify(documentIds)}`);
                    }
                } catch (pdfErr) {
                    console.error('Error in PDF filling process:', pdfErr);
                }
            }
        }
            
        // If we have documents or questionnaires to include in the portal, create a new token
        if (documentIds.length > 0 || questionnaireIds.length > 0) {
            console.log(`Creating portal link with ${documentIds.length} documents and ${questionnaireIds.length} questionnaires`);
            try {
                const { data: newToken, error: tokenError } = await supabaseAdmin.rpc(
                    'create_portal_link_with_documents',
                    {
                        p_patient_id: patientId,
                        p_consultation_id: consultationId,
                        p_document_ids: documentIds,
                        p_questionnaire_ids: questionnaireIds.length > 0 ? questionnaireIds : null
                    }
                );
                
                if (tokenError) {
                    console.error('Error creating portal link:', tokenError);
                } else if (newToken) {
                    finalToken = newToken;
                    console.log('New portal token created: ' + finalToken);
                    console.log('Document IDs passed to portal link:', JSON.stringify(documentIds));
                    
                    // Verify the documents are correctly associated with the portal
                    try {
                        const { data: portalDocuments, error: portalDocsError } = await supabaseAdmin.rpc(
                            'get_portal_documents',
                            { p_token: finalToken }
                        );
                        
                        if (portalDocsError) {
                            console.error('Error verifying portal documents:', portalDocsError);
                        } else {
                            console.log(`Verified portal documents count: ${portalDocuments?.length || 0}`);
                            console.log(`Portal documents: ${JSON.stringify(portalDocuments)}`);
                        }
                    } catch (verifyError) {
                        console.error('Error during portal documents verification:', verifyError);
                    }
                }
            } catch (tokenCreateError) {
                console.error('Error in token creation:', tokenCreateError);
            }
        }
        
        // Generate the portal link with the final token (either original or new)
        if (finalToken) {
            const portalBaseUrl = Deno.env.get('SITE_URL') || 'https://www.automedic.dev';
            portalLink = `${portalBaseUrl}/patient-portal/${finalToken}`;
            populatedBody = populatedBody.replace(/\[patientPortalLink\]/gi, portalLink);
            console.log('Included patient portal link using token ' + finalToken.substring(0,6) + '...');
        } else {
            console.warn('Email template expects [patientPortalLink], but no valid token was created.');
            populatedBody = populatedBody.replace(/\[patientPortalLink\]/gi, ''); // Remove placeholder
        }
    } else {
         populatedBody = populatedBody.replace(/\[patientPortalLink\]/gi, ''); // Ensure removal if not used
    }

    // 7. Send Email via Proxy
    console.log('Invoking gmail-proxy function to send email to ' + patient.email + '...');
    const { data: gmailResponse, error: gmailError } = await supabaseAdmin.functions.invoke('gmail-proxy', {
        body: {
            action: 'sendMessage',
            payload: { to: patient.email, subject: populatedSubject, htmlBody: populatedBody, userId: userId }
        }
    });

    if (gmailError || gmailResponse?.error) {
        const errorDetail = gmailError?.message || gmailResponse?.error;
        console.error('Error sending email via gmail-proxy:', errorDetail);
        throw new Error('Failed to send email via proxy: ' + errorDetail);
    }

    console.log('Post-transcription review email sent successfully via gmail-proxy.');

    // 8. Return Success Response
    return new Response(JSON.stringify({ success: true, message: 'Email de post-revue envoyé avec succès.' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });

  } catch (error) {
    console.error('Error in trigger-post-transcription-review:', error);
    // Attempt to find specific user-facing errors
    let friendlyMessage = error.message || 'An unexpected error occurred.';
    if (error.message?.includes('Failed to fetch clinic settings')) {
        friendlyMessage = 'Could not load workflow settings.';
    } else if (error.message?.includes('Email template not configured')) {
        friendlyMessage = 'The email template for this workflow is not configured in settings.';
    } else if (error.message?.includes('Patient is missing an email')) {
        friendlyMessage = 'Cannot send email because the patient record is missing an email address.';
    } else if (error.message?.includes('Failed to send email via proxy')) {
        friendlyMessage = 'There was a problem sending the email. Please check email configuration or permissions.';
    }

    return new Response(JSON.stringify({ error: friendlyMessage }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}); 