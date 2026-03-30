import { useState, useEffect, useRef } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import Layout from "@/components/layout/Layout";
import ConsultationHeader from "@/components/consultations/ConsultationHeader";
import ConsultationFlow, { ConsultationFlowRef } from "@/components/consultations/ConsultationFlow";
import { PatientSelectionDialog } from "@/components/consultations/PatientSelectionDialog";
import { useConsultationRecording } from "@/components/consultations/useConsultationRecording";
import supabaseService from "@/services/api/supabaseService";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Mic, History, FileText, FolderOpen, User, X, Calendar, UserCheck, Info } from "lucide-react";
import type { ConsultationWithPatient } from "@/services/api/supabaseService";
import { SmartDocumentWizard } from '@/components/documents/SmartDocumentWizard';

// Custom Professional Microphone Icon Component (smaller version)
const ProfessionalMicIcon = ({ className, strokeWidth = 1.5 }: { className?: string; strokeWidth?: number }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {/* Microphone body/capsule */}
    <rect x="8" y="2" width="8" height="14" rx="4" ry="4" fill="currentColor" stroke="currentColor" opacity="0.9"/>
    
    {/* Horizontal grilles */}
    <line x1="9.5" y1="5" x2="14.5" y2="5" stroke="white" strokeWidth="0.8" opacity="0.8"/>
    <line x1="9.5" y1="7" x2="14.5" y2="7" stroke="white" strokeWidth="0.8" opacity="0.8"/>
    <line x1="9.5" y1="9" x2="14.5" y2="9" stroke="white" strokeWidth="0.8" opacity="0.8"/>
    <line x1="9.5" y1="11" x2="14.5" y2="11" stroke="white" strokeWidth="0.8" opacity="0.8"/>
    <line x1="9.5" y1="13" x2="14.5" y2="13" stroke="white" strokeWidth="0.8" opacity="0.8"/>
    
    {/* Microphone arms/stand */}
    <path d="M6 10v2a6 6 0 0 0 12 0v-2" stroke="currentColor" fill="none" strokeWidth={strokeWidth}/>
    
    {/* Stand/base */}
    <line x1="12" y1="18" x2="12" y2="22" stroke="currentColor" strokeWidth={strokeWidth}/>
    <line x1="8" y1="22" x2="16" y2="22" stroke="currentColor" strokeWidth={strokeWidth}/>
  </svg>
);

export default function Consultations() {
  const { patientId } = useParams<{ patientId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [patientName, setPatientName] = useState("Patient");
  const [showPatientSelection, setShowPatientSelection] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<string | undefined>(patientId);
  const [consultations, setConsultations] = useState<ConsultationWithPatient[]>([]);
  const [isLoadingConsultations, setIsLoadingConsultations] = useState(false);
  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [startRecordingAfterPatientSelect, setStartRecordingAfterPatientSelect] = useState(false);
  const [isSmartWizardOpen, setIsSmartWizardOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("recording");
  const [manualTabOverride, setManualTabOverride] = useState<boolean>(false);
  const consultationFlowRef = useRef<ConsultationFlowRef>(null);
  const { toast } = useToast();
  const { user } = useAuth(); // 🔒 Add authentication
  
  const {
    transcription,
    apiKeySet,
    processRecording,
    handleAudioChunk,
    generateDocuments: legacyGenerateDocuments,
    consultationId,
    isProcessing,
    isStreaming,
    setTranscription: updateTranscription,
    clearTranscription,
    handleRecordingAppend
  } = useConsultationRecording(selectedPatientId || "");

  // Custom generateDocuments function that opens SmartDocumentWizard
  const generateDocuments = async () => {
    if (!consultationId || !selectedPatientId) {
      toast({
        title: "Erreur",
        description: "Veuillez d'abord créer une consultation avec un patient sélectionné",
        variant: "destructive",
      });
      return;
    }
    setIsSmartWizardOpen(true);
  };

  useEffect(() => {
    let isMounted = true;
    if (!selectedPatientId) return;

    const fetchPatientName = async () => {
      if (!user) return;
      
      try {
        const patient = await supabaseService.getPatient(selectedPatientId, user.id); // 🔒 Pass user ID
        if (isMounted && patient) {
          setPatientName(patient.name);
        } else if (isMounted) {
          toast({ title: "Patient non trouvé", variant: "destructive" });
        }
      } catch (error) {
        console.error("Error fetching patient name:", error);
        if (isMounted) {
          toast({ title: "Erreur", description: "Impossible de charger le nom du patient.", variant: "destructive" });
        }
      }
    };

    fetchPatientName();
    return () => { isMounted = false; };
  }, [selectedPatientId, toast, user]); // 🔒 Add user to dependencies

  useEffect(() => {
    let isMounted = true;
    
    const fetchConsultations = async () => {
      setIsLoadingConsultations(true);
      
      if (!user) {
        setConsultations([]);
        setIsLoadingConsultations(false);
        return;
      }
      
      try {
        const data = await supabaseService.getConsultations(user.id); // 🔒 Pass user ID
        if (isMounted) {
          setConsultations(data as unknown as ConsultationWithPatient[]);
        }
      } catch (error) {
        console.error("Error fetching consultations:", error);
        if (isMounted) {
          toast({ 
            title: "Erreur", 
            description: "Impossible de charger l'historique des consultations.", 
            variant: "destructive" 
          });
        }
      } finally {
        if (isMounted) {
          setIsLoadingConsultations(false);
        }
      }
    };

    fetchConsultations();
    return () => { isMounted = false; };
  }, [toast, user]); // 🔒 Add user to dependencies

  useEffect(() => {
    if (startRecordingAfterPatientSelect && selectedPatientId && consultationFlowRef.current) {
      console.log("Attempting to auto-start recording for patient:", selectedPatientId);
      consultationFlowRef.current.startRecording();
      setStartRecordingAfterPatientSelect(false);
    }
  }, [selectedPatientId, startRecordingAfterPatientSelect]);

  // Sync search term with URL parameters and handle tab switching
  useEffect(() => {
    const searchParam = searchParams.get('search');
    const newSearchTerm = searchParam || '';

    // Update search term
    setSearchTerm(newSearchTerm);

    // Handle tab switching based on search term
    // SEARCH ALWAYS TAKES PRECEDENCE - if there's a search term, switch to history
    if (newSearchTerm) {
      setActiveTab("history");
    } else if (!newSearchTerm && !manualTabOverride) {
      // Only switch back to recording if search is cleared AND no manual override
      setActiveTab("recording");
    }
  }, [searchParams, manualTabOverride]);

  // Force tab switch when search term changes (backup mechanism)
  useEffect(() => {
    if (searchTerm) {
      setActiveTab("history");
    }
  }, [searchTerm]);

  // Reset manual override when search is cleared
  useEffect(() => {
    if (!searchTerm) {
      setManualTabOverride(false);
    }
  }, [searchTerm]);

  // This function now decides whether to show dialog or start recording
  const handleInitiateRecording = () => {
    if (!selectedPatientId) {
      console.log("InitiateRecording: No patient selected, showing dialog.");
      // Don't set flag to auto-start recording after selection
      setShowPatientSelection(true);
    } else {
      // Patient already selected, start immediately (or resume)
      console.log("InitiateRecording: Patient selected, starting/resuming recording...");
      consultationFlowRef.current?.startRecording();
    }
  };

  // --- New handler for starting a completely fresh consultation ---
  const handleStartNewConsultation = () => {
    console.log("Starting new consultation from scratch... Requesting state reset.");
    clearTranscription(); // Reset state and ID in the hook
    // Let the state reset and the user click the mic again.
    toast({ title: "Prêt pour nouvelle consultation", description: "Cliquez sur le microphone pour démarrer."});
  };
  // --- End of new handler ---

  const handlePatientSelect = (patientId: string) => {
    console.log("Patient selected:", patientId);
    // No longer automatically start recording after patient selection
    setStartRecordingAfterPatientSelect(false);
    setSelectedPatientId(patientId);
    setShowPatientSelection(false);
    toast({ 
      title: "Patient sélectionné", 
      description: "Cliquez sur le microphone pour démarrer l'enregistrement." 
    });
  };

  // Function to handle requests to change the patient
  const handleRequestChangePatient = () => {
    console.log("Request to change patient received.");
    // Ensure any active recording/transcription UI is cleared before showing dialog
    // Calling handleStartNewConsultation effectively does this by calling clearTranscription
    handleStartNewConsultation(); 
    setShowPatientSelection(true);
  };

  const filteredConsultations = consultations.filter(consultation => {
    const isDone = consultation.status === 'completed' || (consultation.transcription && consultation.transcription.trim() !== '');
    if (!isDone) return false;

    // Filter by selected patient if one is selected
    if (selectedPatientId && consultation.patient_id !== selectedPatientId) {
      return false;
    }

    if (!searchTerm) return true;

    const patientName = consultation.patients?.name?.toLowerCase() || '';
    const consultationDate = new Date(consultation.date).toLocaleDateString('fr-FR');
    const searchLower = searchTerm.toLowerCase();
    
    return patientName.includes(searchLower) || 
           consultationDate.includes(searchLower) ||
           (consultation.transcription && consultation.transcription.toLowerCase().includes(searchLower));
  });

  return (
    <Layout>
      <div className="w-full max-w-none space-y-6">
        {/* Enhanced Header with Patient Context */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <h1 className="text-xl sm:text-2xl font-bold">Consultations</h1>
            {selectedPatientId && patientName && (
              <div className="flex items-center gap-2 px-3 py-1 bg-muted rounded-lg">
                <UserCheck className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">{patientName}</span>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => setSelectedPatientId(undefined)}
                  className="h-6 w-6 p-0 ml-2"
                  title="Voir toutes les consultations"
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            )}
          </div>
          
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            {selectedPatientId && (
              <Button variant="outline" asChild className="w-full sm:w-auto">
                <Link to={`/patients/${selectedPatientId}`}>
                  <FolderOpen className="mr-2 h-4 w-4" />
                  <span className="hidden sm:inline">Dossier patient</span>
                  <span className="sm:hidden">Dossier</span>
                </Link>
              </Button>
            )}
            
            <Button
              onClick={handleInitiateRecording}
              className="bg-primary hover:bg-primary/90 w-full sm:w-auto"
            >
              <span className="hidden sm:inline">{selectedPatientId ? "Nouvelle consultation" : "Commencer consultation"}</span>
              <span className="sm:hidden">Consultation</span>
            </Button>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            setActiveTab(value);
            setManualTabOverride(true); // Enable manual override when user clicks tabs
          }}
          className="space-y-6"
        >
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-4">
            <TabsList className="w-full sm:w-auto">
              <TabsTrigger value="recording" className="flex items-center gap-2 flex-1 sm:flex-initial">
                <ProfessionalMicIcon className="h-5 w-5" />
                <span className="hidden sm:inline">Consultation</span>
                <span className="sm:hidden">Enregistrer</span>
              </TabsTrigger>
              <TabsTrigger value="history" className="flex items-center gap-2 flex-1 sm:flex-initial">
                <History className="h-4 w-4" />
                Historique
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="recording">
            <ConsultationFlow
              ref={consultationFlowRef}
              onRecordingComplete={processRecording}
              onAudioChunk={handleAudioChunk}
              onInitiateRecording={handleInitiateRecording}
              onRecordingAppend={handleRecordingAppend}
              onStartNewConsultation={handleStartNewConsultation}
              isProcessingAudio={isProcessing}
              isStreamingText={isStreaming}
              transcription={transcription}
              onGenerateDocuments={generateDocuments}
              onTranscriptionChange={updateTranscription}
              onStartNewRecording={clearTranscription}
              selectedPatientId={selectedPatientId}
              consultationId={consultationId}
              patientName={patientName}
              onRequestChangePatient={handleRequestChangePatient}
            />
          </TabsContent>

          <TabsContent value="history">
            <Card className="mb-6">
              <CardHeader>
                <CardTitle className="text-xl">Historique des consultations</CardTitle>
              </CardHeader>
              <CardContent>

                {isLoadingConsultations ? (
                  <div className="text-center py-8">
                    <p className="text-muted-foreground">Chargement des consultations...</p>
                  </div>
                ) : filteredConsultations.length > 0 ? (
                  <div className="space-y-4">
                    {filteredConsultations.map((consultation) => (
                      <div key={consultation.id} className="border rounded-lg p-4 hover:bg-accent/5 transition-colors">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              {!selectedPatientId && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-auto p-0 font-medium text-lg hover:underline"
                                  onClick={() => setSelectedPatientId(consultation.patient_id)}
                                >
                                  <UserCheck className="mr-1 h-4 w-4" />
                                  {consultation.patients?.name || "Patient inconnu"}
                                </Button>
                              )}
                              {selectedPatientId && (
                                <p className="font-medium text-lg">
                                  {consultation.patients?.name || "Patient inconnu"}
                                </p>
                              )}
                              {consultation.status !== 'completed' && (
                                <Badge variant="secondary">Transcrite</Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {new Date(consultation.date).toLocaleDateString('fr-FR', {
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </p>
                          </div>
                                                     <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4">
                             <div className="flex items-center gap-3">
                               {consultation.patient_id && (
                                 <Tooltip>
                                   <TooltipTrigger asChild>
                                     <Button variant="outline" size="icon" asChild>
                                       <Link to={`/patients/${consultation.patient_id}`}>
                                         <FolderOpen className="h-5 w-5" />
                                       </Link>
                                     </Button>
                                   </TooltipTrigger>
                                   <TooltipContent>
                                     <p>Dossier patient</p>
                                   </TooltipContent>
                                 </Tooltip>
                               )}
                               <Tooltip>
                                 <TooltipTrigger asChild>
                                   <Button variant="outline" size="icon" asChild>
                                     <Link to={`/consultation/${consultation.id}`} state={{ referrer: 'consultations' }}>
                                       <Info className="h-5 w-5" />
                                     </Link>
                                   </Button>
                                 </TooltipTrigger>
                                 <TooltipContent>
                                   <p>Voir détails</p>
                                 </TooltipContent>
                               </Tooltip>
                             </div>
                           </div>
                        </div>
                        {consultation.transcription && (
                          <>
                            <Separator className="my-2" />
                            <p className="text-sm text-gray-600 line-clamp-3">{consultation.transcription}</p>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <FileText className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
                    <p className="text-muted-foreground">Aucune consultation terminée ou transcrite trouvée</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <PatientSelectionDialog 
          isOpen={showPatientSelection}
          onClose={() => setShowPatientSelection(false)}
          onSelectPatient={handlePatientSelect}
        />

        {/* Smart Document Wizard */}
        {consultationId && selectedPatientId && (
          <SmartDocumentWizard
            open={isSmartWizardOpen}
            consultationId={consultationId}
            patientId={selectedPatientId}
            onOpenChange={setIsSmartWizardOpen}
          />
        )}
      </div>
    </Layout>
  );
}
