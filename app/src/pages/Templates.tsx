import React, { useState, useEffect, useCallback, useRef } from "react";
import { Helmet } from "react-helmet";
import { useLocation } from "react-router-dom";
import {
  Plus,
  FileText,
  Upload,
  Edit,
  Eye,
  Trash2,
  Code2,
  Mail,
  // ClipboardList,  // Hidden for now
  Loader2,
  Settings
} from "lucide-react";
import Layout from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import supabaseService from "@/services/api/supabaseService";
import { supabase } from "@/integrations/supabase/client";
import PdfFieldEditor from '@/components/pdf/PdfFieldEditor';

// CRITICAL: Memoized wrapper to prevent cascade re-renders
const MemoizedPdfFieldEditor = React.memo(PdfFieldEditor);
import EmailTemplateEditor from '@/components/communications/EmailTemplateEditorModal';
// import { SimpleQuestionnaireBuilder } from "@/components/templates/SimpleQuestionnaireBuilder";  // Hidden for now
import { DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";


// Types for our template data
interface PdfTemplate {
  id: string;
  name: string;
  template_key: string;
  updated_at: string;
  storage_path?: string;
  placeholderCount?: number;
}

// interface QuestionnaireTemplate {  // Hidden for now
//   id: string;
//   name: string;
//   description: string;
//   created_at: string;
//   updated_at: string;
//   is_active: boolean;
// }

interface EmailTemplate {
  id: string;
  name: string;
  subject: string | null;
  body: string | null;
  updated_at: string;
}

export default function Templates() {
  const { toast } = useToast();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState("pdf");
  const [searchTerm, setSearchTerm] = useState("");

  // PDF Templates State
  const [pdfTemplates, setPdfTemplates] = useState<PdfTemplate[]>([]);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [selectedPdfFile, setSelectedPdfFile] = useState<File | null>(null);
  const [isPdfNameModalOpen, setIsPdfNameModalOpen] = useState(false);
  const [pdfTemplateName, setPdfTemplateName] = useState('');
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [selectedPdfTemplate, setSelectedPdfTemplate] = useState<PdfTemplate | null>(null);
  const [isPdfEditorOpen, setIsPdfEditorOpen] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [placeholderMapping, setPlaceholderMapping] = useState<any>(null);
  
  // PDF editor state - keep completely separate and stable
  const [pdfEditorConfig, setPdfEditorConfig] = useState<{
    fileId: string;
    templateName: string;
    pdfUrl: string;
    initialMapping: any;
  } | null>(null);

  // Ref for dialog content to control mouse events
  const dialogContentRef = useRef<HTMLDivElement>(null);

  // Questionnaire Templates State - Hidden for now
  // const [questionnaireTemplates, setQuestionnaireTemplates] = useState<QuestionnaireTemplate[]>([]);
  // const [isLoadingQuestionnaires, setIsLoadingQuestionnaires] = useState(true);
  // const [isQuestionnaireBuilderOpen, setIsQuestionnaireBuilderOpen] = useState(false);
  // const [editingQuestionnaireTemplate, setEditingQuestionnaireTemplate] = useState<QuestionnaireTemplate | null>(null);

  // Email Templates State
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplate[]>([]);
  const [isLoadingEmails, setIsLoadingEmails] = useState(true);
  const [isEmailEditorOpen, setIsEmailEditorOpen] = useState(false);
  const [editingEmailTemplate, setEditingEmailTemplate] = useState<EmailTemplate | null>(null);
  const [emailTemplateToDelete, setEmailTemplateToDelete] = useState<EmailTemplate | null>(null);
  const [isDeletingEmailTemplate, setIsDeletingEmailTemplate] = useState(false);

  // PDF Templates Delete State
  const [pdfTemplateToDelete, setPdfTemplateToDelete] = useState<PdfTemplate | null>(null);
  const [isDeletingPdfTemplate, setIsDeletingPdfTemplate] = useState(false);

  // Load all templates on mount
  useEffect(() => {
    loadAllTemplates();
  }, []);

  // Sync search term with URL parameters
  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const searchParam = urlParams.get('search');
    setSearchTerm(searchParam || '');
  }, [location.search]);

  // CRITICAL: Global mouse event isolation when PDF editor is open - SELECTIVE BLOCKING
  useEffect(() => {
    if (!isPdfEditorOpen) return;

    const handleGlobalMouseMove = (e: MouseEvent) => {
      // Check if mouse is inside the PDF editor modal
      const target = e.target as Element;
      const pdfModal = target?.closest('.pdf-editor-modal');

      if (pdfModal) {
        // Inside PDF editor modal - allow ALL normal behavior for field creation
        return;
      }

      // Outside modal - prevent event propagation to stop blinking
      e.stopPropagation();
    };

    const handleGlobalMouseEnter = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target && !target.closest('.pdf-editor-modal')) {
        e.stopPropagation();
      }
    };

    const handleGlobalMouseLeave = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target && !target.closest('.pdf-editor-modal')) {
        e.stopPropagation();
      }
    };

    // Add global event listeners with capture to intercept early
    document.addEventListener('mousemove', handleGlobalMouseMove, { capture: true, passive: true });
    document.addEventListener('mouseenter', handleGlobalMouseEnter, { capture: true, passive: true });
    document.addEventListener('mouseleave', handleGlobalMouseLeave, { capture: true, passive: true });

    return () => {
      document.removeEventListener('mousemove', handleGlobalMouseMove, { capture: true });
      document.removeEventListener('mouseenter', handleGlobalMouseEnter, { capture: true });
      document.removeEventListener('mouseleave', handleGlobalMouseLeave, { capture: true });
    };
  }, [isPdfEditorOpen]);

  const loadAllTemplates = async () => {
    await Promise.all([
      loadPdfTemplates(),
      // loadQuestionnaireTemplates(),  // Hidden for now
      loadEmailTemplates()
    ]);
  };

  // PDF Templates Functions
  const loadPdfTemplates = useCallback(async () => {
    setIsLoadingPdf(true);
    try {
      const templates = await supabaseService.getDocumentTemplatesForUser();
      const pdfTemplates = templates.filter(t => t.template_type === 'pdf');
      
      // Load placeholder count for each PDF template
      const pdfTemplatesWithPlaceholders = await Promise.all(
        pdfTemplates.map(async (template) => {
          try {
            const mapping = await supabaseService.getPdfPlaceholderMapping(template.id);
            const placeholderCount = mapping?.placeholders?.length || 0;
            
            return {
              id: template.id,
              name: template.name,
              template_key: template.template_key,
              updated_at: template.updated_at,
              storage_path: template.storage_path,
              placeholderCount
            };
          } catch (error) {
            console.error(`Error loading placeholders for template ${template.id}:`, error);
            // Return template with 0 placeholders if there's an error
            return {
              id: template.id,
              name: template.name,
              template_key: template.template_key,
              updated_at: template.updated_at,
              storage_path: template.storage_path,
              placeholderCount: 0
            };
          }
        })
      );
      
      setPdfTemplates(pdfTemplatesWithPlaceholders);
    } catch (error) {
      console.error("Error loading PDF templates:", error);
      toast({ title: "Erreur", description: "Impossible de charger les modèles PDF", variant: "destructive" });
    } finally {
      setIsLoadingPdf(false);
    }
  }, [toast]);

  // IMMEDIATE CLOSE: Background save processing after editor closes
  const handlePdfEditorSave = useCallback((mapping: any) => {
    if (!pdfEditorConfig) return;

    // Use startTransition for non-urgent state updates to prevent blinking
    React.startTransition(() => {
      // Close editor immediately
      setIsPdfEditorOpen(false);
      // Clean up configuration
      setPdfEditorConfig(null);
    });

    // Handle save in background
    const saveInBackground = async () => {
      try {
        await supabaseService.savePdfPlaceholderMapping(pdfEditorConfig.fileId, mapping);

        // Success notification after background save
        toast({
          title: "Succès",
          description: `${mapping.placeholders?.length || 0} champ(s) enregistré(s) avec succès`
        });

        // Optionally reload templates to show updated placeholder count
        React.startTransition(() => {
          loadPdfTemplates();
        });

      } catch (error) {
        console.error('Error saving PDF mapping:', error);
        toast({
          title: "Erreur",
          description: "Erreur lors de la sauvegarde des champs",
          variant: "destructive"
        });
      }
    };

    // Start background save
    saveInBackground();
  }, [pdfEditorConfig?.fileId, toast, loadPdfTemplates]);
  
  const handlePdfEditorCancel = useCallback(() => {
    // IMMEDIATE CLOSE: Close editor immediately on cancel with startTransition
    React.startTransition(() => {
      setIsPdfEditorOpen(false);
      setPdfEditorConfig(null); // Clean up
    });
  }, []);

  const handlePdfUpload = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        if (file.type !== "application/pdf") {
          toast({ title: "Fichier Invalide", description: "Veuillez sélectionner un fichier PDF.", variant: "destructive" });
          return;
        }
        if (file.size > 10 * 1024 * 1024) { // 10MB limit
          toast({ title: "Fichier Trop Volumineux", description: "La taille du PDF ne doit pas dépasser 10MB.", variant: "destructive" });
          return;
        }
        setSelectedPdfFile(file);
        setPdfTemplateName(file.name.replace(/\.pdf$/i, ''));
        setIsPdfNameModalOpen(true);
      }
    };
    input.click();
  };

  const confirmPdfUpload = async () => {
    if (!selectedPdfFile || !pdfTemplateName.trim()) {
      toast({ title: "Erreur", description: "Un nom et un fichier PDF sont requis", variant: "destructive" });
      return;
    }

    try {
      setIsUploadingPdf(true);
      // Create a clean, user-friendly template key without timestamp
      const cleanName = pdfTemplateName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_');
      const templateKey = `pdf_${cleanName}`;
      
      const newTemplate = await supabaseService.uploadPdfDocumentTemplate(
        selectedPdfFile,
        pdfTemplateName.trim(),
        templateKey
      );

      setPdfTemplates(prev => [{
        id: newTemplate.id,
        name: newTemplate.name,
        template_key: newTemplate.template_key,
        updated_at: newTemplate.updated_at,
        storage_path: newTemplate.storage_path,
        placeholderCount: 0
      }, ...prev]);

      toast({ title: "Succès", description: `Modèle PDF '${pdfTemplateName}' créé` });
      
      setPdfTemplateName("");
      setSelectedPdfFile(null);
      setIsPdfNameModalOpen(false);
    } catch (error) {
      console.error("Error uploading PDF template:", error);
      toast({ title: "Erreur", description: "Impossible de charger le modèle PDF", variant: "destructive" });
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const handleEditPdf = async (template: PdfTemplate) => {
    try {
      // Get PDF URL from storage
      if (template.storage_path) {
        const { data, error } = await supabase.storage
          .from('templates')
          .createSignedUrl(template.storage_path, 3600);
          
        if (error) throw error;
        
        // Load existing placeholder mapping
        const mapping = await supabaseService.getPdfPlaceholderMapping(template.id);
        
        // Set up completely isolated config for PDF editor
        setPdfEditorConfig({
          fileId: template.id,
          templateName: template.name,
          pdfUrl: data.signedUrl,
          initialMapping: mapping
        });
        
        // Open the placeholder editor
        setIsPdfEditorOpen(true);
      }
    } catch (error) {
      console.error('Error loading PDF:', error);
      toast({ 
        title: "Erreur", 
        description: "Impossible de charger le PDF", 
        variant: "destructive" 
      });
    }
  };

  // Questionnaire Templates Functions - Hidden for now
  // const loadQuestionnaireTemplates = async () => {
  //   setIsLoadingQuestionnaires(true);
  //   try {
  //     const { data: { user } } = await supabase.auth.getUser();
  //     if (user) {
  //       const templates = await supabaseService.getQuestionnaireTemplates({ doctorId: user.id });
  //       setQuestionnaireTemplates(templates);
  //     }
  //   } catch (error) {
  //     console.error("Error loading questionnaire templates:", error);
  //     toast({ title: "Erreur", description: "Impossible de charger les questionnaires", variant: "destructive" });
  //   } finally {
  //     setIsLoadingQuestionnaires(false);
  //   }
  // };

  // Email Templates Functions  
  const loadEmailTemplates = async () => {
    setIsLoadingEmails(true);
    try {
      // Ensure default email templates exist for all users
      await Promise.all([
        ensureDefaultFactureTemplate(),
        ensureDefaultAppointmentReminderTemplate(),
      ]);
      
      // Get the template list with basic info including subject
      const templateList = await supabaseService.getEmailTemplatesForUser();
      
      // Map the template list data - subject is now included, body loaded on demand
      const mappedTemplates = templateList.map(t => ({
        id: t.id,
        name: t.name,
        subject: t.subject,
        body: null, // Still loaded on demand when editing
        updated_at: t.updated_at
      }));
      setEmailTemplates(mappedTemplates);
    } catch (error) {
      console.error("Error loading email templates:", error);
      toast({ title: "Erreur", description: "Impossible de charger les modèles email", variant: "destructive" });
    } finally {
      setIsLoadingEmails(false);
    }
  };

  // Ensure default Facture email template exists for the current user
  const ensureDefaultFactureTemplate = async () => {
    try {
      // Check if the Facture template already exists for this user
      const existingTemplate = await supabaseService.getEmailTemplateByName("Facture");
      
      if (!existingTemplate) {
        console.log("Creating default Facture email template...");
        
        // Create a default Facture template for the user
        await supabaseService.createEmailTemplate({
          name: "Facture",
          subject: "Facture {{invoiceNumber}} - {{patientName}}",
          body: `
          <html>
            <body>
              <p>Bonjour {{patientName}},</p>
              <p>Nous espérons que vous allez bien.</p>
              <p>Veuillez trouver ci-joint votre facture n° {{invoiceNumber}} datée du {{invoiceDate}} pour un montant total de {{invoiceAmount}}.</p>
              <p>Pour toute question concernant cette facture ou votre traitement, n'hésitez pas à nous contacter.</p>
              <p>Nous vous remercions de votre confiance.</p>
              <p>Cordialement,</p>
              <p>Votre praticien</p>
            </body>
          </html>
          `
        });
        
        console.log("Default Facture email template created successfully.");
      }
    } catch (error) {
      console.error("Error ensuring default Facture template:", error);
      // Don't throw error as this shouldn't block template loading
    }
  };

  // Ensure default "Rappel de Rendez-vous Automatique" email template exists for the current user
  const ensureDefaultAppointmentReminderTemplate = async () => {
    try {
      const existingTemplate = await supabaseService.getEmailTemplateByName("Rappel de Rendez-vous Automatique");
      if (!existingTemplate) {
        console.log("Creating default Rappel de Rendez-vous Automatique email template...");
        await supabaseService.createEmailTemplate({
          name: "Rappel de Rendez-vous Automatique",
          subject: "Rappel: votre rendez-vous le {appointmentDate} à {appointmentTime}",
          body: `
          <html>
            <body>
              <p>Bonjour {patientName},</p>
              <p>Petit rappel de votre rendez-vous :</p>
              <ul>
                <li>Date : {appointmentDate}</li>
                <li>Heure : {appointmentTime}</li>
                <li>Durée : {appointmentDuration} minutes</li>
                <li>Type : {appointmentType}</li>
              </ul>
              {hasAppointmentNotesStart}
                <p>Notes: {appointmentNotes}</p>
              {hasAppointmentNotesEnd}
              <p>Cordialement,</p>
              <p>{cabinetName}<br/>{cabinetSignature}</p>
            </body>
          </html>
          `,
        });
        console.log("Default Rappel de Rendez-vous Automatique email template created successfully.");
      }
    } catch (error) {
      console.error("Error ensuring default appointment reminder template:", error);
    }
  };

  // Note: We intentionally do NOT auto-create a separate "Confirmation de Rendez-vous" template.
  // The app uses a single non-deletable appointment email template: "Rappel de Rendez-vous Automatique".

  const handleCreateEmailTemplate = () => {
    setEditingEmailTemplate(null);
    setIsEmailEditorOpen(true);
  };

  const handleEditEmailTemplate = async (template: EmailTemplate) => {
    try {
      // Load full template content
      const fullTemplate = await supabaseService.getEmailTemplateById(template.id);
      if (fullTemplate) {
        setEditingEmailTemplate({
          id: fullTemplate.id,
          name: fullTemplate.name,
          subject: fullTemplate.subject,
          body: fullTemplate.body,
          updated_at: fullTemplate.updated_at
        });
        setIsEmailEditorOpen(true);
      } else {
        toast({ title: "Erreur", description: "Modèle introuvable.", variant: "destructive" });
      }
    } catch (error) {
      console.error("Error loading email template:", error);
      toast({ title: "Erreur", description: "Impossible de charger le modèle.", variant: "destructive" });
    }
  };

  const handleDeleteEmailTemplate = async () => {
    if (!emailTemplateToDelete) return;

    setIsDeletingEmailTemplate(true);
    try {
      await supabaseService.deleteEmailTemplate(emailTemplateToDelete.id);
      toast({ title: "Succès", description: `Modèle '${emailTemplateToDelete.name}' supprimé.` });
      setEmailTemplateToDelete(null);
      loadEmailTemplates();
    } catch (error: any) {
      console.error("Error deleting email template:", error);
      toast({ title: "Erreur", description: error.message || "Impossible de supprimer le modèle.", variant: "destructive" });
    } finally {
      setIsDeletingEmailTemplate(false);
    }
  };

  const handleDeletePdfTemplate = async () => {
    if (!pdfTemplateToDelete) return;

    setIsDeletingPdfTemplate(true);
    try {
      await supabaseService.deleteDocumentTemplate(pdfTemplateToDelete.id);
      toast({ title: "Succès", description: `Modèle '${pdfTemplateToDelete.name}' supprimé.` });
      setPdfTemplateToDelete(null);
      loadPdfTemplates();
    } catch (error: any) {
      console.error("Error deleting PDF template:", error);
      toast({ title: "Erreur", description: error.message || "Impossible de supprimer le modèle.", variant: "destructive" });
    } finally {
      setIsDeletingPdfTemplate(false);
    }
  };

  // const handleCreateQuestionnaire = () => { // Hidden for now
  //   setEditingQuestionnaireTemplate(null);
  //   setIsQuestionnaireBuilderOpen(true);
  // };

  // const handleEditQuestionnaire = async (template: QuestionnaireTemplate) => { // Hidden for now
  //   try {
  //     // Load full template data
  //     const fullTemplate = await supabaseService.getQuestionnaireTemplate(template.id);
  //     if (fullTemplate) {
  //       setEditingQuestionnaireTemplate(fullTemplate);
  //       setIsQuestionnaireBuilderOpen(true);
  //     } else {
  //       toast({ title: "Erreur", description: "Questionnaire introuvable.", variant: "destructive" });
  //     }
  //   } catch (error) {
  //     console.error("Error loading questionnaire template:", error);
  //     toast({ title: "Erreur", description: "Impossible de charger le questionnaire.", variant: "destructive" });
  //   }
  // };

  // const handleDeleteQuestionnaire = async (templateId: string) => { // Hidden for now
  //   if (!window.confirm("Êtes-vous sûr de vouloir supprimer ce questionnaire? Cette action est irréversible.")) {
  //     return;
  //   }
    
  //   try {
  //     await supabaseService.deleteQuestionnaireTemplate(templateId);
  //     toast({ title: "Succès", description: "Questionnaire supprimé." });
  //     loadQuestionnaireTemplates(); // Reload the list
  //   } catch (error: any) {
  //     console.error("Error deleting questionnaire:", error);
  //     toast({ title: "Erreur", description: error.message || "Impossible de supprimer le questionnaire.", variant: "destructive" });
  //   }
  // };

  // Filter templates based on search
  const filteredPdfTemplates = pdfTemplates.filter(t => 
    t.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // const filteredQuestionnaireTemplates = questionnaireTemplates.filter(t =>  // Hidden for now
  //   t.name.toLowerCase().includes(searchTerm.toLowerCase())
  // );

  const filteredEmailTemplates = emailTemplates.filter(t => 
    t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (t.subject && t.subject.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <Layout>
      <Helmet>
        <title>Modèles - DOCM</title>
      </Helmet>
      
      <div className="w-full max-w-none space-y-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <h1 className="text-2xl sm:text-3xl font-bold">Modèles</h1>
              </div>

              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="pdf" className="flex items-center space-x-2 text-xs sm:text-sm">
                    <FileText className="h-4 w-4" />
                    <span className="hidden sm:inline">Documents PDF</span>
                    <span className="sm:hidden">PDF</span>
                  </TabsTrigger>
                  {/* <TabsTrigger value="questionnaires" className="flex items-center space-x-2">
                    <ClipboardList className="h-4 w-4" />
                    <span>Questionnaires</span>
                  </TabsTrigger> */}
                  <TabsTrigger value="emails" className="flex items-center space-x-2 text-xs sm:text-sm">
                    <Mail className="h-4 w-4" />
                    <span>Emails</span>
                  </TabsTrigger>
                </TabsList>

                {/* PDF Templates Tab */}
                <TabsContent value="pdf" className="space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <h2 className="text-lg sm:text-xl font-semibold">Modèles PDF Documents</h2>
                    <Button onClick={handlePdfUpload} className="w-full sm:w-auto">
                      <Upload className="h-4 w-4 mr-2" />
                      <span className="hidden sm:inline">Importer PDF</span>
                      <span className="sm:hidden">Importer</span>
                    </Button>
                  </div>

                  {isLoadingPdf ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-8 w-8 animate-spin" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {filteredPdfTemplates.map((template) => (
                        <Card key={template.id} className="hover:shadow-md transition-shadow">
                          <CardHeader className="pb-3">
                            <CardTitle className="text-lg flex items-center justify-between">
                              <span className="truncate">{template.name}</span>
                              <FileText className="h-5 w-5 text-blue-500 flex-shrink-0" />
                            </CardTitle>
                            <CardDescription>
                              {template.placeholderCount > 0 ? 
                                `${template.placeholderCount} champs définis` : 
                                'Champs non configurés'
                              }
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            <div className="flex space-x-2">
                              <Button 
                                variant="outline" 
                                size="sm" 
                                onClick={() => handleEditPdf(template)}
                                className="flex-1"
                              >
                                <Settings className="h-4 w-4 mr-1" />
                                Configurer
                              </Button>
                              <Button 
                                variant="outline" 
                                size="sm"
                                onClick={() => setPdfTemplateToDelete(template)}
                                className="text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Modifié le {new Date(template.updated_at).toLocaleDateString('fr-FR')}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent>

                {/* Questionnaires Tab - Hidden for now */}
                {/* <TabsContent value="questionnaires" className="space-y-4">
                  <div className="flex justify-between items-center">
                    <h2 className="text-xl font-semibold">Modèles Questionnaires</h2>
                    <Button onClick={handleCreateQuestionnaire}>
                      <Plus className="h-4 w-4 mr-2" />
                      Nouveau Questionnaire
                    </Button>
                  </div>

                  {isLoadingQuestionnaires ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-8 w-8 animate-spin" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredQuestionnaireTemplates.map((template) => (
                        <Card key={template.id} className="hover:shadow-md transition-shadow">
                          <CardHeader className="pb-3">
                            <CardTitle className="text-lg flex items-center justify-between">
                              <span className="truncate">{template.name}</span>
                              <ClipboardList className="h-5 w-5 text-purple-500 flex-shrink-0" />
                            </CardTitle>
                            <CardDescription className="truncate">
                              {template.description || 'Aucune description'}
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            <Badge variant={template.is_active ? "default" : "secondary"}>
                              {template.is_active ? "Actif" : "Inactif"}
                            </Badge>
                            <div className="flex space-x-2">
                              <Button 
                                variant="outline" 
                                size="sm" 
                                className="flex-1"
                                onClick={() => handleEditQuestionnaire(template)}
                              >
                                <Edit className="h-4 w-4 mr-1" />
                                Modifier
                              </Button>
                              <Button 
                                variant="destructive" 
                                size="sm"
                                onClick={() => handleDeleteQuestionnaire(template.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Modifié le {new Date(template.updated_at).toLocaleDateString('fr-FR')}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent> */}

                {/* Email Templates Tab */}
                <TabsContent value="emails" className="space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <h2 className="text-lg sm:text-xl font-semibold">Modèles Email</h2>
                    <Button onClick={handleCreateEmailTemplate} className="w-full sm:w-auto">
                      <Plus className="h-4 w-4 mr-2" />
                      <span className="hidden sm:inline">Nouveau Email</span>
                      <span className="sm:hidden">Nouveau</span>
                    </Button>
                  </div>

                  {isLoadingEmails ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-8 w-8 animate-spin" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {filteredEmailTemplates.map((template) => (
                        <Card key={template.id} className="hover:shadow-md transition-shadow">
                          <CardHeader className="pb-3">
                            <CardTitle className="text-lg flex items-center justify-between">
                              <span className="truncate">{template.name}</span>
                              <Mail className="h-5 w-5 text-green-500 flex-shrink-0" />
                            </CardTitle>
                            <CardDescription className="truncate">
                              {template.subject || 'Aucun sujet'}
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            <div className="flex space-x-2">
                              <Button 
                                variant="outline" 
                                size="sm" 
                                className="flex-1"
                                onClick={() => handleEditEmailTemplate(template)}
                              >
                                <Edit className="h-4 w-4 mr-1" />
                                Modifier
                              </Button>
                              {!(template.name === 'Facture' || template.name === 'Rappel de Rendez-vous Automatique') && (
                                <Button 
                                  variant="outline" 
                                  size="sm"
                                  onClick={() => setEmailTemplateToDelete(template)}
                                  className="text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300 hover:text-red-700"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Modifié le {new Date(template.updated_at).toLocaleDateString('fr-FR')}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
      </div>

      {/* PDF Upload Modal */}
      <BlurredDialog open={isPdfNameModalOpen} onOpenChange={setIsPdfNameModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nommer le modèle PDF</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-sm font-medium">Nom du modèle</label>
              <Input
                value={pdfTemplateName}
                onChange={(e) => setPdfTemplateName(e.target.value)}
                placeholder="Nom du modèle..."
                className="mt-1"
              />
            </div>
            <div className="flex justify-end space-x-2">
              <Button 
                variant="outline" 
                onClick={() => setIsPdfNameModalOpen(false)}
                disabled={isUploadingPdf}
              >
                Annuler
              </Button>
              <Button 
                onClick={confirmPdfUpload}
                disabled={isUploadingPdf}
              >
                {isUploadingPdf && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Créer
              </Button>
            </div>
          </div>
        </DialogContent>
      </BlurredDialog>

      {/* Email Template Editor Modal */}
      <EmailTemplateEditor
        isOpen={isEmailEditorOpen}
        onClose={() => setIsEmailEditorOpen(false)}
        onSave={() => {
          loadEmailTemplates();
          setIsEmailEditorOpen(false);
        }}
        templateToEdit={editingEmailTemplate}
      />

      {/* Email Template Delete Confirmation */}
      <BlurredDialog open={!!emailTemplateToDelete} onOpenChange={(open) => !open && setEmailTemplateToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmer la suppression</DialogTitle>
            <DialogDescription>
              Êtes-vous sûr de vouloir supprimer le modèle "{emailTemplateToDelete?.name}"? Cette action est irréversible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailTemplateToDelete(null)} disabled={isDeletingEmailTemplate}>
              Annuler
            </Button>
            <Button 
              onClick={handleDeleteEmailTemplate} 
              disabled={isDeletingEmailTemplate}
              variant="destructive"
            >
              {isDeletingEmailTemplate && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </BlurredDialog>

      {/* PDF Template Delete Confirmation */}
      <BlurredDialog open={!!pdfTemplateToDelete} onOpenChange={(open) => !open && setPdfTemplateToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmer la suppression</DialogTitle>
            <DialogDescription>
              Êtes-vous sûr de vouloir supprimer le modèle PDF "{pdfTemplateToDelete?.name}"? Cette action est irréversible et supprimera également le fichier PDF associé.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPdfTemplateToDelete(null)} disabled={isDeletingPdfTemplate}>
              Annuler
            </Button>
            <Button 
              onClick={handleDeletePdfTemplate} 
              disabled={isDeletingPdfTemplate}
              variant="destructive"
            >
              {isDeletingPdfTemplate && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </BlurredDialog>

        {/* Simple Questionnaire Builder - Hidden for now */}
        {/* <SimpleQuestionnaireBuilder
          isOpen={isQuestionnaireBuilderOpen}
          onClose={() => setIsQuestionnaireBuilderOpen(false)}
          onSave={() => {
            loadQuestionnaireTemplates();
            setIsQuestionnaireBuilderOpen(false);
          }}
          templateToEdit={editingQuestionnaireTemplate}
        /> */}

      {/* PDF Field Editor Modal - SELECTIVE EVENT BLOCKING */}
      {pdfEditorConfig && isPdfEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center"
          onClick={(e) => {
            // Close dialog when clicking outside
            if (e.target === e.currentTarget) {
              handlePdfEditorCancel();
            }
          }}
        >
          <div
            className="pdf-editor-modal bg-white rounded-lg shadow-xl w-[90vw] h-[95vh] flex flex-col max-w-7xl"
            style={{
              // CRITICAL: Prevent visual blinking during re-renders
              willChange: 'auto',
              backfaceVisibility: 'hidden',
              transform: 'translateZ(0)',
              // Isolate this dialog from parent re-renders
              contain: 'layout style paint'
            }}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b bg-white rounded-t-lg">
              <h2 className="text-lg font-semibold">
                Éditeur de champs PDF - {pdfEditorConfig.templateName}
              </h2>
              <button
                onClick={handlePdfEditorCancel}
                className="absolute top-4 right-4 text-gray-500 hover:text-gray-700"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Content - Allow PDF editor to handle its own mouse events */}
            <div className="flex-1 overflow-hidden">
              <MemoizedPdfFieldEditor
                key={`pdf-editor-${pdfEditorConfig.fileId}-${pdfEditorConfig.pdfUrl}`} // Ultra-stable key
                pdfUrl={pdfEditorConfig.pdfUrl}
                existingMapping={pdfEditorConfig.initialMapping}
                onSave={handlePdfEditorSave}
                fileId={pdfEditorConfig.fileId}
                templateName={pdfEditorConfig.templateName}
                onCancel={handlePdfEditorCancel}
              />
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
} 