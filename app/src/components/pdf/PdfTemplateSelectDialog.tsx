import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { BlurredDialog } from '@/components/ui/blurred-dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import supabaseService from '@/services/api/supabaseService';

interface PdfTemplateSelectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (templateId: string) => void;
}

interface TemplateOption {
  id: string;
  name: string;
}

const PdfTemplateSelectDialog: React.FC<PdfTemplateSelectDialogProps> = ({
  open,
  onOpenChange,
  onSelect,
}) => {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');

  useEffect(() => {
    const loadTemplates = async () => {
      try {
        setIsLoading(true);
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
        setIsLoading(false);
      }
    };

    if (open) {
      loadTemplates();
    }
  }, [open, toast]);

  const handleConfirm = () => {
    if (selectedTemplate) {
      onSelect(selectedTemplate);
      onOpenChange(false);
    } else {
      toast({
        title: 'Sélection requise',
        description: 'Veuillez sélectionner un modèle PDF',
        variant: 'destructive',
      });
    }
  };

  return (
    <BlurredDialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sélectionner un modèle PDF</DialogTitle>
          <DialogDescription>
            Choisissez un modèle PDF avec des emplacements définis pour le remplissage intelligent.
          </DialogDescription>
        </DialogHeader>
        
        {isLoading ? (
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
        )}
        
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Annuler
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isLoading || templates.length === 0 || !selectedTemplate}
          >
            Continuer
          </Button>
        </DialogFooter>
      </DialogContent>
    </BlurredDialog>
  );
};

export default PdfTemplateSelectDialog; 