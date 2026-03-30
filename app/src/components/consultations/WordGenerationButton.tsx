import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Check, FileText, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import wordTemplateService from '@/services/pdf/wordTemplateService';

interface WordGenerationButtonProps {
  transcription: string;
  templateName?: string;
  children?: React.ReactNode;
}

const WordGenerationButton: React.FC<WordGenerationButtonProps> = ({
  transcription,
  templateName = 'devis',
  children
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const { toast } = useToast();

  const handleGenerateWord = async () => {
    if (!transcription) {
      toast({
        title: "Erreur",
        description: "Aucune transcription disponible pour générer le document",
        variant: "destructive"
      });
      return;
    }

    setIsGenerating(true);
    setIsComplete(false);

    try {
      // Path to the Word template
      const templatePath = `/templates/${templateName}.docx`;
      
      // Process the document with the transcription
      const docBlob = await wordTemplateService.processConsultationDocument(templatePath, transcription);
      
      // Download the document
      wordTemplateService.downloadDocument(
        docBlob, 
        `${templateName}_${new Date().toISOString().split('T')[0]}.docx`
      );
      
      setIsComplete(true);
      toast({
        title: "Succès",
        description: "Le document Word a été généré avec succès",
      });

      // Reset complete status after 3 seconds
      setTimeout(() => setIsComplete(false), 3000);
    } catch (error) {
      console.error('Error generating Word document:', error);
      toast({
        title: "Échec",
        description: "Impossible de générer le document Word. Vérifiez la console pour plus de détails.",
        variant: "destructive"
      });
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Button
      onClick={handleGenerateWord}
      disabled={isGenerating || !transcription}
      className={isComplete ? 'bg-green-500 hover:bg-green-600' : undefined}
    >
      {isGenerating ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Génération en cours...
        </>
      ) : isComplete ? (
        <>
          <Check className="mr-2 h-4 w-4" />
          Document généré
        </>
      ) : (
        <>
          {children || (
            <>
              <FileText className="mr-2 h-4 w-4" />
              Générer Word
            </>
          )}
        </>
      )}
    </Button>
  );
};

export default WordGenerationButton; 