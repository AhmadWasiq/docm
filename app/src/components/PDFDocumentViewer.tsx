import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Download, ExternalLink, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

interface PDFDocumentViewerProps {
  document: {
    id: string;
    filename: string;
    storage_path: string;
    document_type: string;
    created_at: string;
  };
  onGoBack: () => void;
}

export default function PDFDocumentViewer({ document: docData, onGoBack }: PDFDocumentViewerProps) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    const fetchPdfUrl = async () => {
      try {
        setIsLoading(true);
        setError(null);

        // Create a signed URL for the PDF using authenticated client
        const { data, error: signedUrlError } = await supabase.storage
          .from('documents')
          .createSignedUrl(docData.storage_path, 60 * 60); // 1 hour expiration

        if (signedUrlError) {
          console.error('Error creating signed URL:', signedUrlError);
          setError('Impossible de générer l\'URL de visualisation du PDF');
          return;
        }

        if (!data?.signedUrl) {
          setError('URL de visualisation non générée');
          return;
        }

        setPdfUrl(data.signedUrl);
      } catch (err) {
        console.error('Error fetching PDF URL:', err);
        setError('Erreur lors du chargement du PDF');
      } finally {
        setIsLoading(false);
      }
    };

    if (docData.storage_path) {
      fetchPdfUrl();
    } else {
      setError('Chemin de stockage du document manquant');
      setIsLoading(false);
    }
  }, [docData.storage_path]);

  const handleDownload = () => {
    if (pdfUrl) {
      const a = window.document.createElement('a');
      a.href = pdfUrl;
      a.download = docData.filename || 'document.pdf';
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      toast({
        title: "Téléchargement démarré",
        description: "Le document PDF a été téléchargé",
      });
    }
  };

  if (isLoading) {
    return (
      <div className="container mx-auto py-10 text-center">
        <Button onClick={onGoBack} variant="outline" className="mb-6">
          <ArrowLeft className="mr-2 h-4 w-4" /> Retour
        </Button>
        <div className="flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Chargement du document PDF...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container mx-auto py-10 text-center">
        <Button onClick={onGoBack} variant="outline" className="mb-6">
          <ArrowLeft className="mr-2 h-4 w-4" /> Retour
        </Button>
        <h1 className="text-2xl font-bold mb-4">Erreur de chargement</h1>
        <p className="text-red-600 mb-4">{error}</p>
        <p className="text-muted-foreground">
          Le document PDF ne peut pas être affiché pour le moment.
        </p>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-6 px-4 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <Button onClick={onGoBack} variant="outline" size="sm">
          <ArrowLeft className="mr-2 h-4 w-4" /> Retour
        </Button>
        
        <h1 className="text-xl font-bold text-center flex-grow">
          {docData.filename}
        </h1>
        
        <div className="flex gap-2">
          <Button onClick={handleDownload} variant="outline" size="sm" title="Télécharger le PDF">
            <Download className="h-4 w-4" />
          </Button>
          <Button 
            onClick={() => window.open(pdfUrl || '', '_blank')} 
            variant="outline" 
            size="sm" 
            title="Ouvrir dans un nouvel onglet"
          >
            <ExternalLink className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="bg-white rounded-lg border shadow-sm">
        <div className="p-4 border-b bg-gray-50">
          <p className="text-sm text-muted-foreground">
            Type: {docData.document_type} • 
            Créé le: {new Date(docData.created_at).toLocaleDateString('fr-FR')}
          </p>
        </div>
        
        <div className="p-4">
          {pdfUrl ? (
            <div className="w-full">
              {/* PDF Viewer using object tag */}
              <object
                data={pdfUrl}
                type="application/pdf"
                className="w-full h-[80vh] border rounded"
                style={{ minHeight: "600px" }}
              >
                <div className="p-8 text-center bg-gray-50 border rounded">
                  <p className="mb-4">Votre navigateur ne peut pas afficher le PDF directement.</p>
                  <div className="space-x-2">
                    <Button onClick={handleDownload} variant="outline">
                      <Download className="mr-2 h-4 w-4" />
                      Télécharger le PDF
                    </Button>
                    <Button 
                      onClick={() => window.open(pdfUrl, '_blank')} 
                      variant="outline"
                    >
                      <ExternalLink className="mr-2 h-4 w-4" />
                      Ouvrir dans un nouvel onglet
                    </Button>
                  </div>
                </div>
              </object>
            </div>
          ) : (
            <div className="text-center py-8">
              <p className="text-muted-foreground">Document PDF non disponible</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
} 