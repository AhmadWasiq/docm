import { useState, useEffect, useRef, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, AlertCircle, Printer, FileIcon, CheckCircle } from 'lucide-react';
import type { Database } from '@/types/database.types';
import { supabase } from '@/integrations/supabase/client'; // Import supabase client
import supabaseService from '@/services/api/supabaseService'; // Import supabaseService
// Correct import for CommonJS default export in ESM
import SignatureCanvas from 'react-signature-canvas'; 
const SigCanvas = (SignatureCanvas as any).default ?? SignatureCanvas;

// Utility function to extract portal token from current location
function getPortalTokenFromLocation(): string | null {
  // Check URL path for patient portal token
  const pathMatch = window.location.pathname.match(/\/patient-portal\/([^\/]+)/);
  if (pathMatch) {
    return pathMatch[1];
  }
  
  // Check URL search params
  const urlParams = new URLSearchParams(window.location.search);
  const portalToken = urlParams.get('portal_token') || urlParams.get('token');
  
  return portalToken;
}
import { toast } from "sonner"; // Import toast for feedback
import html2pdf from 'html2pdf.js'; // Import html2pdf
import { BlurredDialog } from "@/components/ui/blurred-dialog";

// Use a type that is compatible with GeneratedDocumentRowForState from Documents.tsx
type ViewerDocumentType = Database["public"]["Tables"]["generated_documents"]["Row"] & {
  patients?: Partial<Database["public"]["Tables"]["patients"]["Row"]> | { name?: string | null } | null;
  isRawPdf?: boolean;
  actualStoragePath?: string | null;
  template_type?: string; 
  template_id?: string; // Ensure template_id is part of the type if used for fetching HTML
};

// Define type for Clinic Settings Row
type ClinicSettingsRow = Database["public"]["Tables"]["clinic_settings"]["Row"];

interface DocumentViewerModalProps {
  document: ViewerDocumentType | null;
  isOpen: boolean;
  onClose: () => void;
  onSigned?: (signatureDataUrl: string) => void; // Optional: Accept signature data URL
  readOnly?: boolean; // Add readOnly prop
  onPrint?: () => void; // Add optional print handler
}

// Reusable fillTemplate function (Cleaned up)
const fillTemplate = (html: string, data: Record<string, any> | null): string => {
    if (!data) return html;
    // Normalize whitespace
    let filledHtml = html.replace(/[\s\u00A0]+/g, ' '); 
    
    // --- REMOVE EXTREME TEST --- 
    // console.log("EXTREME TEST: HTML before doctorName replace:", filledHtml.substring(0, 500));
    // filledHtml = filledHtml.replace("[doctorName]", "TEST_DOCTOR_NAME_REPLACED");
    // console.log("EXTREME TEST: HTML after doctorName replace:", filledHtml.substring(0, 500));
    // --- END EXTREME TEST ---

    console.log('--- Starting fillTemplate ---'); // Add start marker
    console.log('Initial HTML length:', filledHtml.length);
    // Iterate through data keys and replace [key] placeholders
    for (const key in data) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
            const value = data[key];
            const placeholder = `[${key}]`;
            const replacementValue = (value !== undefined && value !== null) ? String(value) : '';
            const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // Escape potential special regex chars in the key itself
            const regex = new RegExp('\\\[' + escapedKey + '\\\]', 'gi'); // Use 'gi' flags

            // --- DETAILED LOGGING --- 
            const placeholderForCheck = `[${key}]`; // Literal placeholder for includes check
            const existsBeforeReplace = filledHtml.toLowerCase().includes(placeholderForCheck.toLowerCase());
            // console.log(`[fillTemplate Debug] Processing key: "${key}"`);
            // console.log(`  - Placeholder: "${placeholder}" (Literal, case-sensitive)`);
            // console.log(`  - Escaped Key: "${escapedKey}"`);
            // console.log(`  - Regex: ${regex}`);
            // console.log(`  - Replacement Value: "${replacementValue}"`);
            // console.log(`  - Exists in HTML (case-insensitive) before replace? ${existsBeforeReplace}`);
            // --- END DETAILED LOGGING ---
            
            const newHtml = filledHtml.replace(regex, replacementValue); 
            
            if (newHtml !== filledHtml) { 
                // console.log(`  ✅ SUCCESS: Replaced "${placeholder}" with "${replacementValue}" (HTML length now: ${newHtml.length})`);
                filledHtml = newHtml;
            } else {
                // Only log if the literal check indicated it *should* have been found
                if (existsBeforeReplace) {
                    // console.warn(`  ⚠️ FAILED: Regex replacement failed for "${placeholder}", even though literal check passed.`);
                } else {
                    // console.log(`  ℹ️ INFO: Placeholder "${placeholder}" (case-insensitive) not found. Skipping.`);
                }
            }
        }
    }
   
    console.log('--- Finished fillTemplate ---'); // Add end marker
    return filledHtml;
};

export function DocumentViewerModal({ document: docProp, isOpen: isOpenProp, onClose, onSigned, readOnly = false, onPrint }: DocumentViewerModalProps) {
  const [templateHtml, setTemplateHtml] = useState<string | null>(null);
  const [filledContent, setFilledContent] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clinicSettings, setClinicSettings] = useState<ClinicSettingsRow | null>(null); // State for settings
  const [isSigning, setIsSigning] = useState(false); // State for signing process
  const sigPadRef = useRef<SignatureCanvas>(null); // Ref for signature pad - use original type
  const [isDownloading, setIsDownloading] = useState(false); // Add downloading state
  // Add state for PDF URL
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  // Add state to track template type
  const [isTemplateHTML, setIsTemplateHTML] = useState<boolean>(true);
  const sigContainerRef = useRef<HTMLDivElement>(null);

  // Use props in effects by referencing them directly or assigning to local const
  const currentDocument = docProp;
  const modalIsOpen = isOpenProp;

  // Derived state: does this document require signing and is it unsigned?
  const requiresSignature = currentDocument?.document_type?.startsWith('consentement');
  const isSigned = currentDocument?.status === 'signed';
  // Show signature pad only if NOT readOnly and requires signing and is not signed
  const showSignaturePad = !readOnly && requiresSignature && !isSigned; 
  // Show saved signature if document is signed and signature data exists (regardless of readOnly)
  const showSavedSignature = isSigned && !!currentDocument?.signature_data;

  // Direct canvas access effect - more reliable than React event handlers for touch devices
  useEffect(() => {
    if (!showSignaturePad || !modalIsOpen || !sigPadRef.current) return;
    
    // Get the actual canvas element from the signature pad
    const canvas = sigPadRef.current.getCanvas();
    if (!canvas) return;
    
    // Force the canvas to claim touch events and prevent scrolling
    canvas.style.touchAction = 'none';
    // Apply CSS properties directly using setAttribute for cross-browser compatibility
    canvas.setAttribute('style', 'touch-action: none; -webkit-touch-callout: none; -webkit-user-select: none; -moz-user-select: none; -ms-user-select: none; user-select: none;');
    
    // Lock body scrolling
    const originalStyle = window.getComputedStyle(window.document.body).overflow;
    window.document.body.style.overflow = 'hidden';
    
    // On mobile, some browsers need a more direct and forceful approach
    // Function to prevent default behavior for all touch events
    const handleTouchEvent = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    
    // Setup all touch event listeners with capture to ensure they run first
    canvas.addEventListener('touchstart', handleTouchEvent, { passive: false, capture: true });
    canvas.addEventListener('touchmove', handleTouchEvent, { passive: false, capture: true });
    canvas.addEventListener('touchend', handleTouchEvent, { passive: false, capture: true });
    
    // Additional hack: set tabindex to make canvas focusable
    canvas.setAttribute('tabindex', '0');
    canvas.focus();
    
    // Also try to reinitialize the signature pad after mounting
    setTimeout(() => {
      if (sigPadRef.current) {
        sigPadRef.current.on();
        // Try to force resize to ensure it's properly initialized
        window.dispatchEvent(new Event('resize'));
      }
    }, 100);
    
    // Cleanup function to remove listeners
    return () => {
      canvas.removeEventListener('touchstart', handleTouchEvent, { capture: true } as EventListenerOptions);
      canvas.removeEventListener('touchmove', handleTouchEvent, { capture: true } as EventListenerOptions);
      canvas.removeEventListener('touchend', handleTouchEvent, { capture: true } as EventListenerOptions);
      window.document.body.style.overflow = originalStyle;
    };
  }, [showSignaturePad, modalIsOpen]);

  useEffect(() => {
    // Reset state when document changes or modal opens/closes
    setTemplateHtml(null);
    setFilledContent(null);
    setError(null);
    setIsLoading(false);
    setClinicSettings(null); // Reset settings on new load
    setIsSigning(false); // Reset signing state
    sigPadRef.current?.clear(); // Clear signature pad on new load
    setPdfUrl(null); // Reset PDF URL
    setIsTemplateHTML(true); // Default to HTML template type

    if (!currentDocument || !modalIsOpen) return;

    const fetchAndFillTemplate = async () => {
      setIsLoading(true);
      setError(null);
      setClinicSettings(null);
      setPdfUrl(null); // Reset PDF URL
      setTemplateHtml(null); // Reset HTML template
      setFilledContent(null); // Reset filled content

      try {
        // Determine if it's a PDF - this could be:
        // 1. A template PDF (isRawPdf && actualStoragePath) - these are rare, used for portal placeholder docs
        // 2. A generated/filled PDF (has storage_path) - most common case for library documents
        const isTemplatePdf = !!(currentDocument.isRawPdf && currentDocument.actualStoragePath && !currentDocument.storage_path);
        const isGeneratedPdf = !!(currentDocument.storage_path && 
                                  (currentDocument.filename?.toLowerCase().endsWith('.pdf') ||
                                   currentDocument.document_type?.includes('pdf') || 
                                   currentDocument.template_type === 'pdf'));
        const isActualPdf = isTemplatePdf || isGeneratedPdf;
        setIsTemplateHTML(!isActualPdf); // If it's an actual PDF, it's not an HTML template
        
        const fetchedSettings = await supabaseService.getClinicSettings();
        if (!fetchedSettings) {
          console.warn("Clinic settings not found in database. Using empty object.");
        }
        setClinicSettings(fetchedSettings);
        
        if (isActualPdf) {
          let storagePath: string | null = null;
          let bucketName = 'documents';
          
          if (isTemplatePdf && currentDocument.actualStoragePath) {
            console.log("Viewer: Document is Template PDF. Path:", currentDocument.actualStoragePath);
            storagePath = currentDocument.actualStoragePath;
            bucketName = 'templates';
          } else if (isGeneratedPdf && currentDocument.storage_path) {
            console.log("Viewer: Document is Generated PDF. Path:", currentDocument.storage_path);
            storagePath = currentDocument.storage_path;
            bucketName = 'documents';
          }
          
          if (storagePath) {
            // For PDF, get the storage path and create a signed URL via RPC function
            // This allows unauthenticated users to access portal documents
            try {
              // Check if we have a portal token
              const portalToken = getPortalTokenFromLocation();

              const documentId = currentDocument.id || (currentDocument as any).document_id;
              if (portalToken && documentId) {
                // Use Edge Function for portal document access (handles both auth and unauth users)
                const { data: edgeFunctionData, error: edgeFunctionError } = await supabase.functions.invoke(
                  'portal-document-access',
                  {
                    body: {
                      portal_token: portalToken,
                      document_id: documentId,
                      expires_in: 3600
                    }
                  }
                );

                if (edgeFunctionError) {
                  throw new Error("Impossible de valider l'accès au document via le portail.");
                }

                if (!edgeFunctionData?.signed_url) {
                  throw new Error("URL de prévisualisation non générée via le portail.");
                }

                setPdfUrl(edgeFunctionData.signed_url);
              } else {
                // Fallback to direct storage access for authenticated users
                const { data: signedUrlData, error: signedUrlError } = await supabase.storage
                  .from(bucketName)
                  .createSignedUrl(storagePath, 3600); // 1-hour expiry
                    
                if (signedUrlError) {
                  throw new Error("Impossible de générer l'URL pour la prévisualisation du PDF.");
                }
                if (!signedUrlData?.signedUrl) {
                  throw new Error("URL de prévisualisation du PDF non générée.");
                }
                setPdfUrl(signedUrlData.signedUrl);
              }
            } catch (urlError) {
              console.error("Error in signed URL generation:", urlError);
              throw urlError;
            }
          } else {
            console.error("No storage path found for PDF document");
            throw new Error("Chemin de stockage PDF introuvable.");
          }
        } else { // HTML Template or PDF without proper path (treat as HTML to show error or content)
          if (!currentDocument.document_type && !currentDocument.template_id) { // Check both for HTML case
            throw new Error("Type de document ou ID de modèle manquant pour le modèle HTML.");
          }
          console.log("Viewer: Document is HTML or PDF without path. Type:", currentDocument.document_type, "Template ID:", currentDocument.template_id);
          
          let htmlContent: string | null = null;
          if (currentDocument.template_id) { // Prefer template_id for fetching HTML content
            htmlContent = await supabaseService.getDocumentTemplateContentById(currentDocument.template_id);
          } else if (currentDocument.document_type) {
            // Fallback to document_type if template_id is somehow missing, though less ideal
            // This assumes document_type might be a key for getTemplateContent (like in original Documents.tsx)
            // Consider if getTemplateContent is the right service call here, or if it should always be by ID.
            // For now, let's assume a function that might take a 'type' (key)
            // htmlContent = await getTemplateContent(currentDocument.document_type as SpecificDocumentType); // SpecificDocumentType not available here
            console.warn("Attempting to fetch HTML template by document_type as template_id is missing. This might not be reliable.");
            // If you have a service method like getDocumentTemplateContentByKey:
            // htmlContent = await supabaseService.getDocumentTemplateContentByKey(currentDocument.document_type);
            // For now, let's stick to ID or show error if ID is missing
             setError("ID du modèle HTML manquant pour récupérer le contenu.");
             // Set templateHtml here for the error case, so UI can display error if needed
             setTemplateHtml("<p>Contenu du template non disponible (ID manquant).</p>");
          }
          
          if (!htmlContent && !error) { // If still no content and no error set by missing ID
            console.warn(`Contenu du template HTML pour ID '${currentDocument.template_id || currentDocument.document_type}' introuvable.`);
            setError(`Contenu du template HTML pour ID '${currentDocument.template_id || currentDocument.document_type}' introuvable.`);
            // Set templateHtml here for the error case
            setTemplateHtml("<p>Contenu du template non disponible.</p>");
            // Explicitly set filledContent to null or an error message if htmlContent is not available
            setFilledContent("<p>Contenu du template non disponible.</p>");
          } else if (htmlContent) {
            // If htmlContent is successfully fetched, set the templateHtml state for other potential uses/re-renders
            setTemplateHtml(htmlContent);
            // AND directly use htmlContent for immediate filling
            const dynamicData = currentDocument.template_data as Record<string, any> | null;
            const combinedData = { ...(fetchedSettings || {}), ...(dynamicData || {}) }; 
              console.log("Modal: Filling template with Combined Data:", combinedData);
            setFilledContent(fillTemplate(htmlContent, combinedData)); // Use htmlContent directly here
            } else {
            // This case handles if htmlContent is null AND an error was already set (e.g., by missing template_id)
            // Ensure filledContent reflects the error state if not already set by the !htmlContent && !error block
            if (!filledContent) {
              setFilledContent("<p>Contenu du template non disponible en raison d'une erreur précédente.</p>");
            }
          }
        }
      } catch (err) {
        console.error("Modal: Error fetching/filling template:", err);
        setError(err instanceof Error ? err.message : "Erreur chargement du contenu du document.");
        setFilledContent(null); // Clear content on error
        setPdfUrl(null); // Clear PDF URL on error
      } finally {
        setIsLoading(false);
      }
    };

    fetchAndFillTemplate();

  }, [currentDocument, modalIsOpen]); // Re-run effect if the document or open state changes

  const handleClearSignature = () => {
    sigPadRef.current?.clear();
  };

  const handleSign = async () => {
    if (!sigPadRef.current || sigPadRef.current.isEmpty() || !currentDocument) {
      toast.error("Veuillez apposer votre signature avant de sauvegarder.");
      return;
    }
    // Ensure onSigned callback exists before calling
    if (!onSigned) {
        console.error("onSigned callback is missing in DocumentViewerModal");
        toast.error("Erreur interne: impossible de confirmer la signature.");
        return;
    }

    setIsSigning(true);
    try {
      const signatureDataUrl = sigPadRef.current.toDataURL('image/png');
      console.log("Signature Data URL (first 100 chars):", signatureDataUrl.substring(0, 100)); // Log for verification
      
      // Get document ID - handle both regular documents and portal documents
      const documentId = currentDocument.id || (currentDocument as any).document_id;
      
      if (!documentId) {
        throw new Error("Document ID is required for signing");
      }
      
      console.log(`Signing document ID: ${documentId}`);
      await supabaseService.updateDocumentSignature(documentId, signatureDataUrl);

      toast.success("Document signé avec succès !");
      onSigned(signatureDataUrl);
      onClose(); // Close the modal

    } catch (error) {
      console.error("Error signing document:", error);
      toast.error("Erreur lors de la signature du document. Veuillez réessayer.");
      setError(error instanceof Error ? error.message : "Une erreur inconnue est survenue.");
    } finally {
      setIsSigning(false);
    }
  };

  // Add PDF Download Handler
  const handleDownloadPdf = async () => {
    if (!currentDocument) {
      toast.error("Document non disponible pour le téléchargement.");
      return;
    }
    
    setIsDownloading(true);
    
    try {
      // Handle differently based on template type
      if (!isTemplateHTML && pdfUrl) {
        // For PDF documents (both template and generated), download the PDF as blob
        console.log("Downloading PDF directly:", pdfUrl);
        
        try {
          const response = await fetch(pdfUrl);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }
          
          const blob = await response.blob();
          const blobUrl = window.URL.createObjectURL(blob);
          
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = currentDocument.filename || 'document.pdf';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          
          // Clean up blob URL after download
          setTimeout(() => {
            window.URL.revokeObjectURL(blobUrl);
          }, 100);
          
          toast.success("Téléchargement démarré");
        } catch (fetchError) {
          console.error('Fetch error:', fetchError);
          throw new Error('Erreur lors du téléchargement');
        }
      } else if (!isTemplateHTML && !pdfUrl) {
        // This is a PDF template but we don't have the URL yet
        // Try to fetch it directly
        console.log("PDF URL not available yet. Attempting to fetch it directly.");
        
        if (!currentDocument.actualStoragePath && currentDocument.template_id) {
          // Try to get the storage path from the template
          console.log(`Fetching storage path for template ID: ${currentDocument.template_id}`);
          const { data: templateData, error: templateError } = await supabase
            .from('document_templates')
            .select('storage_path') // Corrected to 'storage_path'
            .eq('id', currentDocument.template_id)
            .single();
            
          if (templateError || !templateData?.storage_path) { // Corrected to check templateData.storage_path
            throw new Error("Impossible de récupérer le chemin du fichier PDF.");
          }
          
          // This assignment is to a local variable, ensure currentDocument is mutable if this is intended to persist
          // For read-only purposes in this download function, it might be fine.
          // currentDocument.actualStoragePath = templateData.storage_path; 
          // Better: use templateData.storage_path directly in this scope if currentDocument shouldn't be mutated.
          const pathFromTemplate = templateData.storage_path;
           if (!pathFromTemplate) {
             throw new Error("Chemin du document PDF manquant après la récupération du template.");
        }
           const storagePathForDownload = pathFromTemplate.replace(/^\/+/, '');
           // ... rest of signed URL creation with storagePathForDownload ...
           const { data: signedUrlData, error: signedUrlError } = await supabase.storage
            .from('templates') // Ensure correct bucket here as well for consistency
            .createSignedUrl(storagePathForDownload, 3600);

          if (signedUrlError) throw signedUrlError;
          if (!signedUrlData?.signedUrl) throw new Error("URL de téléchargement du PDF non générée après récupération du template.");
          
          const signedUrl = signedUrlData.signedUrl;

          if (!signedUrl) {
            throw new Error("Impossible de générer l'URL de téléchargement pour le PDF.");
          }
          
          // Download using the signed URL as blob
          try {
            const response = await fetch(signedUrl);
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const blob = await response.blob();
            const blobUrl = window.URL.createObjectURL(blob);
            
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = currentDocument.filename || 'document.pdf';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            
            // Clean up blob URL after download
            setTimeout(() => {
              window.URL.revokeObjectURL(blobUrl);
            }, 100);
            
            toast.success("Téléchargement démarré");
          } catch (fetchError) {
            console.error('Fetch error:', fetchError);
            throw new Error('Erreur lors du téléchargement');
          }
        } else if (currentDocument.storage_path || currentDocument.actualStoragePath) {
           // Prioritize storage_path (generated documents) over actualStoragePath (template placeholders)
          const storagePath = (currentDocument.storage_path || currentDocument.actualStoragePath)!.replace(/^\/+/, '');
          const bucketName = currentDocument.storage_path ? 'documents' : 'templates';
          
          console.log(`Attempting to download PDF from ${bucketName} bucket with path: ${storagePath}`);
          
          try {
              // Check if we have a portal token for unauthenticated access
              const portalToken = getPortalTokenFromLocation();

              let signedUrl: string;

              const downloadDocumentId = currentDocument.id || (currentDocument as any).document_id;
              if (portalToken && downloadDocumentId) {
                // Use Edge Function for portal document access
                const { data: edgeFunctionData, error: edgeFunctionError } = await supabase.functions.invoke(
                  'portal-document-access',
                  {
                    body: {
                      portal_token: portalToken,
                      document_id: downloadDocumentId,
                      expires_in: 3600
                    }
                  }
                );

                if (edgeFunctionError) throw new Error(`Portal access validation failed`);
                if (!edgeFunctionData?.signed_url) throw new Error(`No signed URL from portal Edge Function`);
                signedUrl = edgeFunctionData.signed_url;
              } else {
                // Fallback to direct storage access for authenticated users
                const { data, error } = await supabase.storage.from(bucketName).createSignedUrl(storagePath, 3600);
                if (error) throw error;
                if (!data?.signedUrl) throw new Error(`No signed URL from '${bucketName}'`);
                signedUrl = data.signedUrl;
              }

              if (!signedUrl) {
                throw new Error("Impossible de générer l'URL de téléchargement pour le PDF.");
              }
              
              // Download using the signed URL as blob
              try {
                const response = await fetch(signedUrl);
                if (!response.ok) {
                  throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                }
                
                const blob = await response.blob();
                const blobUrl = window.URL.createObjectURL(blob);
                
                const link = document.createElement('a');
                link.href = blobUrl;
                link.download = currentDocument.filename || 'document.pdf';
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                
                // Clean up blob URL after download
                setTimeout(() => {
                  window.URL.revokeObjectURL(blobUrl);
                }, 100);
                
                toast.success("Téléchargement démarré");
              } catch (fetchError) {
                console.error('Fetch error:', fetchError);
                throw new Error('Erreur lors du téléchargement');
              }
          } catch (e) {
              console.warn(`Failed to get signed URL from '${bucketName}' bucket for download`, e);
              // Try the other bucket as fallback
              const fallbackBucket = bucketName === 'templates' ? 'documents' : 'templates';
              try {
                const { data, error } = await supabase.storage.from(fallbackBucket).createSignedUrl(storagePath, 3600);
                if (error) throw new Error(`Failed to get signed URL from both buckets: ${error.message}`);
                if (!data?.signedUrl) throw new Error(`No signed URL from '${fallbackBucket}' either`);
                const signedUrl = data.signedUrl;
          
                if (!signedUrl) {
                  throw new Error("Impossible de générer l'URL de téléchargement pour le PDF.");
                }
          
                // Download using the signed URL as blob
                try {
                  const response = await fetch(signedUrl);
                  if (!response.ok) {
                    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                  }
                  
                  const blob = await response.blob();
                  const blobUrl = window.URL.createObjectURL(blob);
                  
                  const link = document.createElement('a');
                  link.href = blobUrl;
                  link.download = currentDocument.filename || 'document.pdf';
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                  
                  // Clean up blob URL after download
                  setTimeout(() => {
                    window.URL.revokeObjectURL(blobUrl);
                  }, 100);
                  
                  toast.success("Téléchargement démarré");
                } catch (fetchError) {
                  console.error('Fetch error:', fetchError);
                  throw new Error('Erreur lors du téléchargement');
                }
              } catch (fallbackError) {
                throw new Error(`Failed to download from both buckets: ${fallbackError.message}`);
              }
          }
        } else {
          throw new Error("Chemin du document PDF manquant.");
        }
      } else if (isTemplateHTML && filledContent) {
        // For HTML templates, use html2pdf to convert to PDF
        console.log("Converting HTML to PDF for:", currentDocument.filename);
        
        // Use global document object
        const element = window.document.createElement('div');
        // Apply similar simplified styles as in Documents.tsx
        element.style.fontFamily = '"Helvetica Neue", Helvetica, Arial, sans-serif'; 
        element.style.fontSize = '12px';
        element.style.lineHeight = '1.5';
        element.style.color = '#333';
        element.style.padding = '20px';
        element.style.width = '800px'; 
        element.style.backgroundColor = 'white'; 
        element.innerHTML = filledContent; // Use existing filled content

        let imageLoadPromise = Promise.resolve();

        // Append signature if exists (using document variable for data)
        if (currentDocument.status === 'signed' && currentDocument.signature_data) {
          const signatureDiv = window.document.createElement('div');
          signatureDiv.style.marginTop = '40px';
          signatureDiv.style.paddingTop = '20px';
          signatureDiv.style.borderTop = '1px solid #eee';
          const signatureLabel = window.document.createElement('p');
          signatureLabel.innerText = 'Signature:';
          signatureLabel.style.marginBottom = '10px';
          signatureLabel.style.fontWeight = 'bold';
          const img = window.document.createElement('img');

          imageLoadPromise = new Promise((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => {
              console.error('Error loading signature image');
              resolve(); // Continue without the image instead of rejecting
            };
            img.src = currentDocument.signature_data;
          });

          signatureDiv.appendChild(signatureLabel);
          signatureDiv.appendChild(img);
          element.appendChild(signatureDiv);
        }

        // Wait for any images to load
        await imageLoadPromise;

        const filename = currentDocument.filename || 'document.pdf';
        const options = {
          margin: [15, 15, 15, 15],
          filename: filename,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2 },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        await html2pdf().from(element).set(options).save();
        toast.success("PDF téléchargé avec succès");
      } else {
        // Neither template type is available
        throw new Error("Contenu du document non disponible");
      }
    } catch (error) {
      console.error("Error downloading document:", error);
      toast.error("Erreur lors du téléchargement");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <BlurredDialog open={modalIsOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{currentDocument?.filename || 'Document'}</DialogTitle>
          <DialogDescription>
            {currentDocument?.status === 'signed' ? 'Document signé' : showSignaturePad ? 'Veuillez signer ce document' : 'Document à consulter'}
          </DialogDescription>
        </DialogHeader>

        {/* Loading State */}
        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
            <span className="ml-2 text-gray-700">Chargement du document...</span>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-md p-4 my-4">
            <div className="flex">
              <AlertCircle className="h-5 w-5 text-red-600" />
              <p className="ml-2 text-red-600">{error}</p>
            </div>
          </div>
        )}

        {/* PDF Content */}
        {!isLoading && !error && pdfUrl && !isTemplateHTML && (
          <div className="bg-white rounded-md border shadow-sm p-4 mb-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center">
                <FileIcon className="h-6 w-6 text-red-600 mr-2" />
                <span className="text-gray-800 font-medium">Document PDF</span>
              </div>
              
              {/* Direct PDF download link */}
              <a 
                href={pdfUrl} 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-blue-600 hover:underline text-sm"
              >
                Ouvrir dans un nouvel onglet
              </a>
            </div>
            
            {/* Direct embedding without sandbox restrictions */}
            <object
              data={pdfUrl}
              type="application/pdf"
              className="w-full h-[70vh] border rounded"
              style={{ 
                minHeight: "500px",
                display: "block"
              }}
            >
              <div className="p-4 text-center">
                <p>Votre navigateur ne peut pas afficher le PDF directement.</p>
                <a 
                  href={pdfUrl} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline mt-2 inline-block"
                >
                  Ouvrir le PDF dans un nouvel onglet
                </a>
              </div>
            </object>
          </div>
        )}
        
        {/* HTML Content */}
        {!isLoading && !error && filledContent && isTemplateHTML && (
          <div className="bg-white rounded-md border shadow-sm p-4 mb-4">
            <div 
              className="prose prose-sm max-w-none" 
              dangerouslySetInnerHTML={{ __html: filledContent }} 
            />
          </div>
        )}

        {/* Saved Signature Display (if document is signed) */}
        {!isLoading && showSavedSignature && currentDocument?.signature_data && (
          <div className="mt-4 border-t pt-4">
            <p className="font-semibold mb-2">Signature:</p>
            <div className="border rounded p-2 bg-gray-50 max-w-xs">
              <img 
                src={currentDocument.signature_data} 
                alt="Signature" 
                className="max-h-24"
              />
            </div>
          </div>
        )}

        {/* Signature Pad (if document needs signing) */}
        {!isLoading && showSignaturePad && (
          <div className="mt-4 border-t pt-4">
            <p className="font-semibold mb-2">Veuillez signer ici:</p>
            <div 
              ref={sigContainerRef}
              className="border rounded bg-white relative" 
              style={{ 
                overflow: 'hidden'
              }}
            >
              <SigCanvas
                ref={sigPadRef}
                options={{
                  minWidth: 1,
                  maxWidth: 3,
                  penColor: 'black',
                  throttle: 0 // No throttling for better responsiveness
                }}
                canvasProps={{
                  className: "w-full h-40 signature-canvas",
                  style: { 
                    cursor: 'crosshair'
                  }
                }}
              />
              <div className="absolute inset-0 hidden md:flex items-center justify-center text-gray-300 pointer-events-none">
                <span className="text-sm select-none">Signez ici</span>
              </div>
            </div>
            <div className="flex space-x-2 mt-2">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={handleClearSignature}
                className="text-xs"
              >
                Effacer
              </Button>
            </div>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between pt-4 gap-x-2">
          <div className="flex gap-2">
            {/* Download PDF Button */}
            <Button 
              variant="outline" 
              size="sm"
              onClick={handleDownloadPdf}
              disabled={isDownloading || !(filledContent || pdfUrl)}
              className="text-xs"
            >
              {isDownloading ? (
                <Loader2 className="h-3 w-3 animate-spin mr-1" />
              ) : (
                <Printer className="h-3 w-3 mr-1" />
              )}
              Télécharger
            </Button>
          </div>
          <div className="flex gap-2">
            {/* Close/Cancel Button */}
            <DialogClose asChild>
              <Button variant="outline" size="sm" className="text-xs">
                Fermer
              </Button>
            </DialogClose>
            
            {/* Sign Button - only show if document needs signing */}
            {showSignaturePad && (
              <Button 
                size="sm" 
                onClick={handleSign}
                disabled={isSigning}
                className="text-xs"
              >
                {isSigning ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : null}
                Signer
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </BlurredDialog>
  );
} 