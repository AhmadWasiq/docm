import { useState, useEffect, useRef } from "react";
import { useParams, Link, useNavigate, useLocation } from "react-router-dom";
import Layout from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Calendar, User, Users, Plus, FileText, ClipboardList, Loader2, AlertTriangle, FolderOpen, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "../types/database.types";
import supabaseService, { GeneratedDocumentRowWithTemplate, ConsultationWithPatient } from "@/services/api/supabaseService";
import reportGenerationService from "@/services/reportGenerationService";
import { SmartDocumentWizard } from '@/components/documents/SmartDocumentWizard';

export default function ConsultationDetail() {
  const { consultationId } = useParams<{ consultationId: string }>();
  const [consultation, setConsultation] = useState<ConsultationWithPatient | null>(null);
  const [patient, setPatient] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isGeneratingJournal, setIsGeneratingJournal] = useState(false);
  const [isSmartWizardOpen, setIsSmartWizardOpen] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  
  // Add state for consultation documents
  const [consultationDocuments, setConsultationDocuments] = useState<GeneratedDocumentRowWithTemplate[]>([]);
  const [loadingDocuments, setLoadingDocuments] = useState(true);

  useEffect(() => {
    const fetchConsultation = async () => {
      if (!consultationId) {
        setError("Consultation ID is missing");
        setLoading(false);
        return;
      }

      try {
        const consultationData = await supabaseService.getConsultation(consultationId);
        setConsultation(consultationData);
        setPatient(consultationData.patients);
        
        // Also fetch documents related to this consultation
        const documents = await supabaseService.getGeneratedDocumentsByConsultation(consultationId);
        setConsultationDocuments(documents);
        setLoadingDocuments(false);
      } catch (err) {
        console.error("Error fetching consultation:", err);
        setError("Failed to fetch consultation details");
      } finally {
        setLoading(false);
      }
    };

    fetchConsultation();
  }, [consultationId]);

  // Function to refresh documents list
  const refreshDocuments = async () => {
    if (!consultationId) return;
    
    setLoadingDocuments(true);
    try {
      const documents = await supabaseService.getGeneratedDocumentsByConsultation(consultationId);
      setConsultationDocuments(documents);
    } catch (err) {
      console.error("Error refreshing documents:", err);
      toast({
        title: "Erreur",
        description: "Impossible de rafraîchir la liste des documents",
        variant: "destructive",
      });
    } finally {
      setLoadingDocuments(false);
    }
  };

  const handleGenerateJournal = async () => {
    if (!consultation || !consultation.id || !consultation.patient_id) {
      toast({
        title: "Erreur",
        description: "Données de consultation incomplètes pour générer le journal",
        variant: "destructive",
      });
      return;
    }

    setIsGeneratingJournal(true);
    toast({
      title: "Génération en cours",
      description: "Création du journal de greffe de cheveux...",
    });

    try {
      // Use the current transcription content (edited or not)
      const currentTranscription = consultation.transcription || "";
      
      // Generate the report using the current transcription
      const reportId = await reportGenerationService.generateConsultationReport(
        consultation.id,
        consultation.patient_id,
        currentTranscription
      );
      
      if (!reportId) {
        throw new Error("Échec de génération du rapport");
      }
      
      // Get all documents for this consultation
      const documents = await supabaseService.getGeneratedDocumentsByConsultation(consultation.id);
      
      // Find the newly created document (should be the most recent one)
      // Sort by created_at in descending order and take the first one
      const generatedDocs = documents
        .filter(doc => doc.document_type === 'journal_de_greffe_de_cheveux')
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      
      const generatedDoc = generatedDocs[0];
      
      if (generatedDoc && generatedDoc.access_token) {
        toast({
          title: "Succès",
          description: "Journal de greffe de cheveux généré avec succès",
        });
        
        // Redirect to the document viewer
        window.open(`/document/${generatedDoc.access_token}`, '_blank');
      } else {
        throw new Error("Le document a été créé mais l'accès est introuvable");
      }
    } catch (error) {
      console.error("Error generating journal:", error);
      toast({
        title: "Erreur",
        description: "Erreur lors de la génération du journal de greffe",
        variant: "destructive",
      });
    } finally {
      setIsGeneratingJournal(false);
    }
  };

  const handleBackNavigation = () => {
    const referrer = location.state?.referrer;
    
    if (referrer === 'consultations') {
      // Navigate back to consultations/historique page
      navigate('/consultations');
    } else {
      // Default: navigate to patient profile (for cases coming from patient-profile or unknown sources)
      navigate(`/patients/${consultation?.patient_id}`);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="container mx-auto p-6">
          <div className="flex justify-center items-center h-64">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!consultation) {
    return (
      <Layout>
        <div className="container mx-auto p-6">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-900">Consultation non trouvée</h1>
            <p className="mt-2 text-gray-600">La consultation demandée n'existe pas ou a été supprimée.</p>
            <Button 
              className="mt-4" 
              onClick={() => navigate(-1)}
            >
              Retour
            </Button>
          </div>
        </div>
      </Layout>
    );
  }

  const formattedDate = new Date(consultation.date).toLocaleDateString('fr-FR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  const formattedTime = new Date(consultation.date).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit'
  });

  return (
    <Layout>
      <div className="container mx-auto py-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={handleBackNavigation} title="Retour">
              <ArrowLeft className="h-5 w-5" />
              <span className="sr-only">Retour</span>
            </Button>
            {patient && (
              <div className="flex items-center gap-2">
                <User className="h-5 w-5 text-muted-foreground" />
                <div>
                  <p className="font-medium">{patient.name}</p>
                  <p className="text-sm text-muted-foreground">{patient.email}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="grid gap-6">
          {/* Consultation Info */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between">
                <div>
                  <CardTitle className="text-xl">Consultation du {formattedDate}</CardTitle>
                  <CardDescription className="mt-1">
                    <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                      <div className="flex items-center">
                        <Calendar className="h-4 w-4 mr-1 opacity-70" />
                        {formattedDate}
                      </div>
                      <div className="flex items-center">
                        <User className="h-4 w-4 mr-1 opacity-70" />
                        {patient?.name || "Patient non spécifié"}
                      </div>
                    </div>
                  </CardDescription>
                </div>
                <div className="flex flex-col items-end space-y-2">
                <Badge variant={consultation.status === 'completed' ? 'default' : 'secondary'}>
                    {consultation.status === 'completed' ? 'Terminée' : (consultation.status as string) === 'transcribed' ? 'Transcrite' : 'En cours'}
                </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {consultation.transcription ? (
                <div className="space-y-6">
                  <div>
                    <h3 className="font-medium text-sm text-muted-foreground mb-3">Transcription</h3>
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="whitespace-pre-line text-sm">{consultation.transcription}</p>
                    </div>
                  </div>
                  
                  {/* Bottom buttons */}
                  <div className="flex flex-col sm:flex-row gap-2 mt-6 justify-between">
                    <div className="flex flex-row gap-2">
                      

                      
                      <Button
                        variant="default"
                        className="flex items-center gap-2"
                        onClick={() => setIsSmartWizardOpen(true)}
                        disabled={loading}
                      >
                        <FileText className="h-4 w-4" />
                        📄 Assistant IA
                      </Button>
                    </div>
                    
                    <div className="flex flex-row gap-2">
                      <Button
                        variant="outline"
                        className="flex items-center gap-2"
                        onClick={handleGenerateJournal}
                        disabled={isGeneratingJournal || loading}
                      >
                        <ClipboardList className="h-4 w-4" />
                        Générer Journal
                      </Button>
                      
                      <Button
                        variant="outline"
                        className="flex items-center gap-2"
                        onClick={() => navigate(`/consultations/${consultation.patient_id}`)}
                      >
                        <Plus className="h-4 w-4" />
                        Nouvelle consultation
                      </Button>
                      
                      <Button
                        variant="outline"
                        className="flex items-center gap-2"
                        onClick={() => navigate(`/patients/${consultation?.patient_id}`)}
                      >
                        <FolderOpen className="h-4 w-4" />
                        Voir Patient
                      </Button>
                    </div>
                  </div>
                  
                  {consultation.diagnosis && (
                    <div>
                      <Separator className="my-6" />
                      <h3 className="font-medium text-sm text-muted-foreground mb-3">Diagnostic</h3>
                      <div className="bg-muted/50 p-4 rounded-lg">
                        <p className="whitespace-pre-line text-sm">{consultation.diagnosis}</p>
                      </div>
                    </div>
                  )}
                  
                  {consultation.treatment_plan && (
                    <div>
                      <Separator className="my-6" />
                      <h3 className="font-medium text-sm text-muted-foreground mb-3">Plan de traitement</h3>
                      <div className="bg-muted/50 p-4 rounded-lg">
                        <p className="whitespace-pre-line text-sm">{consultation.treatment_plan}</p>
                      </div>
                    </div>
                  )}
                  
                  {consultation.notes && (
                    <div>
                      <Separator className="my-6" />
                      <h3 className="font-medium text-sm text-muted-foreground mb-3">Notes</h3>
                      <div className="bg-muted/50 p-4 rounded-lg">
                        <p className="whitespace-pre-line text-sm">{consultation.notes}</p>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-12 text-muted-foreground">
                  <p>Aucune transcription disponible pour cette consultation</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Add section to display consultation documents */}
          <div className="mb-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-xl">Documents liés à la consultation</CardTitle>
                <CardDescription>Documents générés à partir de cette consultation</CardDescription>
              </CardHeader>
              
              <CardContent>
                {loadingDocuments ? (
                  <div className="flex justify-center items-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  </div>
                ) : consultationDocuments.length > 0 ? (
                  <div className="space-y-4">
                    {consultationDocuments.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between border rounded-lg p-4">
                        <div className="flex items-center gap-3">
                          <FileText className="h-5 w-5 text-blue-500" />
                          <div>
                            <p className="font-medium">{doc.filename}</p>
                            <p className="text-sm text-muted-foreground">
                              {new Date(doc.created_at).toLocaleDateString('fr-FR', {
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric'
                              })}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {doc.document_type === 'journal_de_greffe_de_cheveux' && (
                            <Button 
                              variant="outline" 
                              size="sm" 
                              onClick={() => window.open(`/document/${doc.access_token}`, '_blank')}
                            >
                              <Eye className="h-4 w-4 mr-1" />
                              Voir
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <FileText className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
                    <p className="text-muted-foreground">Aucun document disponible pour cette consultation</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Smart Document Wizard */}
      {consultationId && consultation?.patient_id && (
        <SmartDocumentWizard
          open={isSmartWizardOpen}
          consultationId={consultationId}
          patientId={consultation.patient_id}
          onOpenChange={setIsSmartWizardOpen}
        />
      )}
    </Layout>
  );
} 