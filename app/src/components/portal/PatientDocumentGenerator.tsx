import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Loader2, FileText, BookType } from 'lucide-react';
import supabaseService from '@/services/api/supabaseService';
import pdfIntelligenceService from '@/services/pdfIntelligenceService';
import { Steps, Step } from '../ui/steps';
import MappingPreviewUI from '../pdf/MappingPreviewUI';

interface PatientDocumentGeneratorProps {
  patientId: string;
  consultationId: string;
  onDocumentGenerated?: (documentInfo: { documentId: string; accessToken: string; filename: string }) => void;
}

type WorkflowStep = 'select-template' | 'processing' | 'preview' | 'success' | 'error';

const PatientDocumentGenerator: React.FC<PatientDocumentGeneratorProps> = ({
  patientId,
  consultationId,
  onDocumentGenerated
}) => {
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<WorkflowStep>('select-template');
  const [templates, setTemplates] = useState<Array<{id: string, name: string}>>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [documentInfo, setDocumentInfo] = useState<{
    documentId: string;
    accessToken: string;
    filename: string;
  } | null>(null);

  const resetState = () => {
    setStep('select-template');
    setSelectedTemplate('');
    setMapping({});
    setErrorMessage('');
    setDocumentInfo(null);
  };

  // Load PDF templates when dialog opens
  useEffect(() => {
    const loadTemplates = async () => {
      if (!isOpen) return;
      
      try {
        setIsLoadingTemplates(true);
        const templateList = await supabaseService.getDocumentTemplatesForUser();
        
        // Filter to only include PDF templates with placeholders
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
  }, [isOpen, toast]);

  const handleTemplateSelect = async (templateId: string) => {
    setStep('processing');

    try {
      // Use the intelligent PDF population service
      const result = await pdfIntelligenceService.intelligentPdfPopulation(
        consultationId,
        templateId
      );

      if (!result.success) {
        setErrorMessage(result.error || 'Une erreur est survenue lors du traitement');
        setStep('error');
        return;
      }

      // Set the mapping and document info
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
      console.error('Error in PDF generation:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Une erreur inconnue est survenue');
      setStep('error');
    }
  };

  const handleConfirmMapping = () => {
    setStep('success');
  };

  const handleViewDocument = () => {
    if (!documentInfo) return;
    
    // Open the document in a new tab
    window.open(`/document/${documentInfo.accessToken}`, '_blank');
    
    // Notify parent component
    if (onDocumentGenerated) {
      onDocumentGenerated(documentInfo);
    }
    
    toast({
      title: 'Document généré avec succès',
      description: 'Le document a été ouvert dans un nouvel onglet',
    });
    
    // Close the dialog and reset
    setIsOpen(false);
    setTimeout(resetState, 300);
  };

  const handleCancel = () => {
    setIsOpen(false);
    setTimeout(resetState, 300);
  };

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
              Aucun modèle PDF trouvé. Veuillez d'abord créer un modèle avec des champs définis.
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
              <Button variant="outline" onClick={handleCancel}>
                Annuler
              </Button>
              <Button
                onClick={() => handleTemplateSelect(selectedTemplate)}
                disabled={!selectedTemplate}
              >
                Générer le document
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );

  return (
    <>
      <Button 
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-2"
        variant="default"
      >
        <BookType className="h-4 w-4" />
        Générer Document (Auto)
      </Button>

      <BlurredDialog open={isOpen} onOpenChange={(open) => {
        if (!open) {
          handleCancel();
        }
      }}>
        <DialogContent className="sm:max-w-[700px] shadow-lg border-border/40">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold">
              Générer Document PDF (Auto)
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Génération automatique de documents PDF avec extraction intelligente des données de consultation
            </DialogDescription>
          </DialogHeader>
          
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
              isLoading={false}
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
                  {documentInfo?.filename}
                </p>
                <div className="flex space-x-2">
                  <Button variant="outline" onClick={handleCancel}>
                    Fermer
                  </Button>
                  <Button onClick={handleViewDocument}>
                    Voir le document
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {step === 'error' && (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-8">
                <div className="h-12 w-12 text-destructive mb-4 flex items-center justify-center">
                  <FileText className="h-8 w-8" />
                </div>
                <p className="text-center mb-4">
                  {errorMessage || 'Une erreur est survenue lors du traitement'}
                </p>
                <Button onClick={handleCancel}>Fermer</Button>
              </CardContent>
            </Card>
          )}
        </DialogContent>
      </BlurredDialog>
    </>
  );
};

export default PatientDocumentGenerator; 