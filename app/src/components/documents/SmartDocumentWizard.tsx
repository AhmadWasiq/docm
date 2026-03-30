import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Loader2, FileText, Plus, X, Download, Send, Eye, Trash2, Settings, ExternalLink, Check, Bold, Italic, Underline, List, ListOrdered, AlignLeft, AlignCenter, Undo, Redo, Edit, FileText as FileTextIcon, Edit3 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import supabaseService from '@/services/api/supabaseService';
import { Link } from 'react-router-dom';

interface DocumentBatch {
  id: string;
  templateId: string;
  templateName: string;
  status: 'pending' | 'generating' | 'ready' | 'error';
  documentId?: string;
  accessToken?: string;
  filename?: string;
  errorMessage?: string;
}

interface SmartDocumentWizardProps {
  open: boolean;
  consultationId: string;
  patientId: string;
  onOpenChange: (open: boolean) => void;
}

// Helper function to validate UUID format
const isValidUUID = (str: string): boolean => {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
};

export const SmartDocumentWizard: React.FC<SmartDocumentWizardProps> = ({
  open,
  consultationId,
  patientId,
  onOpenChange,
}) => {
  const { toast } = useToast();
  
  // State for templates
  const [availableTemplates, setAvailableTemplates] = useState<Array<{id: string, name: string, placeholderCount?: number, isReady: boolean}>>([]);
  const [emailTemplates, setEmailTemplates] = useState<Array<{id: string, name: string}>>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(true);
  
  // State for document batch
  const [documentBatch, setDocumentBatch] = useState<DocumentBatch[]>([]);
  const [selectedEmailTemplate, setSelectedEmailTemplate] = useState<string>('');
  
  // State for sending
  const [isSending, setIsSending] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  
  // State for email preview/sending without documents
  const [isPreviewingEmail, setIsPreviewingEmail] = useState(false);
  const [emailPreview, setEmailPreview] = useState<{subject: string, body: string} | null>(null);
  const [isSendingEmailOnly, setIsSendingEmailOnly] = useState(false);
  
  // State for edited content during preview
  const [customEmailContent, setCustomEmailContent] = useState<{subject: string, body: string} | null>(null);
  const bodyEditorRef = useRef<HTMLDivElement>(null);

  // Rich text editing state
  const [isFormattingActive, setIsFormattingActive] = useState({
    bold: false,
    italic: false,
    underline: false
  });
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  // Document field editing state
  const [isDocumentEditorOpen, setIsDocumentEditorOpen] = useState(false);
  const [editingDocument, setEditingDocument] = useState<DocumentBatch | null>(null);
  const [documentFieldValues, setDocumentFieldValues] = useState<Record<string, string>>({});
  const [isUpdatingDocument, setIsUpdatingDocument] = useState(false);

  // Reset state when dialog opens/closes
  useEffect(() => {
    if (open) {
      setDocumentBatch([]);
      setSelectedEmailTemplate('');
      loadTemplates();
    }
  }, [open]);

  // Get current user
  useEffect(() => {
    const getCurrentUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUserId(user?.id || null);
    };
    getCurrentUser();
  }, []);

  const loadTemplates = async () => {
    setIsLoadingTemplates(true);
    try {
      // Load document templates (PDF only for AI population)
      const docTemplates = await supabaseService.getDocumentTemplatesForUser();
      
      // Get placeholder info for each template
      const pdfTemplatesWithInfo = await Promise.all(
        docTemplates
          .filter(t => t.template_type === 'pdf')
          .map(async (t) => {
            try {
              const mapping = await supabaseService.getPdfPlaceholderMapping(t.id);
              const placeholderCount = mapping?.placeholders?.length || 0;
              return {
                id: t.id,
                name: t.name,
                placeholderCount,
                isReady: placeholderCount > 0
              };
            } catch (error) {
              console.warn(`Could not load placeholder info for template ${t.id}:`, error);
              return {
                id: t.id,
                name: t.name,
                placeholderCount: 0,
                isReady: false
              };
            }
          })
      );
      
      setAvailableTemplates(pdfTemplatesWithInfo);

      // Load email templates and filter out default non-action templates
      const emailTemplateList = await supabaseService.getEmailTemplatesForUser();
      const excludedNames = new Set(["Facture", "Rappel de Rendez-vous Automatique"]);
      const filteredEmailTemplates = emailTemplateList
        .filter(et => !excludedNames.has(et.name))
        .map(et => ({ id: et.id, name: et.name }));

      setEmailTemplates(filteredEmailTemplates);
      
      // Auto-select first email template from filtered list
      if (filteredEmailTemplates.length > 0) {
        setSelectedEmailTemplate(filteredEmailTemplates[0].id);
      } else {
        setSelectedEmailTemplate('');
      }
    } catch (error) {
      console.error('Error loading templates:', error);
      toast({
        title: "Erreur",
        description: "Impossible de charger les modèles",
        variant: "destructive"
      });
    } finally {
      setIsLoadingTemplates(false);
    }
  };

  const addTemplate = (templateId: string) => {
    const template = availableTemplates.find(t => t.id === templateId);
    if (!template) return;

    // Check if already added
    if (documentBatch.find(doc => doc.templateId === templateId)) {
      toast({
        title: "Modèle déjà ajouté",
        description: "Ce modèle est déjà dans la liste",
        variant: "default"
      });
      return;
    }

    // Check if template is properly configured
    if (!template.isReady) {
      toast({
        title: "Modèle non configuré",
        description: "Ce modèle n'a pas de champs configurés. Utilisez le lien 'Gérer les Modèles' pour le configurer.",
        variant: "destructive"
      });
      return;
    }

    const newDoc: DocumentBatch = {
      id: crypto.randomUUID(),
      templateId: templateId,
      templateName: template.name,
      status: 'pending'
    };

    setDocumentBatch(prev => [...prev, newDoc]);
  };

  const removeDocument = (docId: string) => {
    setDocumentBatch(prev => prev.filter(doc => doc.id !== docId));
  };

  const generateDocument = async (docId: string) => {
    const doc = documentBatch.find(d => d.id === docId);
    if (!doc || !currentUserId) return;

    // Update status to generating
    setDocumentBatch(prev => 
      prev.map(d => d.id === docId ? { ...d, status: 'generating' } : d)
    );

    try {
      // Call the existing fill-pdf-templates function
      const result = await supabase.functions.invoke('fill-pdf-templates', {
        body: {
          consultationId: consultationId,
          templateIds: [doc.templateId],
          patientId: patientId,
          userId: currentUserId
        }
      });

      if (result.error) throw result.error;
      
      console.log('Fill PDF response:', result.data);
      
      // Check if generation actually succeeded
      if (!result.data || result.data.success === false) {
        const errorMsg = result.data?.error || result.data?.filled_documents?.[0]?.error || 'Document generation failed';
        console.error('Document generation failed:', errorMsg);
        throw new Error(errorMsg);
      }
      
      // Extract the actual generated document data
      const docData = result.data.filled_documents?.[0] || result.data;
      console.log('Document data extracted:', docData);
      
      // Only proceed if we have a real document ID (not a fallback)
      const documentId = docData.document_id || docData.documentId || docData.id;
      const accessToken = docData.access_token || docData.accessToken || docData.token;
      const filename = docData.filename || docData.fileName || docData.name || `${doc.templateName}.pdf`;
      
      if (!documentId) {
        console.error('No valid document ID found:', docData);
        throw new Error('Document was not properly generated - no ID returned');
      }
      
      // Validate document ID format (should be a UUID)
      if (!isValidUUID(documentId)) {
        console.error('Invalid document ID format:', documentId);
        throw new Error('Document ID invalide reçu du serveur - problème de génération');
      }
      
      console.log('Extracted data:', { documentId, accessToken, filename });

      // Update status to ready only if we have a real document
      setDocumentBatch(prev => 
        prev.map(d => d.id === docId ? {
          ...d,
          status: 'ready',
          documentId: documentId,
          accessToken: accessToken,
          filename: filename
        } : d)
      );

      toast({
        title: "Document généré",
        description: `${doc.templateName} est prêt pour prévisualisation et téléchargement`,
      });

    } catch (error: any) {
      console.error('Error generating document:', error);
      
      // Provide more specific error messages
      let userFriendlyMessage = "Erreur lors de la génération";
      if (error.message?.includes('OpenAI')) {
        userFriendlyMessage = "Problème avec le service d'IA. Vérifiez votre configuration OpenAI.";
      } else if (error.message?.includes('template')) {
        userFriendlyMessage = "Problème avec le modèle PDF. Vérifiez sa configuration.";
      } else if (error.message?.includes('generated')) {
        userFriendlyMessage = "Le document n'a pas pu être créé. Réessayez.";
      }
      
      // Update status to error
      setDocumentBatch(prev => 
        prev.map(d => d.id === docId ? {
          ...d,
          status: 'error',
          errorMessage: userFriendlyMessage
        } : d)
      );

      toast({
        title: "Génération échouée",
        description: userFriendlyMessage,
        variant: "destructive"
      });
    }
  };

  const generateAllDocuments = async () => {
    const pendingDocs = documentBatch.filter(doc => doc.status === 'pending');
    for (const doc of pendingDocs) {
      await generateDocument(doc.id);
    }
  };

  const previewDocument = async (doc: DocumentBatch) => {
    console.log('Preview document:', doc);

    try {
      if (!doc.documentId || !isValidUUID(doc.documentId)) {
        throw new Error('Document ID invalide - veuillez regénérer le document');
      }

      // Show loading toast
      toast({
        title: "Préparation de l'aperçu...",
        description: "Régénération du PDF avec les dernières modifications",
        variant: "default"
      });

      // Get the current document data with updated field values
      const generatedDoc = await supabaseService.getGeneratedDocumentById(doc.documentId);
      if (!generatedDoc) {
        throw new Error('Document introuvable');
      }

      // Get the template data (field values) - this should have the updated values
      let fieldValues = generatedDoc.template_data || {};

      // Handle case where template_data might be stored as a JSON string (from manual edits)
      if (typeof fieldValues === 'string') {
        try {
          fieldValues = JSON.parse(fieldValues);
          console.log(`Preview - parsed template_data from string for ${doc.documentId}:`, fieldValues);
        } catch (parseError) {
          console.warn(`Preview - failed to parse template_data string for ${doc.documentId}:`, parseError);
          fieldValues = {};
        }
      }

      // If no field values exist, try to get template placeholders
      if (Object.keys(fieldValues).length === 0) {
        try {
          const templateMapping = await supabaseService.getPdfPlaceholderMapping(doc.templateId);
          if (templateMapping && templateMapping.placeholders) {
            // Create empty values for all placeholders
            fieldValues = {};
            templateMapping.placeholders.forEach(placeholder => {
              fieldValues[placeholder.name] = '';
            });
          }
        } catch (templateError) {
          console.warn('Could not load template placeholders for preview:', templateError);
        }
      }

      // Regenerate the PDF with updated field values
      const result = await supabase.functions.invoke('fill-pdf-templates', {
        body: {
          consultationId: consultationId,
          templateIds: [doc.templateId],
          patientId: patientId,
          userId: currentUserId,
          updateExisting: true,
          existingDocumentId: doc.documentId,
          customFieldValues: fieldValues // Pass the updated field values
        }
      });

      if (result.error) {
        console.error('PDF regeneration error:', result.error);
        throw new Error(`Erreur de régénération: ${result.error.message || 'Erreur inconnue'}`);
      }

      // Get the updated document data
      const updatedDoc = await supabaseService.getGeneratedDocumentById(doc.documentId);
      if (!updatedDoc || !updatedDoc.storage_path) {
        throw new Error('Document régénéré introuvable');
      }

      // Get signed URL for the updated PDF
      const { data, error } = await supabase.storage
        .from('documents')
        .createSignedUrl(updatedDoc.storage_path, 3600);

      if (error) {
        console.error('Storage error:', error);
        throw new Error('Erreur d\'accès au stockage du PDF régénéré');
      }

      if (data?.signedUrl) {
        // Update the document batch with new access token if available
        const docData = result.data.filled_documents?.[0] || result.data;
        if (docData.access_token) {
          setDocumentBatch(prev =>
            prev.map(d => d.id === doc.id ? {
              ...d,
              accessToken: docData.access_token,
              filename: docData.filename || d.filename
            } : d)
          );
        }

        // Show success toast
        toast({
          title: "Aperçu prêt",
          description: "Le PDF a été régénéré avec vos modifications",
          variant: "default"
        });

        // Open the updated PDF
        window.open(data.signedUrl, '_blank');
        return;
      } else {
        throw new Error('Impossible de générer l\'URL d\'aperçu');
      }

    } catch (error: any) {
      console.error('Preview error:', error);
      toast({
        title: "Erreur d'aperçu",
        description: error.message?.includes('régénérer') ?
          error.message :
          error.message?.includes('accès') ?
            "Erreur d'accès au PDF régénéré" :
            "Impossible de régénérer l'aperçu: " + (error.message || 'Erreur inconnue'),
        variant: "destructive"
      });
    }
  };

  const downloadDocument = async (doc: DocumentBatch) => {
    console.log('Download document:', doc);

    try {
      if (!doc.documentId || !isValidUUID(doc.documentId)) {
        throw new Error('Document ID invalide - veuillez regénérer le document');
      }

      // Show loading toast
      toast({
        title: "Préparation du téléchargement...",
        description: "Régénération du PDF avec les dernières modifications",
        variant: "default"
      });

      // Get the current document data with updated field values
      const generatedDoc = await supabaseService.getGeneratedDocumentById(doc.documentId);
      if (!generatedDoc) {
        throw new Error('Document introuvable');
      }

      // Get the template data (field values) - this should have the updated values
      let fieldValues = generatedDoc.template_data || {};

      // Handle case where template_data might be stored as a JSON string (from manual edits)
      if (typeof fieldValues === 'string') {
        try {
          fieldValues = JSON.parse(fieldValues);
          console.log(`Download - parsed template_data from string for ${doc.documentId}:`, fieldValues);
        } catch (parseError) {
          console.warn(`Download - failed to parse template_data string for ${doc.documentId}:`, parseError);
          fieldValues = {};
        }
      }

      // If no field values exist, try to get template placeholders
      if (Object.keys(fieldValues).length === 0) {
        try {
          const templateMapping = await supabaseService.getPdfPlaceholderMapping(doc.templateId);
          if (templateMapping && templateMapping.placeholders) {
            // Create empty values for all placeholders
            fieldValues = {};
            templateMapping.placeholders.forEach(placeholder => {
              fieldValues[placeholder.name] = '';
            });
          }
        } catch (templateError) {
          console.warn('Could not load template placeholders for download:', templateError);
        }
      }

      // Regenerate the PDF with updated field values
      const result = await supabase.functions.invoke('fill-pdf-templates', {
        body: {
          consultationId: consultationId,
          templateIds: [doc.templateId],
          patientId: patientId,
          userId: currentUserId,
          updateExisting: true,
          existingDocumentId: doc.documentId,
          customFieldValues: fieldValues // Pass the updated field values
        }
      });

      if (result.error) {
        console.error('PDF regeneration error:', result.error);
        throw new Error(`Erreur de régénération: ${result.error.message || 'Erreur inconnue'}`);
      }

      // Get the updated document data
      const updatedDoc = await supabaseService.getGeneratedDocumentById(doc.documentId);
      if (!updatedDoc || !updatedDoc.storage_path) {
        throw new Error('Document régénéré introuvable');
      }

      // Get signed URL for the updated PDF
      const { data, error } = await supabase.storage
        .from('documents')
        .createSignedUrl(updatedDoc.storage_path, 3600);

      if (error) {
        console.error('Storage error:', error);
        throw new Error('Erreur d\'accès au stockage du PDF régénéré');
      }

      if (data?.signedUrl) {
        // Update the document batch with new access token if available
        const docData = result.data.filled_documents?.[0] || result.data;
        if (docData.access_token) {
          setDocumentBatch(prev =>
            prev.map(d => d.id === doc.id ? {
              ...d,
              accessToken: docData.access_token,
              filename: docData.filename || d.filename
            } : d)
          );
        }

        // Download the updated PDF
        try {
          const response = await fetch(data.signedUrl);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }

          const blob = await response.blob();
          const blobUrl = window.URL.createObjectURL(blob);

          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = updatedDoc.filename || 'document.pdf';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);

          // Clean up blob URL after download
          setTimeout(() => {
            window.URL.revokeObjectURL(blobUrl);
          }, 100);

          toast({
            title: "Téléchargement réussi",
            description: `Le PDF régénéré ${updatedDoc.filename || doc.templateName} a été téléchargé`,
            variant: "default"
          });
        } catch (fetchError) {
          console.error('Error downloading PDF:', fetchError);
          throw new Error('Erreur lors du téléchargement du PDF régénéré');
        }
      } else {
        throw new Error('Impossible de générer l\'URL de téléchargement');
      }

    } catch (error: any) {
      console.error('Error downloading document:', error);
      toast({
        title: "Erreur de téléchargement",
        description: error.message?.includes('régénérer') ?
          error.message :
          error.message?.includes('accès') ?
            "Erreur d'accès au PDF régénéré" :
            "Impossible de régénérer le PDF pour le téléchargement: " + (error.message || 'Erreur inconnue'),
        variant: "destructive"
      });
    }
  };

  const sendAllDocuments = async () => {
    const readyDocs = documentBatch.filter(doc => doc.status === 'ready');

    if (readyDocs.length === 0) {
      toast({
        title: "Aucun document",
        description: "Générez au moins un document avant d'envoyer",
        variant: "default"
      });
      return;
    }

    if (!selectedEmailTemplate) {
      toast({
        title: "Modèle email requis",
        description: "Sélectionnez un modèle d'email",
        variant: "default"
      });
      return;
    }

    if (!currentUserId) {
      toast({
        title: "Utilisateur non identifié",
        description: "Veuillez vous reconnecter et réessayer",
        variant: "destructive"
      });
      return;
    }

    setIsSending(true);
    try {
      // Debug: Log key values at start of email sending
      console.log('Email sending - key values:', {
        currentUserId,
        patientId,
        consultationId,
        readyDocsCount: readyDocs.length,
        selectedEmailTemplate
      });

      // Get patient info
      const patient = await supabaseService.getPatient(patientId);
      if (!patient || !patient.email) {
        throw new Error('Patient email not found');
      }

             // Prepare email content - use custom content if available, otherwise get template
       let subject, body;
       if (customEmailContent) {
         subject = customEmailContent.subject;
         body = customEmailContent.body;
         console.log('Email sending - using custom email content');
       } else {
         console.log('Email sending - fetching email template:', selectedEmailTemplate);
         const emailTemplate = await supabaseService.getEmailTemplateById(selectedEmailTemplate);
         if (!emailTemplate) {
           throw new Error('Email template not found');
         }
         subject = emailTemplate.subject;
         body = emailTemplate.body;
         console.log('Email sending - email template loaded:', { subject, bodyLength: body?.length });
       }
      
      // Show progress toast for attachment preparation
      toast({
        title: "Préparation des pièces jointes...",
        description: "Régénération des PDF avec les dernières modifications",
        variant: "default"
      });

      // Create attachment list with actual PDF content - regenerate with current field values
      const attachments = [];
      for (const doc of readyDocs) {
        try {
          let pdfContent = null;

          if (doc.documentId && isValidUUID(doc.documentId)) {
            // First, get the current document data with updated field values
            const generatedDoc = await supabaseService.getGeneratedDocumentById(doc.documentId);
            if (!generatedDoc) {
              console.warn(`Document ${doc.documentId} not found`);
              continue;
            }

            // Debug: Log the current document data from database
            console.log(`Email attachment - current generatedDoc for ${doc.documentId}:`, {
              template_data: generatedDoc.template_data,
              updated_at: generatedDoc.updated_at,
              created_at: generatedDoc.created_at
            });

            // Get the template data (field values) - this should have the updated values
            let fieldValues = generatedDoc.template_data || {};

            // Handle case where template_data might be stored as a JSON string (from manual edits)
            if (typeof fieldValues === 'string') {
              try {
                fieldValues = JSON.parse(fieldValues);
                console.log(`Email attachment - parsed template_data from string for ${doc.documentId}:`, fieldValues);
              } catch (parseError) {
                console.warn(`Email attachment - failed to parse template_data string for ${doc.documentId}:`, parseError);
                fieldValues = {};
              }
            }

            // If no field values exist, try to get template placeholders
            if (Object.keys(fieldValues).length === 0) {
              try {
                const templateMapping = await supabaseService.getPdfPlaceholderMapping(doc.templateId);
                if (templateMapping && templateMapping.placeholders) {
                  // Create empty values for all placeholders
                  fieldValues = {};
                  templateMapping.placeholders.forEach(placeholder => {
                    fieldValues[placeholder.name] = '';
                  });
                }
              } catch (templateError) {
                console.warn('Could not load template placeholders for email attachment:', templateError);
              }
            }

            // Debug: Log field values being used for regeneration
            console.log(`Email attachment - regenerating PDF for ${doc.documentId} with field values:`, fieldValues);

            // Regenerate the PDF with updated field values before attaching
            const result = await supabase.functions.invoke('fill-pdf-templates', {
              body: {
                consultationId: consultationId,
                templateIds: [doc.templateId],
                patientId: patientId,
                userId: currentUserId,
                updateExisting: true,
                existingDocumentId: doc.documentId,
                customFieldValues: fieldValues // Pass the updated field values
              }
            });

            if (result.error) {
              console.error('PDF regeneration error for email attachment:', result.error);
              throw new Error(`Erreur de régénération: ${result.error.message || 'Erreur inconnue'}`);
            }

            // Debug: Log the result of PDF regeneration
            console.log(`Email attachment - PDF regeneration result for ${doc.documentId}:`, result.data);

            // Get the updated document data
            const updatedDoc = await supabaseService.getGeneratedDocumentById(doc.documentId);
            console.log(`Email attachment - updated document for ${doc.documentId}:`, {
              found: !!updatedDoc,
              storage_path: updatedDoc?.storage_path,
              updated_at: updatedDoc?.updated_at
            });

            if (!updatedDoc || !updatedDoc.storage_path) {
              console.warn(`Updated document ${doc.documentId} not found or has no storage path`);
              continue;
            }

            // Get the regenerated PDF from storage
            console.log(`Email attachment - downloading PDF from storage path: ${updatedDoc.storage_path}`);
            const { data, error } = await supabase.storage
              .from('documents')
              .download(updatedDoc.storage_path);

            if (!error && data) {
              console.log(`Email attachment - PDF downloaded successfully for ${doc.documentId}, size: ${data.size} bytes`);
              // Convert blob to base64 using FileReader for better performance with large files
              const reader = new FileReader();
              pdfContent = await new Promise((resolve, reject) => {
                reader.onload = () => {
                  const result = reader.result as string;
                  // Remove the data URL prefix to get just the base64 content
                  const base64Content = result.split(',')[1];
                  console.log(`Email attachment - PDF converted to base64 for ${doc.documentId}, length: ${base64Content.length}`);
                  resolve(base64Content);
                };
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(data);
              });
            } else {
              console.warn(`Could not download regenerated PDF for document ${doc.documentId}:`, error);
            }
          }

          if (pdfContent) {
            attachments.push({
              filename: doc.filename || 'document.pdf',
              content: pdfContent,
              encoding: 'base64',
              mimeType: 'application/pdf'
            });
          } else {
            console.warn(`Could not fetch content for document ${doc.documentId}`);
          }
        } catch (error) {
          console.error(`Error processing document ${doc.documentId} for email attachment:`, error);
        }
      }

      // Check if we have any attachments to send
      if (attachments.length === 0) {
        throw new Error('Aucun document n\'a pu être préparé pour l\'envoi. Vérifiez que les documents sont correctement générés.');
      }
      
      console.log(`Prepared ${attachments.length} attachments for email`);

      // Debug: Log email sending details
      console.log('Email sending - final payload:', {
        to: patient.email,
        subject,
        bodyLength: body?.length,
        attachmentCount: attachments.length,
        userId: currentUserId,
        consultationId,
        patientId
      });

      // Send email via edge function with smart population support
      const { data: emailResult, error } = await supabase.functions.invoke('send-email', {
        body: {
          to: patient.email,
          subject: subject,
          html: body,
          userId: currentUserId,
          attachments: attachments,
          consultationId: consultationId, // Add consultation context for smart population
          patientId: patientId, // Add patient context for smart population
        }
      });

      // Debug: Log email result
      console.log('Email sending - result:', { emailResult, error });

      if (error) throw error;

      toast({
        title: "Email envoyé",
        description: `${attachments.length} document(s) envoyé(s) en pièce jointe à ${patient.email}`,
      });

      // Close dialog after successful send
      onOpenChange(false);

    } catch (error: any) {
      console.error('Error sending email:', error);
      
      let errorMessage = error.message || 'Impossible d\'envoyer l\'email';
      
      // Provide more specific error messages
      if (error.message?.includes('document')) {
        errorMessage = 'Problème lors de la préparation des documents. Vérifiez que les documents sont correctement générés.';
      } else if (error.message?.includes('storage')) {
        errorMessage = 'Erreur d\'accès au stockage des documents. Veuillez réessayer.';
      } else if (error.message?.includes('email')) {
        errorMessage = 'Adresse email invalide ou problème d\'envoi.';
      }
      
      toast({
        title: "Erreur d'envoi",
        description: errorMessage,
        variant: "destructive"
      });
    } finally {
      setIsSending(false);
    }
  };

  const previewEmailOnly = async () => {
    if (!selectedEmailTemplate) {
      toast({
        title: "Modèle email requis",
        description: "Sélectionnez un modèle d'email pour prévisualiser",
        variant: "default"
      });
      return;
    }

    setIsPreviewingEmail(true);
    try {
      // Get patient info
      const patient = await supabaseService.getPatient(patientId);
      if (!patient) {
        throw new Error('Patient not found');
      }

      // Get email template
      const emailTemplate = await supabaseService.getEmailTemplateById(selectedEmailTemplate);
      if (!emailTemplate) {
        throw new Error('Email template not found');
      }

      // Use smart email population to preview
      const { data, error } = await supabase.functions.invoke('smart-email-population', {
        body: {
          emailTemplate: { 
            subject: emailTemplate.subject, 
            body: emailTemplate.body 
          },
          consultationId: consultationId,
          patientId: patientId
        }
      });

      if (error || !data?.success) {
        throw new Error('Failed to preview email');
      }

      setEmailPreview(data.populatedTemplate);
    } catch (error: any) {
      console.error('Error previewing email:', error);
      toast({
        title: "Erreur de prévisualisation",
        description: error.message || "Impossible de prévisualiser l'email",
        variant: "destructive"
      });
    } finally {
      setIsPreviewingEmail(false);
    }
  };

  // Rich text editing functions
  const formatText = (command: string, value?: string) => {
    document.execCommand(command, false, value);
    bodyEditorRef.current?.focus();

    // Update formatting state for toolbar buttons
    updateFormattingState();
  };

  const updateFormattingState = () => {
    setIsFormattingActive({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline')
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Support both Ctrl (Windows/Linux) and Cmd (Mac)
    const isModifierKey = e.ctrlKey || e.metaKey;

    if (isModifierKey) {
      switch (e.key) {
        case 'b':
          e.preventDefault();
          formatText('bold');
          break;
        case 'i':
          e.preventDefault();
          formatText('italic');
          break;
        case 'u':
          e.preventDefault();
          formatText('underline');
          break;
        case 'z':
          e.preventDefault();
          if (e.shiftKey) {
            formatText('redo');
          } else {
            formatText('undo');
          }
          break;
        case 'y':
          e.preventDefault();
          formatText('redo');
          break;
      }
    }
  };

  const insertList = (ordered: boolean) => {
    const command = ordered ? 'insertOrderedList' : 'insertUnorderedList';
    formatText(command);
  };

  // Document field editing functions
  const openDocumentEditor = async (doc: DocumentBatch) => {
    if (!doc.documentId) {
      toast({
        title: "Erreur",
        description: "Document non trouvé - veuillez regénérer le document",
        variant: "destructive"
      });
      return;
    }

    setEditingDocument(doc);
    setIsUpdatingDocument(true);

    try {
      // Get the current field values from the generated document
      const generatedDoc = await supabaseService.getGeneratedDocumentById(doc.documentId);
      if (generatedDoc && generatedDoc.template_data) {
        setDocumentFieldValues(generatedDoc.template_data);
      } else {
        // If no field values exist, try to get placeholder names from the template
        try {
          const templateMapping = await supabaseService.getPdfPlaceholderMapping(doc.templateId);
          if (templateMapping && templateMapping.placeholders) {
            // Create empty values for all placeholders
            const emptyValues: Record<string, string> = {};
            templateMapping.placeholders.forEach(placeholder => {
              emptyValues[placeholder.name] = '';
            });
            setDocumentFieldValues(emptyValues);
          } else {
            setDocumentFieldValues({});
          }
        } catch (templateError) {
          console.warn('Could not load template placeholders:', templateError);
          setDocumentFieldValues({});
        }
      }
      setIsDocumentEditorOpen(true);
    } catch (error) {
      console.error('Error loading document field values:', error);
      toast({
        title: "Erreur",
        description: "Impossible de charger les valeurs des champs",
        variant: "destructive"
      });
    } finally {
      setIsUpdatingDocument(false);
    }
  };

  const updateDocumentFieldValue = (fieldName: string, value: string) => {
    setDocumentFieldValues(prev => ({
      ...prev,
      [fieldName]: value
    }));
  };

  const saveDocumentFieldChanges = async () => {
    if (!editingDocument?.documentId) return;

    setIsUpdatingDocument(true);
    try {
      // Update the document with new field values
      await supabaseService.updateGeneratedDocumentFieldValues(
        editingDocument.documentId,
        documentFieldValues
      );

      toast({
        title: "Succès",
        description: "Les modifications ont été enregistrées. Le PDF sera mis à jour lors de la prochaine génération.",
      });

      setIsDocumentEditorOpen(false);
      setEditingDocument(null);
      setDocumentFieldValues({});
    } catch (error) {
      console.error('Error updating document:', error);
      toast({
        title: "Erreur",
        description: "Impossible de sauvegarder les modifications",
        variant: "destructive"
      });
    } finally {
      setIsUpdatingDocument(false);
    }
  };

  const cancelDocumentEditing = () => {
    setIsDocumentEditorOpen(false);
    setEditingDocument(null);
    setDocumentFieldValues({});
  };

  const sendEmailOnly = async () => {
    if (!selectedEmailTemplate) {
      toast({
        title: "Modèle email requis",
        description: "Sélectionnez un modèle d'email",
        variant: "default"
      });
      return;
    }

    setIsSendingEmailOnly(true);
    try {
      // Get patient info
      const patient = await supabaseService.getPatient(patientId);
      if (!patient || !patient.email) {
        throw new Error('Patient email not found');
      }

      // Use custom content if available, otherwise get template
      let subject, body;
      if (customEmailContent) {
        subject = customEmailContent.subject;
        body = customEmailContent.body;
      } else {
        const emailTemplate = await supabaseService.getEmailTemplateById(selectedEmailTemplate);
        if (!emailTemplate) {
          throw new Error('Email template not found');
        }
        subject = emailTemplate.subject;
        body = emailTemplate.body;
      }

      // Send email without attachments using our smart send-email function
      const { error } = await supabase.functions.invoke('send-email', {
        body: {
          to: patient.email,
          subject: subject,
          html: body,
          userId: currentUserId,
          consultationId: consultationId,
          patientId: patientId,
          // No attachments array = email without attachments
        }
      });

      if (error) throw error;

      toast({
        title: "Email envoyé",
        description: `Email envoyé avec succès à ${patient.email}`,
      });

      // Close dialog after successful send
      onOpenChange(false);

    } catch (error: any) {
      console.error('Error sending email:', error);
      toast({
        title: "Erreur d'envoi",
        description: error.message || "Impossible d'envoyer l'email",
        variant: "destructive"
      });
    } finally {
      setIsSendingEmailOnly(false);
    }
  };

  // Accept the edited content from preview
  const acceptEditedContent = () => {
    if (!emailPreview) return;
    
    // Get the latest content from the contentEditable div
    const latestBody = bodyEditorRef.current?.innerHTML || emailPreview.body;
    
    setCustomEmailContent({
      subject: emailPreview.subject,
      body: latestBody
    });
    
    setEmailPreview(null);
    
    toast({
      title: "Modifications acceptées",
      description: "Le contenu personnalisé sera utilisé lors de l'envoi.",
    });
  };

  // Reject edits and close preview
  const rejectEditedContent = () => {
    setEmailPreview(null);
  };

  const getStatusColor = (status: DocumentBatch['status']) => {
    switch (status) {
      case 'pending': return 'bg-gray-100 text-gray-800';
      case 'generating': return 'bg-blue-100 text-blue-800';
      case 'ready': return 'bg-green-100 text-green-800';
      case 'error': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusText = (status: DocumentBatch['status']) => {
    switch (status) {
      case 'pending': return 'En attente';
      case 'generating': return 'Génération...';
      case 'ready': return 'Prêt';
      case 'error': return 'Erreur';
      default: return 'Inconnu';
    }
  };

  if (isLoadingTemplates) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl max-h-[85vh] overflow-hidden">
          <div className="flex justify-center items-center p-16">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-muted-foreground">Chargement des modèles...</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
      <BlurredDialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader className="pb-4 border-b">
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-xl font-semibold flex items-center gap-2">
                <div className="h-8 w-8 bg-gradient-to-br from-primary to-secondary rounded-lg flex items-center justify-center">
                  <FileText className="h-4 w-4 text-white" />
                </div>
                Assistant IA
              </DialogTitle>
              <DialogDescription className="mt-2">
                Générez et envoyez des documents personnalisés avec l'IA
              </DialogDescription>
            </div>
            
            <Link to="/templates" target="_blank" rel="noopener noreferrer">
              <Button variant="ghost" size="sm" className="gap-1">
                <Settings className="h-4 w-4" />
                Gérer les Modèles
                <ExternalLink className="h-3 w-3" />
              </Button>
            </Link>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-auto py-4">
          <div className="space-y-6">
            
            {/* Template Selection Section */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-1.5 bg-blue-500 rounded-full"></div>
                <h3 className="font-medium text-base">Sélectionner un modèle</h3>
              </div>
              
              <div className="bg-gray-50/50 rounded-lg p-4 space-y-4">
                <div className="flex gap-3">
                  <Select onValueChange={addTemplate} disabled={availableTemplates.length === 0}>
                    <SelectTrigger className="flex-1 bg-white">
                      <SelectValue placeholder={
                        availableTemplates.length === 0 
                          ? "Aucun modèle disponible" 
                          : "Choisir un modèle à ajouter..."
                      } />
                    </SelectTrigger>
                    <SelectContent>
                      {availableTemplates.length === 0 ? (
                        <SelectItem value="no-templates" disabled>
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <FileText className="h-4 w-4" />
                            Aucun modèle PDF trouvé
                          </div>
                        </SelectItem>
                      ) : (
                        availableTemplates.map(template => (
                          <SelectItem key={template.id} value={template.id}>
                            <div className="flex items-center justify-between w-full">
                              <span className="flex items-center gap-2">
                                <FileText className="h-4 w-4 text-blue-500" />
                                {template.name}
                              </span>
                              <div className="flex gap-1">
                                {template.placeholderCount !== undefined && template.isReady && (
                                  <Badge variant="secondary" className="text-xs">
                                    {template.placeholderCount} champs
                                  </Badge>
                                )}
                                {!template.isReady && (
                                  <Badge variant="destructive" className="text-xs">
                                    Non configuré
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                  
                  {documentBatch.length > 0 && (
                    <Button 
                      onClick={generateAllDocuments}
                      disabled={documentBatch.length === 0}
                      className="gap-2"
                    >
                      <Plus className="h-4 w-4" />
                      Générer Tous
                    </Button>
                  )}
                </div>
                
                {/* Status Message */}
                {availableTemplates.length === 0 ? (
                  <div className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    <Settings className="h-5 w-5 text-amber-600 mt-0.5 flex-shrink-0" />
                    <div className="text-sm">
                      <p className="font-medium text-amber-900">Aucun modèle disponible</p>
                      <p className="text-amber-700 mt-1">Créez et configurez des modèles via "Gérer les Modèles" pour commencer.</p>
                    </div>
                  </div>
                ) : availableTemplates.every(t => !t.isReady) ? (
                  <div className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    <Settings className="h-5 w-5 text-amber-600 mt-0.5 flex-shrink-0" />
                    <div className="text-sm">
                      <p className="font-medium text-amber-900">Configuration requise</p>
                      <p className="text-amber-700 mt-1">Configurez les champs de vos modèles pour activer la génération automatique.</p>
                    </div>
                  </div>
                ) : availableTemplates.some(t => !t.isReady) ? (
                  <div className="flex items-start gap-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                    <div className="h-5 w-5 bg-blue-500 rounded-full flex items-center justify-center mt-0.5">
                      <span className="text-white text-xs font-bold">💡</span>
                    </div>
                    <div className="text-sm">
                      <p className="font-medium text-blue-900">Modèles disponibles</p>
                      <p className="text-blue-700 mt-1">Les modèles configurés sont prêts pour la génération automatique.</p>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Document Queue Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-1.5 bg-green-500 rounded-full"></div>
                  <h3 className="font-medium text-base">Documents en cours ({documentBatch.length})</h3>
                </div>
                
                {documentBatch.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDocumentBatch([])}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    Vider la liste
                  </Button>
                )}
              </div>

              <div className="bg-gray-50/50 rounded-lg p-4">
                {documentBatch.length === 0 ? (
                  <div className="text-center py-8">
                    <FileText className="h-12 w-12 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500 font-medium">Aucun document sélectionné</p>
                    <p className="text-gray-400 text-sm mt-1">Ajoutez un modèle pour commencer la génération</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {documentBatch.map(doc => (
                      <div key={doc.id} className="flex items-center justify-between p-3 bg-white border rounded-lg hover:shadow-sm transition-shadow">
                        <div className="flex items-center gap-3">
                          <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                            doc.status === 'ready' ? 'bg-green-100' :
                            doc.status === 'generating' ? 'bg-blue-100' :
                            doc.status === 'error' ? 'bg-red-100' : 'bg-gray-100'
                          }`}>
                            {doc.status === 'generating' ? (
                              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                            ) : doc.status === 'ready' ? (
                              <FileText className="h-4 w-4 text-green-600" />
                            ) : doc.status === 'error' ? (
                              <X className="h-4 w-4 text-red-600" />
                            ) : (
                              <FileText className="h-4 w-4 text-gray-600" />
                            )}
                          </div>
                          <div className="flex-1">
                            <p className="font-medium text-sm">{doc.templateName}</p>
                            {doc.errorMessage ? (
                              <p className="text-xs text-red-600 mt-1">{doc.errorMessage}</p>
                            ) : (
                              <p className="text-xs text-muted-foreground mt-1">
                                {getStatusText(doc.status)}
                              </p>
                            )}
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-1">
                          {doc.status === 'pending' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => generateDocument(doc.id)}
                              className="gap-1"
                            >
                              <Plus className="h-3 w-3" />
                              Générer
                            </Button>
                          )}

                          {doc.status === 'ready' && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => previewDocument(doc)}
                                title="Prévisualiser"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => downloadDocument(doc)}
                                title="Télécharger"
                              >
                                <Download className="h-4 w-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openDocumentEditor(doc)}
                                disabled={isUpdatingDocument}
                                title="Éditer les champs"
                              >
                                <Edit3 className="h-4 w-4" />
                              </Button>
                            </>
                          )}

                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => removeDocument(doc.id)}
                            className="text-muted-foreground hover:text-red-600"
                            title="Supprimer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="border-t pt-4 mt-4 space-y-4">
          <div className="flex items-center gap-2 mb-3">
            <div className="h-1.5 w-1.5 bg-purple-500 rounded-full"></div>
            <h3 className="font-medium text-base">Actions Email</h3>
          </div>
          
          <div className="space-y-3">
                         {/* Email template selection and email-only actions */}
             <div className="bg-blue-50/50 p-3 rounded-lg border border-blue-200/50">
               <div className="flex items-center gap-2 mb-2">
                 <Send className="h-4 w-4 text-blue-600" />
                 <span className="text-sm font-medium text-blue-800">Email sans pièces jointes</span>
                 {customEmailContent && (
                   <Badge variant="secondary" className="ml-2 text-xs">
                     Contenu personnalisé
                   </Badge>
                 )}
               </div>
              <div className="flex gap-3">
                <Select value={selectedEmailTemplate} onValueChange={setSelectedEmailTemplate}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="Choisir un modèle d'email..." />
                  </SelectTrigger>
                  <SelectContent>
                    {emailTemplates.map(template => (
                      <SelectItem key={template.id} value={template.id}>
                        <div className="flex items-center gap-2">
                          <Send className="h-4 w-4 text-purple-500" />
                          {template.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                
                <Button
                  variant="outline"
                  onClick={previewEmailOnly}
                  disabled={isPreviewingEmail || !selectedEmailTemplate}
                  className="gap-2 min-w-[120px]"
                >
                  {isPreviewingEmail ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Aperçu...
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4" />
                      Aperçu
                    </>
                  )}
                </Button>
                
                <Button
                  onClick={sendEmailOnly}
                  disabled={isSendingEmailOnly || !selectedEmailTemplate}
                  className="gap-2 min-w-[120px]"
                >
                  {isSendingEmailOnly ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Envoi...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Envoyer
                    </>
                  )}
                </Button>
              </div>
            </div>
            
                         {/* Documents section */}
             <div className="bg-gray-50/50 p-3 rounded-lg border border-gray-200/50">
               <div className="flex items-center gap-2 mb-2">
                 <FileText className="h-4 w-4 text-gray-600" />
                 <span className="text-sm font-medium text-gray-800">Actions sur les documents</span>
                 {customEmailContent && (
                   <Badge variant="secondary" className="ml-2 text-xs">
                     Contenu personnalisé
                   </Badge>
                 )}
               </div>
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={async () => {
                    const readyDocs = documentBatch.filter(d => d.status === 'ready');
                    for (const [index, doc] of readyDocs.entries()) {
                      if (index > 0) {
                        // Add small delay between downloads to prevent browser blocking
                        await new Promise(resolve => setTimeout(resolve, 1000));
                      }
                      await downloadDocument(doc);
                    }
                  }}
                  disabled={documentBatch.filter(d => d.status === 'ready').length === 0}
                  className="gap-2"
                >
                  <Download className="h-4 w-4" />
                  Télécharger ({documentBatch.filter(d => d.status === 'ready').length})
                </Button>
                
                <Button
                  onClick={sendAllDocuments}
                  disabled={isSending || documentBatch.filter(d => d.status === 'ready').length === 0 || !selectedEmailTemplate}
                  className="gap-2 min-w-[140px]"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Envoi...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Envoyer email avec docs ({documentBatch.filter(d => d.status === 'ready').length})
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </BlurredDialog>
    
    {/* Email Preview Modal */}
    {emailPreview && (
      <BlurredDialog open={!!emailPreview} onOpenChange={() => setEmailPreview(null)}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col w-[95vw]">
          <DialogHeader className="pb-4 border-b">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Eye className="h-5 w-5 text-blue-500" />
              Aperçu de l'email
            </DialogTitle>
            <DialogDescription>
              Prévisualisation de l'email avec les données intelligemment remplies
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-auto py-4 space-y-6">
            {/* Subject Section */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                <div className="h-2 w-2 bg-blue-500 rounded-full"></div>
                Sujet de l'email
              </label>
              <Input
                value={emailPreview.subject}
                onChange={(e) => setEmailPreview(prev => prev ? ({ ...prev, subject: e.target.value }) : prev)}
                className="text-base py-3"
                placeholder="Entrez le sujet de l'email..."
              />
            </div>

            {/* Body Section */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                <div className="h-2 w-2 bg-green-500 rounded-full"></div>
                Corps de l'email
              </label>

              {/* Rich Text Toolbar */}
              <div className="border rounded-lg bg-white shadow-sm">
                <div className="border-b p-3">
                  <div className="flex items-center gap-1 flex-wrap">
                    <Button
                      type="button"
                      variant={isFormattingActive.bold ? "default" : "ghost"}
                      size="sm"
                      onClick={() => formatText('bold')}
                      className="h-8 w-8 p-0"
                      title="Gras (Ctrl/Cmd+B)"
                    >
                      <Bold className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant={isFormattingActive.italic ? "default" : "ghost"}
                      size="sm"
                      onClick={() => formatText('italic')}
                      className="h-8 w-8 p-0"
                      title="Italique (Ctrl/Cmd+I)"
                    >
                      <Italic className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant={isFormattingActive.underline ? "default" : "ghost"}
                      size="sm"
                      onClick={() => formatText('underline')}
                      className="h-8 w-8 p-0"
                      title="Souligné (Ctrl/Cmd+U)"
                    >
                      <Underline className="h-4 w-4" />
                    </Button>

                    <div className="w-px h-6 bg-gray-300 mx-2" />

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => insertList(false)}
                      className="h-8 w-8 p-0"
                      title="Liste à puces"
                    >
                      <List className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => insertList(true)}
                      className="h-8 w-8 p-0"
                      title="Liste numérotée"
                    >
                      <ListOrdered className="h-4 w-4" />
                    </Button>

                    <div className="w-px h-6 bg-gray-300 mx-2" />

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => formatText('justifyLeft')}
                      className="h-8 w-8 p-0"
                      title="Aligner à gauche"
                    >
                      <AlignLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => formatText('justifyCenter')}
                      className="h-8 w-8 p-0"
                      title="Centrer"
                    >
                      <AlignCenter className="h-4 w-4" />
                    </Button>

                    <div className="w-px h-6 bg-gray-300 mx-2" />

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => formatText('undo')}
                      className="h-8 w-8 p-0"
                      title="Annuler (Ctrl/Cmd+Z)"
                    >
                      <Undo className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => formatText('redo')}
                      className="h-8 w-8 p-0"
                      title="Rétablir (Ctrl/Cmd+Y)"
                    >
                      <Redo className="h-4 w-4" />
                    </Button>

                    <div className="w-px h-6 bg-gray-300 mx-2" />

                    <Button
                      type="button"
                      variant={isPreviewMode ? "default" : "ghost"}
                      size="sm"
                      onClick={() => setIsPreviewMode(!isPreviewMode)}
                      className="h-8 px-3 gap-1"
                      title={isPreviewMode ? "Mode édition" : "Aperçu"}
                    >
                      {isPreviewMode ? <Edit className="h-4 w-4" /> : <FileTextIcon className="h-4 w-4" />}
                      {isPreviewMode ? "Éditer" : "Aperçu"}
                    </Button>
                  </div>
                </div>

                <div className="p-6">
                  {isPreviewMode ? (
                    // Preview Mode - Clean display without editing capabilities
                    <div
                      className="prose prose-sm max-w-none min-h-[300px] prose-headings:text-gray-900 prose-p:text-gray-700 prose-strong:text-gray-900 prose-a:text-blue-600 hover:prose-a:text-blue-800 bg-gray-50 rounded p-4"
                      style={{
                        lineHeight: '1.6',
                        fontSize: '14px'
                      }}
                      dangerouslySetInnerHTML={{
                        __html: bodyEditorRef.current?.innerHTML || emailPreview.body
                      }}
                    />
                  ) : (
                    // Edit Mode - Full editing capabilities
                    <div
                      ref={bodyEditorRef}
                      className="prose prose-sm max-w-none focus:outline-none min-h-[300px] prose-headings:text-gray-900 prose-p:text-gray-700 prose-strong:text-gray-900 prose-a:text-blue-600 hover:prose-a:text-blue-800"
                      contentEditable
                      suppressContentEditableWarning
                      dangerouslySetInnerHTML={{ __html: emailPreview.body }}
                      onKeyDown={handleKeyDown}
                      onKeyUp={updateFormattingState}
                      onMouseUp={updateFormattingState}
                      spellCheck={true}
                      style={{
                        lineHeight: '1.6',
                        fontSize: '14px'
                      }}
                    />
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                💡 Conseil : Utilisez Ctrl/Cmd+B (gras), Ctrl/Cmd+I (italique), Ctrl/Cmd+U (souligné) | Ctrl/Cmd+Z (annuler), Ctrl/Cmd+Y (rétablir) | Bouton "Aperçu" pour voir le résultat final | Correction orthographique activée
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="border-t pt-4 flex justify-between items-center">
            <Button
              variant="outline"
              onClick={rejectEditedContent}
              className="gap-2"
            >
              <X className="h-4 w-4" />
              Annuler
            </Button>

            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">
                Les modifications seront sauvegardées pour l'envoi
              </span>
              <Button
                onClick={acceptEditedContent}
                className="gap-2"
              >
                <Check className="h-4 w-4" />
                Accepter et continuer
              </Button>
            </div>
          </div>
        </DialogContent>
      </BlurredDialog>
    )}

    {/* Document Field Editor Modal */}
    {isDocumentEditorOpen && editingDocument && (
      <BlurredDialog open={isDocumentEditorOpen} onOpenChange={() => cancelDocumentEditing()}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader className="pb-4 border-b">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Edit3 className="h-5 w-5 text-blue-500" />
              Éditeur de champs - {editingDocument.templateName}
            </DialogTitle>
            <DialogDescription>
              Modifiez les valeurs des champs du document. Les modifications seront sauvegardées et le PDF sera régénéré.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-auto py-4">
            {isUpdatingDocument ? (
              <div className="flex justify-center items-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <span className="ml-2 text-muted-foreground">Chargement des champs...</span>
              </div>
            ) : (
              <div className="space-y-4">
                {Object.keys(documentFieldValues).length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>Aucun champ éditable trouvé dans ce document.</p>
                    <p className="text-sm mt-2">Les champs peuvent être configurés dans "Gérer les Modèles".</p>
                  </div>
                ) : (
                  <>
                    {Object.values(documentFieldValues).every(value => !value || value.trim() === '') && (
                      <div className="text-center py-4 text-muted-foreground bg-blue-50 rounded-lg border border-blue-200">
                        <p className="font-medium text-blue-800">Champs vides détectés</p>
                        <p className="text-sm text-blue-600 mt-1">Tous les champs sont actuellement vides. Vous pouvez les remplir maintenant.</p>
                      </div>
                    )}

                    {Object.entries(documentFieldValues).map(([fieldName, fieldValue]) => (
                      <div key={fieldName} className="space-y-2">
                        <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                          <div className="h-2 w-2 bg-blue-500 rounded-full"></div>
                          {fieldName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                        </label>
                        <Input
                          value={fieldValue || ''}
                          onChange={(e) => updateDocumentFieldValue(fieldName, e.target.value)}
                          placeholder={`Entrez la valeur pour ${fieldName}...`}
                          className="w-full"
                        />
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="border-t pt-4 flex justify-between items-center">
            <Button
              variant="outline"
              onClick={cancelDocumentEditing}
              disabled={isUpdatingDocument}
              className="gap-2"
            >
              <X className="h-4 w-4" />
              Annuler
            </Button>

            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">
                {Object.keys(documentFieldValues).length} champ(s) à modifier
              </span>
              <Button
                onClick={saveDocumentFieldChanges}
                disabled={isUpdatingDocument || Object.keys(documentFieldValues).length === 0}
                className="gap-2"
              >
                {isUpdatingDocument ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sauvegarde...
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    Sauvegarder
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </BlurredDialog>
    )}
    </>
  );
}; 