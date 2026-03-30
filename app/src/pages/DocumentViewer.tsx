import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Loader2, ArrowLeft, Copy, Download, FileText, Save, Edit, Eye } from "lucide-react";
import supabaseService from "@/services/api/supabaseService";
import { ConsultationReportData } from "@/types/consultationTypes";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import PDFDocumentViewer from "@/components/PDFDocumentViewer";
import { cleanFilenameForDisplay } from "@/lib/utils";

export default function DocumentViewer() {
  const { accessToken } = useParams<{ accessToken: string }>();
  const [document, setDocument] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("view");
  const [editableFields, setEditableFields] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    const fetchDocument = async () => {
      if (!accessToken) {
        setError("Token d'accès au document manquant");
        setLoading(false);
        return;
      }

      try {
        const documentData = await supabaseService.getGeneratedDocumentByToken(accessToken);
        setDocument(documentData);
        
        // Initialize editable fields
        if (documentData && documentData.document_type === 'journal_de_greffe_de_cheveux') {
          const reportData = typeof documentData.template_data === 'string' 
            ? JSON.parse(documentData.template_data) 
            : documentData.template_data;
            
          // Initialize editable fields
          setEditableFields({
            hairLossEvaluation: extractCleanText(reportData.hairLossEvaluation),
            medicalHistory: extractCleanText(reportData.medicalHistory),
            scalpHairCondition: extractCleanText(reportData.scalpHairCondition),
            lifestyle: extractCleanText(reportData.lifestyle),
            expectationsObjectives: extractCleanText(reportData.expectationsObjectives),
            physicalExamination: extractCleanText(reportData.physicalExamination),
            procedureDetails: extractCleanText(reportData.procedureDetails),
            postOperativeCare: extractCleanText(reportData.postOperativeCare)
          });
        }
      } catch (err) {
        console.error("Error fetching document:", err);
        setError("Impossible de charger le document");
      } finally {
        setLoading(false);
      }
    };

    fetchDocument();
  }, [accessToken]);

  // Helper function to extract clean text from potentially nested objects
  const extractCleanText = (value: any): string => {
    if (value === null || value === undefined) return "";
    if (typeof value === 'string') {
      // Try to parse if it looks like JSON
      if (value.trim().startsWith('{') && value.trim().endsWith('}')) {
        try {
          const parsed = JSON.parse(value);
          return Object.values(parsed).join('. ').replace(/\"\s*\}/g, '').replace(/\{\s*\"/g, '');
        } catch {
          return value;
        }
      }
      return value;
    }
    if (typeof value === 'object') {
      // Extract all values from the object and join them
      return Object.values(value).join('. ');
    }
    return String(value);
  };

  const handleCopyDocument = () => {
    if (!document) return;
    
    // Create a formatted string representation of the document
    const reportData = typeof document.template_data === 'string' 
      ? JSON.parse(document.template_data) 
      : document.template_data;
      
    const textContent = `
Journal de Greffe de Cheveux

Nom du Patient: ${extractCleanText(reportData.patientName)}
Évaluation de la Perte de Cheveux: ${extractCleanText(reportData.hairLossEvaluation)}
Antécédents Médicaux: ${extractCleanText(reportData.medicalHistory)}
État du Cuir Chevelu et des Cheveux: ${extractCleanText(reportData.scalpHairCondition)}
Mode de Vie: ${extractCleanText(reportData.lifestyle)}
Attentes et Objectifs: ${extractCleanText(reportData.expectationsObjectives)}
Examen Physique: ${extractCleanText(reportData.physicalExamination)}
Détails de la Procédure: ${extractCleanText(reportData.procedureDetails)}
Soins Post-Opératoires: ${extractCleanText(reportData.postOperativeCare)}
    `;
    
    navigator.clipboard.writeText(textContent)
      .then(() => toast({ title: "Copié", description: "Le contenu du document a été copié dans le presse-papier" }))
      .catch(err => {
        console.error("Failed to copy:", err);
        toast({ 
          title: "Erreur", 
          description: "Impossible de copier le contenu", 
          variant: "destructive" 
        });
      });
  };

  const handleExportDocument = () => {
    if (!document) return;
    
    // Create HTML content for export
    const reportData = typeof document.template_data === 'string' 
      ? JSON.parse(document.template_data) 
      : document.template_data;
      
    const htmlContent = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Journal de Greffe de Cheveux</title>
  <style>
    body {
      font-family: Arial, sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 800px;
      margin: 0 auto;
      padding: 20px;
    }
    h1 {
      color: #0ea5e9;
      text-align: center;
      margin-bottom: 30px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 20px;
    }
    th, td {
      border: 1px solid #ddd;
      padding: 12px;
      text-align: left;
      vertical-align: top;
    }
    th {
      width: 30%;
      background-color: #f9fafb;
    }
  </style>
</head>
<body>
  <h1>Journal de Greffe de Cheveux</h1>

  <table>
    <tr>
      <th>Nom du Patient</th>
      <td>${extractCleanText(reportData.patientName)}</td>
    </tr>
    <tr>
      <th>Évaluation de la Perte de Cheveux</th>
      <td>${activeTab === "edit" ? editableFields.hairLossEvaluation : extractCleanText(reportData.hairLossEvaluation)}</td>
    </tr>
    <tr>
      <th>Antécédents Médicaux</th>
      <td>${activeTab === "edit" ? editableFields.medicalHistory : extractCleanText(reportData.medicalHistory)}</td>
    </tr>
    <tr>
      <th>État du Cuir Chevelu et des Cheveux</th>
      <td>${activeTab === "edit" ? editableFields.scalpHairCondition : extractCleanText(reportData.scalpHairCondition)}</td>
    </tr>
    <tr>
      <th>Mode de Vie</th>
      <td>${activeTab === "edit" ? editableFields.lifestyle : extractCleanText(reportData.lifestyle)}</td>
    </tr>
    <tr>
      <th>Attentes et Objectifs</th>
      <td>${activeTab === "edit" ? editableFields.expectationsObjectives : extractCleanText(reportData.expectationsObjectives)}</td>
    </tr>
    <tr>
      <th>Examen Physique</th>
      <td>${activeTab === "edit" ? editableFields.physicalExamination : extractCleanText(reportData.physicalExamination)}</td>
    </tr>
    <tr>
      <th>Détails de la Procédure</th>
      <td>${activeTab === "edit" ? editableFields.procedureDetails : extractCleanText(reportData.procedureDetails)}</td>
    </tr>
    <tr>
      <th>Soins Post-Opératoires</th>
      <td>${activeTab === "edit" ? editableFields.postOperativeCare : extractCleanText(reportData.postOperativeCare)}</td>
    </tr>
  </table>
</body>
</html>
    `;
    
    // Create a Blob from the HTML content
    const blob = new Blob([htmlContent], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    
    // Create a link element and trigger the download
    const a = document.createElement('a');
    a.href = url;
    a.download = `journal_greffe_cheveux_${new Date().toISOString().split('T')[0]}.html`;
    document.body.appendChild(a);
    a.click();
    
    // Clean up
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
    
    toast({ title: "Exporté", description: "Le document a été exporté au format HTML" });
  };

  const handleSaveChanges = async () => {
    if (!document || !document.id) {
      toast({
        title: "Erreur",
        description: "Impossible de sauvegarder les modifications : document invalide",
        variant: "destructive"
      });
      return;
    }
    
    setIsSaving(true);
    
    try {
      // Update the template_data with the edited fields
      const updatedTemplateData = {
        ...document.template_data,
        ...editableFields
      };
      
      // Update the document in the database
      await supabaseService.updateGeneratedDocument(
        document.id,
        {
          template_data: JSON.stringify(updatedTemplateData)
        }
      );
      
      // Update the document state
      setDocument({
        ...document,
        template_data: updatedTemplateData
      });
      
      toast({ title: "Modifications sauvegardées", description: "Le document a été mis à jour avec succès" });
      setActiveTab("view");
    } catch (error) {
      console.error("Error saving document changes:", error);
      toast({
        title: "Erreur",
        description: "Impossible de sauvegarder les modifications",
        variant: "destructive"
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleFieldChange = (field: string, value: string) => {
    setEditableFields(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleGoBack = () => {
    // Use the browser history to go back
    if (document && document.consultation_id) {
      navigate(`/consultation/${document.consultation_id}`);
    } else {
      navigate(-1);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto py-10 flex justify-center items-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !document) {
    return (
      <div className="container mx-auto py-10 text-center min-h-screen">
        <h1 className="text-2xl font-bold mb-4">Document non disponible</h1>
        <p className="text-muted-foreground">
          {error || "Le document demandé n'existe pas ou a été supprimé."}
        </p>
        <Button onClick={handleGoBack} variant="outline" className="mt-4">
          <ArrowLeft className="mr-2 h-4 w-4" /> Retour
        </Button>
      </div>
    );
  }

  if (document.document_type === 'journal_de_greffe_de_cheveux') {
    // Parse the template_data if it's a string
    const reportData = typeof document.template_data === 'string' 
      ? JSON.parse(document.template_data) 
      : document.template_data;

    return (
      <div className="min-h-screen bg-background">
        <div className="container mx-auto py-6 px-4 max-w-5xl">
          <div className="flex items-center justify-between mb-6">
            <Button onClick={handleGoBack} variant="outline" size="sm">
              <ArrowLeft className="mr-2 h-4 w-4" /> Retour
            </Button>
            
            <h1 className="text-2xl font-bold text-primary text-center flex-grow">Journal de Greffe de Cheveux</h1>
            
            <div className="flex gap-2">
              <Button onClick={handleCopyDocument} variant="outline" size="sm" title="Copier le document">
                <Copy className="h-4 w-4" />
              </Button>
              <Button onClick={handleExportDocument} variant="outline" size="sm" title="Exporter le document">
                <Download className="h-4 w-4" />
              </Button>
              <Button onClick={() => window.print()} variant="outline" size="sm" title="Imprimer le document">
                <FileText className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <Tabs defaultValue="view" className="w-full" onValueChange={setActiveTab}>
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="view">
                <Eye className="mr-2 h-4 w-4" /> Consultation
              </TabsTrigger>
              <TabsTrigger value="edit">
                <Edit className="mr-2 h-4 w-4" /> Édition
              </TabsTrigger>
            </TabsList>
            
            <TabsContent value="view" className="mt-0">
              <div className="bg-background rounded-lg shadow-md p-6 print:shadow-none max-h-[80vh] overflow-y-auto">
                <table className="w-full border-collapse mb-8">
                  <tbody>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">Nom du Patient</th>
                      <td className="p-4">{extractCleanText(reportData.patientName)}</td>
                    </tr>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">Évaluation de la Perte de Cheveux</th>
                      <td className="p-4 whitespace-pre-wrap">{extractCleanText(reportData.hairLossEvaluation)}</td>
                    </tr>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">Antécédents Médicaux</th>
                      <td className="p-4 whitespace-pre-wrap">{extractCleanText(reportData.medicalHistory)}</td>
                    </tr>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">État du Cuir Chevelu et des Cheveux</th>
                      <td className="p-4 whitespace-pre-wrap">{extractCleanText(reportData.scalpHairCondition)}</td>
                    </tr>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">Mode de Vie</th>
                      <td className="p-4 whitespace-pre-wrap">{extractCleanText(reportData.lifestyle)}</td>
                    </tr>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">Attentes et Objectifs</th>
                      <td className="p-4 whitespace-pre-wrap">{extractCleanText(reportData.expectationsObjectives)}</td>
                    </tr>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">Examen Physique</th>
                      <td className="p-4 whitespace-pre-wrap">{extractCleanText(reportData.physicalExamination)}</td>
                    </tr>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">Détails de la Procédure</th>
                      <td className="p-4 whitespace-pre-wrap">{extractCleanText(reportData.procedureDetails)}</td>
                    </tr>
                    <tr className="border border-border">
                      <th className="w-1/3 bg-muted p-4 text-left font-semibold">Soins Post-Opératoires</th>
                      <td className="p-4 whitespace-pre-wrap">{extractCleanText(reportData.postOperativeCare)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </TabsContent>
            
            <TabsContent value="edit" className="mt-0">
              <div className="max-h-[80vh] overflow-y-auto">
                <div className="space-y-4 pr-2">
                  <div className="grid gap-4">
                    <div className="space-y-2">
                      <h3 className="font-medium">Évaluation de la Perte de Cheveux</h3>
                      <Textarea 
                        value={editableFields.hairLossEvaluation} 
                        onChange={(e) => handleFieldChange('hairLossEvaluation', e.target.value)}
                        rows={3}
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <h3 className="font-medium">Antécédents Médicaux</h3>
                      <Textarea 
                        value={editableFields.medicalHistory} 
                        onChange={(e) => handleFieldChange('medicalHistory', e.target.value)}
                        rows={3}
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <h3 className="font-medium">État du Cuir Chevelu et des Cheveux</h3>
                      <Textarea 
                        value={editableFields.scalpHairCondition} 
                        onChange={(e) => handleFieldChange('scalpHairCondition', e.target.value)}
                        rows={3}
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <h3 className="font-medium">Mode de Vie</h3>
                      <Textarea 
                        value={editableFields.lifestyle} 
                        onChange={(e) => handleFieldChange('lifestyle', e.target.value)}
                        rows={3}
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <h3 className="font-medium">Attentes et Objectifs</h3>
                      <Textarea 
                        value={editableFields.expectationsObjectives} 
                        onChange={(e) => handleFieldChange('expectationsObjectives', e.target.value)}
                        rows={3}
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <h3 className="font-medium">Examen Physique</h3>
                      <Textarea 
                        value={editableFields.physicalExamination} 
                        onChange={(e) => handleFieldChange('physicalExamination', e.target.value)}
                        rows={3}
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <h3 className="font-medium">Détails de la Procédure</h3>
                      <Textarea 
                        value={editableFields.procedureDetails} 
                        onChange={(e) => handleFieldChange('procedureDetails', e.target.value)}
                        rows={3}
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <h3 className="font-medium">Soins Post-Opératoires</h3>
                      <Textarea 
                        value={editableFields.postOperativeCare} 
                        onChange={(e) => handleFieldChange('postOperativeCare', e.target.value)}
                        rows={3}
                      />
                    </div>
                  </div>
                  
                  <div className="flex justify-end mt-6 sticky bottom-0 bg-background py-4 border-t">
                    <Button 
                      onClick={handleSaveChanges} 
                      disabled={isSaving}
                      className="w-full sm:w-auto"
                    >
                      {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                      Sauvegarder les modifications
                    </Button>
                  </div>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    );
  }

  // Check if this is a PDF document with storage_path
  if (document.storage_path && (document.storage_path.endsWith('.pdf') || document.document_type?.includes('pdf'))) {
    return <PDFDocumentViewer document={document} onGoBack={handleGoBack} />;
  }

  // Default view for other document types
  return (
    <div className="container mx-auto py-10 text-center">
      <Button onClick={handleGoBack} variant="outline" className="mb-6">
        <ArrowLeft className="mr-2 h-4 w-4" /> Retour
      </Button>
      
      <h1 className="text-2xl font-bold mb-4">Document: {cleanFilenameForDisplay(document.filename)}</h1>
      <p className="text-muted-foreground mb-4">
        Type de document: {document.document_type}
      </p>
      <p className="mb-8">
        Ce type de document n'est pas disponible pour l'affichage en ligne.
      </p>
    </div>
  );
} 