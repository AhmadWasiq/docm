import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Generate a clean PDF filename using just the document type
 * @param documentType - The document type/template name (will be cleaned and title-cased)
 * @param extension - Optional file extension (defaults to 'pdf')
 * @returns A clean, simple filename
 */
export function generateUserFriendlyPdfFilename(
  documentType: string,
  extension: string = 'pdf'
): string {
  // Clean and format document type
  const cleanDocumentType = documentType
    .replace(/^pdf_/, '') // Remove pdf_ prefix
    .replace(/_/g, ' ') // Convert underscores to spaces
    .replace(/\b\w/g, l => l.toUpperCase()) // Title case
    .replace(/[^a-zA-Z0-9\s]/g, '') // Remove special chars
    .trim();

  return `${cleanDocumentType}.${extension}`;
}

/**
 * Clean a filename for display purposes - removes timestamps, patient names, etc.
 * @param filename - The raw filename from database
 * @returns A clean, user-friendly filename for display
 */
export function cleanFilenameForDisplay(filename: string): string {
  if (!filename) return 'Document';

  // Remove file extension for processing
  const nameWithoutExt = filename.replace(/\.[^/.]+$/, '');

  // Remove common patterns we don't want to show:
  // - Long numbers (timestamps)
  // - Patient names (assuming they come before the document type)
  // - Dates in YYYY-MM-DD format

  let cleaned = nameWithoutExt
    // Remove long numeric timestamps (10+ digits)
    .replace(/\s+\d{10,}/g, '')
    // Remove dates in YYYY-MM-DD format
    .replace(/\s+\d{4}-\d{2}-\d{2}/g, '')
    // Clean up multiple spaces
    .replace(/\s+/g, ' ')
    // Remove leading/trailing underscores and spaces
    .replace(/^[_-\s]+|[_-\s]+$/g, '')
    // Title case the remaining text
    .replace(/\b\w/g, l => l.toUpperCase());

  // If cleaning removed everything, use a generic name
  if (!cleaned.trim()) {
    cleaned = 'Document';
  }

  return cleaned + '.pdf';
}

/**
 * Clean a template key for display purposes
 * @param templateKey - The raw template key
 * @returns A clean, human-readable template name
 */
export function cleanTemplateKey(templateKey: string): string {
  return templateKey
    .replace(/^pdf_/, '') // Remove pdf_ prefix
    .replace(/_/g, ' ') // Convert underscores to spaces
    .replace(/\b\w/g, l => l.toUpperCase()) // Title case
    .trim();
}
