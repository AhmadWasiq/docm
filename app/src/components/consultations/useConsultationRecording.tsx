import { useState, useEffect, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { openAIService } from "@/services/api";
import supabaseService from "@/services/api/supabaseService";
import emailService from "@/services/emailService";
import htmlTemplateService from "@/services/pdf/htmlTemplateService";
import documentService from "@/services/documentService";
import reportGenerationService from "@/services/reportGenerationService";
import { GeneratedDocumentInsert } from "@/services/api/supabaseService";
import { DOCUMENT_TEMPLATES, SpecificDocumentType, DocumentTemplateConfig, getTemplateConfig } from "@/config/documentTemplates";
import { ConsultationFormData } from "@/services/pdf/htmlTemplateService";
import { supabase } from "@/integrations/supabase/client";

// Define consultation types directly
interface Consultation {
  id: string;
  patient_id: string;
  created_by: string;
  transcription: string | null;
  status: string;
  date: string;
  diagnosis: string | null;
  notes: string | null;
  treatment_plan: string | null;
  portal_access_token: string | null;
  questionnaire_template_id: string | null;
  appointment_type: string | null;
  duration_minutes: number | null;
  created_at?: string;
  updated_at?: string;
}

type ConsultationInsert = Omit<Consultation, "id" | "created_at" | "updated_at">;

// Extended GeneratedDocumentInsert with content field
interface ExtendedGeneratedDocumentInsert extends GeneratedDocumentInsert {
  content?: string;
}

export const useConsultationRecording = (patientId: string) => {
  const [consultationId, setConsultationId] = useState<string | null>(null);
  const [showTranscription, setShowTranscription] = useState(false);
  const [transcription, setTranscription] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [apiKeySet, setApiKeySet] = useState(true);
  const transcriptionTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const consultationCreationPromiseRef = useRef<Promise<string> | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    // Reset consultation ID and creation promise when patient ID changes
    setConsultationId(null);
    consultationCreationPromiseRef.current = null; 
  }, [patientId]);

  const createOrGetConsultation = async (): Promise<string> => {
    // If we already have an ID, return it
    if (consultationId) return consultationId;
    
    // If a creation is already in progress, return the existing promise
    if (consultationCreationPromiseRef.current) {
      console.log('[createOrGetConsultation] Creation already in progress, returning existing promise.');
      return consultationCreationPromiseRef.current;
    }

    console.log('[createOrGetConsultation] Starting new consultation creation process.');
    
    // Create the actual promise logic
    const creationLogic = async (): Promise<string> => {
      try {
      if (!patientId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(patientId)) {
          throw new Error("ID de patient invalide...");
      }
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
          throw new Error("Impossible de récupérer l'utilisateur connecté...");
      }
      
      console.log(`[createOrGetConsultation] Creating new consultation for patient: ${patientId} by user: ${user.id}`);
      // Create the consultation data matching what's expected by the service
      const consultationData = {
        patient_id: patientId,
        created_by: user.id,
        date: new Date().toISOString(),
        diagnosis: null, 
        notes: null, 
        treatment_plan: null,
        appointment_type: null,
        duration_minutes: null,
        // Add required fields
        transcription: "",
        portal_opened_at: null,
        // Remove status to use the default from the service
      } as any; // Use type assertion to bypass strict typing
      
      const consultation = await supabaseService.createConsultation(consultationData);
      console.log('[createOrGetConsultation] Consultation created successfully:', consultation.id);
        setConsultationId(consultation.id); // Set state upon successful creation
      return consultation.id;
    } catch (error) {
        console.error('[createOrGetConsultation] Error during creation logic:', error);
        consultationCreationPromiseRef.current = null; // Clear promise ref on error
      if (error instanceof Error) {
          toast({ title: "Erreur", description: error.message, variant: "destructive" });
      }
        throw error; // Re-throw to propagate
    }
  };

    // Store the promise in the ref and return it
    consultationCreationPromiseRef.current = creationLogic();
    return consultationCreationPromiseRef.current;
  };

  const updateConsultationTranscription = async (text: string) => {
    // Ensure consultation ID exists before trying to update
    const currentConsultationId = consultationId || (await consultationCreationPromiseRef.current);
    if (!currentConsultationId) {
      console.error("Cannot update transcription: consultation ID is not available.");
      return; 
    }
    
    if (transcriptionTimeoutRef.current) {
      clearTimeout(transcriptionTimeoutRef.current);
    }
    
    transcriptionTimeoutRef.current = setTimeout(async () => {
      try {
        await supabaseService.updateConsultation(currentConsultationId, {
          transcription: text
        });
        console.log(`Transcription updated in database for ${currentConsultationId}`);
      } catch (error) {
        console.error(`Error updating transcription in database for ${currentConsultationId}:`, error);
      }
    }, 2000); // Debounce updates
  };

  const handleAudioChunk = async (audioChunk: Blob) => {
    try {
      // Get or create consultation ID - this will now wait if creation is in progress
      const id = await createOrGetConsultation();
      if (!id) throw new Error("Failed to get or create consultation ID.");
      
      setIsStreaming(true); // Set streaming true only after getting ID
      
      await openAIService.streamTranscription(
        audioChunk,
        (text, isFinal) => {
          if (!text.trim()) return;
          
          let updatedText = "";
          setTranscription(current => {
            const newText = text.trim();
            if (!current.trim()) {
                updatedText = newText;
                return newText;
            }
            const separator = !isFinal ? " " : (!current.endsWith('.') && !current.endsWith('?') && !current.endsWith('!') ? '. ' : ' ');
            updatedText = current + separator + newText;
            return updatedText;
          });
          
          // Pass the latest text to the debounced update function
          updateConsultationTranscription(updatedText);
        }
      );
    } catch (error) {
      console.error("Error in handleAudioChunk:", error);
      // Avoid setting streaming false if the error is from OpenAI/Edge function?
      // Maybe only set false on specific error types?
      // setIsStreaming(false);
      toast({ title: "Erreur de transcription chunk", /* ... */ });
    } finally {
      // Consider when to set setIsStreaming(false). Maybe after a certain period of no chunks?
      // Or maybe the streamTranscription service should signal completion/error?
      // For now, let's leave it true while potentially receiving chunks.
    }
  };

  const processRecording = async (audioBlob: Blob) => {
    let finalConsultationId = consultationId;
    try {
      // Ensure we have an ID before processing
      if (!finalConsultationId) {
          console.log("ProcessRecording: No ID yet, awaiting creation/retrieval...");
          finalConsultationId = await createOrGetConsultation();
          if (!finalConsultationId) throw new Error("Failed to get consultation ID for final processing.");
          console.log("ProcessRecording: Got ID", finalConsultationId);
      }
      
      setIsProcessing(true);
      setIsStreaming(false); // Stop streaming indication
      toast({
        title: "Traitement en cours",
        description: "Nous transcrivons votre audio, veuillez patienter...",
      });
      
      let fullTranscript = "";
      await openAIService.streamTranscriptionFromFile(
        audioBlob,
        (text, isFinal) => {
          if (isFinal) {
            fullTranscript = text; // Capture final transcript
            setTranscription(text);
          } else {
            // Update UI with intermediate results
            setTranscription(text);
          }
        }
      );
      
      if (!fullTranscript) throw new Error("La transcription finale est vide.");
      
      // Save the complete transcription to the correct ID & set status
      await supabaseService.updateConsultation(finalConsultationId, {
        transcription: fullTranscript,
        status: 'completed' // Use a valid status from ConsultationStatus type
      });
      console.log(`Full transcript saved and status set to transcribed for ${finalConsultationId}`);

      // Ensure the portal token exists
      await ensurePortalTokenAndTranscribedStatus(finalConsultationId);
      
      // Remove automatic journal generation as it will be done manually by the doctor
      // after reviewing and possibly editing the transcription
      
      toast({
        title: "Transcription terminée",
        description: "Votre consultation a été transcrite et enregistrée.",
      });
    } catch (error) {
      console.error("Transcription error (processRecording):", error);
      toast({
        title: "Erreur de transcription",
        description: error instanceof Error ? error.message : "Une erreur est survenue pendant la transcription",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
      consultationCreationPromiseRef.current = null; // Clear promise ref after processing finishes or fails
    }
  };

  // --- New function for handling appended recordings ---
  const handleRecordingAppend = async (audioBlob: Blob) => {
    console.log("Handling appended recording segment...");
    // Ensure consultation ID exists. Should already exist if we are appending.
    if (!consultationId) {
      console.error("Cannot append recording: consultation ID is missing.");
      toast({ title: "Erreur interne", description: "ID de consultation manquant pour l'ajout.", variant: "destructive" });
      return;
    }
    
    setIsProcessing(true); // Indicate processing for the segment
    setIsStreaming(false); // Ensure streaming is off
    let segmentTranscript = ""; // To store the transcript of just this segment

    try {
      toast({ title: "Traitement du segment...", description: "Transcription du segment audio ajouté." });

      await openAIService.streamTranscriptionFromFile(
        audioBlob,
        (text, isFinal) => {
          // We get the full transcript of the segment here
          // Let's update the state reactively but store the final segment text
          if (isFinal) {
            segmentTranscript = text.trim(); // Store the final transcript of this segment
            console.log("Segment transcription complete:", segmentTranscript);
            
            // Append to the existing full transcript
            setTranscription(currentFullTranscript => {
              const separator = currentFullTranscript.trim() && segmentTranscript ? " " : ""; // Add space if needed
              const updatedFullTranscript = (currentFullTranscript || "") + separator + segmentTranscript;
              
              // Debounce the database update with the *new full* transcript
              updateConsultationTranscription(updatedFullTranscript); 
              
              return updatedFullTranscript;
            });
          } else {
             // Optional: could provide intermediate feedback if needed, but might be confusing
             // For now, just update the final transcript once the segment is done
          }
        }
      );
      
      // Check if the segment transcription yielded anything
      if (!segmentTranscript) {
        console.warn("Appended segment resulted in empty transcription.");
        // No need to update DB again if nothing was added
        toast({ title: "Segment vide", description: "Le dernier segment audio n'a pas généré de texte.", variant: "default" });
      } else {
         toast({ title: "Segment ajouté", description: "Transcription mise à jour." });
      }
      
      // Update consultation status back to 'transcribed' if needed, 
      // though it should likely remain 'transcribed' or 'in_progress'
      // We might not need to update status here, only the text.
      // Let's ensure the latest full transcription is saved (handled by setTranscription -> updateConsultationTranscription)

    } catch (error) {
      console.error("Error during segment transcription (handleRecordingAppend):", error);
      toast({ 
        title: "Erreur de transcription (segment)", 
        description: error instanceof Error ? error.message : "Une erreur inconnue est survenue.", 
        variant: "destructive" 
      });
      // Should we revert the transcription state? Probably not, leave it as is.
    } finally {
      setIsProcessing(false); // Processing of this *segment* is finished
      // Leave the main flow state in the parent component as 'complete'
    }
  };
  // --- End of new function ---

  const generateDocuments = async () => {
    // Legacy HTML-based document generation has been deprecated
    // Use the new PDF-based document generation instead
    toast({
      title: "Fonction dépréciée",
      description: "Utilisez le bouton 'Générer document (Auto)' pour la nouvelle génération PDF intelligente.",
      variant: "default",
    });
    
    console.log("Legacy generateDocuments called - redirecting to new PDF-based system");
  };

  // NEW FUNCTION to handle token and initial transcribed status
  const ensurePortalTokenAndTranscribedStatus = async (consultationIdToUpdate: string): Promise<string | null> => {
    try {
      console.log(`Ensuring portal token and transcribed status for consultation ${consultationIdToUpdate}...`);
      const { data: currentConsultation, error: fetchError } = await supabase
        .from('consultations')
        .select('portal_access_token, status')
        .eq('id', consultationIdToUpdate)
        .single();

      if (fetchError || !currentConsultation) {
        console.error(`Error fetching consultation ${consultationIdToUpdate} for token check:`, fetchError);
        toast({ title: "Erreur", description: "Impossible de vérifier la consultation existante.", variant: "destructive" });
        return null;
      }

      let portalAccessToken = currentConsultation.portal_access_token;
      let needsUpdate = false;
      const updatePayload: any = {}; // Use any to bypass strict typing

      if (!portalAccessToken) {
        portalAccessToken = crypto.randomUUID();
        updatePayload.portal_access_token = portalAccessToken;
        needsUpdate = true;
        console.log(`Generated new portal access token for ${consultationIdToUpdate}.`);
      }

      // Always check status for update
      if (currentConsultation.status !== 'completed') {
          updatePayload.status = 'completed'; // Now we can use string without type error
          needsUpdate = true;
          console.log(`Setting status to 'completed' for ${consultationIdToUpdate}.`);
      }

      if (needsUpdate) {
        // --- Add detailed logging before update ---
        console.log(`Attempting to update consultation ${consultationIdToUpdate} with payload:`, JSON.stringify(updatePayload));
        // ---
        // Use try...catch for the update operation
        try {
            await supabaseService.updateConsultation(
                consultationIdToUpdate, 
                updatePayload
            );
            console.log(`Consultation ${consultationIdToUpdate} updated successfully with token/status.`);
        } catch (updateError) { // Catch potential errors from the service call
            console.error(`Error updating consultation ${consultationIdToUpdate} with token/status:`, updateError);
            toast({ title: "Erreur Sauvegarde", description: "Impossible de sauvegarder le token/statut de la consultation.", variant: "destructive" });
            return null; // Return null to indicate failure
        }
      } else {
          console.log(`Consultation ${consultationIdToUpdate} already has token and status 'transcribed'. No update needed.`);
      }

      return portalAccessToken; // Return the token (existing or newly generated)

    } catch (error) {
        console.error("Error in ensurePortalTokenAndTranscribedStatus:", error);
        toast({ title: "Erreur Interne", description: "Problème lors de la gestion du token/statut.", variant: "destructive" });
        return null;
    }
  };

  const updateTranscription = async (newTranscription: string) => {
    setTranscription(newTranscription);
    let currentConsultationId = consultationId; // Use state variable

    if (!currentConsultationId) {
      try {
        // Create if it doesn't exist
        console.log("updateTranscription: No ID, creating consultation first...");
        currentConsultationId = await createOrGetConsultation();
        if (!currentConsultationId) throw new Error("Failed to create/get consultation ID.");
        console.log("updateTranscription: Created/Got ID", currentConsultationId);

        // Now update the newly created one with transcription
        await supabaseService.updateConsultation(currentConsultationId, {
          transcription: newTranscription,
          // Set initial status here if needed, or let ensureToken handle it
        });
        console.log(`Initial transcription saved for ${currentConsultationId}.`);

        // Ensure token and transcribed status immediately after creation + first transcription save
        await ensurePortalTokenAndTranscribedStatus(currentConsultationId);

      } catch (error) {
        console.error("Error creating or initially updating transcription:", error);
        toast({
          title: "Erreur de sauvegarde",
          description: "Impossible de sauvegarder la transcription initiale.",
          variant: "destructive",
        });
      }
    } else {
      // If ID exists, just update transcription
      try {
        console.log(`updateTranscription: Updating transcription for existing ID ${currentConsultationId}...`);
        await supabaseService.updateConsultation(currentConsultationId, {
          transcription: newTranscription,
        });
         console.log(`Transcription updated for ${currentConsultationId}.`);
         
        // Ensure token and transcribed status after updating transcription
        await ensurePortalTokenAndTranscribedStatus(currentConsultationId);

      } catch (error) {
        console.error(`Error updating transcription for ${currentConsultationId}:`, error);
        toast({
          title: "Erreur de mise à jour",
          description: "Impossible de mettre à jour la transcription.",
          variant: "destructive",
        });
      }
    }
  };

  // Function to clear the transcription state
  const clearTranscription = () => {
    setTranscription(null);
    setConsultationId(null); // Also reset the consultation ID
    setShowTranscription(false); // Hide the transcription area if needed
    // Optionally clear any pending timeouts
    if (transcriptionTimeoutRef.current) {
      clearTimeout(transcriptionTimeoutRef.current);
      transcriptionTimeoutRef.current = null;
    }
  };

  return {
    showTranscription,
    setShowTranscription,
    transcription,
    setTranscription: updateTranscription,
    apiKeySet,
    processRecording,
    handleAudioChunk,
    generateDocuments,
    consultationId,
    isProcessing,
    isStreaming,
    clearTranscription, // Return the clear function
    handleRecordingAppend, // Expose the new function
    ensurePortalTokenAndTranscribedStatus, // Expose if needed elsewhere
  };
};
