import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { PlaceholderMapping, PdfPlaceholder } from '@/components/pdf/PdfPlaceholderEditor';

/**
 * Truncate text to fit within field boundaries
 * @param text The text to truncate
 * @param maxWidth Maximum width in pixels
 * @param maxHeight Maximum height in pixels
 * @param fontSize Font size being used
 * @returns Truncated text that fits the field
 */
export function truncateTextToFit(text: string, maxWidth: number, maxHeight: number, fontSize: number): string {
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

interface ConsultationData {
  name: string;
  dateOfBirth: string;
  age: string;
  date: string;
  phone: string;
  email: string;
  address: string;
  reason: string;
  allergies: string;
  medications: string;
  medicalHistory: string;
  familyHistory: string;
  lifestyle: string;
  hairLoss: string;
  previousTreatments: string;
  expectations: string;
  diagnosis: string;
  recommendedTreatment: string;
  followUpDate: string;
  additionalNotes: string;
}

/**
 * Generates a consultation PDF by filling in data on an existing PDF template
 */
export async function generateConsultationPDFFromTemplate(
  templatePdfBytes: ArrayBuffer,
  consultationData: ConsultationData
): Promise<Uint8Array> {
  // Load the existing PDF template
  const pdfDoc = await PDFDocument.load(templatePdfBytes);
  
  // Get the form fields if the PDF has them
  const form = pdfDoc.getForm();
  
  // Try to fill in form fields if they exist
  try {
    // Map consultationData fields to form field names
    // Note: Field names should match those in your PDF template
    const fieldMappings: Record<string, keyof ConsultationData> = {
      'name': 'name',
      'dateOfBirth': 'dateOfBirth',
      'age': 'age',
      'phone': 'phone',
      'email': 'email',
      'address': 'address',
      'reason': 'reason',
      'allergies': 'allergies',
      'medications': 'medications',
      'medicalHistory': 'medicalHistory',
      'familyHistory': 'familyHistory',
      'lifestyle': 'lifestyle',
      'hairLoss': 'hairLoss',
      'previousTreatments': 'previousTreatments',
      'expectations': 'expectations',
      'diagnosis': 'diagnosis',
      'recommendedTreatment': 'recommendedTreatment',
      'followUpDate': 'followUpDate',
      'additionalNotes': 'additionalNotes',
      'date': 'date',
    };
    
    // Fill in each field if it exists in the form
    for (const [fieldName, dataKey] of Object.entries(fieldMappings)) {
      try {
        const field = form.getTextField(fieldName);
        if (field) {
          field.setText(consultationData[dataKey] || 'N/A');
        }
      } catch (e) {
        // Field doesn't exist in the form, skip it
        console.log(`Field ${fieldName} not found in the PDF template`);
      }
    }
    
    // Flatten the form (makes it non-editable)
    form.flatten();
  } catch (e) {
    console.error('Error filling form fields:', e);
    // If there's an error with form fields, the template might not have form fields
    // In this case, we could add text directly to the pages, but that requires knowing
    // the exact coordinates where to place text
  }
  
  // Serialize the PDF to bytes
  return await pdfDoc.save();
}

/**
 * Generates a consultation PDF from scratch (original implementation)
 */
export async function generateConsultationPDF(consultationData: ConsultationData): Promise<Uint8Array> {
  // Create a new PDF document
  const pdfDoc = await PDFDocument.create();
  
  // Add a page to the document
  let page = pdfDoc.addPage([595.28, 841.89]); // A4 size
  
  // Embed the default font
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  
  // Set the font size and line height
  const fontSize = 12;
  const lineHeight = 20;
  let y = 800; // Start from the top
  
  // Add title
  page.drawText('CONSULTATION REPORT', {
    x: 50,
    y,
    size: 18,
    font: boldFont,
    color: rgb(0, 0, 0),
  });
  
  y -= 40;
  
  // Helper function to add a field
  const addField = (label: string, value: string) => {
    page.drawText(`${label}:`, {
      x: 50,
      y,
      size: fontSize,
      font: boldFont,
      color: rgb(0, 0, 0),
    });
    
    page.drawText(value || 'N/A', {
      x: 200,
      y,
      size: fontSize,
      font,
      color: rgb(0, 0, 0),
    });
    
    y -= lineHeight;
    
    // Add a new page if we're running out of space
    if (y < 50) {
      page = pdfDoc.addPage([595.28, 841.89]);
      y = 800;
    }
  };
  
  // Patient Information
  page.drawText('PATIENT INFORMATION', {
    x: 50,
    y,
    size: 14,
    font: boldFont,
    color: rgb(0, 0, 0),
  });
  
  y -= 20;
  
  addField('Name', consultationData.name);
  addField('Date of Birth', consultationData.dateOfBirth);
  addField('Age', consultationData.age);
  addField('Phone', consultationData.phone);
  addField('Email', consultationData.email);
  addField('Address', consultationData.address);
  
  y -= 10;
  
  // Medical History
  page.drawText('MEDICAL HISTORY', {
    x: 50,
    y,
    size: 14,
    font: boldFont,
    color: rgb(0, 0, 0),
  });
  
  y -= 20;
  
  addField('Reason for Consultation', consultationData.reason);
  addField('Allergies', consultationData.allergies);
  addField('Current Medications', consultationData.medications);
  addField('Medical History', consultationData.medicalHistory);
  addField('Family History', consultationData.familyHistory);
  addField('Lifestyle', consultationData.lifestyle);
  
  y -= 10;
  
  // Hair Loss Information
  page.drawText('HAIR LOSS ASSESSMENT', {
    x: 50,
    y,
    size: 14,
    font: boldFont,
    color: rgb(0, 0, 0),
  });
  
  y -= 20;
  
  addField('Hair Loss Description', consultationData.hairLoss);
  addField('Previous Treatments', consultationData.previousTreatments);
  addField('Expectations', consultationData.expectations);
  
  y -= 10;
  
  // Consultation Results
  page.drawText('CONSULTATION RESULTS', {
    x: 50,
    y,
    size: 14,
    font: boldFont,
    color: rgb(0, 0, 0),
  });
  
  y -= 20;
  
  addField('Diagnosis', consultationData.diagnosis);
  addField('Recommended Treatment', consultationData.recommendedTreatment);
  addField('Follow-up Date', consultationData.followUpDate);
  addField('Additional Notes', consultationData.additionalNotes);
  
  y -= 20;
  
  // Footer with date of the consultation
  page.drawText(`Consultation Date: ${consultationData.date}`, {
    x: 50,
    y: 50,
    size: fontSize,
    font: boldFont,
    color: rgb(0, 0, 0),
  });
  
  // Serialize the PDF to bytes
  return await pdfDoc.save();
}

/**
 * Loads a PDF template file
 */
export async function loadPDFTemplate(templatePath: string): Promise<ArrayBuffer> {
  const response = await fetch(templatePath);
  if (!response.ok) {
    throw new Error(`Failed to load PDF template: ${response.statusText}`);
  }
  return await response.arrayBuffer();
}

/**
 * Downloads a PDF file
 */
export async function downloadPDF(pdfBytes: Uint8Array, filename: string): Promise<void> {
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'consultation.pdf';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Fills a PDF with data using coordinate-based placeholders
 * @param pdfBytes The original PDF file bytes
 * @param mapping The placeholder mapping with coordinates
 * @param data The data to fill into the PDF
 * @returns The filled PDF as a Blob
 */
export async function fillPdfWithCoordinates(
  pdfBytes: ArrayBuffer,
  mapping: PlaceholderMapping,
  data: Record<string, string>
): Promise<Blob> {
  console.log('Starting PDF filling with placeholders:', mapping);
  
  // Load the PDF document
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const pages = pdfDoc.getPages();
  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // CRITICAL: Editor coordinate system constants - MUST match PdfFieldEditor exactly
  // COORDINATE SYSTEM: PdfFieldEditor uses baseScale 1.4 and scales coordinates down by 1.4
  // So coordinates are already in PDF space when saved
  
  // Process each placeholder
  for (const placeholder of mapping.placeholders) {
    const value = data[placeholder.name] || '';
    
    if (!value) continue;
    
    // Get the page (adjust for 0-based index)
    const pageIndex = placeholder.page - 1;
    if (pageIndex < 0 || pageIndex >= pages.length) continue;
    
    const page = pages[pageIndex];
    
    // Get exact page dimensions from PDF
    const pageWidth = page.getWidth();
    const pageHeight = page.getHeight();

    // COORDINATE CONVERSION: PdfFieldEditor stores coordinates that were scaled down by 1.4
    // We use them directly as PDF coordinates (they're already in PDF space)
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
    
    // Draw debug rectangle to show the exact placeholder bounds (uncomment for debugging)
    /*
    page.drawRectangle({
      x: finalX,
      y: pageHeight - pdfY - pdfHeight,
      width: pdfWidth,
      height: pdfHeight,
      borderColor: rgb(0, 0, 1),
      borderWidth: 1,
      opacity: 0.1
    });
    */
  }

  // Save the modified PDF with no compression to ensure visual fidelity
  const modifiedPdfBytes = await pdfDoc.save({
    useObjectStreams: false, // Disable compression for better fidelity
  });
  
  // Convert to Blob
  return new Blob([modifiedPdfBytes], { type: 'application/pdf' });
}

/**
 * Gets placeholder names from a mapping
 * @param mapping The placeholder mapping
 * @returns Array of placeholder names
 */
export function getPlaceholderNames(mapping: PlaceholderMapping): string[] {
  return mapping.placeholders.map(p => p.name);
}

/**
 * Generates sample data for testing
 * @param mapping The placeholder mapping
 * @returns Object with sample data for each placeholder
 */
export function generateSampleData(mapping: PlaceholderMapping): Record<string, string> {
  const data: Record<string, string> = {};
  
  mapping.placeholders.forEach(p => {
    data[p.name] = `Sample ${p.name}`;
  });
  
  return data;
}

/**
 * Creates a placeholder preview with highlighted areas
 * @param pdfBytes The original PDF file bytes
 * @param mapping The placeholder mapping with coordinates
 * @returns The preview PDF as a Blob
 */
export async function createPlaceholderPreview(
  pdfBytes: ArrayBuffer,
  mapping: PlaceholderMapping
): Promise<Blob> {
  // Load the PDF document
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const pages = pdfDoc.getPages();
  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // COORDINATE SYSTEM: PdfFieldEditor uses baseScale 1.4 and scales coordinates down by 1.4
  // So coordinates are already in PDF space when saved

  // Process each placeholder
  for (const placeholder of mapping.placeholders) {
    // Get the page (adjust for 0-based index)
    const pageIndex = placeholder.page - 1;
    if (pageIndex < 0 || pageIndex >= pages.length) continue;

    const page = pages[pageIndex];

    // COORDINATE CONVERSION: PdfFieldEditor stores coordinates that were scaled down by 1.4
    // We use them directly as PDF coordinates (they're already in PDF space)
    const pdfX = placeholder.x;
    const pdfY = placeholder.y;
    const pdfWidth = placeholder.width;
    const pdfHeight = placeholder.height;

    // Draw a highlight rectangle
    page.drawRectangle({
      x: pdfX,
      y: page.getHeight() - pdfY - pdfHeight, // Adjust Y coordinate
      width: pdfWidth,
      height: pdfHeight,
      color: rgb(1, 0.8, 0), // Yellow highlight
      opacity: 0.2,
      borderColor: rgb(1, 0.8, 0),
      borderWidth: 1
    });

    // Draw the placeholder name
    page.drawText(`{{${placeholder.name}}}`, {
      x: pdfX,
      y: page.getHeight() - pdfY, // Adjust Y coordinate
      size: 10,
      font: helveticaFont,
      color: rgb(0, 0, 0.8) // Blue color
    });
  }

  // Save the modified PDF
  const modifiedPdfBytes = await pdfDoc.save();
  
  // Convert to Blob
  return new Blob([modifiedPdfBytes], { type: 'application/pdf' });
} 