/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.42.7';
import { PDFDocument, rgb, StandardFonts } from 'https://esm.sh/pdf-lib@1.17.1';

// Define CORS headers directly in the file instead of importing
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

console.log('fill-pdf-templates function booting up!');

// Type for the placeholder information
interface PdfPlaceholder {
  id: string;
  name: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

// Type for placeholder mapping
interface PlaceholderMapping {
  fileId: string;
  placeholders: PdfPlaceholder[];
}

// Type for the expected request payload
interface RequestPayload {
  consultationId: string;
  templateIds: string[];
  patientId?: string; // Optional, can be extracted from consultation
  userId?: string;    // Optional, can be extracted from consultation
  updateExisting?: boolean; // Whether to update an existing document
  existingDocumentId?: string; // ID of existing document to update
  customFieldValues?: Record<string, string>; // Custom field values to use instead of AI extraction
}

/**
 * Truncate text to fit within field boundaries
 * @param text The text to truncate
 * @param maxWidth Maximum width in pixels
 * @param maxHeight Maximum height in pixels
 * @param fontSize Font size being used
 * @returns Truncated text that fits the field
 */
function truncateTextToFit(text: string, maxWidth: number, maxHeight: number, fontSize: number): string {
  if (!text) return text;

  // Estimate characters that can fit
  const avgCharWidth = fontSize * 0.6; // Helvetica average character width
  const lineHeight = fontSize * 1.2; // Line height with spacing
  const maxLines = Math.floor(maxHeight / lineHeight);
  const maxCharsPerLine = Math.floor(maxWidth / avgCharWidth);
  const totalMaxChars = maxCharsPerLine * maxLines;

  if (text.length <= totalMaxChars) return text;

  // Try to truncate at word boundaries first
  const words = text.split(' ');
  let result = '';
  let charCount = 0;

  for (const word of words) {
    const testText = result + (result ? ' ' : '') + word;
    if (charCount + testText.length <= totalMaxChars - 3) { // Leave space for "..."
      result = testText;
      charCount = testText.length;
    } else {
      break;
    }
  }

  if (result) {
    return result + (result.length < text.length ? '...' : '');
  }

  // If single long word, hard truncate
  return text.substring(0, totalMaxChars - 3) + '...';
}

/**
 * Fill PDF with data using coordinate-based placeholders
 * @param pdfBytes The original PDF file bytes
 * @param mapping The placeholder mapping with coordinates
 * @param data The data to fill into the PDF
 * @returns The filled PDF as Uint8Array
 */
async function fillPdfWithCoordinates(
  pdfBytes: Uint8Array,
  mapping: PlaceholderMapping,
  data: Record<string, string>
): Promise<Uint8Array> {
  console.log('Starting PDF filling with placeholders:', mapping.placeholders.length);
  
  // Load the PDF document
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const pages = pdfDoc.getPages();
  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // CRITICAL: Editor coordinate system constants - MUST match PdfFieldEditor exactly
  // COORDINATE SYSTEM: PdfFieldEditor uses baseScale 1.4 and scales coordinates down by 1.4
  // So we need to convert back from the stored coordinates to actual PDF coordinates
  const EDITOR_BASE_SCALE = 1.4; // Same as PdfFieldEditor baseScale
  
  // Process each placeholder
  for (const placeholder of mapping.placeholders) {
    const value = data[placeholder.name] || '';
    
    console.log(`Processing placeholder "${placeholder.name}" with value "${value}" on page ${placeholder.page}`);
    
    if (!value) {
      console.log(`Skipping placeholder "${placeholder.name}" - no value provided`);
      continue;
    }
    
    // Get the page (adjusting from 1-indexed to 0-indexed)
    const pageIndex = placeholder.page - 1; // Convert from 1-based to 0-based
    if (pageIndex < 0 || pageIndex >= pages.length) {
      console.log(`Skipping placeholder "${placeholder.name}" - invalid page index ${pageIndex} (total pages: ${pages.length})`);
      continue;
    }
    
    const page = pages[pageIndex];
    
    // Get exact page dimensions from PDF
    const pageWidth = page.getWidth();
    const pageHeight = page.getHeight();
    
    // COORDINATE CONVERSION: PdfFieldEditor stores coordinates that were scaled down by 1.4
    // We need to use them directly as PDF coordinates (they're already in PDF space)
    const pdfX = placeholder.x;
    const pdfY = placeholder.y;
    const pdfWidth = placeholder.width;
    const pdfHeight = placeholder.height;
    
    console.log(`COORDINATE MAPPING: Editor coords (${placeholder.x}, ${placeholder.y}) -> PDF coords (${pdfX}, ${pdfY})`);
    
    // Calculate position for text with accurate alignment
    const fontSize = Math.max(8, Math.min(14, pdfHeight * 0.8)); // Dynamic font size based on field height

    // CRITICAL FIX: Truncate text to fit field boundaries before placing
    const truncatedValue = truncateTextToFit(value, pdfWidth, pdfHeight, fontSize);

    console.log(`ORIGINAL TEXT: "${value}" (${value.length} chars)`);
    console.log(`TRUNCATED TEXT: "${truncatedValue}" (${truncatedValue.length} chars)`);

    // Left-align the text horizontally within the field
    const finalX = pdfX; // Start text at the left edge of the field

    // Calculate Y position so the bottom of the text aligns with the bottom of the field
    // The text baseline is at the bottom of the characters, so we add a small offset
    const bottomAlignmentOffset = fontSize * 0.1; // Small offset to align bottom of text with field bottom
    const finalY = pageHeight - pdfY - pdfHeight + bottomAlignmentOffset;

    console.log(`FINAL PLACEMENT: "${truncatedValue}" at PDF coordinates (${finalX}, ${finalY}) with font size ${fontSize}`);
    console.log(`Field dimensions: ${pdfWidth}x${pdfHeight}`);

    // Apply text with precise positioning - left-aligned horizontally, bottom-aligned
    page.drawText(truncatedValue, {
      x: finalX,
      y: finalY,
      size: fontSize,
      font: helveticaFont,
      color: rgb(0, 0, 0),
      maxWidth: pdfWidth, // Ensure text doesn't exceed field width
      lineHeight: 1.1, // Tighter line height for better field fitting
    });
    
    console.log(`Successfully placed text "${value}" for placeholder "${placeholder.name}"`);
  }

  console.log(`Finished processing ${mapping.placeholders.length} placeholders`);

  // Save the modified PDF with optimal settings for coordinate accuracy
  const modifiedPdfBytes = await pdfDoc.save({
    useObjectStreams: false, // Disable compression for better coordinate fidelity
    updateFieldAppearances: false, // Don't modify field appearances
  });
  
  return modifiedPdfBytes;
}

/**
 * Retrieve and structure consultation data for LLM processing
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
 * Get placeholders for a specific PDF template
 */
async function getPlaceholdersForPdf(supabaseAdmin: SupabaseClient, fileId: string) {
  // Get the placeholder mapping for the specified PDF from the document_templates table
  const { data, error } = await supabaseAdmin
    .from('document_templates')
    .select('placeholder_mapping')
    .eq('id', fileId)
    .single();

  if (error) throw new Error(`Failed to fetch placeholder mapping: ${error.message}`);
  if (!data || !data.placeholder_mapping) throw new Error(`No placeholder mapping found for file ${fileId}`);

  const mapping = data.placeholder_mapping as PlaceholderMapping;
  return mapping;
}

/**
 * Infer field type from placeholder name
 */
function inferFieldType(fieldName: string): string {
  const name = fieldName.toLowerCase();

  // Date fields
  if (name.includes('date') || name.includes('naissance') || name.includes('consultation')) {
    return 'date';
  }

  // Contact fields
  if (name.includes('phone') || name.includes('telephone') || name.includes('téléphone')) {
    return 'phone';
  }

  if (name.includes('email') || name.includes('mail')) {
    return 'email';
  }

  // Name fields
  if (name.includes('nom') || name.includes('prenom') || name.includes('name') || name.includes('patient')) {
    return 'name';
  }

  // Address fields
  if (name.includes('address') || name.includes('adresse') || name.includes('ville') || name.includes('cp')) {
    return 'address';
  }

  // Medical fields
  if (name.includes('diagnostic') || name.includes('traitement') || name.includes('medicament') ||
      name.includes('antecedent') || name.includes('symptome') || name.includes('examen')) {
    return 'medical';
  }

  // Long text fields
  if (name.includes('notes') || name.includes('commentaire') || name.includes('observation') ||
      name.includes('historique') || name.includes('description')) {
    return 'textarea';
  }

  // Default
  return 'text';
}

/**
 * Use LLM to map consultation data to placeholder names with enhanced field awareness
 */
async function mapConsultationDataToPlaceholders(
  supabaseAdmin: SupabaseClient,
  consultationData: any,
  placeholderNames: string[],
  fileId: string
): Promise<Record<string, string>> {

  // Get field dimensions from the PDF template
  let fieldConstraints = {};
  try {
    const mapping = await getPlaceholdersForPdf(supabaseAdmin, fileId);
    fieldConstraints = mapping.placeholders.reduce((acc, field) => {
      // Estimate character limits based on field dimensions (rough approximation)
      const estimatedChars = Math.floor((field.width / 6) * (field.height / 12));
      acc[field.name] = {
        width: field.width,
        height: field.height,
        estimatedMaxChars: estimatedChars,
        type: inferFieldType(field.name)
      };
      return acc;
    }, {});
  } catch (error) {
    console.log('Could not load field constraints, using defaults');
  }

  // Create the enhanced prompt for the LLM
  const prompt = `
You are a specialized French medical data extraction system for PDF document generation. Your task is to map consultation data to user-defined PDF placeholders while respecting field constraints and French medical standards.

CONSULTATION DATA:
${JSON.stringify(consultationData, null, 2)}

PLACEHOLDER FIELDS WITH CONSTRAINTS:
${Object.entries(fieldConstraints).map(([name, constraints]: [string, any]) =>
  `${name}: Max ~${constraints.estimatedMaxChars} characters (${constraints.width}x${constraints.height}px, type: ${constraints.type})`
).join('\n')}

CRITICAL MEDICAL & FORMATTING REQUIREMENTS:

1. **LANGUAGE & MEDICAL CONTEXT:**
   - Use French for all medical terms and formatting
   - Apply standard French medical abbreviations when appropriate
   - Maintain clinical accuracy and medical terminology precision
   - Handle sensitive medical information with appropriate discretion

2. **FIELD CONSTRAINTS & TEXT LENGTH:**
   - RESPECT character limits for each field - summarize or truncate as needed
   - Prioritize the most important information when space is limited
   - Use abbreviations only when they don't compromise medical accuracy
   - Break long text appropriately at word boundaries

3. **DATA TYPE VALIDATION & FORMATTING:**
   - Dates: Format as JJ/MM/AAAA (e.g., 15/03/2024)
   - Phone: French format (06.12.34.56.78 or +33 6 12 34 56 78)
   - Email: Valid format with proper lowercase
   - Names: Proper French capitalization (e.g., "Jean-Pierre Dubois")
   - Addresses: Standard French address format
   - Numbers: Use French decimal separator (comma instead of period)

4. **MEDICAL DATA HANDLING:**
   - Extract from transcription, diagnosis, treatment_plan, and notes fields
   - Prioritize structured data over free-text when available
   - Handle medical abbreviations correctly (e.g., "HTA" for hypertension)
   - Preserve medical context and clinical relevance

5. **EXTRACTION CONFIDENCE:**
   - Only extract information you're confident about
   - Use empty strings for truly unavailable data
   - Don't make assumptions or fabricate information
   - Flag uncertain extractions with appropriate notes

INSTRUCTIONS:
1. Analyze each placeholder name to understand its semantic meaning
2. Find the corresponding information in the consultation data
3. RESPECT field size constraints - summarize/truncate as needed
4. Format data according to French medical standards
5. Provide exact text that will fit within field boundaries
6. If information is unavailable, leave the field blank (provide an empty string "")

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
    // Sometimes OpenAI includes extra text, so try to extract JSON from the response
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
    
    // Fallback: create a basic mapping with empty strings instead of placeholder text
    const fallbackMapping: Record<string, string> = {};
    for (const name of placeholderNames) {
      fallbackMapping[name] = "";
    }
    console.log("Using fallback mapping:", fallbackMapping);
    return fallbackMapping;
  }
}

/**
 * Handle ambiguous mappings by trying a more specific prompt with field constraints
 */
async function handleAmbiguousMappings(
  supabaseAdmin: SupabaseClient,
  consultationData: any,
  placeholderNames: string[],
  initialMapping: Record<string, string>,
  fileId: string
): Promise<Record<string, string>> {
  // Identify placeholders with low confidence or missing data
  const uncertainPlaceholders: string[] = [];
  const mapping = { ...initialMapping };

  // Check for empty or obviously incorrect values
  for (const [placeholder, value] of Object.entries(mapping)) {
    if (!value || value === "N/A" || value === "") {
      uncertainPlaceholders.push(placeholder);
    }
  }

  if (uncertainPlaceholders.length === 0) {
    return mapping;
  }

  // Get field constraints for the uncertain placeholders
  let fieldConstraints = {};
  try {
    const fullMapping = await getPlaceholdersForPdf(supabaseAdmin, fileId);
    fieldConstraints = fullMapping.placeholders
      .filter(field => uncertainPlaceholders.includes(field.name))
      .reduce((acc, field) => {
        const estimatedChars = Math.floor((field.width / 6) * (field.height / 12));
        acc[field.name] = {
          width: field.width,
          height: field.height,
          estimatedMaxChars: estimatedChars,
          type: inferFieldType(field.name)
        };
        return acc;
      }, {});
  } catch (error) {
    console.log('Could not load field constraints for ambiguous mappings');
  }

  // Try a more specific prompt for uncertain placeholders
  const detailedPrompt = `
You are a specialized French medical data extraction system. The initial mapping has identified these placeholders as uncertain:
${uncertainPlaceholders.join(', ')}

Please try again with more context to find values for these specific placeholders while respecting French medical standards and field constraints.

CONSULTATION DATA:
${JSON.stringify(consultationData, null, 2)}

UNCERTAIN PLACEHOLDER CONSTRAINTS:
${Object.entries(fieldConstraints).map(([name, constraints]: [string, any]) =>
  `${name}: Max ~${constraints.estimatedMaxChars} characters (${constraints.width}x${constraints.height}px, type: ${constraints.type})`
).join('\n')}

CRITICAL REQUIREMENTS FOR UNCERTAIN FIELDS:

1. **FRENCH MEDICAL STANDARDS:**
   - Use proper French medical terminology and abbreviations
   - Format dates as JJ/MM/AAAA (e.g., 15/03/2024)
   - Use French phone format (06.12.34.56.78)
   - Apply proper French capitalization for names

2. **FIELD CONSTRAINTS:**
   - RESPECT character limits - summarize if needed
   - Prioritize most clinically relevant information
   - Use medically appropriate abbreviations when space is limited

3. **DATA EXTRACTION:**
   - Search ALL fields: transcription, diagnosis, treatment_plan, notes, patient data
   - Look for implicit information that might not be explicitly stated
   - Consider medical context and clinical implications

INSTRUCTIONS:
1. Focus only on the uncertain placeholders listed above
2. Search deeply in all fields of the consultation data
3. RESPECT field size constraints and French formatting standards
4. If you find a value with reasonable confidence, provide it
5. If you still cannot find a suitable value, leave the field blank (provide an empty string "")
6. Explain your reasoning briefly for each placeholder

Return a JSON object with these placeholders as keys and your best extractions as values.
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
      messages: [{ role: "user", content: detailedPrompt }],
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
    // Parse the response and update the original mapping
    // Sometimes OpenAI includes extra text, so try to extract JSON from the response
    let jsonText = responseText.trim();
    
    // Try to find JSON within the response
    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }
    
    const refinedMapping = JSON.parse(jsonText) as Record<string, string>;
    return { ...mapping, ...refinedMapping };
  } catch (error) {
    console.error("Failed to parse refined mapping:", error);
    console.error("Raw response:", responseText);
    console.log("Returning original mapping due to parsing error");
    return mapping; // Return original mapping if refinement fails
  }
}

/**
 * Generate a populated PDF with the extracted data
 */
async function generatePopulatedPdf(
  supabaseAdmin: SupabaseClient,
  fileId: string,
  data: Record<string, string>,
  outputFilename: string
): Promise<string> { // Returns storage path
  try {
    // Get the template record
    const { data: template, error: templateError } = await supabaseAdmin
      .from('document_templates')
      .select('template_key, name, storage_path, template_type')
      .eq('id', fileId)
      .single();
      
    if (templateError) throw new Error(`Failed to fetch template: ${templateError.message}`);
    if (!template || !template.storage_path) throw new Error('Template not found or has no storage path');
    if (template.template_type !== 'pdf') throw new Error('Template is not a PDF');

    // Get the placeholder mapping for the PDF
    const mapping = await getPlaceholdersForPdf(supabaseAdmin, fileId);

    // Download the PDF file
    const { data: fileData, error: fileError } = await supabaseAdmin.storage
      .from('templates')
      .download(template.storage_path);
    
    if (fileError) throw new Error(`Failed to download template PDF: ${fileError.message}`);

    // Fill the PDF with data based on the placeholder mapping
    const filledPdfBytes = await fillPdfWithCoordinates(
      new Uint8Array(await fileData.arrayBuffer()),
      mapping,
      data
    );

    // Upload the filled PDF to storage
    const path = `filled_pdfs/${outputFilename}`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from('documents')
      .upload(path, filledPdfBytes, {
        contentType: 'application/pdf',
        upsert: true
      });
      
    if (uploadError) throw new Error(`Failed to upload filled PDF: ${uploadError.message}`);

    return path;
  } catch (error) {
    console.error('Error generating populated PDF:', error);
    throw error;
  }
}

/**
 * Main function for intelligent PDF population workflow
 */
async function intelligentPdfPopulation(
  supabaseAdmin: SupabaseClient,
  consultationId: string,
  templateFileId: string,
  patientId: string,
  userId: string,
  options?: {
    updateExisting?: boolean;
    existingDocumentId?: string;
    customFieldValues?: Record<string, string>;
  }
): Promise<{ document_id: string; access_token: string; filename: string }> {
  try {
    // 1. Get patient data for filename generation
    const { data: consultation, error: consultationError } = await supabaseAdmin
      .from('consultations')
      .select('patients(name)')
      .eq('id', consultationId)
      .single();

    if (consultationError) throw new Error(`Failed to fetch consultation: ${consultationError.message}`);
    const patientName = consultation.patients?.name || 'UnknownPatient';

    // 3. Get placeholder mapping from the PDF template
    const mapping = await getPlaceholdersForPdf(supabaseAdmin, templateFileId);
    const placeholderNames = mapping.placeholders.map(p => p.name);

    let placeholderData: Record<string, string>;

    // 4. Use custom field values if provided, otherwise use AI generation
    if (options?.customFieldValues && Object.keys(options.customFieldValues).length > 0) {
      // Use custom field values provided by the user
      placeholderData = options.customFieldValues;

      // Ensure all placeholder names have values (use empty string for missing ones)
      placeholderNames.forEach(name => {
        if (!(name in placeholderData)) {
          placeholderData[name] = '';
        }
      });
    } else {
      // Use AI generation for field values
      // 2a. Retrieve consultation data
      const consultationData = await retrieveConsultationDataForLLM(supabaseAdmin, consultationId);

      // 2b. Use LLM to map consultation data to placeholders
      placeholderData = await mapConsultationDataToPlaceholders(
        supabaseAdmin,
        consultationData,
        placeholderNames,
        templateFileId
      );

      // 2c. Handle uncertain mappings
      placeholderData = await handleAmbiguousMappings(
        supabaseAdmin,
        consultationData,
        placeholderNames,
        placeholderData,
        templateFileId
      );
    }
    
    // 5. Get template details
    const { data: template, error: templateError } = await supabaseAdmin
      .from('document_templates')
      .select('template_key, name')
      .eq('id', templateFileId)
      .single();

    if (templateError) throw new Error(`Failed to fetch template details: ${templateError.message}`);
    if (!template) throw new Error(`Template not found: ${templateFileId}`);

    let documentId: string;
    let accessToken: string;
    let filename: string;
    let storagePath: string;

    if (options?.updateExisting && options?.existingDocumentId) {
      // Update existing document
      console.log(`Updating existing document: ${options.existingDocumentId}`);

      // Get existing document details
      const { data: existingDoc, error: fetchError } = await supabaseAdmin
        .from('generated_documents')
        .select('filename, access_token, storage_path')
        .eq('id', options.existingDocumentId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch existing document: ${fetchError.message}`);
      if (!existingDoc) throw new Error('Existing document not found');

      // Use existing filename or generate clean document name
      if (!existingDoc.filename) {
        const templateKey = template.template_key || 'doc';
        const documentType = (templateKey || 'Document').replace(/^pdf_/, '').replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()).replace(/[^a-zA-Z0-9\s]/g, '').trim();
        filename = `${documentType}.pdf`;
      } else {
        filename = existingDoc.filename;
      }
      accessToken = existingDoc.access_token || crypto.randomUUID();
      documentId = options.existingDocumentId;

      // Generate the updated PDF
      storagePath = await generatePopulatedPdf(
        supabaseAdmin,
        templateFileId,
        placeholderData,
        filename
      );

      // Update the existing document record
      const { error: updateError } = await supabaseAdmin
        .from('generated_documents')
        .update({
          template_data: placeholderData,
          filename: filename,
          status: 'generated',
          access_token: accessToken,
          storage_path: storagePath,
          updated_at: new Date().toISOString()
        })
        .eq('id', documentId);

      if (updateError) throw new Error(`Failed to update document record: ${updateError.message}`);

      console.log(`Updated document record with ID: ${documentId} for template: ${templateFileId}`);
    } else {
      // Create new document
      console.log(`Creating new document for template: ${templateFileId}`);

      // 6. Generate a unique access token and filename
      accessToken = crypto.randomUUID();
      const templateKey = template.template_key || 'doc';
      const documentType = (templateKey || 'Document').replace(/^pdf_/, '').replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()).replace(/[^a-zA-Z0-9\s]/g, '').trim();
      filename = `${documentType}.pdf`;

      // 7. Generate the filled PDF
      storagePath = await generatePopulatedPdf(
        supabaseAdmin,
        templateFileId,
        placeholderData,
        filename
      );

      // 8. Insert record for the generated document
      const { data: insertedDoc, error: insertError } = await supabaseAdmin
        .from('generated_documents')
        .insert({
          patient_id: patientId,
          consultation_id: consultationId,
          user_id: userId,
          document_type: templateKey,
          template_data: placeholderData,
          filename: filename,
          status: 'generated',
          access_token: accessToken,
          template_id: templateFileId,
          storage_path: storagePath
        })
        .select('id')
        .single();

      if (insertError) throw new Error(`Failed to insert document record: ${insertError.message}`);
      if (!insertedDoc) throw new Error('Failed to get inserted document ID');

      documentId = insertedDoc.id;
      console.log(`Inserted document record with ID: ${documentId} for template: ${templateFileId}`);
    }

    return {
      document_id: documentId,
      access_token: accessToken,
      filename: filename
    };
    
  } catch (error) {
    console.error("Error in intelligent PDF population:", error);
    throw error;
  }
}

// Main handler
serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Only accept POST requests
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Parse the request body
    const payload: RequestPayload = await req.json();
    const { consultationId, templateIds, patientId, userId, updateExisting, existingDocumentId, customFieldValues } = payload;

    // Validate required fields
    if (!consultationId) {
      return new Response(JSON.stringify({ error: 'Missing consultationId parameter' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (!templateIds || !Array.isArray(templateIds) || templateIds.length === 0) {
      return new Response(JSON.stringify({ error: 'Missing or invalid templateIds parameter' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Validate updateExisting parameters
    if (updateExisting && !existingDocumentId) {
      return new Response(JSON.stringify({ error: 'existingDocumentId is required when updateExisting is true' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    console.log(`Processing PDF templates for consultation ${consultationId}`);
    
    // Create Supabase client with admin privileges
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { global: { headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` } } }
    );

    // Get consultation to extract patient_id and user_id if not provided
    if (!patientId || !userId) {
      const { data: consultation, error } = await supabaseAdmin
        .from('consultations')
        .select('patient_id, created_by')
        .eq('id', consultationId)
        .single();
        
      if (error) throw new Error(`Failed to fetch consultation: ${error.message}`);
      if (!consultation) throw new Error(`Consultation not found: ${consultationId}`);
      
      // Use provided values or fall back to consultation values
      const finalPatientId = patientId || consultation.patient_id;
      const finalUserId = userId || consultation.created_by;
      
      if (!finalPatientId) throw new Error('No patient ID found');
      if (!finalUserId) throw new Error('No user ID found');
    }

    // Process each template and generate filled PDFs
    const results = [];
    
    for (const templateId of templateIds) {
      console.log(`Processing template ${templateId}`);
      
      try {
        const result = await intelligentPdfPopulation(
          supabaseAdmin,
          consultationId,
          templateId,
          patientId || (await supabaseAdmin.from('consultations').select('patient_id').eq('id', consultationId).single()).data?.patient_id,
          userId || (await supabaseAdmin.from('consultations').select('created_by').eq('id', consultationId).single()).data?.created_by,
          updateExisting ? {
            updateExisting,
            existingDocumentId,
            customFieldValues
          } : undefined
        );
        
        results.push({
          template_id: templateId,
          ...result,
          success: true
        });
      } catch (error) {
        console.error(`Error processing template ${templateId}:`, error);
        
        results.push({
          template_id: templateId,
          success: false,
          error: error.message
        });
      }
    }

    // Return the results
    return new Response(JSON.stringify({ 
      success: results.some(r => r.success),
      filled_documents: results
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Error in fill-pdf-templates function:', error);
    
    return new Response(JSON.stringify({ 
      error: error.message || 'An unknown error occurred' 
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}); 