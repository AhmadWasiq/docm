import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

/**
 * Extract smart placeholders from email template
 * Looks for ((placeholderName)) syntax
 */
function extractSmartPlaceholders(text: string): string[] {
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
 * Retrieve and structure consultation data for LLM processing
 * Reused from fill-pdf-templates function with minor modifications
 */
async function retrieveConsultationDataForLLM(supabaseAdmin: SupabaseClient, consultationId: string) {
  // Get full consultation with patient data
  const { data: consultation, error } = await supabaseAdmin
    .from('consultations')
    .select('*, patients(*)')
    .eq('id', consultationId)
    .single();
    
  if (error) throw new Error(`Failed to fetch consultation: ${error.message}`);
  if (!consultation) throw new Error(`Consultation not found: ${consultationId}`);
  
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
      email: consultation.patients?.email || '',
      phone: consultation.patients?.phone || '',
      date_of_birth: consultation.patients?.date_of_birth || '',
      gender: consultation.patients?.gender || '',
      address: consultation.patients?.address || '',
      medical_history: consultation.patients?.medical_history || '',
    },
    extractedData: {}
  };
  
  // If transcription exists, extract structured data
  if (consultation.transcription && consultation.transcription.length > 0) {
    try {
      // Call the extraction function via RPC
      const { data: reportData, error: rpcError } = await supabaseAdmin.rpc(
        'extract_report_data_from_transcription',
        {
          transcription: consultation.transcription,
          patient_id: consultation.patient_id || ''
        }
      );
      
      if (rpcError) {
        console.error('Error extracting report data:', rpcError);
      } else if (reportData) {
        structuredData.extractedData = reportData;
      }
    } catch (error) {
      console.error("Failed to extract report data:", error);
      // Continue with what we have
    }
  }
  
  return structuredData;
}

/**
 * Use LLM to map consultation data to email placeholder names
 */
async function mapConsultationDataToEmailPlaceholders(
  supabaseAdmin: SupabaseClient,
  consultationData: any,
  placeholderNames: string[]
): Promise<Record<string, string>> {
  if (placeholderNames.length === 0) {
    return {};
  }

  // Create the prompt for the LLM
  const prompt = `
You are a specialized medical data extraction system. Your task is to map consultation data to user-defined email placeholders.

CONSULTATION DATA:
${JSON.stringify(consultationData, null, 2)}

EMAIL PLACEHOLDER NAMES TO MAP:
${placeholderNames.join('\n')}

INSTRUCTIONS:
1. Analyze each placeholder name to understand its semantic meaning
2. Find the corresponding information in the consultation data
3. For each placeholder, provide the exact text that should be inserted in the email
4. If information is unavailable, leave the field blank (provide an empty string "")
5. The extracted data should be formatted appropriately for email context (readable, professional)
6. For dates, use readable format (e.g., "15 janvier 2024" rather than "2024-01-15")
7. For amounts/prices, include currency symbol if applicable
8. Keep text concise and appropriate for email communication

Return ONLY a valid JSON object with placeholderNames as keys and extracted values as strings:
{
  "placeholderName1": "extracted value 1",
  "placeholderName2": "extracted value 2",
  ...
}
`;

  // Call OpenAI API directly
  const openaiApiKey = Deno.env.get('OPENAI_API_KEY');
  if (!openaiApiKey) {
    throw new Error('OpenAI API key not configured');
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openaiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: "gpt-4",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 2000,
      temperature: 0.1
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to call OpenAI service: HTTP ${response.status} - ${errorText}`);
  }
  
  const data = await response.json();
  if (!data) throw new Error('No response from OpenAI service');
  
  // Extract the response text from OpenAI API format
  let responseText: string;
  if (data.choices && data.choices.length > 0 && data.choices[0].message) {
    responseText = data.choices[0].message.content;
  } else if (data.text) {
    responseText = data.text;
  } else {
    console.error('Unexpected OpenAI response format:', data);
    throw new Error('No response from OpenAI service - unexpected format');
  }
  
  if (!responseText) throw new Error('Empty response from OpenAI service');
  
  try {
    // Parse the response as JSON
    let jsonText = responseText.trim();
    
    // Try to find JSON within the response
    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }
    
    return JSON.parse(jsonText) as Record<string, string>;
  } catch (error) {
    console.error("Failed to parse LLM response:", error);
    console.error("Raw response:", responseText);
    
    // Fallback: create a basic mapping with empty strings
    const fallbackMapping: Record<string, string> = {};
    for (const name of placeholderNames) {
      fallbackMapping[name] = "";
    }
    console.log("Using fallback mapping:", fallbackMapping);
    return fallbackMapping;
  }
}

/**
 * Populate email template with smart placeholders
 */
async function populateEmailTemplate(
  supabaseAdmin: SupabaseClient,
  emailTemplate: { subject: string; body: string },
  consultationId?: string,
  patientId?: string,
  additionalContext?: Record<string, any>
): Promise<{ subject: string; body: string }> {
  
  // Extract smart placeholders from both subject and body
  const subjectPlaceholders = extractSmartPlaceholders(emailTemplate.subject);
  const bodyPlaceholders = extractSmartPlaceholders(emailTemplate.body);
  const allPlaceholders = [...new Set([...subjectPlaceholders, ...bodyPlaceholders])];
  
  console.log('Found smart placeholders:', allPlaceholders);
  
  if (allPlaceholders.length === 0) {
    // No smart placeholders found, return as is
    return emailTemplate;
  }
  
  let populatedValues: Record<string, string> = {};
  
  // If we have consultation data, use LLM to map placeholders
  if (consultationId) {
    try {
      const consultationData = await retrieveConsultationDataForLLM(supabaseAdmin, consultationId);
      populatedValues = await mapConsultationDataToEmailPlaceholders(
        supabaseAdmin,
        consultationData,
        allPlaceholders
      );
    } catch (error) {
      console.error('Error retrieving consultation data or mapping placeholders:', error);
    }
  }
  
  // If we have patient ID but no consultation, get basic patient data
  if (!consultationId && patientId) {
    try {
      const { data: patient, error } = await supabaseAdmin
        .from('patients')
        .select('*')
        .eq('id', patientId)
        .single();
        
      if (!error && patient) {
        const basicPatientData = {
          patientDetails: {
            name: patient.name || '',
            email: patient.email || '',
            phone: patient.phone || '',
            date_of_birth: patient.date_of_birth || '',
            gender: patient.gender || '',
            address: patient.address || '',
          }
        };
        
        populatedValues = await mapConsultationDataToEmailPlaceholders(
          supabaseAdmin,
          basicPatientData,
          allPlaceholders
        );
      }
    } catch (error) {
      console.error('Error retrieving patient data:', error);
    }
  }
  
  // Merge with additional context if provided
  if (additionalContext) {
    populatedValues = { ...populatedValues, ...additionalContext };
  }
  
  // Replace smart placeholders in subject and body
  let populatedSubject = emailTemplate.subject;
  let populatedBody = emailTemplate.body;
  
  for (const [placeholder, value] of Object.entries(populatedValues)) {
    const regex = new RegExp(`\\(\\(${placeholder}\\)\\)`, 'g');
    populatedSubject = populatedSubject.replace(regex, value || '');
    populatedBody = populatedBody.replace(regex, value || '');
  }
  
  return {
    subject: populatedSubject,
    body: populatedBody
  };
}

// Main handler
serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { emailTemplate, consultationId, patientId, additionalContext } = await req.json()
    
    if (!emailTemplate || !emailTemplate.subject || !emailTemplate.body) {
      throw new Error('Email template with subject and body is required')
    }

    // Create Supabase admin client
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )

    // Populate the email template
    const populatedTemplate = await populateEmailTemplate(
      supabaseAdmin,
      emailTemplate,
      consultationId,
      patientId,
      additionalContext
    );

    return new Response(
      JSON.stringify({
        success: true,
        populatedTemplate
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      },
    )
  } catch (error) {
    console.error('Error in smart-email-population:', error)
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      },
    )
  }
})
