import React, { useState, useEffect } from "react";
import { Helmet } from "react-helmet";
import { useLocation } from "react-router-dom";
import { 
  FileText, 
  Eye,
  Download,
  Loader2
} from "lucide-react";
import Layout from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from '@/integrations/supabase/client';
import supabaseService from "@/services/api/supabaseService";
import { useToast } from "@/hooks/use-toast";
import { DocumentViewerModal } from "@/components/portal/DocumentViewerModal";

// Helper function to validate UUID format
const isValidUUID = (str: string): boolean => {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
};

interface SimpleDocument {
  id: string;
  filename: string;
  document_type: string;
  status: string;
  created_at: string;
  signed_at?: string;
  patient_name?: string;
  consultation_date?: string;
}



export default function Documents() {
  const { toast } = useToast();
  const location = useLocation();
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  // Documents state
  const [documents, setDocuments] = useState<SimpleDocument[]>([]);
  const [filteredDocuments, setFilteredDocuments] = useState<SimpleDocument[]>([]);

  // Modal state
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [viewingDocument, setViewingDocument] = useState<SimpleDocument | null>(null);



  // Extract search term from URL parameters
  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const searchParam = urlParams.get('search');
    if (searchParam) {
      setSearchTerm(searchParam);
    } else {
      setSearchTerm("");
    }
  }, [location.search]);

  useEffect(() => {
    fetchData();
  }, []);

  // Filter documents when search changes
  useEffect(() => {
    filterData();
  }, [documents, searchTerm]);

  const fetchData = async () => {
    setIsLoading(true);
      try {
        // Fetch generated documents
      const generatedDocs = await supabaseService.getGeneratedDocuments();
      
      // Transform to simple format
      const simpleDocuments: SimpleDocument[] = generatedDocs.map(doc => ({
        id: doc.id,
        filename: doc.filename || 'Document',
        document_type: doc.document_type,
        status: doc.status || 'generated',
        created_at: doc.created_at,
        signed_at: doc.signed_at,
        patient_name: (doc as any).patients?.name || 'Patient Inconnu',
        consultation_date: doc.created_at
      }));

      setDocuments(simpleDocuments);

      } catch (error) {
      console.error('Error fetching data:', error);
      toast({ title: "Erreur", description: "Impossible de charger les données", variant: "destructive" });
      } finally {
      setIsLoading(false);
    }
  };

  const filterData = () => {
    // Filter documents based on search term only
    let filtered = documents.filter(doc => {
      if (!searchTerm.trim()) return true;
      
      const matchesSearch = doc.filename.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           doc.patient_name?.toLowerCase().includes(searchTerm.toLowerCase());
      
      return matchesSearch;
    });
    setFilteredDocuments(filtered);
  };

  const handleViewDocument = async (doc: SimpleDocument) => {
    try {
      // Validate document ID format (should be a UUID)
      if (!isValidUUID(doc.id)) {
        console.warn('Invalid document ID format:', doc.id);
        toast({
          title: "Document invalide",
          description: "L'ID du document n'est pas valide",
          variant: "destructive"
        });
        return;
      }
      
      // Get the full document record from database using the document ID
      const generatedDoc = await supabaseService.getGeneratedDocumentById(doc.id);
      if (generatedDoc) {
        setViewingDocument(generatedDoc as any);
        setIsViewerOpen(true);
      } else {
        toast({
          title: "Document introuvable",
          description: "Le document n'a pas pu être trouvé dans la base de données",
          variant: "destructive"
        });
      }
    } catch (error: any) {
      console.error('View error:', error);
      toast({
        title: "Erreur d'affichage",
        description: error.message || 'Impossible d\'ouvrir le document',
        variant: "destructive"
      });
    }
  };

  const handleDownloadDocument = async (doc: SimpleDocument) => {
    console.log('Download document:', doc);
    
    try {
      // Validate document ID format (should be a UUID)
      if (!isValidUUID(doc.id)) {
        console.warn('Invalid document ID format:', doc.id);
        throw new Error('Document ID invalide');
      }
      
      // Get document from database using the document ID
      const generatedDoc = await supabaseService.getGeneratedDocumentById(doc.id);
      if (generatedDoc && generatedDoc.storage_path) {
        // Get signed URL for download
        const { data, error } = await supabase.storage
          .from('documents')
          .createSignedUrl(generatedDoc.storage_path, 3600);
        
        if (error) {
          console.error('Storage error:', error);
          throw new Error('Erreur d\'accès au stockage');
        }
        
        if (data?.signedUrl) {
          console.log('Download URL:', data.signedUrl);
          
          // Fetch the PDF as blob and create download link
          try {
            const response = await fetch(data.signedUrl);
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const blob = await response.blob();
            const blobUrl = window.URL.createObjectURL(blob);
            
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = doc.filename || 'document.pdf';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            
            // Clean up blob URL after download
            setTimeout(() => {
              window.URL.revokeObjectURL(blobUrl);
            }, 100);
            
            toast({
              title: "Téléchargement démarré",
              description: `Le document ${doc.filename} est en cours de téléchargement`,
              variant: "default"
            });
          } catch (fetchError) {
            console.error('Fetch error:', fetchError);
            throw new Error('Erreur lors du téléchargement');
          }
        } else {
          throw new Error('Could not generate download URL');
        }
      } else {
        throw new Error('Document not found in database');
      }
    } catch (error: any) {
      console.error('Download error:', error);
      toast({
        title: "Téléchargement impossible",
        description: error.message || 'Erreur inconnue',
        variant: "destructive"
      });
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };



  if (isLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-screen">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      </Layout>
    );
  }

  return (
    <>
      <Helmet>
        <title>Documents - Docm</title>
      </Helmet>
      
      <Layout>
        <div className="w-full max-w-none space-y-6">
          {/* Header */}
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold mb-2">Documents</h1>
            <p className="text-muted-foreground text-sm sm:text-base">
              Gérez et consultez tous les documents générés
            </p>
              </div>





          {/* Documents Content */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Documents Générés ({filteredDocuments.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {filteredDocuments.length > 0 ? (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                        <TableHead className="min-w-[150px]">Document</TableHead>
                          <TableHead className="min-w-[120px]">Patient</TableHead>
                          <TableHead className="min-w-[100px]">Date</TableHead>
                          <TableHead className="text-right min-w-[100px]">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                    <TableBody>
                    {filteredDocuments.map((doc) => (
                          <TableRow key={doc.id}>
                        <TableCell className="font-medium">{doc.filename}</TableCell>
                        <TableCell>{doc.patient_name}</TableCell>
                        <TableCell>{formatDate(doc.created_at)}</TableCell>
                            <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                                    <Button 
                                      variant="ghost" 
                                      size="sm" 
                              onClick={() => handleViewDocument(doc)}
                              title="Visualiser"
                            >
                                      <Eye className="h-4 w-4" />
                                    </Button>
                            <Button 
                              variant="ghost" 
                              size="sm"
                              onClick={() => handleDownloadDocument(doc)}
                              title="Télécharger"
                            >
                              <Download className="h-4 w-4" />
                            </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <FileText className="h-12 w-12 mx-auto mb-2 opacity-50" />
                  <p>Aucun document trouvé</p>
                      </div>
              )}
            </CardContent>
          </Card>


      </div>

        {/* Document Viewer Modal */}
        <DocumentViewerModal
          document={viewingDocument as any}
          isOpen={isViewerOpen}
          onClose={() => setIsViewerOpen(false)}
          onSigned={() => {
            // Handle document signed
            toast({ title: "Succès", description: "Document signé" });
            setIsViewerOpen(false);
            fetchData(); // Refresh data
          }}
        />
      </Layout>
    </>
      );
  }