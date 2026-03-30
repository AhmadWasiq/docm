import { openAIService } from "@/services/api";
import supabaseService, { GeneratedDocumentInsert } from "@/services/api/supabaseService";
import documentService from "@/services/documentService";
import { SpecificDocumentType } from "@/config/documentTemplates";
import { ConsultationFormData } from "@/services/pdf/htmlTemplateService";
import { supabase } from "@/integrations/supabase/client";
import { ConsultationReportData } from "@/types/consultationTypes";

class ReportGenerationService {
  /**
   * Analyzes a consultation transcription and extracts structured data for report generation
   * @param transcription The consultation transcription text
   * @param patientId The patient ID
   * @returns Structured data for the consultation report
   */
  async extractReportDataFromTranscription(
    transcription: string,
    patientId: string
  ): Promise<ConsultationReportData> {
    try {
      // Get patient information
      const patient = await supabaseService.getPatient(patientId);
      if (!patient) {
        throw new Error(`Patient with ID ${patientId} not found`);
      }

      // Default values in case extraction fails
      const defaultData: ConsultationReportData = {
        patientName: patient.name || "Patient",
        hairLossEvaluation: "",
        medicalHistory: patient.medical_history || "",
        scalpHairCondition: "",
        lifestyle: "",
        expectationsObjectives: "",
        physicalExamination: "",
        procedureDetails: "",
        postOperativeCare: ""
      };

      // If no transcription, return default data
      if (!transcription || transcription.trim() === "") {
        return defaultData;
      }

      // Use OpenAI to extract structured data from the transcription
      const prompt = `
      Analyse la transcription suivante d'une consultation pour greffe de cheveux et extrait les informations structurées sous format JSON pour générer un rapport de consultation.
      
      Transcription:
      ${transcription}
      
      Retourne un objet JSON avec les champs suivants (en français):
      - hairLossEvaluation: l'évaluation de la perte de cheveux (historique, progression, stabilité) - renvoie une description textuelle détaillée
      - medicalHistory: antécédents médicaux pertinents - renvoie UNIQUEMENT une liste concise de points clés sous forme de tirets (ex: "- Allergie pénicilline\n- Hypertension\n- Diabète type 2"), sans titre ni introduction
      - scalpHairCondition: état du cuir chevelu et des cheveux - renvoie une description textuelle détaillée
      - lifestyle: mode de vie du patient (âge, travail, sports, engagement) - renvoie une description textuelle détaillée
      - expectationsObjectives: attentes et objectifs du patient - renvoie une description textuelle détaillée
      - physicalExamination: résultats de l'examen physique - renvoie une description textuelle détaillée
      - procedureDetails: détails sur la procédure recommandée - renvoie une description textuelle détaillée
      - postOperativeCare: soins post-opératoires recommandés - renvoie une description textuelle détaillée
      
      IMPORTANT: Pour chaque champ, retourne une chaîne de caractères unique et non pas un objet imbriqué. Ne pas structurer les informations en sous-champs.
      
      Si une information n'est pas disponible dans la transcription, laisse le champ vide (utilise une chaîne vide "").
      Réponds UNIQUEMENT avec l'objet JSON, sans texte supplémentaire.
      `;

      const response = await openAIService.generateText(prompt);
      
      try {
        const extractedData = JSON.parse(response);
        
        // Process each field to ensure it's a string, not a nested object
        const processField = (field: any): string => {
          if (field === null || field === undefined) return "";
          if (typeof field === 'string') return field;
          if (typeof field === 'object') return JSON.stringify(field); // Convert objects to string
          return String(field);
        };
        
        return {
          patientName: patient.name || "Patient",
          hairLossEvaluation: processField(extractedData.hairLossEvaluation) || defaultData.hairLossEvaluation,
          medicalHistory: processField(extractedData.medicalHistory) || defaultData.medicalHistory,
          scalpHairCondition: processField(extractedData.scalpHairCondition) || defaultData.scalpHairCondition,
          lifestyle: processField(extractedData.lifestyle) || defaultData.lifestyle,
          expectationsObjectives: processField(extractedData.expectationsObjectives) || defaultData.expectationsObjectives,
          physicalExamination: processField(extractedData.physicalExamination) || defaultData.physicalExamination,
          procedureDetails: processField(extractedData.procedureDetails) || defaultData.procedureDetails,
          postOperativeCare: processField(extractedData.postOperativeCare) || defaultData.postOperativeCare
        };
      } catch (parseError) {
        console.error("Failed to parse OpenAI response:", parseError);
        return defaultData;
      }
    } catch (error) {
      console.error("Error extracting report data:", error);
      throw error;
    }
  }

  /**
   * Generates a consultation report document from transcription data
   * @param consultationId The consultation ID
   * @param patientId The patient ID
   * @param transcription The consultation transcription
   * @param updateMedicalHistory Whether to update patient's medical history from extracted data
   * @returns The generated document ID
   */
  async generateConsultationReport(
    consultationId: string,
    patientId: string,
    transcription: string,
    updateMedicalHistory: boolean = false
  ): Promise<string | null> {
    try {
      // Extract report data from transcription
      const reportData = await this.extractReportDataFromTranscription(
        transcription,
        patientId
      );

      // Get patient data
      const patient = await supabaseService.getPatient(patientId);
      if (!patient) {
        throw new Error(`Patient with ID ${patientId} not found`);
      }

      // Update patient's medical history if requested and extracted data is available
      console.log("Update medical history requested:", updateMedicalHistory);
      console.log("Medical history data:", reportData.medicalHistory);

      if (updateMedicalHistory && reportData.medicalHistory && reportData.medicalHistory.trim() !== "") {
        // Check if the patient already has medical history
        const existingMedicalHistory = patient.medical_history || "";
        console.log("Existing medical history:", existingMedicalHistory);

        // Only update if there's new medical history information or if existing is empty
        if (existingMedicalHistory.trim() === "" || reportData.medicalHistory.trim().length > existingMedicalHistory.trim().length) {
          console.log("Updating patient medical history...");
          try {
            await supabaseService.updatePatient(patientId, {
              medical_history: reportData.medicalHistory
            });
            console.log(`Updated patient ${patientId} medical history from consultation report`);
            console.log("New medical history:", reportData.medicalHistory);
          } catch (updateError) {
            console.error("Failed to update patient medical history:", updateError);
            // Continue with report generation even if medical history update fails
          }
        } else {
          console.log("Medical history update condition not met");
        }
      } else {
        console.log("Medical history update not requested or no data available");
      }

      // Create today's date in the format "dd/mm/yyyy"
      const today = new Date().toLocaleDateString('fr-FR');
      
      // Prepare form data for the document generation
      const formData: ConsultationFormData = {
        documentDate: today,
        interventionDescription: "Consultation de Greffe de Cheveux",
        patientFirstName: patient.name?.split(' ')[0] || "",
        patientLastName: patient.name?.split(' ').slice(1).join(' ') || "",
        patientBirthDate: patient.date_of_birth || "",
        patientAddress: patient.address || "",
        patientEmail: patient.email || "",
        patientPhone: patient.phone || "",
        doctorFee: "0 € TTC",
        anesthetistFee: "0 € TTC",
        nurseFee: "0 €",
        technicalFee: "0 €",
        totalAmount: "0 €",
        interventionDate: today,
        consultationDate: today,
        consultationNotes: transcription,
        // Custom fields for the report template
        hairLossEvaluation: reportData.hairLossEvaluation,
        medicalHistory: reportData.medicalHistory,
        scalpHairCondition: reportData.scalpHairCondition,
        lifestyle: reportData.lifestyle,
        expectationsObjectives: reportData.expectationsObjectives,
        physicalExamination: reportData.physicalExamination,
        procedureDetails: reportData.procedureDetails,
        postOperativeCare: reportData.postOperativeCare
      };

      // Generate the document using the document service
      const generatedDocs = await documentService.generateDocuments(formData);
      
      if (!generatedDocs || generatedDocs.length === 0) {
        console.error("No documents were generated");
        return null;
      }

      // Get the generated hair transplant journal document
      const reportDoc = generatedDocs.find(doc => doc.type === 'journal_de_greffe_de_cheveux');
      if (!reportDoc) {
        console.error("Hair transplant journal document not found in generated documents");
        return null;
      }

      // Get current user ID
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        console.error("Error getting user for document generation:", userError);
        return null;
      }

      // Create the generated document record in Supabase
      const generatedDocumentData: GeneratedDocumentInsert = {
        consultation_id: consultationId,
        patient_id: patientId,
        document_type: 'journal_de_greffe_de_cheveux' as SpecificDocumentType,
        filename: reportDoc.filename,
        status: 'generated',
        access_token: `doc-${Date.now()}-${Math.random().toString(36).substring(2, 15)}`,
        template_data: reportData as unknown as Record<string, any>,
        content: null,
        storage_path: null,
        signed_at: null,
        signature_data: null,
        template_id: null,
        user_id: user.id,
        updated_at: new Date().toISOString()
      };

      // Save the document record to Supabase
      const savedDoc = await supabaseService.createGeneratedDocumentRecord(generatedDocumentData);
      
      return savedDoc.id;
    } catch (error) {
      console.error("Error generating consultation report:", error);
      return null;
    }
  }
}

export const reportGenerationService = new ReportGenerationService();
export default reportGenerationService; 