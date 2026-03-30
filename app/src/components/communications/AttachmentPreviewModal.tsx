import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, ExternalLink, X, Loader2, AlertCircle, FileText } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import gmailService from '@/services/api/gmailService';
import { BlurredDialog } from "@/components/ui/blurred-dialog";

interface AttachmentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  messageId: string;
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
}

const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  isOpen,
  onClose,
  messageId,
  attachmentId,
  filename,
  mimeType,
  size
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  const isPDF = mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf');

  useEffect(() => {
    if (isOpen && isPDF) {
      fetchPDFForPreview();
    }
    
    return () => {
      // Cleanup blob URL when modal closes
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl);
      }
    };
  }, [isOpen, messageId, attachmentId]);

  const fetchPDFForPreview = async () => {
    try {
      setIsLoading(true);
      setError(null);
      
      console.log(`Fetching PDF attachment for preview: msgId=${messageId}, attId=${attachmentId}`);
      
      const attachmentData = await gmailService.getAttachment(messageId, attachmentId);

      if (attachmentData && attachmentData.data) {
        // Convert base64url to base64
        const base64Data = attachmentData.data.replace(/-/g, '+').replace(/_/g, '/');
        
        // Create blob from base64 data
        const byteCharacters = atob(base64Data);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: 'application/pdf' });
        
        // Create object URL for PDF preview
        const url = URL.createObjectURL(blob);
        setPdfUrl(url);
      } else {
        throw new Error("Attachment data not found");
      }
    } catch (err: any) {
      console.error('Error fetching PDF for preview:', err);
      setError(`Impossible de charger le PDF: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownload = async () => {
    try {
      setIsLoading(true);
      console.log(`Downloading attachment: msgId=${messageId}, attId=${attachmentId}`);
      
      const attachmentData = await gmailService.getAttachment(messageId, attachmentId);

      if (attachmentData && attachmentData.data) {
        // Convert base64url to base64
        const base64Data = attachmentData.data.replace(/-/g, '+').replace(/_/g, '/');
        
        const byteCharacters = atob(base64Data);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: mimeType });

        // Create download link
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
        
        toast({ 
          title: "Téléchargement", 
          description: `"${filename}" téléchargé avec succès.` 
        });
      } else {
        throw new Error("Attachment data not found");
      }
    } catch (err: any) {
      console.error('Error downloading attachment:', err);
      toast({
        variant: "destructive",
        title: "Erreur de téléchargement",
        description: `Impossible de télécharger "${filename}": ${err.message}`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <BlurredDialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl w-full h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-600" />
              <DialogTitle className="text-lg">{filename}</DialogTitle>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownload}
                disabled={isLoading}
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Download className="h-4 w-4 mr-2" />
                )}
                Télécharger
              </Button>
              {pdfUrl && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(pdfUrl, '_blank')}
                >
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Nouvel onglet
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-hidden">
          {!isPDF ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <FileText className="h-16 w-16 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">Aperçu non disponible</h3>
              <p className="text-muted-foreground mb-4">
                L'aperçu n'est disponible que pour les fichiers PDF.
              </p>
              <Button onClick={handleDownload} disabled={isLoading}>
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Download className="h-4 w-4 mr-2" />
                )}
                Télécharger le fichier
              </Button>
            </div>
          ) : isLoading ? (
            <div className="flex flex-col items-center justify-center h-full">
              <Loader2 className="h-8 w-8 animate-spin mb-4" />
              <p className="text-muted-foreground">Chargement du PDF...</p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <AlertCircle className="h-16 w-16 text-destructive mb-4" />
              <h3 className="text-lg font-medium mb-2">Erreur de chargement</h3>
              <p className="text-muted-foreground mb-4">{error}</p>
              <Button onClick={handleDownload} disabled={isLoading}>
                <Download className="h-4 w-4 mr-2" />
                Télécharger quand même
              </Button>
            </div>
          ) : pdfUrl ? (
            <div className="h-full w-full bg-gray-100 rounded-lg overflow-hidden">
              <object
                data={pdfUrl}
                type="application/pdf"
                className="w-full h-full"
                style={{ minHeight: "500px" }}
              >
                <div className="flex flex-col items-center justify-center h-full p-8">
                  <AlertCircle className="h-16 w-16 text-muted-foreground mb-4" />
                  <p className="text-center text-muted-foreground mb-4">
                    Votre navigateur ne peut pas afficher le PDF directement.
                  </p>
                  <div className="flex gap-2">
                    <Button onClick={() => window.open(pdfUrl, '_blank')}>
                      <ExternalLink className="h-4 w-4 mr-2" />
                      Ouvrir dans un nouvel onglet
                    </Button>
                    <Button variant="outline" onClick={handleDownload}>
                      <Download className="h-4 w-4 mr-2" />
                      Télécharger
                    </Button>
                  </div>
                </div>
              </object>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </BlurredDialog>
  );
};

export default AttachmentPreviewModal;
