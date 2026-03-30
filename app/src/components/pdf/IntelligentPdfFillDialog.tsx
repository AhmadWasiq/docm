import React, { useState } from 'react';
import { Dialog, NoCloseButtonDialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { useToast } from '@/hooks/use-toast';
import { Steps, Step } from '../ui/steps';
import { Loader2, AlertCircle, X, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import MappingPreviewUI from './MappingPreviewUI';
import pdfIntelligenceService from '@/services/pdfIntelligenceService';
import supabaseService from '@/services/api/supabaseService';
import { cleanFilenameForDisplay } from '@/lib/utils';

interface IntelligentPdfFillDialogProps {
  open: boolean;
  consultationId: string;
  onOpenChange: (open: boolean) => void;
}

type WorkflowStep = 'select-template' | 'processing' | 'preview' | 'success' | 'error';

const IntelligentPdfFillDialog: React.FC<IntelligentPdfFillDialogProps> = ({
  open,
  consultationId,
  onOpenChange,
}) => {
  const { toast } = useToast();
  const [step, setStep] = useState<WorkflowStep>('select-template');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [templates, setTemplates] = useState<Array<{id: string, name: string}>>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(true);
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [documentInfo, setDocumentInfo] = useState<{
    documentId: string;
    accessToken: string;
    filename: string;
  } | null>(null);

  const resetState = () => {
    setStep('select-template');
    setSelectedTemplateId(null);
    setMapping({});
    setErrorMessage('');
    setIsGeneratingPdf(false);
    setSelectedTemplate('');
    setDocumentInfo(null);
  };

  // Load templates directly in this component
  React.useEffect(() => {
    const loadTemplates = async () => {
      if (!open) return;
      
      try {
        setIsLoadingTemplates(true);
        const templateList = await supabaseService.getDocumentTemplatesForUser();
        
        // Filter to only include PDF templates
        const pdfTemplates = templateList
          .filter(t => t.template_type === 'pdf')
          .map(t => ({
            id: t.id,
            name: t.name
          }));
        
        setTemplates(pdfTemplates);
        
        // Set first template as default if available
        if (pdfTemplates.length > 0) {
          setSelectedTemplate(pdfTemplates[0].id);
        }
      } catch (error) {
        console.error('Error loading PDF templates:', error);
        toast({
          title: 'Erreur',
          description: 'Impossible de charger les modèles PDF',
          variant: 'destructive',
        });
      } finally {
        setIsLoadingTemplates(false);
      }
    };

    loadTemplates();
  }, [open, toast]);

  const handleTemplateSelect = async (templateId: string) => {
    setSelectedTemplateId(templateId);
    setStep('processing');

    try {
      // Start the intelligent PDF population process
      const result = await pdfIntelligenceService.intelligentPdfPopulation(
        consultationId,
        templateId
      );

      if (!result.success) {
        setErrorMessage(result.error || 'Une erreur est survenue lors du traitement');
        setStep('error');
        return;
      }

      // If successful, set the mapping and save document info
      if (result.mapping && typeof result.mapping === 'object') {
        setMapping(result.mapping as Record<string, string>);
      }
      
      if (result.documentId && result.accessToken && result.filename) {
        setDocumentInfo({
          documentId: result.documentId,
          accessToken: result.accessToken,
          filename: result.filename
        });
      }
      
      setStep('preview');
    } catch (error) {
      console.error('Error in PDF intelligence workflow:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Une erreur inconnue est survenue');
      setStep('error');
    }
  };

  const handleViewDocument = () => {
    if (!documentInfo) return;
    
    // Open the document in a new tab
    window.open(`/document/${documentInfo.accessToken}`, '_blank');
    
    // Show success message
    toast({
      title: 'PDF généré avec succès',
      description: 'Le document a été ouvert dans un nouvel onglet',
    });
    
    // Close the dialog
    onOpenChange(false);
  };

  const handleConfirmMapping = async () => {
    if (!documentInfo) return;
    
    // Since the document is already generated, just open it
    setStep('success');
  };

  const handleCancel = () => {
    onOpenChange(false);
    // Reset state after dialog is closed
    setTimeout(resetState, 300);
  };

  const handleDialogOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      onOpenChange(false);
      // Reset state after dialog is closed
      setTimeout(resetState, 300);
    }
  };

  // Render the template selection UI directly
  const renderTemplateSelection = () => (
    <Card>
      <CardHeader>
        <CardTitle>Sélectionner un modèle PDF</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {isLoadingTemplates ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : templates.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-muted-foreground">
              Aucun modèle PDF trouvé. Veuillez d'abord créer un modèle avec des emplacements définis.
            </p>
          </div>
        ) : (
          <>
            <div className="py-4">
              <Select
                value={selectedTemplate}
                onValueChange={setSelectedTemplate}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un modèle" />
                </SelectTrigger>
                <SelectContent>
                  {templates.map(template => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            <div className="flex justify-end space-x-2 mt-4">
              <Button
                variant="outline"
                onClick={handleCancel}
              >
                Annuler
              </Button>
              <Button
                onClick={() => handleTemplateSelect(selectedTemplate)}
                disabled={!selectedTemplate}
              >
                Continuer
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );

  return (
    <BlurredDialog open={open} onOpenChange={handleDialogOpenChange}>
      {/* Add semi-transparent overlay with blur */}
      {open && (
        <div 
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40"
          aria-hidden="true"
        />
      )}
      
      <NoCloseButtonDialogContent 
        className="sm:max-w-[700px] z-50 shadow-lg border-border/40 !p-0"
        onInteractOutside={(e) => {
          // Prevent closing on outside click during processing or generating PDF
          if (step === 'processing' || isGeneratingPdf) {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader className="px-6 pt-6 pb-0">
          <div className="flex justify-between items-center">
            <div className="flex-1">
              <DialogTitle className="text-xl font-semibold">
                Générer document PDF (Auto)
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground mt-1">
                Génération automatique de documents PDF avec extraction intelligente des données
              </DialogDescription>
            </div>
            <Button 
              variant="ghost" 
              size="icon"
              onClick={handleCancel}
              disabled={isGeneratingPdf || step === 'processing'}
              className="ml-4"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>
        
        <div className="px-6 pb-6">
          <div className="py-4 mb-2">
            <Steps value={
              step === 'select-template' ? 0 : 
              step === 'processing' ? 1 : 
              step === 'preview' ? 2 : 
              step === 'success' ? 3 :
              step === 'error' ? 3 : 0
            }>
              <Step value={0} title="Sélection" description="Choisir un modèle" />
              <Step value={1} title="Traitement" description="Extraction des données" />
              <Step value={2} title="Vérification" description="Vérifier les données" />
              <Step value={3} title="Complet" description="Document généré" />
            </Steps>
          </div>
          
          {step === 'select-template' && renderTemplateSelection()}
          
          {step === 'processing' && (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-8">
                <Loader2 className="h-12 w-12 animate-spin text-primary mb-4" />
                <p className="text-center">
                  Analyse et extraction intelligente des données de la consultation en cours...
                </p>
              </CardContent>
            </Card>
          )}

          {step === 'preview' && (
            <MappingPreviewUI
              mapping={mapping}
              isLoading={isGeneratingPdf}
              onConfirm={handleConfirmMapping}
              onCancel={handleCancel}
            />
          )}
          
          {step === 'success' && (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-8">
                <FileText className="h-12 w-12 text-primary mb-4" />
                <p className="text-center mb-4 font-medium">
                  Document PDF généré avec succès!
                </p>
                <p className="text-center text-muted-foreground mb-6">
                  {cleanFilenameForDisplay(documentInfo?.filename)}
                </p>
                <Button onClick={handleViewDocument}>
                  Voir le document
                </Button>
              </CardContent>
            </Card>
          )}

          {step === 'error' && (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-8">
                <AlertCircle className="h-12 w-12 text-destructive mb-4" />
                <p className="text-center mb-4">
                  {errorMessage || 'Une erreur est survenue lors du traitement'}
                </p>
                <Button onClick={handleCancel}>Fermer</Button>
              </CardContent>
            </Card>
          )}
        </div>
      </NoCloseButtonDialogContent>
    </BlurredDialog>
  );
};

export default IntelligentPdfFillDialog; 