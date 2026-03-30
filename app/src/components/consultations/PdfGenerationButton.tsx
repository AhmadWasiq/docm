import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Check, FileText, Loader2, AlertTriangle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import htmlTemplateService from '@/services/pdf/htmlTemplateService';

interface PdfGenerationButtonProps {
  transcription: string;
  templateName?: string;
  children?: React.ReactNode;
}

const PdfGenerationButton: React.FC<PdfGenerationButtonProps> = ({
  transcription,
  templateName = 'devis',
  children
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  const handleGeneratePdf = async () => {
    if (!transcription) {
      toast({
        title: "Erreur",
        description: "Aucune transcription disponible pour générer le PDF",
        variant: "destructive"
      });
      return;
    }

    setIsGenerating(true);
    setIsComplete(false);
    setError(null);

    try {
      console.log("Starting PDF generation process...");
      
      // Generate PDF from HTML template using the transcription
      const pdfBlob = await htmlTemplateService.processConsultationDocument(transcription);
      console.log("PDF generated successfully, downloading...");
      
      // Download the generated PDF
      htmlTemplateService.downloadDocument(
        pdfBlob,
        `devis_${new Date().toISOString().split('T')[0]}.pdf`
      );
      
      setIsComplete(true);
      toast({
        title: "Succès",
        description: "Le document PDF a été généré avec succès",
      });

      // Reset complete status after 3 seconds
      setTimeout(() => setIsComplete(false), 3000);
    } catch (error) {
      console.error('Error generating PDF:', error);
      setError(error instanceof Error ? error.message : String(error));
      toast({
        title: "Échec",
        description: "Impossible de générer le PDF. Vérifiez la console pour plus de détails.",
        variant: "destructive"
      });
    } finally {
      setIsGenerating(false);
    }
  };

  if (error) {
    return (
      <div className="space-y-2">
        <Button
          onClick={handleGeneratePdf}
          disabled={isGenerating}
          variant="destructive"
        >
          <AlertTriangle className="mr-2 h-4 w-4" />
          Réessayer
        </Button>
                  <p className="text-xs text-red-600 mt-1">{error}</p>
      </div>
    );
  }

  return (
    <Button
      onClick={handleGeneratePdf}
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
          PDF généré
        </>
      ) : (
        <>
          {children || (
            <>
              <FileText className="mr-2 h-4 w-4" />
              Générer PDF
            </>
          )}
        </>
      )}
    </Button>
  );
};

export default PdfGenerationButton; 