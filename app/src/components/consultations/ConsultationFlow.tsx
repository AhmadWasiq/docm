import { useState, useEffect, useRef, forwardRef, useImperativeHandle, lazy, Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Mic, StopCircle, Edit, Save, FileText, Square, Plus, User, RotateCcw, Play, Rocket, ClipboardList, Trash, CheckCircle, CheckCircle2, CheckCheck, Copy, Pause, BookType, AudioLines } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Link, useNavigate } from "react-router-dom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import supabaseService from "@/services/api/supabaseService";
// Import dynamically
// import P5Visualizer from './P5Visualizer'; 
const P5Visualizer = lazy(() => import('./P5Visualizer'));
import { useToast } from "@/hooks/use-toast";
import { Separator } from "@/components/ui/separator";
import reportGenerationService from "@/services/reportGenerationService";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, CenteredDialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";

import { BlurredDialog } from "@/components/ui/blurred-dialog";

// Simplified states - removing paused for now
type ConsultationFlowState = "idle" | "recording" | "processing" | "transcribing" | "complete" | "initializing" | "stopped" | "paused";

// Define a simple type for workflows fetched for the dropdown
interface WorkflowSelectItem {
  id: string;
  name: string;
}

// Define a type for smart procedures fetched for the dropdown
interface ManualProcedureSelectItem {
  id: string;
  name: string;
  trigger_type: string;
}

export interface ConsultationFlowProps {
  // Callbacks
  onRecordingComplete: (audioBlob: Blob) => Promise<void>;
  onRecordingAppend: (audioBlob: Blob) => Promise<void>; // New prop for appending audio
  onAudioChunk: (audioChunk: Blob) => Promise<void>; // For potential real-time
  onGenerateDocuments: () => Promise<void>; // Function passed from parent
  onTranscriptionChange: (newTranscription: string) => Promise<void>; // Add prop for updating transcription
  onStartNewRecording: () => void; // Add prop for starting new recording
  onStartNewConsultation: () => void; // New prop for starting fresh
  
  // State/Data from parent
  isProcessingAudio: boolean; // Renamed from isProcessing for clarity
  isStreamingText: boolean; // Renamed from isStreaming
  transcription: string | null;
  
  // Remove this - Parent will control when to start
  // onBeforeRecording?: () => boolean; 
  // Add prop for the initial start click
  onInitiateRecording: () => void;

  // Add patientId prop
  selectedPatientId?: string | null; 
  
  // Add patientName prop
  patientName?: string;

  // Add consultationId prop - it's returned by useConsultationRecording
  consultationId?: string | null;

  // New prop for requesting patient change
  onRequestChangePatient: () => void;
}

// Define the type for the exposed functions
export interface ConsultationFlowRef {
  startRecording: () => void;
}

// Removed visualizer constants

// Custom Professional Microphone Icon Component
const ProfessionalMicIcon = ({ className, strokeWidth = 1.5, style }: { className?: string; strokeWidth?: number; style?: React.CSSProperties }) => (
  <svg
    className={className}
    style={style}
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

const ConsultationFlow = forwardRef<ConsultationFlowRef, ConsultationFlowProps>(({ 
  onRecordingComplete, 
  onRecordingAppend, // Add new prop
  onAudioChunk,
  onGenerateDocuments, // Receive the function from parent
  onTranscriptionChange, // Accept the prop
  onStartNewRecording, // Accept the prop
  onStartNewConsultation, // Added prop
  isProcessingAudio: isProcessingAudioProp, // Use prop name alias
  isStreamingText,
  transcription,
  onInitiateRecording, // Add
  selectedPatientId,
  consultationId,
  patientName,
  onRequestChangePatient // Add new prop here
}, ref) => {
  
  const [flowState, setFlowState] = useState<ConsultationFlowState>("idle");
  const [transcript, setTranscript] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [isGeneratingDocuments, setIsGeneratingDocuments] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedTranscript, setEditedTranscript] = useState("");
  const [isExecutingProcedure, setIsExecutingProcedure] = useState(false);
  const [availableManualProcedures, setAvailableManualProcedures] = useState<ManualProcedureSelectItem[]>([]);
  const [selectedManualProcedureId, setSelectedManualProcedureId] = useState<string | null>(null);
  const [isLoadingManualProcedures, setIsLoadingManualProcedures] = useState(false);
  const [isGeneratingJournal, setIsGeneratingJournal] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isAcceptingTranscription, setIsAcceptingTranscription] = useState(false);
  const [isRemovingTranscription, setIsRemovingTranscription] = useState(false);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);


  
  // New state for multi-document portal generation (without email)
  const [isPortalDocumentDialogOpen, setIsPortalDocumentDialogOpen] = useState(false);
  const [portalPdfTemplates, setPortalPdfTemplates] = useState<Array<{id: string, name: string, selected: boolean}>>([]);
  const [loadingPortalPdfTemplates, setLoadingPortalPdfTemplates] = useState(false);
  const [isGeneratingPortalDocuments, setIsGeneratingPortalDocuments] = useState(false);
  
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  
  // Refs for recording and stream
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const stopProcessingRef = useRef<boolean>(false);
  const onCompleteCalledRef = useRef<boolean>(false);
  const isResumingRef = useRef<boolean>(false); // Ref to track if resuming
  const { toast } = useToast();
  const navigate = useNavigate(); // Add useNavigate hook

  // Effect to initialize/update editable text
  useEffect(() => {
    if (transcription !== null && !isEditing) {
       setTranscript(transcription);
       setEditedTranscript(transcription);
    }
  }, [transcription, isEditing]);

  // Effect to update flowState based on props (Simplified) 
  useEffect(() => {
    console.log(`[Flow State Update] Props: isProcessing=${isProcessingAudioProp}, isStreaming=${isStreamingText}, transcriptionExists=${!!transcription}, currentFlowState=${flowState}`);
    if (isProcessingAudioProp) {
      setFlowState("processing");
    } else if (transcription !== null) {
      setFlowState(isStreamingText ? "transcribing" : "complete");
    } else if (flowState !== 'idle' && flowState !== 'stopped' && flowState !== 'initializing') { // If no transcription and not actively recording/init, likely idle
       // Avoid resetting if we just stopped or are idle
       if (flowState === 'processing') { // Specific case: Processing finished with no result
        console.log("Processing finished with no transcription, resetting to idle.");
        setFlowState("idle");
        }
    }
  }, [isProcessingAudioProp, isStreamingText, transcription, flowState]);

  // Effect to fetch available MANUAL SMART PROCEDURES
  useEffect(() => {
    if (flowState === 'complete') {
      const fetchManualProcedures = async () => {
        setIsLoadingManualProcedures(true);
        try {
          console.log("Fetching manual smart procedures...");
          const procedures = await supabaseService.getManualSmartProcedures(); 
          console.log("Fetched manual procedures with trigger types:", procedures.map(p => ({ id: p.id, name: p.name, trigger_type: p.trigger_type })));
          setAvailableManualProcedures(procedures);
          setSelectedManualProcedureId(procedures.length > 0 ? procedures[0].id : null); 
          console.log("Fetched manual procedures:", procedures);
        } catch (err) {
          console.error("Failed to fetch manual procedures:", err);
          toast({ title: "Erreur", description: "Impossible de charger les procédures manuelles disponibles.", variant: "destructive" });
          setAvailableManualProcedures([]);
          setSelectedManualProcedureId(null);
        } finally {
          setIsLoadingManualProcedures(false);
        }
      };
      fetchManualProcedures();
    } else {
        // Clear procedures if not in complete state
        setAvailableManualProcedures([]);
        setSelectedManualProcedureId(null);
    }
  }, [flowState, toast]);

  // Add effect for timer handling
  useEffect(() => {
    if (flowState === 'recording') {
      // Start the timer
      recordingTimerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } else if (recordingTimerRef.current) {
      // If not recording, clear the interval
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
      
      // Don't reset the timer if we're just paused
      if (flowState !== 'paused') {
        setRecordingTime(0);
      }
    }
    
    // Cleanup on unmount
    return () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
    };
  }, [flowState]);

  // Add helper function to format time as 00:00:00
  const formatTime = (seconds: number): string => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    return [hours, minutes, secs]
      .map(val => val.toString().padStart(2, '0'))
      .join(':');
  };

  // Add function to pause recording
  const pauseRecording = () => {
    if (flowState !== 'recording') return;
    
    setFlowState('paused');
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
    }
    
    toast({ title: "Enregistrement en pause" });
  };

  // Add function to resume recording
  const resumeRecording = () => {
    if (flowState !== 'paused') return;
    
    setFlowState('recording');
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
    }
    
    toast({ title: "Reprise de l'enregistrement" });
  };

  // Cleanup function - simplified
  const cleanup = () => {
    console.log("Cleanup called");
    // Stop recorder if active
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
       mediaRecorderRef.current.stop();
       mediaRecorderRef.current = null; 
    }
    // Stop stream tracks
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      console.log("MediaStream tracks stopped.");
    }
     // No visualizer cleanup needed here, component unmount handles it
  };

  // Modified discard function that bypasses normal cleanup
  const discardRecording = () => {
    console.log("Discard recording: manual cleanup without triggering onstop handlers");
    
    // Set a flag to indicate discard - to be used in onstop handler
    stopProcessingRef.current = true;
    
    // Manually stop and clear stream without using mediaRecorder.stop()
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      console.log("MediaStream tracks manually stopped by discard");
    }
    
    // Clean references without triggering events
    if (mediaRecorderRef.current) {
      // Just null the reference without calling stop() which triggers onstop
      mediaRecorderRef.current = null;
    }
    
    // Clear any audio data
    audioChunksRef.current = [];
    
    // Clear all timers
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    
    // Reset state variables
    setRecordingTime(0);
    setTranscript("");
    setEditedTranscript("");
    setFlowState("idle");
    
    toast({ title: "Enregistrement supprimé" });
  };

  // Add function to accept recording
  const acceptRecording = () => {
    // If we're not in paused or recording state, there's nothing to accept
    if (flowState !== 'paused' && flowState !== 'recording') return;
    
    // Stop the recording to process it
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    
    // State transition and processing will be handled by the onstop handler
    toast({ title: "Enregistrement accepté", description: "Traitement en cours..." });
  };

  // Cleanup on component unmount
  useEffect(() => {
    return cleanup;
  }, []);

  // --- Recording Control Functions ---
  const startRecording = async () => {
    console.log('[StartRecording] Attempting to start recording...');
    // Allow starting from 'complete' state to resume
    if (flowState !== "idle" && flowState !== "stopped" && flowState !== "complete") {
      console.warn(`Recording can only start from idle, stopped, or complete state. Current state: ${flowState}`);
      toast({ title: "Action impossible", description: `Impossible de démarrer l'enregistrement depuis l'état actuel (${flowState}).`, variant: "default" });
      return;
    }

    // Check if resuming
    if (flowState === "complete" && transcript.trim() !== "") {
      isResumingRef.current = true;
      console.log("[StartRecording] State is 'complete' with transcript. Setting isResumingRef to true.");
      toast({ title: "Reprise de l'enregistrement" });
    } else {
      isResumingRef.current = false;
      console.log(`[StartRecording] State is '${flowState}' or transcript empty. Setting isResumingRef to false.`);
      // Only reset transcript if starting a completely new recording
      setTranscript(""); 
      setEditedTranscript(""); 
      setIsEditing(false);
      onCompleteCalledRef.current = false; // Reset completion flag only for new recordings
      toast({ title: "Enregistrement démarré" });
    }

    setFlowState("initializing");
    setError(null);
    audioChunksRef.current = []; // Always clear chunks for the new segment
    stopProcessingRef.current = false;

    try {
      // Check if browser supports getUserMedia
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        // For older browsers, especially Safari
        throw new Error("Votre navigateur ne supporte pas l'enregistrement audio. Essayez d'utiliser Safari 14.1+, Chrome, Firefox, ou Edge.");
      }

      console.log('Requesting microphone access...');
      // Use constraints suitable for most browsers including Safari and Chrome
      // Safari requires simple constraints and doesn't support some advanced options
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true
        } 
      });
      console.log('Microphone access granted.');
      streamRef.current = stream; // Store the stream

      // Check browser for MediaRecorder compatibility and settings
      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      
      // Safari may need different mime types
      const mimeType = isSafari ? 'audio/mp4' : 'audio/webm;codecs=opus';
      const supportedType = MediaRecorder.isTypeSupported(mimeType) ? mimeType : 'audio/webm';
      
      console.log(`Using MIME type: ${supportedType} for recording`);
      mediaRecorderRef.current = new MediaRecorder(stream, { mimeType: supportedType });
      console.log('MediaRecorder created.');

      mediaRecorderRef.current.ondataavailable = (e) => {
         if (e.data.size > 0) {
           audioChunksRef.current.push(e.data);
         }
      };

      mediaRecorderRef.current.onstop = async () => {
         console.log("MediaRecorder stopped.");
         const wasResuming = isResumingRef.current; // Capture resume state before cleanup potentially resets it
         
         // Skip processing if this was triggered by discard
         if (stopProcessingRef.current) {
           console.log("Skipping audio processing due to discard flag");
           stopProcessingRef.current = false; // Reset for next time
           cleanup(); // Still do cleanup
           return; // Early return to avoid processing
         }
         
         cleanup(); // Cleanup stream and recorder references

         // Reset resume flag for the next cycle *after* using its value
         isResumingRef.current = false; 

         // Check if there's audio data AND a valid patient ID before processing
         if (audioChunksRef.current.length > 0 && selectedPatientId) { 
            const currentAudioChunks = [...audioChunksRef.current]; // Copy chunks before clearing
            audioChunksRef.current = []; // Clear chunks immediately after copying

            // Use detected mime type for blob creation
            const audioBlob = new Blob(currentAudioChunks, { type: supportedType }); 

            if (wasResuming) {
              // Append flow
              console.log(`Calling onRecordingAppend for patient: ${selectedPatientId}`);
              setFlowState("processing"); // Indicate processing for the appended segment
              toast({ title: "Traitement du segment", description: "Ajout du segment audio..." });
              try {
                await onRecordingAppend(audioBlob);
                // Parent should update transcription prop, which useEffect will handle
                // We might want to revert to 'complete' faster or based on parent feedback
                // For now, let the parent's prop update drive the state back to 'complete' via useEffect
                 console.log("Append segment processing initiated.");
              } catch (error) {
                 console.error("Error in onRecordingAppend:", error);
                 toast({ title: "Erreur d'ajout", description: "Échec de l'ajout du segment.", variant: "destructive" });
                 setFlowState("complete"); // Revert to complete on append error
              }

            } else {
              // Initial recording flow
              setFlowState("processing"); 
              toast({ title: "Traitement en cours", description: "Finalisation de l'enregistrement initial..." }); 
              try {
                console.log(`Calling onRecordingComplete for patient: ${selectedPatientId}`)
                await onRecordingComplete(audioBlob); 
                // Parent updates props, useEffect handles state transition
              } catch (error) {
                 console.error("Error in onRecordingComplete:", error);
                 toast({ title: "Erreur", description: "Échec du traitement de l'enregistrement.", variant: "destructive" });
                 setFlowState("idle"); // Revert to idle on initial process error
              }
            }
         } else if (audioChunksRef.current.length > 0 && !selectedPatientId) {
            // Handle case where recording stopped with audio but patient ID is missing
            console.warn("Recording stopped with audio, but no valid patient ID found. Cannot process.");
            toast({ title: "Patient manquant", description: "Impossible de traiter l'enregistrement sans patient sélectionné.", variant: "destructive" });
            setFlowState("idle"); // Reset state
            audioChunksRef.current = []; // Clear useless chunks
         } else {
            // Case: No audio data (empty recording)
            toast({ title: "Enregistrement vide", variant: "default" });
            // If resuming led to an empty segment, stay in complete state
            setFlowState(wasResuming ? "complete" : "idle"); 
         }
      };

      mediaRecorderRef.current.start(1000); 
      
      // Set state to recording AFTER stream and recorder are ready
      setFlowState("recording");
      console.log("Audio setup complete, flowState set to recording.");
      
      // Toast moved to the start of the function based on resume state

    } catch (error) {
       console.error("Error during recording setup:", error);
       let errorMessage = "Impossible d'accéder ou configurer le microphone.";
       
       // More descriptive error messages for common issues
       if (error instanceof DOMException) {
         if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
           errorMessage = "Accès au microphone refusé. Veuillez autoriser l'accès au microphone dans les paramètres de votre navigateur.";
         } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
           errorMessage = "Aucun microphone détecté. Veuillez connecter un microphone et réessayer.";
         } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
           errorMessage = "Impossible d'accéder au microphone. Il est peut-être utilisé par une autre application.";
         } else if (error.name === 'OverconstrainedError') {
           errorMessage = "Les contraintes demandées pour l'enregistrement audio ne sont pas supportées par votre appareil.";
         } else if (error.name === 'SecurityError') {
           errorMessage = "Accès au microphone bloqué pour des raisons de sécurité. Cette page doit être chargée en HTTPS.";
         }
       }
       
       toast({
         title: "Erreur de microphone",
         description: errorMessage,
         variant: "destructive",
       });
       cleanup(); // Ensure cleanup on error
       setFlowState("idle"); 
    }
  };

  const stopRecording = () => {
    console.log("Stop recording called.");
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop(); // This triggers onstop, which calls cleanup
      // State transition will happen in onstop
    } else if (streamRef.current) {
       // If recorder wasn't active but stream exists (e.g., error state), clean up stream
       console.warn("Stop called but recorder not active, cleaning up stream.");
       cleanup();
       setFlowState("idle");
    } else {
       console.warn("Stop called but nothing seems active.");
       setFlowState("idle"); // Ensure state resets
    }
  };

  // --- Action Handlers ---
  const handleGenerateDocumentsClick = async () => {
    if (!transcription) return;
    
    setIsGeneratingDocuments(true);
    toast({ title: "Génération", description: "Préparation des documents..." });
    
    try {
      await onGenerateDocuments();
      toast({ title: "Succès", description: "Documents générés avec succès." });
    } catch (error) {
      console.error("Error generating documents:", error);
      toast({ 
        title: "Échec", 
        description: "Impossible de générer les documents. Vérifiez la console pour plus de détails.",
        variant: "destructive"
      });
    } finally {
      setIsGeneratingDocuments(false);
    }
  };

  // NEW: Handler for executing the selected manual procedure
  const handleExecuteProcedureClick = async () => {
    if (!selectedManualProcedureId) {
      toast({ title: "Erreur", description: "Veuillez sélectionner une procédure à exécuter.", variant: "destructive" });
      return;
    }
    if (!consultationId) {
       toast({ title: "Erreur", description: "ID de consultation manquant. Impossible de démarrer la procédure.", variant: "destructive" });
       return;
    }
     if (!selectedPatientId) {
       toast({ title: "Erreur", description: "ID de patient manquant. Impossible de démarrer la procédure.", variant: "destructive" });
       return;
    }

    console.log(`Executing procedure ${selectedManualProcedureId} for consultation ${consultationId} and patient ${selectedPatientId}`);
    setIsExecutingProcedure(true);

    try {
      const { data, error } = await supabase.functions.invoke('execute-smart-procedure', {
        body: { 
          procedureId: selectedManualProcedureId,
          consultationId: consultationId,
          patientId: selectedPatientId,
          // executionId is omitted here because we are starting a *new* execution
        }
      });

      if (error) {
        throw error; // Throw to be caught by the catch block
      }

      console.log("Procedure execution started successfully:", data);
      toast({ title: "Succès", description: "L'exécution de la procédure a été démarrée." });
      // Optionally, clear the selection or give other feedback
      // setSelectedManualProcedureId(null); 

    } catch (error) {
      console.error("Failed to invoke execute-smart-procedure:", error);
      toast({ 
        title: "Échec", 
        description: `Impossible de démarrer la procédure: ${error instanceof Error ? error.message : 'Erreur inconnue'}`, 
        variant: "destructive" 
      });
    } finally {
      setIsExecutingProcedure(false);
    }
  };

  // --- Edit Handlers --- START ---
  const handleEditClick = () => {
    setEditedTranscript(transcript || "");
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (editedTranscript === transcript) {
        setIsEditing(false);
        return;
    }
    try {
        // Call parent function to update transcription
        await onTranscriptionChange(editedTranscript); 
        setTranscript(editedTranscript);
        setIsEditing(false);
        toast({ title: "Succès", description: "Transcription mise à jour." });
    } catch (error) {
        console.error("Failed to save edited transcription:", error);
        toast({ title: "Erreur", description: "Impossible d'enregistrer les modifications.", variant: "destructive" });
        // Optionally revert editedTranscript or keep editor open
    }
  };
  // --- Edit Handlers --- END ---

  // --- Transcription Action Handlers --- START ---
  const handleAcceptTranscription = async () => {
    if (!transcript || !consultationId) {
      toast({ title: "Erreur", description: "Aucune transcription ou consultation à sauvegarder.", variant: "destructive" });
      return;
    }

    setIsAcceptingTranscription(true);
    try {
      await supabaseService.updateConsultation(consultationId, {
        status: 'completed'
      });
      
      toast({ 
        title: "Transcription sauvegardée", 
        description: "La transcription a été acceptée et enregistrée avec succès.", 
        variant: "default"
      });
      
      // Explicitly reset UI states before calling parent reset
      setTranscript("");
      setEditedTranscript("");
      setFlowState("idle");
      onStartNewConsultation();
    } catch (error) {
      console.error("Error accepting transcription:", error);
      toast({ 
        title: "Erreur", 
        description: "Impossible de sauvegarder la transcription.", 
        variant: "destructive" 
      });
    } finally {
      setIsAcceptingTranscription(false);
    }
  };

  const handleRemoveTranscription = async () => {
    // Show confirmation dialog first
    setShowDeleteConfirmation(true);
  };

  const confirmRemoveTranscription = async () => {
    if (!consultationId) {
      toast({ title: "Erreur", description: "Aucune consultation à supprimer.", variant: "destructive" });
      setShowDeleteConfirmation(false);
      return;
    }

    setIsRemovingTranscription(true);
    try {
      await supabaseService.updateConsultation(consultationId, {
        transcription: null,
        status: 'cancelled'
      });
      
      toast({ 
        title: "Transcription supprimée", 
        description: "La transcription a été supprimée et ne sera pas sauvegardée.", 
        variant: "default"
      });
      
      // Explicitly reset UI states before calling parent reset
      setTranscript("");
      setEditedTranscript("");
      setFlowState("idle");
      setShowDeleteConfirmation(false);
      onStartNewConsultation(); // Reset for new consultation
    } catch (error) {
      console.error("Error removing transcription:", error);
      toast({ 
        title: "Erreur", 
        description: "Impossible de supprimer la transcription.", 
        variant: "destructive" 
      });
    } finally {
      setIsRemovingTranscription(false);
      // Ensure dialog is closed even if onStartNewConsultation wasn't called due to an error path before it
      setShowDeleteConfirmation(false); 
    }
  };
  // --- Transcription Action Handlers --- END ---

  // --- Exposed Ref Methods ---
  useImperativeHandle(ref, () => ({
    startRecording: () => {
      // Expose the internal start function
      startRecording(); 
    }
  }));

  // --- Render Logic (New Structure) ---
  const renderRecordingControls = () => {
    // This variable determines if basic conditions for showing the badge are met (patient selected, and state is generally pre-completion)
    const showPatientBadgePrerequisites = !!selectedPatientId && !!patientName;

    switch (flowState) {
      case 'recording':
      case 'paused':
        return (
          <div className="flex flex-col items-center space-y-4 p-4 min-h-[180px] justify-center">
            <div className="text-3xl font-mono font-bold mb-2">
              {formatTime(recordingTime)}
            </div>
            
            <Suspense fallback={<div style={{ width: 300, height: 80 }} className="bg-muted/20 rounded flex items-center justify-center text-xs text-muted-foreground">Chargement Visualiseur...</div>}>
              <P5Visualizer mediaStream={streamRef.current} width={300} height={80} />
            </Suspense>
            
            {/* Patient badge shown during recording/paused states if prerequisites met */}
            {showPatientBadgePrerequisites && (flowState === 'recording' || flowState === 'paused') && (
              <div className="mt-3 mb-0">
                 <Tooltip>
                   <TooltipTrigger asChild>
                     <Badge 
                       variant="secondary" 
                       className="px-3 py-1 text-sm font-normal bg-primary/10 border border-primary/20 text-primary cursor-pointer hover:bg-primary/20 transition-colors"
                       onClick={onRequestChangePatient} 
                     >
                       <User className="h-3.5 w-3.5 mr-1.5" /> Patient: {patientName}
                     </Badge>
                   </TooltipTrigger>
                   <TooltipContent>
                     <p>Changer de patient</p>
                   </TooltipContent>
                 </Tooltip>
              </div>
            )}

            <div className="flex items-center justify-between w-full max-w-md mt-4">
              <Button 
                onClick={discardRecording} 
                variant="outline"
                size="icon"
                className="rounded-full w-12 h-12"
              >
                <Trash className="h-5 w-5" />
              </Button>
              
              {flowState === 'recording' ? (
                <Button 
                  onClick={pauseRecording} 
                  variant="default" 
                  className="rounded-full px-6 py-2"
                >
                  <Square className="h-5 w-5 mr-2" />
                  Pause
                </Button>
              ) : ( // Paused state
                <Button 
                  onClick={resumeRecording} 
                  variant="default" 
                  className="rounded-full px-6 py-2"
                >
                  <Play className="h-5 w-5 mr-2" />
                  Reprendre
                </Button>
              )}
              
              <Button 
                onClick={acceptRecording} 
                variant="outline"
                size="icon"
                className="rounded-full w-12 h-12"
              >
                <CheckCircle className="h-5 w-5" />
              </Button>
            </div>
          </div>
        );

      case 'initializing':
        return (
          <div className="flex flex-col items-center gap-3 p-6 min-h-[220px] justify-center text-center">
            <Loader2 className="h-12 w-12 text-primary/50 animate-spin" />
            <p className="text-sm text-muted-foreground">
              Initialisation...
            </p>
          </div>
        );
      
      case 'processing':
        return (
          <div className="flex flex-col items-center gap-4 p-6 min-h-[220px] justify-center text-center bg-muted/10 rounded-lg border border-primary/5">
            <div className="relative flex items-center justify-center w-24 h-24">
              <Loader2 className="h-14 w-14 text-primary animate-spin opacity-80" />
              <div className="absolute inset-0 flex items-center justify-center">
                <FileText className="h-6 w-6 text-primary" />
              </div>
            </div>
            
            <div className="flex flex-col items-center gap-1">
              <h3 className="font-medium text-base">Traitement en cours</h3>
              <p className="text-sm text-muted-foreground max-w-xs">
                L'audio est en cours de transcription...
              </p>
            </div>
            
            {/* Show patient badge during processing */}
            {showPatientBadgePrerequisites && (
              <div className="mt-1">
                <Badge 
                  variant="secondary" 
                  className="px-3 py-1 text-sm font-normal bg-primary/10 border border-primary/20 text-primary"
                >
                  <User className="h-3.5 w-3.5 mr-1.5" /> Patient: {patientName}
                </Badge>
              </div>
            )}
          </div>
        );
      
      // States where the mic area should be hidden (transcription box is visible)
      case 'transcribing':
      case 'complete':
        return null; 

      case 'idle':
      case 'stopped':
      default: 
        return (
          <div className="flex flex-col items-center gap-4 p-6 min-h-[220px] justify-center text-center">
            <Button 
              onClick={onInitiateRecording}
              size="lg" 
              variant="ghost" 
              className="w-48 h-48 hover:bg-primary/10 transition-all duration-300 group disabled:opacity-50 flex items-center justify-center hover:shadow-xl focus-visible:ring-4 focus-visible:ring-primary/30 hover:scale-105 relative"
              disabled={false}
              title="Démarrer l'enregistrement"
            >
              {/* Much larger microphone icon that fills almost the entire button */}
              <div className="w-[180px] h-[180px] flex items-center justify-center">
                <ProfessionalMicIcon 
                  className="!w-full !h-full text-primary group-hover:scale-105 group-hover:text-primary/90 transition-all duration-300 drop-shadow-lg" 
                  strokeWidth={0.5}
                />
              </div>
            </Button>

            {/* Patient badge - clickable to change patient - only for idle/stopped if prerequisites met */}
            {showPatientBadgePrerequisites && (flowState === 'idle' || flowState === 'stopped') && (
              <div className="mt-4 mb-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge 
                      variant="secondary" 
                      className="px-3 py-1 text-sm font-normal bg-primary/10 border border-primary/20 text-primary cursor-pointer hover:bg-primary/20 transition-colors shadow-sm"
                      onClick={onRequestChangePatient}
                    >
                      <User className="h-3.5 w-3.5 mr-1.5" /> Patient: {patientName}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Changer de patient</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            )}
            
            <p className="text-md text-muted-foreground mt-2">
              {selectedPatientId 
                ? "Cliquez sur le microphone pour démarrer"
                : "Sélectionnez un patient pour commencer"}
            </p>
          </div>
        );
    }
  };

  const handleGenerateJournal = async () => {
    // Prevent multiple clicks while already generating
    if (isGeneratingJournal) {
      console.log("Journal generation already in progress, ignoring click");
      return;
    }

    if (!consultationId || !selectedPatientId || !transcript || transcript.trim() === "") {
      toast({
        title: "Données manquantes",
        description: "Impossible de générer le journal sans transcription.",
        variant: "destructive"
      });
      return;
    }

    // Set loading state immediately to prevent multiple clicks
    setIsGeneratingJournal(true);

    // Extract medical history from the transcription and automatically update if found
    try {
      console.log("Starting medical history extraction...");
      
      // Add immediate user feedback
      toast({
        title: "Génération en cours",
        description: "Extraction des données de la transcription...",
      });

      const reportData = await reportGenerationService.extractReportDataFromTranscription(
        transcript,
        selectedPatientId
      );

      console.log("Extracted report data:", reportData);
      console.log("Medical history extracted:", reportData.medicalHistory);

      // Check if there's medical history to update
      let shouldUpdateMedicalHistory = false;
      if (reportData.medicalHistory && reportData.medicalHistory.trim() !== "") {
        // Get current patient data to compare
        const patient = await supabaseService.getPatient(selectedPatientId);
        const hasExistingMedicalHistory = patient?.medical_history && patient.medical_history.trim() !== "";
        console.log("Patient existing medical history:", patient?.medical_history);
        console.log("Has existing medical history:", hasExistingMedicalHistory);

        // Automatically update if patient has no medical history or extracted history is longer
        if (!hasExistingMedicalHistory || (patient?.medical_history && patient.medical_history.trim().length < reportData.medicalHistory.trim().length)) {
          console.log("Will automatically update medical history");
          shouldUpdateMedicalHistory = true;
        } else {
          console.log("Medical history update condition not met, keeping existing data");
        }
      } else {
        console.log("No medical history extracted from transcription");
      }

      // Generate journal with automatic medical history update
      await generateJournalReport(shouldUpdateMedicalHistory);
    } catch (error) {
      console.error("Error extracting medical history:", error);
      // Proceed with report generation anyway
      await generateJournalReport(false);
    }
  };

  const generateJournalReport = async (updateMedicalHistory: boolean) => {
    // Note: isGeneratingJournal is already set to true in handleGenerateJournal
    
    try {
      // Generate the journal document using the current transcript
      const reportId = await reportGenerationService.generateConsultationReport(
        consultationId,
        selectedPatientId,
        transcript,
        updateMedicalHistory
      );

      if (!reportId) {
        throw new Error("Échec de génération du journal");
      }

      const successMessage = updateMedicalHistory
        ? "Le journal de greffe de cheveux a été créé avec succès et les antécédents médicaux ont été automatiquement mis à jour dans la fiche patient."
        : "Le journal de greffe de cheveux a été créé avec succès.";

      toast({
        title: "Journal généré",
        description: successMessage
      });

      // Get the document to retrieve its access token
      const document = await supabaseService.getGeneratedDocumentById(reportId);
      if (document && document.access_token) {
        // Navigate to the document viewer with the access token
        navigate(`/document/${document.access_token}`);
      } else {
        // If we can't get the access token, navigate to consultation details
        navigate(`/consultation/${consultationId}`);
      }
    } catch (error) {
      console.error("Error generating journal:", error);
      toast({
        title: "Erreur",
        description: error instanceof Error ? error.message : "Impossible de générer le journal",
        variant: "destructive"
      });
    } finally {
      setIsGeneratingJournal(false);
    }
  };

  const renderResults = () => {
    if (flowState !== "complete" && flowState !== "transcribing") return null;

    // This function will now only return the Card content for results
    return (
        <Card className="w-full shadow-md rounded-t-none">
          <CardHeader className="pb-2">
            <div className="flex justify-between items-center">
              <CardTitle>Transcription</CardTitle>
              {patientName && selectedPatientId && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Link to={`/patients/${selectedPatientId}`} className="focus:outline-none">
                      <Badge 
                        variant="secondary" 
                        className="bg-primary/10 text-primary border border-primary/20 flex items-center gap-1.5 cursor-pointer hover:bg-primary/20 transition-colors"
                        title={`Voir le dossier de ${patientName}`}
                      >
                        <User className="h-3.5 w-3.5" /> 
                        {patientName}
                      </Badge>
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Voir le dossier de {patientName}</p>
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {isEditing ? (
              <Textarea
                value={editedTranscript}
                onChange={(e) => setEditedTranscript(e.target.value)}
                rows={10}
                className="mb-4 w-full"
              />
            ) : (
              <div className="bg-muted/30 p-5 rounded-lg mb-4 min-h-[180px] w-full border border-border/30 shadow-sm">
                <p className="whitespace-pre-line text-sm leading-relaxed">{transcript || "Aucune transcription disponible."}</p>
              </div>
            )}

            {/* Action Buttons for Transcription */}
            <div className="flex justify-end items-center space-x-2 mb-4">
              {isEditing ? (
                <Button variant="default" size="sm" onClick={handleSaveEdit} disabled={isProcessingAudioProp || isStreamingText}>
                  <Save className="mr-2 h-4 w-4" /> Enregistrer
                </Button>
              ) : transcript && transcript.trim() !== "" ? (
                <>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon" onClick={handleEditClick} disabled={isProcessingAudioProp || isStreamingText || isAcceptingTranscription || isRemovingTranscription}>
                        <Edit className="h-5 w-5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Modifier la transcription</p>
                    </TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon" onClick={handleRemoveTranscription} className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={isAcceptingTranscription || isRemovingTranscription}>
                        <Trash className="h-5 w-5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Supprimer la transcription</p>
                    </TooltipContent>
                  </Tooltip>
                  
                  <Button 
                    variant="default" 
                    size="default" 
                    onClick={handleAcceptTranscription} 
                    className="min-w-32 flex items-center justify-center transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                    disabled={isAcceptingTranscription || isRemovingTranscription}
                  >
                    {isAcceptingTranscription ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                    )}
                    Accepter
                  </Button>
                </>
              ) : null}
            </div>
            
            <Separator className="my-6"/>

          </CardContent>
          <CardFooter className="flex flex-wrap gap-3 justify-center items-center pt-1 pb-4">
            
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleGenerateJournal}
                  disabled={isGeneratingJournal || !transcript || transcript.trim() === "" || isEditing || isAcceptingTranscription || isRemovingTranscription}
                >
                  {isGeneratingJournal ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ClipboardList className="h-5 w-5" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{isGeneratingJournal ? "Génération en cours..." : "Générer Journal"}</p>
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => onGenerateDocuments()}
                  disabled={isGeneratingDocuments || !transcript || transcript.trim() === "" || isEditing || isAcceptingTranscription || isRemovingTranscription}
                >
                  {isGeneratingDocuments ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <span className="text-lg">📄</span>
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{isGeneratingDocuments ? "Génération en cours..." : "Assistant IA"}</p>
              </TooltipContent>
            </Tooltip>
          </CardFooter>
        </Card>
    );
  };

  // Main return: Combine controls and results
  return (
    <TooltipProvider>
      <div className="w-full max-w-2xl mx-auto flex flex-col items-center">
        <Card className="w-full shadow-md rounded-b-none">
          <CardContent className="p-6 flex flex-col items-center space-y-4">
            {/* Render the appropriate controls/buttons based on state */}
            {renderRecordingControls()}

            {/* Error Display */}
            {error && <p className="text-red-600 text-sm mt-2 text-center">{error}</p>}
          </CardContent>
        </Card>
        
        {/* Results Display (Transcription and Actions) */}
        {renderResults()} 

        {/* Dialog for Delete Confirmation */}
        <BlurredDialog open={showDeleteConfirmation} onOpenChange={setShowDeleteConfirmation}>
          {/* Extra blurred backdrop overlay for enhanced focus */}
          {showDeleteConfirmation && (
            <div
              className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40"
              onClick={() => setShowDeleteConfirmation(false)}
            />
          )}
          <CenteredDialogContent>
            <DialogHeader>
              <DialogTitle>Confirmer la suppression</DialogTitle>
              <DialogDescription>
                Êtes-vous sûr de vouloir supprimer cette transcription ? Cette action est irréversible et la transcription ne sera pas sauvegardée.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:justify-end pt-4">
              <DialogClose asChild>
                <Button variant="outline" disabled={isRemovingTranscription}>Annuler</Button>
              </DialogClose>
              <Button variant="destructive" onClick={confirmRemoveTranscription} disabled={isRemovingTranscription}>
                {isRemovingTranscription ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash className="mr-2 h-4 w-4"/>}
                Supprimer la transcription
              </Button>
            </DialogFooter>
          </CenteredDialogContent>
        </BlurredDialog>


      </div>
    </TooltipProvider>
  );
});

export default ConsultationFlow;
