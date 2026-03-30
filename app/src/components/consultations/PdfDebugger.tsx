import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2, List } from 'lucide-react';
import pdfService from '@/services/pdf/pdfService';

interface PdfDebuggerProps {
  templateName?: string;
}

const PdfDebugger: React.FC<PdfDebuggerProps> = ({
  templateName = 'devis'
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [fieldNames, setFieldNames] = useState<string[]>([]);
  const { toast } = useToast();

  const handleGetFieldNames = async () => {
    setIsLoading(true);
    try {
      // Path to the PDF template
      const templatePath = `/templates/${templateName}.pdf`;
      
      // Get field names from the template
      const names = await pdfService.getFormFieldNames(templatePath);
      setFieldNames(names);
      
      if (names.length === 0) {
        toast({
          title: "Attention",
          description: "Aucun champ de formulaire trouvé dans ce PDF. Il peut s'agir d'un PDF sans formulaire.",
          variant: "destructive"
        });
      } else {
        toast({
          title: "Succès",
          description: `${names.length} champs trouvés dans le PDF.`,
        });
      }
    } catch (error) {
      console.error('Error getting PDF field names:', error);
      toast({
        title: "Échec",
        description: "Impossible d'obtenir les noms des champs. Vérifiez la console pour plus de détails.",
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Débogueur de PDF</CardTitle>
        <CardDescription>
          Afficher les noms des champs du template PDF pour aider à configurer le service
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          <Button 
            onClick={handleGetFieldNames}
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Chargement...
              </>
            ) : (
              <>
                <List className="mr-2 h-4 w-4" />
                Afficher les champs du PDF
              </>
            )}
          </Button>
          
          {fieldNames.length > 0 && (
            <div className="mt-4">
              <h3 className="font-medium mb-2">Champs trouvés ({fieldNames.length}):</h3>
              <div className="bg-muted p-4 rounded-md overflow-auto max-h-96">
                <pre className="text-sm">
                  {JSON.stringify(fieldNames, null, 2)}
                </pre>
              </div>
              <p className="text-sm text-muted-foreground mt-2">
                Utilisez ces noms pour mettre à jour l'interface ConsultationFormData dans le service PDF.
              </p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default PdfDebugger; 