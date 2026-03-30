import { useState, useEffect, useRef } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import supabaseService from "@/services/api/supabaseService";
import { DOCUMENT_TEMPLATES, SpecificDocumentType, DocumentTemplateConfig, getTemplateConfig, getTemplateContent } from "@/config/documentTemplates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Loader2, AlertCircle, ShieldCheck, FileText, Edit } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

// Re-use or redefine the type for the fetched document record
interface GeneratedDocumentRow {
  id: string;
  created_at: string;
  patient_id: string | null;
  consultation_id: string | null;
  document_type: SpecificDocumentType;
  filename: string;
  status: string; 
  signed_at: string | null;
  storage_path: string | null;
  access_token: string;
  template_data?: Record<string, any> | null;
  template_id?: string | null; // Add template_id field which may be present in custom templates
  // Relations need to be fetched explicitly
  patients?: { name: string | null; email: string | null } | null; 
  consultations?: { date: string | null } | null;
}

// Helper to fill template (basic version)
const fillTemplate = (html: string, data: Record<string, any>): string => {
    let filledHtml = html;
    const placeholderRegex = /\\\[([a-zA-Z0-9_]+)\\]/g;
    filledHtml = filledHtml.replace(placeholderRegex, (match, key) => {
        const value = data[key];
        // Use simple data or fallback
        return value !== undefined && value !== null ? String(value) : match; 
    });
    return filledHtml;
};

export default function PatientDocumentViewer() {
  const { token } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const contentRef = useRef<HTMLDivElement>(null);

  const [docRecord, setDocRecord] = useState<GeneratedDocumentRow | null>(null);
  const [templateHtml, setTemplateHtml] = useState<string | null>(null);
  const [filledContent, setFilledContent] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSigning, setIsSigning] = useState(false);
  const [hasAgreed, setHasAgreed] = useState(false);
  const [isSigned, setIsSigned] = useState(false);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  // Function to generate and download PDF
  const handleDownload = async () => {
    if (!contentRef.current || !docRecord) return;
    setIsProcessingAction(true);
    try {
      const canvas = await html2canvas(contentRef.current, {
        scale: 2, // Higher scale for better quality
        useCORS: true,
        logging: false
      });
      const imgData = canvas.toDataURL('image/jpeg', 1.0);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      const imgX = (pdfWidth - imgWidth * ratio) / 2;
      const imgY = 0;

      pdf.addImage(imgData, 'JPEG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);
      pdf.save(docRecord.filename || 'document.pdf');
    } catch (err) {
      console.error("Error generating PDF for download:", err);
      toast({
        title: "Erreur de téléchargement",
        description: "Impossible de générer le PDF.",
        variant: "destructive"
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Function to trigger print
  const handlePrint = () => {
    window.print();
  };

  useEffect(() => {
    const fetchDocumentRecord = async () => {
      setIsLoading(true);
      setError(null);
      if (!token) {
        setError("Token d'accès manquant.");
        setIsLoading(false);
        return;
      }
      try {
        const record = await supabaseService.getGeneratedDocumentByToken(token);
        if (!record) {
          setError("Document non trouvé ou lien invalide.");
        } else {
          setDocRecord(record as GeneratedDocumentRow);
          setIsSigned(record.status === 'signed'); // Set initial signed state
          
          // If this is a PDF document, redirect directly to the PDF
          if (record.storage_path && record.storage_path.endsWith('.pdf')) {
            console.log('PDF document detected, attempting direct PDF access');
            console.log('Storage path:', record.storage_path);
            // Create signed URL and redirect
            setTimeout(async () => {
              try {
                console.log('Attempting to create signed URL...');
                const { data, error } = await supabase.storage
                  .from('documents')
                  .createSignedUrl(record.storage_path, 3600);
                
                console.log('Signed URL response:', { data, error });
                
                if (error) {
                  console.error('Supabase storage error:', error);
                  return;
                }
                
                if (data?.signedUrl) {
                  console.log('Redirecting to signed URL:', data.signedUrl);
                  window.location.href = data.signedUrl;
                  return;
                } else {
                  console.error('No signed URL returned from Supabase');
                }
              } catch (error) {
                console.error('Error creating signed URL for PDF:', error);
                // Fall back to normal viewing
              }
            }, 100);
          }
        }
      } catch (err) {
        console.error("Error fetching document record:", err);
        setError(err instanceof Error ? err.message : "Erreur lors du chargement du document.");
      } finally {
        setIsLoading(false);
      }
    };
    fetchDocumentRecord();
  }, [token]);

  useEffect(() => {
    if (!docRecord) return;

    const fetchTemplate = async () => {
      try {
        console.log("Fetching template for document:", docRecord);
        
        // First try to use template_id if available (for custom templates)
        if (docRecord.template_id) {
          console.log(`Document has template_id: ${docRecord.template_id}, trying to fetch custom template`);
          const customTemplate = await supabaseService.getDocumentTemplateById(docRecord.template_id);
          
          if (customTemplate?.content) {
            console.log("Found custom template content using template_id");
            setTemplateHtml(customTemplate.content);
            return;
          } else {
            console.warn(`Custom template with ID ${docRecord.template_id} found but has no content`);
          }
        }
        
        // Next try to get content from database by document_type
        console.log(`Trying to fetch template by document_type: ${docRecord.document_type}`);
        const templateContent = await getTemplateContent(docRecord.document_type);
        if (templateContent) {
          console.log("Found template content by document_type");
          setTemplateHtml(templateContent);
          return;
        }
        
        // Check if this is a PDF-generated document that should be viewed directly
        if (docRecord.storage_path && docRecord.storage_path.endsWith('.pdf')) {
          console.log('This is a PDF document, creating direct access view');
          // Try to get the signed URL for embedding
          (async () => {
            try {
              const { data, error } = await supabase.storage
                .from('documents')
                .createSignedUrl(docRecord.storage_path, 3600);
              
              if (!error && data?.signedUrl) {
                console.log('Got signed URL for PDF embed:', data.signedUrl);
                const pdfViewerHtml = `
                  <div style="width: 100%; height: 100vh; margin: 0; padding: 0; background: #f5f5f5;">
                    <div style="background: white; padding: 10px; border-bottom: 1px solid #ddd; display: flex; justify-content: space-between; align-items: center;">
                      <h3 style="margin: 0; font-family: Arial, sans-serif;">${docRecord.filename}</h3>
                      <div>
                        <a href="${data.signedUrl}" target="_blank" style="padding: 8px 16px; background: #007bff; color: white; text-decoration: none; border-radius: 4px; margin-right: 10px;">Ouvrir dans un nouvel onglet</a>
                        <a href="${data.signedUrl}" download="${docRecord.filename}" style="padding: 8px 16px; background: #28a745; color: white; text-decoration: none; border-radius: 4px;">Télécharger</a>
                      </div>
                    </div>
                    <iframe src="${data.signedUrl}" width="100%" height="calc(100vh - 60px)" frameborder="0"></iframe>
                  </div>
                `;
                setTemplateHtml(pdfViewerHtml);
              } else {
                console.error('Failed to get signed URL for PDF:', error);
                const fallbackHtml = `
                  <div style="padding: 20px; font-family: Arial, sans-serif; text-align: center;">
                    <h2>Document PDF: ${docRecord.filename}</h2>
                    <p style="color: #dc2626;">Impossible d'accéder au PDF directement.</p>
                    <p>Erreur: ${error?.message || 'Problème d\'accès au stockage'}</p>
                    <button onclick="location.reload()" style="padding: 10px 20px; background: #007bff; color: white; border: none; border-radius: 4px; cursor: pointer;">
                      Réessayer
                    </button>
                  </div>
                `;
                setTemplateHtml(fallbackHtml);
              }
            } catch (error) {
              console.error('Error creating PDF viewer:', error);
              const errorHtml = `
                <div style="padding: 20px; font-family: Arial, sans-serif; text-align: center;">
                  <h2>Document PDF: ${docRecord.filename}</h2>
                  <p style="color: #dc2626;">Erreur technique lors de l'accès au document.</p>
                  <p>Détails: ${error.message}</p>
                  <button onclick="location.reload()" style="padding: 10px 20px; background: #007bff; color: white; border: none; border-radius: 4px; cursor: pointer;">
                    Réessayer
                  </button>
                </div>
              `;
              setTemplateHtml(errorHtml);
            }
          })();
          return;
        }
        
        // Fallback to static files if needed
        const config = getTemplateConfig(docRecord.document_type);
        if (!config) {
          console.warn(`No template configuration found for document_type: ${docRecord.document_type}`);
          // Instead of showing an error, create a simple document viewer
          const fallbackHtml = `
            <div style="padding: 20px; font-family: Arial, sans-serif;">
              <h2>Document: ${docRecord.filename}</h2>
              <p>Type: ${docRecord.document_type}</p>
              <p>Ce document a été généré mais n'a pas de modèle d'affichage configuré.</p>
              <p>Veuillez contacter l'administrateur pour accéder à ce document.</p>
            </div>
          `;
          setTemplateHtml(fallbackHtml);
          return;
        }
        
        // Try to fetch from static files with template filename
        console.log(`Fetching template from static file: ${config.templateFilename}`);
        const response = await fetch(`/templates/${config.templateFilename}?t=${Date.now()}`);
        if (!response.ok) throw new Error(`Erreur chargement template: ${response.statusText}`);
        const html = await response.text();
        setTemplateHtml(html);
      } catch (err) {
        console.error("Error fetching template:", err);
        setError(err instanceof Error ? err.message : "Erreur chargement du modèle de document.");
      }
    };

    fetchTemplate();
  }, [docRecord]);

  useEffect(() => {
      if (!templateHtml || !docRecord || !docRecord.template_data) {
          // Set loading or default state if data isn't ready
          if (templateHtml && docRecord && !docRecord.template_data) {
              console.warn("Document record fetched but missing template_data. Displaying with limited info.");
              // Fallback to basic data if template_data is missing for some reason
              const fillData: Record<string, any> = {
                  patientFirstName: docRecord.patients?.name?.split(' ')?.[0] || 'Patient',
                  patientLastName: docRecord.patients?.name?.split(' ')?.[1] || '',
                  patientName: docRecord.patients?.name || 'Patient',
                  patientEmail: docRecord.patients?.email || 'N/A',
                  documentDate: docRecord.created_at ? new Date(docRecord.created_at).toLocaleDateString('fr-FR') : 'N/A',
                  consultationDate: docRecord.consultations?.date ? new Date(docRecord.consultations.date).toLocaleDateString('fr-FR') : 'N/A',
              };
              setFilledContent(fillTemplate(templateHtml, fillData));
          } else {
              setFilledContent(null); // Clear content if template or record isn't ready
          }
          return;
      }

      // Use the fetched template_data directly for filling
      // We might need a more robust fillTemplate function if data is nested
      console.log("Using template_data for filling:", docRecord.template_data);
      setFilledContent(fillTemplate(templateHtml, docRecord.template_data));

  }, [templateHtml, docRecord]);

  // Effect to handle actions (download/print) based on query params
  useEffect(() => {
    if (filledContent && !isLoading && !error) {
      const shouldDownload = searchParams.get('download') === 'true';
      const shouldPrint = searchParams.get('print') === 'true';

      if (shouldDownload) {
        handleDownload();
      } else if (shouldPrint) {
        // Timeout needed to ensure content is fully rendered before printing
        setTimeout(() => {
          handlePrint();
        }, 100); 
      }
    }
  }, [filledContent, isLoading, error, searchParams]);

  const handleSignDocument = async () => {
    if (!docRecord || !hasAgreed) return;

    setIsSigning(true);
    try {
      await supabaseService.markGeneratedDocumentSigned(docRecord.id);
      setIsSigned(true); // Update local state immediately
      setDocRecord(prev => prev ? { ...prev, status: 'signed', signed_at: new Date().toISOString() } : null);
      toast({
        title: "Document Signé",
        description: "Votre signature a été enregistrée avec succès.",
      });
    } catch (err) {
      console.error("Error marking document as signed:", err);
      toast({
        title: "Erreur de Signature",
        description: err instanceof Error ? err.message : "Impossible d'enregistrer la signature.",
        variant: "destructive",
      });
    } finally {
      setIsSigning(false);
    }
  };

  // --- Render Logic --- 
  if (isLoading || (searchParams.get('download') === 'true' && isProcessingAction)) {
    return (
      <div className="flex items-center justify-center min-h-screen">
          <Loader2 className="h-8 w-8 animate-spin mr-2" />
          {searchParams.get('download') === 'true' ? "Préparation du téléchargement..." : "Chargement..."}
      </div>
    );
  }

  if (error) {
    return (
      <div className="container mx-auto p-4 md:p-8 max-w-4xl"><Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Erreur</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert></div>
    );
  }

  if (!docRecord) {
     return (
       <div className="container mx-auto p-4 md:p-8 max-w-4xl"><Alert variant="destructive">
         <AlertCircle className="h-4 w-4" />
         <AlertTitle>Erreur</AlertTitle>
         <AlertDescription>Document non trouvé ou lien invalide.</AlertDescription>
       </Alert></div>
     );
  }

  const requiresSignature = docRecord.document_type.startsWith('consentement');
  const canSign = requiresSignature && !isSigned;

  return (
    <div className="container mx-auto p-4 md:p-8 max-w-4xl">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{docRecord.filename}</CardTitle>
          <CardDescription>
            Généré le: {new Date(docRecord.created_at).toLocaleString('fr-FR')} pour {docRecord.patients?.name || 'Patient Inconnu'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filledContent ? (
            // Render the filled HTML
            // Warning: Ensure HTML is sanitized if coming from untrusted sources
            <div 
                ref={contentRef}
                className="border rounded p-4 bg-white text-black prose max-w-none" 
                dangerouslySetInnerHTML={{ __html: filledContent }}
            />
          ) : (
            <div className="text-center p-8"><Loader2 className="h-6 w-6 animate-spin" /> Chargement du contenu...</div>
          )}
        </CardContent>
        {requiresSignature && (
          <CardFooter className="flex flex-col items-start gap-4 border-t pt-4">
            {isSigned ? (
              <div className="flex items-center text-green-600 font-medium">
                <ShieldCheck className="h-5 w-5 mr-2" />
                Document signé le {docRecord.signed_at ? new Date(docRecord.signed_at).toLocaleString('fr-FR') : ''}
              </div>
            ) : (
              <>
                <div className="flex items-center space-x-2">
                  <Checkbox 
                    id="agree" 
                    checked={hasAgreed}
                    onCheckedChange={(checked) => setHasAgreed(checked as boolean)}
                    disabled={isSigning}
                  />
                  <label
                    htmlFor="agree"
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                  >
                    J'ai lu et j'accepte les termes de ce document.
                  </label>
                </div>
                <Button 
                  onClick={handleSignDocument}
                  disabled={!hasAgreed || isSigning}
                  className="flex items-center gap-2"
                >
                  {isSigning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Edit className="h-4 w-4" />} 
                  {isSigning ? "Signature en cours..." : "Signer le document"}
                </Button>
              </>
            )}
          </CardFooter>
        )}
      </Card>
    </div>
  );
} 