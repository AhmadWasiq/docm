import { supabase } from "@/integrations/supabase/client";
// Corrected import path for Database and Json types
import type { Database, Json } from "../../types/database.types";
import { SpecificDocumentType } from "@/config/documentTemplates";
import { v4 as uuidv4 } from 'uuid'; // Import uuid generator
import { toast } from "@/hooks/use-toast"; // Added toast import
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ENV } from '@/lib/env';
import * as pdfService from '@/services/pdfService';

// Define the allowed status values
type ConsultationStatus = "completed" | "pending" | "confirmed" | "cancelled" | "rescheduled" | "in_progress" | "transcribed";

// Photo cache interface
interface PhotoCacheEntry {
  url: string;
  timestamp: number;
  expiresAt: number;
}

interface PhotoCache {
  [patientId: string]: PhotoCacheEntry;
}

// Photo cache utilities
class PhotoCacheManager {
  private static readonly CACHE_KEY = 'patient_photos_cache';
  private static readonly CACHE_DURATION = 55 * 60 * 1000; // 55 minutes (URLs expire in 1 hour)

  static getCache(): PhotoCache {
    try {
      const cached = localStorage.getItem(this.CACHE_KEY);
      return cached ? JSON.parse(cached) : {};
    } catch (error) {
      console.error('Error reading photo cache:', error);
      return {};
    }
  }

  static setPhotoCache(patientId: string, url: string): void {
    try {
      const cache = this.getCache();
      const now = Date.now();
      cache[patientId] = {
        url,
        timestamp: now,
        expiresAt: now + this.CACHE_DURATION
      };
      localStorage.setItem(this.CACHE_KEY, JSON.stringify(cache));
    } catch (error) {
      console.error('Error updating photo cache:', error);
    }
  }

  static getCachedPhoto(patientId: string): string | null {
    try {
      const cache = this.getCache();
      const entry = cache[patientId];
      
      if (!entry) return null;
      
      // Check if cached URL is still valid
      if (Date.now() > entry.expiresAt) {
        this.removeCachedPhoto(patientId);
        return null;
      }
      
      return entry.url;
    } catch (error) {
      console.error('Error retrieving cached photo:', error);
      return null;
    }
  }

  static removeCachedPhoto(patientId: string): void {
    try {
      const cache = this.getCache();
      delete cache[patientId];
      localStorage.setItem(this.CACHE_KEY, JSON.stringify(cache));
    } catch (error) {
      console.error('Error removing cached photo:', error);
    }
  }

  static clearExpiredCache(): void {
    try {
      const cache = this.getCache();
      const now = Date.now();
      let hasExpired = false;
      
      Object.keys(cache).forEach(patientId => {
        if (now > cache[patientId].expiresAt) {
          delete cache[patientId];
          hasExpired = true;
        }
      });
      
      if (hasExpired) {
        localStorage.setItem(this.CACHE_KEY, JSON.stringify(cache));
      }
    } catch (error) {
      console.error('Error clearing expired cache:', error);
    }
  }
}

// Temporarily use 'any' for all DB types until generated
// type Patient = Database["public"]["Tables"]["patients"]["Row"];
// type Consultation = Database["public"]["Tables"]["consultations"]["Row"];
// type Document = Database["public"]["Tables"]["documents"]["Row"];
// type GeneratedDocumentRow = Database["public"]["Tables"]["generated_documents"]["Row"];
// type ClinicSettingsRow = Database["public"]["Tables"]["clinic_settings"]["Row"];
// type DocumentTemplateRow = Database["public"]["Tables"]["document_templates"]["Row"];
// export type QuestionnaireTemplateRow = Database["public"]["Tables"]["questionnaire_templates"]["Row"];
// type QuestionnaireResponseRow = Database["public"]["Tables"]["questionnaire_responses"]["Row"];
// type PatientPhotoRow = Database["public"]["Tables"]["patient_photos"]["Row"];
// Redefine Patient locally with notes as optional
// type Patient = Database["public"]["Tables"]["patients"]["Row"]; 

// Manually define Patient type with notes as optional and gender as string | null for workaround
type Patient = {
  address: string | null;
  created_at: string;
  date_of_birth: string | null;
  email: string | null;
  gender: string | null; // MODIFIED
  id: string;
  medical_history: string | null;
  name: string | null;
  first_name: string | null; // Added
  last_name: string | null; // Added
  notes?: string | null; // notes is optional
  phone: string | null;
  updated_at: string;
  user_id: string | null;
  deleted_at?: string | null; // Add deleted_at field
  profile_photo_url?: string | null; // Add profile photo URL field
};

// Update Consultation type to include portal_opened_at
type Consultation = Omit<Database["public"]["Tables"]["consultations"]["Row"], 'status'> & {
  status?: ConsultationStatus;
  portal_opened_at?: string | null; // Make optional as it might be null
};

type Document = Database["public"]["Tables"]["documents"]["Row"];
type GeneratedDocumentRow = Database["public"]["Tables"]["generated_documents"]["Row"];
export type ClinicSettingsRow = Database["public"]["Tables"]["clinic_settings"]["Row"] & { // Added export
    post_transcription_enabled?: boolean | null;
    post_transcription_email_template_id?: string | null;
    post_transcription_portal_content?: PortalContentConfigItem[] | null; // Use PortalContentConfigItem defined in trigger-post-transcription-review (or define locally)
};
export type DocumentTemplateRow = Database["public"]["Tables"]["document_templates"]["Row"];
export type QuestionnaireTemplateRow = Database["public"]["Tables"]["questionnaire_templates"]["Row"];
type QuestionnaireResponseRow = Database["public"]["Tables"]["questionnaire_responses"]["Row"];
type PatientPhotoRow = Database["public"]["Tables"]["patient_photos"]["Row"];
// Add type for email template rows
// Temporarily use 'any' until Supabase types are regenerated
export type EmailTemplateRow = Database["public"]["Tables"]["email_templates"]["Row"];

// Add types for the new table
// Type for inserting, omitting db-generated fields like id, created_at
// Export this type so it can be imported elsewhere
export type GeneratedDocumentInsert = Omit<GeneratedDocumentRow, "id" | "created_at">;

// Define a type for Clinic Settings Row
// Define a type for Document Template Row
// Add type for Questionnaire Template List Item (Partial)
export type QuestionnaireTemplateListItem = Pick<QuestionnaireTemplateRow, 'id' | 'name' | 'description' | 'created_at' | 'updated_at' | 'is_active'>;

// Define a type for Consultation that includes Patient data and portal_opened_at
// This assumes 'patients' is the relationship name defined in Supabase
export type ConsultationWithPatient = Consultation & {
  patients: Patient | null; 
  questionnaire_template_id?: string | null; // Add the optional field
  portal_opened_at?: string | null; // Add the portal opened field
};

// Add type for inserting a response
export type QuestionnaireResponseInsert = Omit<QuestionnaireResponseRow, 'id' | 'submitted_at'>;

// Add type for questionnaire response with related data
export type QuestionnaireResponseWithRelations = QuestionnaireResponseRow & {
  patients?: Pick<Patient, 'id' | 'name'> | null;
  questionnaire_templates?: Pick<QuestionnaireTemplateRow, 'id' | 'name'> | null;
  consultations?: Pick<Consultation, 'id' | 'date'> | null;
};

// Type for the patient_photos table row
// type PatientPhotoRow = Database["public"]["Tables"]["patient_photos"]["Row"]; // Commented out - using any for now
// Type for inserting a photo record
// No change needed here as it uses PatientPhotoRow which is now any
type PatientPhotoInsert = Omit<PatientPhotoRow, "id" | "created_at">;

// Type returned by getPatientPhotos (includes signed URL)
// Match frontend type PatientPhoto
export type PatientPhoto = {
  id: string;
  name: string;
  url: string; // Signed URL
  created_at: string;
  description?: string | null;
  storage_path: string;
};

// Export these insert types so they can be used elsewhere
export type PatientInsert = Omit<Patient, "id" | "created_at" | "updated_at" | "deleted_at">;
export type ConsultationInsert = Omit<Consultation, "id" | "created_at" | "updated_at" | "portal_access_token" | "questionnaire_template_id" | "status"> & { status?: ConsultationStatus }; // Exclude generated/optional fields
export type DocumentInsert = Omit<Document, "id" | "created_at">;
export type DocumentTemplateInsert = Omit<DocumentTemplateRow, 'id' | 'created_at' | 'updated_at' | 'user_id'>; // User ID is added internally
export type QuestionnaireTemplateInsert = Omit<QuestionnaireTemplateRow, 'id' | 'created_at' | 'updated_at' | 'created_by'>; // User ID is added internally
export type EmailTemplateInsert = Omit<EmailTemplateRow, 'id' | 'created_at' | 'updated_at' | 'user_id'>; // User ID is added internally



// --- Type definitions specific to this service ---
// Add the new type definition
export interface DoctorNotificationSetting {
  event_type: string;
  is_enabled: boolean;
}

// Type for a notification row (using Database types is preferred)
export type NotificationRow = Database["public"]["Tables"]["notifications"]["Row"];

// Add placeholders for the new tables in the Database type (replace with generated types if available)
// This is a simplified example; your actual Database type might be more complex
// You should regenerate this using `supabase gen types typescript` after DB changes
// interface Database {
//   public: {
//     Tables: {
//       // ... existing tables ...
//       notifications: { 
//         Row: any; // Replace with actual Row type
//         Insert: any; // Replace with actual Insert type
//         Update: any; // Replace with actual Update type
//       };
//       doctor_notification_settings: { 
//         Row: any; // Replace with actual Row type
//         Insert: any; // Replace with actual Insert type
//         Update: any; // Replace with actual Update type
//       };
//     };
//     // ... rest of Database type ...
//   };
// }

// Define PortalContentConfigItem locally if not importing
interface PortalContentConfigItem {
    type: 'document' | 'questionnaire';
    templateId: string;
}

// Type for the generatedDocuments table row with template info
export type GeneratedDocumentRowWithTemplate = Database["public"]["Tables"]["generated_documents"]["Row"] & {
  template_type?: string;  // From the document_templates table
  storage_path?: string;   // From the document_templates table
  // Additional fields for PDF handling in DocumentViewerModal
  isRawPdf?: boolean;      // Indicates if this is a PDF document
  actualStoragePath?: string | null;  // Storage path for PDF files
};

// Add the invoice types
export type InvoiceItem = Database['public']['Tables']['invoice_items']['Row'];
export type Invoice = Database['public']['Tables']['invoices']['Row'];
export type InvoiceSettings = Database['public']['Tables']['invoice_settings']['Row'];

export type InvoiceItemForm = {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  total?: number;
};

export type InvoiceInsert = Omit<Invoice, 'id' | 'created_at' | 'updated_at' | 'status' | 'storage_path'> & {
  invoice_number?: string | null;
};

export type InvoiceSettingsInsert = Omit<InvoiceSettings, 'id' | 'user_id' | 'created_at' | 'updated_at'>;

// Add new types for PDF placeholders
export interface PdfPlaceholder {
  id: string;
  name: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlaceholderMapping {
  fileId: string;
  placeholders: PdfPlaceholder[];
}

/**
 * Service for interacting with Supabase
 */
class SupabaseService {
  constructor() {
    // Clear expired cache entries on service initialization
    PhotoCacheManager.clearExpiredCache();
  }

  /**
   * Patients
   */
  async getPatients(userId?: string): Promise<Patient[]> {
    let query = supabase
      .from("patients")
      .select("*")
      .is("deleted_at", null);
    
    // Add user filtering if userId is provided
    if (userId) {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query;

    if (error) {
      console.error("Error fetching patients:", error);
      throw error;
    }
    
    const patients = (data || []) as Patient[];
    
    // Fetch profile photos for all patients
    const patientsWithPhotos = await Promise.all(patients.map(async (patient) => {
      try {
        const profilePhotoUrl = await this.getPatientProfilePhoto(patient.id);
        return {
          ...patient,
          profile_photo_url: profilePhotoUrl
        };
      } catch (error) {
        console.error(`Error fetching profile photo for patient ${patient.id}:`, error);
        return {
          ...patient,
          profile_photo_url: null
        };
      }
    }));
    
    return patientsWithPhotos;
  }

  async getPatient(id: string, userId?: string): Promise<Patient | null> {
    let query = supabase
      .from("patients")
      .select("*")
      .eq("id", id)
      .is("deleted_at", null);
    
    // Add user filtering if userId is provided
    if (userId) {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query.single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null; // Patient not found
      }
      console.error("Error fetching patient:", error);
      throw error;
    }
    
    if (!data) return null;
    
    const patient = data as Patient;
    
    // Fetch profile photo for this patient
    try {
      const profilePhotoUrl = await this.getPatientProfilePhoto(patient.id);
      return {
        ...patient,
        profile_photo_url: profilePhotoUrl
      };
    } catch (error) {
      console.error(`Error fetching profile photo for patient ${patient.id}:`, error);
      return {
        ...patient,
        profile_photo_url: null
      };
    }
  }

  async createPatient(patient: PatientInsert): Promise<Patient> {
    const { data, error } = await supabase
      .from("patients")
      .insert(patient)
      .select("*")
      .single();

    if (error) {
      console.error("Error creating patient:", error);
      throw error;
    }
    return data as Patient;
  }

  async updatePatient(id: string, updates: Partial<Patient>): Promise<Patient> {
    const { data, error } = await supabase
      .from("patients")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      console.error(`Error updating patient with id ${id}:`, error);
      throw error;
    }
    return data as Patient;
  }

  async deletePatient(id: string): Promise<void> {
    const { error } = await supabase
      .from("patients")
      .update({ deleted_at: new Date().toISOString() }) // Update deleted_at timestamp
      .eq("id", id);

    if (error) {
      console.error(`Error soft deleting patient with id ${id}:`, error); // Update error message
      throw error;
    }
  }

  /**
   * Consultations
   */
  async getConsultations(userId?: string): Promise<Consultation[]> {
    let query = supabase
      .from("consultations")
      .select("*, patients(*), portal_opened_at") // Include portal_opened_at and related patient
      .order("date", { ascending: false });
    
    // Add user filtering if userId is provided
    if (userId) {
      query = query.eq("created_by", userId); // 🔒 Use created_by instead of user_id
    }

    const { data, error } = await query;

    if (error) {
      console.error("Error fetching consultations:", error);
      throw error;
    }
    return data || [];
  }

  async getConsultation(id: string, userId?: string): Promise<ConsultationWithPatient> {
    let query = supabase
      .from("consultations")
      .select("*, patients(*)") // Fetch related patient data
      .eq("id", id);
    
    // Add user filtering if userId is provided
    if (userId) {
      query = query.eq("created_by", userId); // 🔒 Use created_by instead of user_id
    }

    const { data, error } = await query.single();

    if (error) {
      console.error(`Error fetching consultation ${id}:`, error);
      throw error;
    }
    if (!data) throw new Error("Consultation not found.");
    return data as ConsultationWithPatient; 
  }

  async getConsultationByPortalToken(token: string): Promise<ConsultationWithPatient | null> {
    if (!token) return null;

    console.log(`Calling RPC get_consultation_details_for_portal for token: ${token}`);
    const { data: rpcData, error: rpcError } = await supabase
      .rpc('get_consultation_details_for_portal', { p_portal_token: token });

    if (rpcError) {
      console.error(`RPC error fetching consultation by portal token ${token}:`, rpcError);
      // Check for specific errors if needed, e.g., token not found implicitly via empty data
      // Do not throw if simply not found (empty data array)
      if (rpcError.message.includes('Portal token cannot be null')) {
         // This case shouldn't happen due to the initial check, but handle defensively
         return null;
      }
      // Rethrow unexpected errors
      throw rpcError; 
    }

    // The RPC returns an array, we expect 0 or 1 item
    if (!rpcData || rpcData.length === 0) {
      console.log(`Consultation with portal token ${token} not found via RPC.`);
      return null;
    }
    
    // Extract all necessary details directly from the RPC result
    const { 
        consultation_id, 
        consultation_date, 
        doctor_id, 
        patient_id, 
        patient_name, 
        portal_token_out 
    } = rpcData[0];

    console.log(`RPC successful for consultation_id: ${consultation_id}.`);

    // Construct the object expected by the PatientPortal component using RPC data
    const result: ConsultationWithPatient = {
        // Directly map fields from RPC result
        id: consultation_id,
        date: consultation_date,
        portal_access_token: portal_token_out,
        created_by: doctor_id,
        patient_id: patient_id,
        patients: { id: patient_id, name: patient_name } as Patient,
        // Set other fields from Consultation type to null/default 
        appointment_type: null, // Added missing field
        duration_minutes: null, // Added missing field
        created_at: null, 
        diagnosis: null, 
        notes: null, 
        questionnaire_template_id: null, 
        status: null, 
        transcription: null, 
        treatment_plan: null, 
        updated_at: null,
        portal_opened_at: null // Explicitly add as null
    };

    console.log("Successfully reconstructed consultation details for portal from RPC result.");
    return result;
  }

  async createConsultation(consultation: ConsultationInsert): Promise<Consultation> {
    const { data, error } = await supabase
      .from("consultations")
      .insert(consultation)
      .select()
      .single();

    if (error) {
      console.error("Error creating consultation:", error);
      throw error;
    }

    return data;
  }

  async updateConsultation(id: string, updates: Partial<Consultation>): Promise<Consultation> {
    const { data, error } = await supabase
      .from("consultations")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error(`Error updating consultation with id ${id}:`, error);
      throw error;
    }

    return data;
  }

  /**
   * Documents
   */
  async getDocuments(): Promise<Document[]> {
    const { data, error } = await supabase
      .from("documents")
      .select("*, patients(*), consultations(*)")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching documents:", error);
      throw error;
    }

    return data || [];
  }

  async getDocumentsByPatient(patientId: string): Promise<Document[]> {
    const { data, error } = await supabase
      .from("documents")
      .select("*")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error(`Error fetching documents for patient ${patientId}:`, error);
      throw error;
    }

    return data || [];
  }

  async createDocument(document: DocumentInsert): Promise<Document> {
    const { data, error } = await supabase
      .from("documents")
      .insert(document)
      .select()
      .single();

    if (error) {
      console.error("Error creating document:", error);
      throw error;
    }

    return data;
  }

  /**
   * Generated Documents (New Table)
   */
  async createGeneratedDocumentRecord(documentData: GeneratedDocumentInsert): Promise<GeneratedDocumentRow> {
    // Log the current session just before inserting
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      console.error("Error getting session before insert:", sessionError);
    } else {
      console.log("Session before insert:", sessionData?.session);
    }

    const { data, error } = await supabase
      .from("generated_documents")
      .insert(documentData)
      .select()
      .single();

    if (error) {
      console.error("Error creating generated document record:", error);
      throw error;
    }
    if (!data) throw new Error("Failed to create generated document record, no data returned.");
    return data;
  }

  async getGeneratedDocumentByToken(token: string): Promise<GeneratedDocumentRow | null> {
    if (!token) return null;

    const { data, error } = await supabase
      .from("generated_documents")
      .select("*, patients(name, email), consultations(date)")
      .eq("access_token", token)
      .maybeSingle();

    if (error) {
      console.error(`Error fetching generated document with token ${token}:`, error);
      if (error.code !== "PGRST116") {
        throw error;
      }
    }
    
    return data;
  }

  async markGeneratedDocumentSigned(documentId: string): Promise<GeneratedDocumentRow> {
    const updates: Partial<GeneratedDocumentRow> = {
      status: 'signed',
      signed_at: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from("generated_documents")
      .update(updates)
      .eq("id", documentId)
      .select();

    if (error) {
      console.error(`Error marking generated document ${documentId} as signed:`, error);
      throw error;
    }
    if (!data || data.length === 0) {
      console.error(`Update signature failed: Document ${documentId} not found or RLS prevented update.`);
      throw new Error("Mise à jour de la signature échouée: Document non trouvé ou accès refusé.");
    }
    if (data.length > 1) {
        console.warn(`Update signature affected multiple rows for ID ${documentId}? This is unexpected.`);
    }

    console.log(`Document ${documentId} successfully marked as signed with signature.`);
    return data[0];
  }

  // Add a new method to update with signature data
  async updateDocumentSignature(documentId: string, signatureDataUrl: string): Promise<void> {
    // Input validation
    if (!documentId) {
      throw new Error("Document ID is required");
    }

    if (!signatureDataUrl || !signatureDataUrl.startsWith('data:image/')) {
      throw new Error("Valid signature image data is required");
    }

    // Make sure the signature data doesn't already have extra quotes
    const cleanSignatureData = signatureDataUrl.replace(/^["\\]*(data:image\/)/, '$1').replace(/["\\]*$/, '');
    console.log(`Cleaned signature data (first 40 chars): ${cleanSignatureData.substring(0, 40)}...`);

    try {
      console.log(`Calling RPC update_signature_text for document ID: ${documentId}`);
      const { error: rpcError } = await supabase.rpc('update_signature_text', {
        p_generated_document_id: documentId,
        p_signature_data: cleanSignatureData // Send the cleaned data
      });

      if (rpcError) {
        console.error("RPC Error updating signature:", rpcError);
        throw rpcError;
      }
      console.log("Document signature updated successfully");
    } catch (error) {
      console.error("Error in updateDocumentSignature:", error);
      throw error;
    }
  }

  async getGeneratedDocuments(): Promise<GeneratedDocumentRow[]> { // Return the base row type
    console.log("Fetching generated documents...");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.error('User not logged in for getGeneratedDocuments');
      throw new Error("User must be logged in to fetch generated documents.");
    }

    const { data, error } = await supabase
      .from('generated_documents')
      .select(`
        id, created_at, updated_at, user_id, patient_id, consultation_id, 
        document_type, filename, storage_path, template_data, status, 
        access_token, signed_at, signature_data, template_id,
        patients ( id, name )
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching generated documents:', error);
      throw error;
    }
    console.log("Generated documents fetched successfully:", data?.length);
    return (data || []) as any;
  }

  async getGeneratedDocumentsByConsultation(consultationId: string): Promise<GeneratedDocumentRow[]> {
     if (!consultationId) return [];

     const { data, error } = await supabase
       .from("generated_documents")
       .select("*")
       .eq("consultation_id", consultationId)
       .order("created_at", { ascending: false });

     if (error) {
       console.error(`Error fetching generated documents for consultation ${consultationId}:`, error);
       throw error;
     }

     return data || [];
  }

  /**
   * Clinic Settings
   */
  async getClinicSettings(): Promise<ClinicSettingsRow | null> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.warn("getClinicSettings: No user logged in.");
      return null; 
    }

    try {
    const { data, error } = await supabase
      .from("clinic_settings")
        .select("*, post_transcription_enabled, post_transcription_email_template_id, post_transcription_portal_content") // Select all + new specific fields
      .eq("user_id", user.id)
        .maybeSingle(); // Use maybeSingle as settings might not exist

    if (error) {
        console.error("Error fetching clinic settings:", error);
        // Don't throw, allow the calling component to handle null
        // toast({ title: "Erreur", description: "Impossible de charger les paramètres de la clinique.", variant: "destructive" });
        return null; // Return null on error
      }
      
      // Use double assertion to bypass linter type mismatch
      return data as unknown as ClinicSettingsRow | null;
    } catch (error) {
      // Catch any unexpected errors during the process
      console.error("Unexpected error in getClinicSettings:", error);
      toast({ title: "Erreur", description: "Impossible de charger les paramètres de la clinique.", variant: "destructive" });
      return null;
    }
  }

  /**
   * Update clinic settings for the currently logged-in user.
   * Uses upsert to create settings if they don't exist.
   */
  async updateClinicSettings(settingsUpdate: Partial<Omit<ClinicSettingsRow, 'id' | 'created_at' | 'user_id'>>): Promise<ClinicSettingsRow> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.error("updateClinicSettings: No user logged in.");
      throw new Error("User not authenticated");
    }

    // Explicitly exclude user_id from the update payload just in case
    const updatePayload = { ...settingsUpdate };
    delete (updatePayload as any).user_id;

    try {
       // Attempt to update first
       const { data: updateData, error: updateError } = await supabase
         .from("clinic_settings")
         .update(updatePayload) 
         .eq("user_id", user.id)
         .select("*, post_transcription_enabled, post_transcription_email_template_id, post_transcription_portal_content") // Select all + new fields
         .single(); // Use single - expect one row to be updated

       if (updateError) {
         // If update failed specifically because the row wasn't found, try inserting
         if (updateError.code === 'PGRST116') { 
           console.log('No existing settings found for user, attempting to insert...');
           const { data: insertData, error: insertError } = await supabase
      .from('clinic_settings')
             .insert({ ...updatePayload, user_id: user.id }) // Add user_id for insert
             .select("*, post_transcription_enabled, post_transcription_email_template_id, post_transcription_portal_content") // Select all + new fields
      .single();

           if (insertError) {
             console.error("Error inserting clinic settings:", insertError);
             toast({ title: "Erreur", description: `Impossible d'enregistrer les paramètres: ${insertError.message}`, variant: "destructive" });
             throw insertError;
           }
           toast({ title: "Paramètres Enregistrés", description: "Vos paramètres de clinique ont été créés." });
           // Use double assertion to bypass linter type mismatch
           return insertData as unknown as ClinicSettingsRow; // Return inserted data
         } else {
           // For any other update error, re-throw it
           console.error("Error updating clinic settings:", updateError);
           toast({ title: "Erreur", description: `Impossible de mettre à jour les paramètres: ${updateError.message}`, variant: "destructive" });
           throw updateError; 
         }
       }
       // If update was successful
       toast({ title: "Paramètres Mis à Jour", description: "Vos paramètres de clinique ont été enregistrés." });
       // Use double assertion to bypass linter type mismatch
       return updateData as unknown as ClinicSettingsRow; // Return updated data

    } catch(error) {
        // Catch unexpected errors from the try block (e.g., network issues)
        console.error("Unexpected error during update/insert clinic settings:", error);
        if (!(error instanceof Error && error.message.includes('Unexpected end of JSON input'))) {
             toast({ title: "Erreur Inattendue", description: "Une erreur inattendue est survenue lors de l'enregistrement.", variant: "destructive" });
        }
        // Re-throw the original error after logging/toast
        throw error; 
    }
  }

  /**
   * Document Templates (User Editable)
   */

  /**
   * Gets a list of document templates for the current user.
   * Includes both HTML and PDF templates.
   */
  async getDocumentTemplatesForUser(): Promise<Pick<DocumentTemplateRow, 'id' | 'template_key' | 'name' | 'updated_at' | 'template_type' | 'is_editable' | 'storage_path'>[]> {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      console.error("Error getting current user:", userError);
      throw userError;
    }
    
    const userId = userData.user?.id;
    if (!userId) {
      throw new Error("No user ID found. User may not be authenticated.");
    }
    
    const { data, error } = await supabase
      .from("document_templates")
      .select("id, template_key, name, updated_at, template_type, is_editable, storage_path")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });
    
    if (error) {
      console.error("Error fetching document templates:", error);
      throw error;
    }
    
    return data || [];
  }

  /**
   * Fetches the content of a specific document template by its ID for the current user.
   * @param id The UUID of the document template.
   * @returns The HTML content string or null if not found/error.
   */
  async getDocumentTemplateContentById(id: string): Promise<string | null> {
    // REMOVED: Explicit user check. Access is now controlled solely by RLS.
    // Restore previous simplified version relying only on RLS
    console.log(`Fetching template content for ID: ${id}`); 

    const { data, error } = await supabase // Use the default client
      .from('document_templates')
      .select('content, template_type, storage_path')
      .eq('id', id)
      // RLS policy should control access here
      .maybeSingle();

    if (error) {
      console.error(`Error fetching template content for ID ${id}:`, error);
       if (error.code !== 'PGRST116') {
         throw error;
       }
       // If it's just not found, return null without throwing
       return null;
    }

    if (!data) {
      console.warn(`Template not found in DB for ID: ${id}`);
      return null;
    }
    
    // If it's a PDF template, we don't expect content
    if (data.template_type === 'pdf') {
      // For PDF templates, we just need to ensure a storage path exists
      if (!data.storage_path) {
        console.warn(`PDF template is missing storage_path for ID: ${id}`);
      }
      // Return an empty placeholder for PDFs - the calling code will check template_type
      return '<p>PDF Document</p>';
    }
    
    // For HTML templates, we need content
    if (typeof data.content !== 'string') {
      console.warn(`Template content is invalid or null for ID: ${id}`);
      return null; 
    }
    
    return data.content;
  }

  /**
   * Fetches the full document template row by ID.
   * @param id The UUID of the document template.
   * @returns The full template row or null if not found.
   */
  async getDocumentTemplateById(id: string): Promise<DocumentTemplateRow | null> {
    console.log(`Fetching full template details for ID: ${id}`);

    const { data, error } = await supabase
      .from('document_templates')
      .select('*')  // Select all fields including template_key
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error(`Error fetching full template for ID ${id}:`, error);
      if (error.code !== 'PGRST116') {
        throw error;
      }
      return null; // Not found
    }

    return data as DocumentTemplateRow | null;
  }

  /**
   * Updates the content of a specific document template owned by the current user.
   * @param id The UUID of the document template to update.
   * @param content The new HTML content for the template.
   */
  async updateDocumentTemplateContent(id: string, content: string): Promise<DocumentTemplateRow> {
     // Get the current user (to ensure ownership via RLS)
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      console.error("Error getting current user:", userError);
      throw userError;
    }
    
    const userId = userData.user?.id;
    if (!userId) {
      throw new Error("No user ID found. User may not be authenticated.");
    }
    
    const updates = {
      content: content,
      updated_at: new Date().toISOString() // Manually update the timestamp
    };

    const { data, error } = await supabase
      .from('document_templates')
      .update(updates)
      .eq('id', id)
      // RLS policy ensures user can only update their own templates
      .select()
      .single();

    if (error) {
      console.error(`Error updating template content for ID ${id}:`, error);
      throw error;
    }

    return data;
  }

  /**
   * Create a new document template for the logged-in user.
   */
  async createDocumentTemplate(templateData: DocumentTemplateInsert): Promise<DocumentTemplateRow> {
    // Set the current timestamp for created_at and updated_at
    const now = new Date().toISOString();
    
    // Add current user's ID
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      console.error("Error getting current user:", userError);
      throw userError;
    }
    
    const userId = userData.user?.id;
    if (!userId) {
      throw new Error("No user ID found. User may not be authenticated.");
    }
    
    const { data, error } = await supabase
      .from('document_templates')
      .insert({ ...templateData, user_id: userId, created_at: now, updated_at: now })
      .select()
      .single();
    
    if (error) {
      console.error(`Error creating document template for user ${userId}:`, error);
      throw error;
    }
    
    return data as DocumentTemplateRow;
  }

  async deleteDocumentTemplate(id: string): Promise<void> {
    // Get current user
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      console.error("Error getting current user:", userError);
      throw userError;
    }
    
    const userId = userData.user?.id;
    if (!userId) {
      throw new Error("No user ID found. User may not be authenticated.");
    }

    // Check if this is a PDF template first, to delete the storage file if needed
    const { data: template, error: templateError } = await supabase
      .from("document_templates")
      .select("template_type, storage_path")
      .eq("id", id)
      .eq("user_id", userId)
      .single();

    if (templateError) {
      console.error(`Error fetching document template ${id}:`, templateError);
      throw templateError;
    }

    // If it's a PDF template, delete the associated file first
    if (template && template.template_type === 'pdf' && template.storage_path) {
      try {
        await supabase.storage.from('templates').remove([template.storage_path]);
      } catch (storageError) {
        console.error(`Error deleting template PDF file: ${template.storage_path}`, storageError);
        // Continue with deletion even if file removal fails
      }
    }

    // Now delete the record
    const { error } = await supabase
      .from("document_templates")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);

    if (error) {
      console.error(`Error deleting document template ${id}:`, error);
      throw error;
    }
  }

  /**
   * Questionnaire Templates (New)
   */
  // Modified to filter by doctorId instead of logged-in user
  async getQuestionnaireTemplates(options: { doctorId: string, activeOnly?: boolean }): Promise<QuestionnaireTemplateListItem[]> {
    // REMOVED: Logged-in user check is not needed when filtering by doctorId
    // const { data: { user } } = await supabase.auth.getUser();
    // if (!user) throw new Error("User must be logged in to view questionnaire templates.");

    let query = supabase
      .from('questionnaire_templates')
      .select('id, name, description, created_at, updated_at, is_active, schema') // Also select schema
      .eq('created_by', options.doctorId); // Filter by provided doctorId

    // Apply active filter if requested
    if (options.activeOnly) { // Note: Changed optional chaining as activeOnly is now expected if doctorId is passed for this use case
      query = query.eq('is_active', true);
    }
    
    // Always order by name
    query = query.order('name', { ascending: true });

    const { data, error } = await query;

    if (error) {
      console.error(`Error fetching questionnaire templates for doctor ${options.doctorId}:`, error);
      throw error;
    }
    // Cast needed as we added 'schema' to the select, but ListItem doesn't include it
    // The calling function (PatientPortal) will need the full template data now
    // Let's change the return type for clarity, or create a new function
    // For now, let's return the full data but cast to ListItem, Portal will handle schema
    // --- TODO: Consider creating a getFullQuestionnaireTemplatesForDoctor function --- 
    return (data as QuestionnaireTemplateListItem[]) || []; 
  }

  // Fetch a single template by ID (already modified to remove user check)
  async getQuestionnaireTemplate(id: string): Promise<QuestionnaireTemplateRow | null> {
    const { data, error } = await supabase
      .from('questionnaire_templates')
      .select('*') // Select all fields, including schema and is_active
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error(`Error fetching questionnaire template ${id}:`, error);
      if (error.code !== 'PGRST116') { // Ignore not found error from maybeSingle
          throw error;
      }
    }
    // Return data - will include is_active if the column was selected (*)
    return data; 
  }

  async createQuestionnaireTemplate(templateData: QuestionnaireTemplateInsert): Promise<QuestionnaireTemplateRow> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in to create a questionnaire template.");

    const { data, error } = await supabase
      .from('questionnaire_templates')
      .insert({ ...templateData, created_by: user.id })
      // Select is_active here
      .select("id, name, description, created_at, updated_at, created_by, schema, is_active") 
      .single();

    if (error) {
      console.error("Error creating questionnaire template:", error);
      throw error;
    }
    return data as QuestionnaireTemplateRow; // Should now include is_active
  }

  async updateQuestionnaireTemplate(id: string, updates: Partial<Pick<QuestionnaireTemplateRow, 'name' | 'description' | 'schema'>>): Promise<QuestionnaireTemplateRow> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in to update templates.");

    // Ensure updated_at is set automatically by the trigger, or add manually:
    // const payload = { ...updates, updated_at: new Date().toISOString() };
    const payload = { ...updates };

    const { data, error } = await supabase
      .from('questionnaire_templates')
      .update(payload)
      .eq('id', id)
      .eq('created_by', user.id) // Ensure user owns it
      .select()
      .single();

    if (error) {
      console.error(`Error updating questionnaire template ${id}:`, error);
      throw error;
    }
    return data;
  }

  async deleteQuestionnaireTemplate(id: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in to delete templates.");

    const { error } = await supabase
      .from('questionnaire_templates')
      .delete()
      .eq('id', id)
      .eq('created_by', user.id); // Ensure user owns it

    if (error) {
      console.error(`Error deleting questionnaire template ${id}:`, error);
      // Check for foreign key constraint violation (template used in responses)
      if (error.code === '23503') { // Foreign key violation code
          throw new Error("Cannot delete this template because it has existing patient responses.");
      }
      throw error;
    }
  }

  /**
   * Questionnaire Responses (New)
   */
  // Simplified check: Does *any* response exist for this template/patient combo?
  async checkQuestionnaireResponseExists(params: { 
      templateId: string; 
      patientId: string; 
  }): Promise<boolean> {
    
    console.log(`Checking questionnaire response existence via RPC for template: ${params.templateId}, patient: ${params.patientId}`);
    // const { data: { session } } = await supabase.auth.getSession(); // No longer need session check here
    // console.log(`checkQuestionnaireResponseExists running with session:`, session ? session.user.id : 'null (anon)');

    // Call the secure RPC function
    const { data, error } = await supabase.rpc('check_response_exists_secure', {
        p_template_id: params.templateId,
        p_patient_id: params.patientId
    });

    if (error) {
      console.error("Error calling check_response_exists_secure RPC:", error);
      // Don't throw, just return false as the original logic did
      // (though an error here is more serious than just 'not found')
      return false; 
    }
    
    // RPC directly returns the boolean result
    const exists = !!data; // Coerce null/undefined to false, true stays true
    console.log(`Response exists via RPC? ${exists}`);
    return exists;
  }

  // New method: Check if a questionnaire response exists for a specific consultation
  // This ensures each consultation/portal session has unique questionnaires
  async checkQuestionnaireResponseExistsForConsultation(params: { 
      templateId: string; 
      patientId: string;
      consultationId: string;
  }): Promise<boolean> {
    
    console.log(`Checking questionnaire response existence for consultation via RPC - template: ${params.templateId}, patient: ${params.patientId}, consultation: ${params.consultationId}`);

    // Call the new RPC function
    const { data, error } = await supabase.rpc('check_response_exists_for_consultation', {
        p_template_id: params.templateId,
        p_patient_id: params.patientId,
        p_consultation_id: params.consultationId
    });

    if (error) {
      console.error("Error calling check_response_exists_for_consultation RPC:", error);
      return false; 
    }
    
    // RPC directly returns the boolean result
    const exists = !!data; 
    console.log(`Response exists for this consultation? ${exists}`);
    return exists;
  }

  async createQuestionnaireResponse(responseData: QuestionnaireResponseInsert): Promise<QuestionnaireResponseRow> {
    // Call the RPC function instead of direct insert
    console.log("Calling RPC submit_questionnaire_response_anon");
    const { data, error } = await supabase.rpc('submit_questionnaire_response_anon', {
        p_consultation_id: responseData.consultation_id,
        p_patient_id: responseData.patient_id,
        p_template_id: responseData.template_id,
        p_response_data: responseData.response_data
    });

    if (error) {
      console.error("Error calling submit_questionnaire_response_anon RPC:", error);
      // Check if it's the permission denied error we raised
      if (error.message.includes('Permission denied')) {
          throw new Error("Erreur de permission: Impossible de sauvegarder la réponse.");
      }
      throw error; // Re-throw other errors
    }

    // The RPC returns an array of the inserted rows (usually just one)
    if (!data || data.length === 0) {
        throw new Error("RPC call succeeded but returned no data.");
    }
    
    // Return the first row from the result array
    return data[0] as QuestionnaireResponseRow;
  }

  // --- ADD NEW METHOD for updating --- 
  async updateQuestionnaireResponse(responseData: QuestionnaireResponseInsert): Promise<QuestionnaireResponseRow> {
    // Call the new RPC function for updates
    console.log("Calling RPC update_questionnaire_response_anon");
    const { data, error } = await supabase.rpc('update_questionnaire_response_anon', {
        p_consultation_id: responseData.consultation_id,
        p_patient_id: responseData.patient_id,
        p_template_id: responseData.template_id,
        p_response_data: responseData.response_data
    });

    if (error) {
      console.error("Error calling update_questionnaire_response_anon RPC:", error);
      // Add specific error handling if needed
      if (error.message.includes('No questionnaire response found')) {
          throw new Error("Erreur: Impossible de trouver la réponse précédente à mettre à jour.");
      } else if (error.message.includes('violates row-level security policy')) {
          // This shouldn't happen with the new UPDATE policy, but handle just in case
          throw new Error("Erreur de permission: Impossible de mettre à jour la réponse.");
      }
      throw error; // Re-throw other errors
    }

    // The RPC returns an array of the updated rows (usually just one)
    // Safer check: Ensure data is an array and has length > 0
    if (!data || !Array.isArray(data) || data.length === 0) { 
        console.error("RPC call update_questionnaire_response_anon succeeded but returned unexpected data:", data);
        throw new Error("La mise à jour a réussi mais n'a pas renvoyé les données attendues.");
    }
    
    // Return the first row from the result array
    return data[0] as QuestionnaireResponseRow;
  }

  // --- ADD NEW METHOD for fetching specific response data ---
  async getQuestionnaireResponseData(templateId: string, patientId: string, consultationId: string): Promise<Json | null> {
    console.log(`Fetching response data for template ${templateId}, patient ${patientId}, consultation ${consultationId}`);
    const { data, error } = await supabase
      .from('questionnaire_responses')
      .select('response_data') // Select only the data column
      .eq('template_id', templateId)
      .eq('patient_id', patientId)
      .eq('consultation_id', consultationId)
      .maybeSingle(); // Use maybeSingle as it might not exist

    if (error) {
      console.error("Error fetching questionnaire response data:", error);
      // Don't throw, just return null if there's an error fetching
      return null; 
    }

    console.log("Fetched response data:", data?.response_data);
    return data?.response_data || null; // Return the data or null
  }
  // --- END of new method ---

  // New function to get questionnaire responses for a doctor
  async getQuestionnaireResponses(): Promise<QuestionnaireResponseWithRelations[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in to view questionnaire responses.");

    const { data, error } = await supabase
      .from('questionnaire_responses')
      .select(`
        *,
        patients(id, name),
        questionnaire_templates(id, name),
        consultations(id, date)
      `)
      .order('submitted_at', { ascending: false });

    if (error) {
      console.error("Error fetching questionnaire responses:", error);
      throw error;
    }

    return data as QuestionnaireResponseWithRelations[] || [];
  }

  // Add new function to specifically update the active status
  async updateQuestionnaireTemplateStatus(id: string, is_active: boolean): Promise<Pick<QuestionnaireTemplateRow, 'id' | 'updated_at' | 'is_active'>> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in to update template status.");

    const { data, error } = await supabase
      .from('questionnaire_templates')
      .update({ is_active: is_active /* updated_at handled by trigger */ })
      .eq('id', id)
      .eq('created_by', user.id) // Ensure user owns it
      .select('id, updated_at, is_active') // Return updated info
      .single();

    if (error) {
      console.error(`Error updating status for questionnaire template ${id}:`, error);
      throw error;
    }
    return data;
  }

  /**
   * Get all consultations for a specific patient
   */
  async getConsultationsByPatient(patientId: string): Promise<Consultation[]> {
    const { data, error } = await supabase
      .from("consultations")
      .select("*")
      .eq("patient_id", patientId)
      .order("date", { ascending: false });

    if (error) {
      console.error(`Error fetching consultations for patient ${patientId}:`, error);
      throw error;
    }

    return data || [];
  }

  /**
   * Get all generated documents for a specific patient
   */
  async getGeneratedDocumentsByPatient(patientId: string): Promise<GeneratedDocumentRow[]> {
    const { data, error } = await supabase
      .from("generated_documents")
      .select("*")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error(`Error fetching documents for patient ${patientId}:`, error);
      throw error;
    }

    return data || [];
  }

  /**
   * Patient Photos (Storage & Database)
   */

  /**
   * Get all photos metadata for a specific patient, including signed URLs for display.
   */
  async getPatientPhotos(patientId: string): Promise<PatientPhoto[]> {
    if (!patientId) return [];

    const { data: photoRecords, error: dbError } = await supabase
      .from('patient_photos')
      .select('*')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false });

    if (dbError) {
      console.error(`Error fetching photo records for patient ${patientId}:`, dbError);
      throw dbError;
    }
    if (!photoRecords) return [];

    // Get signed URLs for each photo
    const signedUrlPromises = photoRecords.map(async (record) => {
      const { data: urlData, error: urlError } = await supabase
        .storage
        .from('patient-photos') // CORRECTED BUCKET NAME
        .createSignedUrl(record.storage_path, 60 * 60); // 1 hour expiration for display URL

      if (urlError) {
        console.error(`Error creating signed URL for ${record.storage_path}:`, urlError);
        // Return the record with a placeholder/error URL or null/undefined
        return {
          ...record,
          name: record.file_name, // Map file_name to name
          url: '', // Indicate error or use a placeholder image URL
        };
      }
      return {
        ...record,
        name: record.file_name, // Map file_name to name
        url: urlData.signedUrl,
      };
    });

    const photosWithUrls = await Promise.all(signedUrlPromises);

    // Filter out any that failed to get a URL (optional, depends on desired behavior)
    return photosWithUrls.filter(photo => photo.url) as PatientPhoto[];
  }

  /**
   * Upload a photo for a patient.
   * Uploads to storage and creates a corresponding database record.
   */
  async uploadPatientPhoto(patientId: string, file: File): Promise<PatientPhoto> {
    if (!patientId || !file) {
      throw new Error("Patient ID and file are required for upload.");
    }

    // Check if file is an image
    if (!file.type.startsWith('image/')) {
      throw new Error(`Le fichier ${file.name} n'est pas une image valide.`);
    }

    const fileExtension = file.name.split('.').pop();
    const uniqueFileName = `${uuidv4()}.${fileExtension}`;
    const storagePath = `${patientId}/${uniqueFileName}`; 
    const bucketName = 'patient-photos'; // CORRECTED BUCKET NAME

    // 1. Upload file to Supabase Storage
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from(bucketName)
      .upload(storagePath, file, {
        cacheControl: '3600', // Optional: cache control header
        upsert: false, // Don't overwrite existing files (should be unique anyway)
      });

    if (uploadError) {
      console.error(`Error uploading file ${storagePath}:`, uploadError);
      throw uploadError;
    }

    if (!uploadData) {
       throw new Error("Upload completed but no data returned from storage.");
    }

    // 2. Create record in the database
    const photoRecord: PatientPhotoInsert = {
      patient_id: patientId,
      file_name: file.name,
      storage_path: storagePath, // Use the path used for upload
      mime_type: file.type,
      size: file.size,
      user_id: null, // Add explicitly as null
      description: null, // Add explicitly as null
      // user_id: // Optionally get current user ID if needed: (await supabase.auth.getUser()).data.user?.id
    };

    const { data: dbData, error: dbError } = await supabase
      .from('patient_photos')
      .insert(photoRecord)
      .select()
      .single();

    if (dbError) {
      console.error(`Error inserting photo record for ${storagePath}:`, dbError);
      // Attempt to clean up storage if DB insert fails
      await supabase.storage.from(bucketName).remove([storagePath]); // Use variable
      console.warn(`Removed orphaned storage file due to DB error: ${storagePath}`);
      throw dbError;
    }

    if (!dbData) {
       throw new Error("Database insert successful but no data returned.");
    }

    // 3. Generate signed URL for the newly uploaded photo to return
     const { data: urlData, error: urlError } = await supabase.storage
       .from(bucketName) // Use variable
       .createSignedUrl(dbData.storage_path, 60 * 60); // 1 hour expiration

     if (urlError) {
        console.error(`Error creating signed URL for new photo ${dbData.storage_path}:`, urlError);
         // Still return the record, but URL might be missing/empty
        return { ...dbData, name: dbData.file_name, url: '' };
     }

    const signedUrl = urlData.signedUrl;
    
    // Update cache with the new photo URL (this becomes the new profile photo)
    PhotoCacheManager.setPhotoCache(patientId, signedUrl);

    // Map the database row to the PatientPhoto type
    return {
      id: dbData.id,
      name: dbData.file_name,
      url: signedUrl,
      created_at: dbData.created_at,
      description: dbData.description,
      storage_path: dbData.storage_path,
    };
  }

  /**
   * Delete a patient's photo.
   * Removes the file from storage and the record from the database.
   */
  async deletePatientPhoto(patientId: string, photoId: string): Promise<void> {
    if (!patientId || !photoId) {
      throw new Error("Patient ID and Photo ID are required for deletion.");
    }

    // 1. Get the storage path from the database record
    const { data: record, error: fetchError } = await supabase
      .from('patient_photos')
      .select('storage_path')
      .eq('id', photoId)
      .eq('patient_id', patientId) // Ensure photo belongs to the patient
      .single();

    if (fetchError) {
      console.error(`Error fetching photo record ${photoId} for deletion:`, fetchError);
      // If not found, maybe it was already deleted? Don't throw, just log.
      if (fetchError.code === 'PGRST116') {
         console.warn(`Photo record ${photoId} not found, possibly already deleted.`);
         return;
      }
      throw fetchError;
    }
    if (!record) {
       console.warn(`Photo record ${photoId} not found for patient ${patientId}.`);
       return; // Record doesn't exist or doesn't belong to patient
    }

    const storagePath = record.storage_path;
    const bucketName = 'patient-photos'; // CORRECTED BUCKET NAME

    // 2. Delete the database record first (safer in case storage fails)
    const { error: deleteDbError } = await supabase
      .from('patient_photos')
      .delete()
      .eq('id', photoId);

    if (deleteDbError) {
      console.error(`Error deleting photo record ${photoId} from database:`, deleteDbError);
      throw deleteDbError; // Don't proceed to storage deletion if DB fails
    }

    // 3. Delete the file from storage
    const { error: deleteStorageError } = await supabase.storage
      .from(bucketName) // Use variable
      .remove([storagePath]);

    if (deleteStorageError) {
      // Log error but don't necessarily throw, as DB record is already gone
      console.warn(`Error deleting storage file ${storagePath} (record deleted):`, deleteStorageError);
    }

    // 4. Clear the cached photo URL since the photo was deleted
    PhotoCacheManager.removeCachedPhoto(patientId);

    console.log(`Successfully deleted photo ${photoId} and file ${storagePath}`);
  }

  /**
   * Email Templates
   */

  async getEmailTemplatesForUser(): Promise<Pick<EmailTemplateRow, 'id' | 'name' | 'subject' | 'updated_at'>[]> {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      console.error("getEmailTemplatesForUser: Error getting user:", userError);
      throw new Error("User must be logged in to fetch email templates.");
    }

    console.log(`Fetching email templates for user: ${user.id}`);

    const { data, error } = await supabase
      .from('email_templates')
      .select('id, name, subject, updated_at')
      .eq('user_id', user.id)
      .order('name', { ascending: true });

    if (error) {
      console.error(`Error fetching email templates for user ${user.id}:`, error);
      throw error;
    }

    return (data || []) as Pick<EmailTemplateRow, 'id' | 'name' | 'subject' | 'updated_at'>[];
  }

  async getEmailTemplateById(id: string): Promise<EmailTemplateRow | null> {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      console.error("getEmailTemplateById: Error getting user:", userError);
      return null;
    }

    console.log(`Fetching email template ID: ${id} for user: ${user.id}`);

    const { data, error } = await supabase
      .from('email_templates')
      .select('*')
      .eq('id', id)
      // RLS ensures user can only select their own
      .maybeSingle();

    if (error) {
      console.error(`Error fetching email template content for ID ${id}:`, error);
      if (error.code !== 'PGRST116') { // Don't throw if not found
        throw error;
      }
    }

    return (data || null) as EmailTemplateRow | null;
  }

  async getEmailTemplateByName(name: string): Promise<EmailTemplateRow | null> {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      console.error("getEmailTemplateByName: Error getting user:", userError);
      // Depending on how critical this is, you might throw or return null
      // For template fetching, returning null and falling back is often acceptable
      return null;
    }

    console.log(`Fetching email template by name: "${name}" for user: ${user.id}`);

    const { data, error } = await supabase
      .from('email_templates')
      .select('*')
      .eq('user_id', user.id) // Ensure it's for the current user
      .eq('name', name)       // Match the template name
      .maybeSingle();         // Expect one or none

    if (error) {
      console.error(`Error fetching email template by name "${name}" for user ${user.id}:`, error);
      // Don't throw for 'PGRST116' (Not Found), just return null
      if (error.code !== 'PGRST116') {
        // For other errors, you might want to throw or handle differently
        // For now, logging and returning null to allow fallback
        console.error('Unexpected error:', error);
      }
      return null;
    }
    return data as EmailTemplateRow | null;
  }

  async createEmailTemplate(templateData: EmailTemplateInsert): Promise<EmailTemplateRow> {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      console.error("createEmailTemplate: Error getting user:", userError);
      throw new Error("User must be logged in to create email templates.");
    }

    console.log(`Creating email template for user: ${user.id}`);

    const { data, error } = await supabase
      .from('email_templates')
      .insert({ ...templateData, user_id: user.id })
      .select()
      .single();

    if (error) {
      console.error(`Error creating email template for user ${user.id}:`, error);
      throw error;
    }

    return data as EmailTemplateRow;
  }

  async updateEmailTemplate(id: string, updates: Partial<Pick<EmailTemplateRow, 'name' | 'subject' | 'body'>>): Promise<EmailTemplateRow> {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      console.error("updateEmailTemplate: Error getting user:", userError);
      throw new Error("User must be logged in to update email templates.");
    }

    console.log(`Updating email template ID: ${id} by user: ${user.id}`);

    const updatePayload = { ...updates };

    const { data, error } = await supabase
      .from('email_templates')
      .update(updatePayload)
      .eq('id', id)
      // RLS ensures user can only update their own
      .select()
      .single();

    if (error) {
      console.error(`Error updating email template for ID ${id}:`, error);
      throw error;
    }

    console.log(`Successfully updated email template ID: ${id}`);
    return data as EmailTemplateRow;
  }

  async deleteEmailTemplate(id: string): Promise<void> {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      console.error("deleteEmailTemplate: Error getting user:", userError);
      throw new Error("User must be logged in to delete email templates.");
    }

    console.log(`Deleting email template ID: ${id} by user: ${user.id}`);

    const { error } = await supabase
      .from('email_templates')
      .delete()
      .eq('id', id);
      // RLS ensures user can only delete their own

    if (error) {
      console.error(`Error deleting email template ID ${id}:`, error);
      throw error;
    }

    console.log(`Successfully deleted email template ID: ${id}`);
  }

  /**
   * Workflows (New Section)
   */

  /**
   * Fetches published workflows suitable for manual triggering from consultations.
   * Filters by trigger_type (e.g., 'manualConsultationTrigger') and is_published=true.
   * Returns only id and name for the dropdown.
   */
  async getPublishedConsultationWorkflows(): Promise<{ id: string; name: string }[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.error("getPublishedConsultationWorkflows: User not logged in.");
      return []; // Or throw error
    }

    // TODO: Determine the exact trigger_type string to filter by. Using 'manualConsultationTrigger' as placeholder.
    const triggerTypeFilter = 'manualConsultationTrigger'; 

    const { data, error } = await supabase
      .from('workflows')
      .select('id, name')
      .eq('user_id', user.id) // User can only see their own workflows
      .eq('is_published', true)
      // .eq('trigger_type', triggerTypeFilter) // Uncomment when trigger type is defined
      .order('name', { ascending: true });

    if (error) {
      console.error("Error fetching published consultation workflows:", error);
      throw error;
    }

    return (data || []) as { id: string; name: string }[];
  }

  // TODO: Add functions later for saving/updating/deleting/getting full workflows from the studio

  // --- Generated Documents ---
  async deleteGeneratedDocument(documentId: string): Promise<void> {
    console.log(`Attempting to delete generated document with ID: ${documentId}`);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.error('User not logged in for deleteGeneratedDocument');
      throw new Error("User must be logged in to delete documents.");
    }

    const { error } = await supabase
      .from('generated_documents')
      .delete()
      .eq('id', documentId)
      .eq('user_id', user.id); // Ensure user owns the document

    if (error) {
      console.error('Error deleting generated document:', error);
      throw new Error(`Failed to delete document: ${error.message}`);
    }
    console.log("Generated document deleted successfully:", documentId);
    toast({ title: "Succès", description: "Document généré supprimé." });
  }



  /**
   * Mark a portal as opened by updating the consultation
   * @param token The portal token
   */
  async markPortalOpened(token: string): Promise<void> {
    if (!token) return;
    
    try {
      console.log(`Calling RPC mark_portal_opened for token: ${token.substring(0, 6)}...`);
      
      const { error } = await supabase.rpc(
        'mark_portal_opened' as any,
        { p_token: token } // Use the parameter name p_token as expected by the function
      );
      
      if (error) {
        console.error(`RPC Error calling mark_portal_opened for token ${token.substring(0, 6)}...:`, error);
        // Don't throw error, as this is a non-critical operation for the UI
      }
    } catch (error) {
      console.error(`Error marking portal opened for token ${token.substring(0, 6)}...:`, error);
      // Don't throw error, as this is a non-critical operation for the UI
    }
  }

  // --- Notification Settings Management ---

  async getNotificationSettings(): Promise<DoctorNotificationSetting[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in to get notification settings.");

    const { data, error } = await supabase
      .from('doctor_notification_settings')
      .select('event_type, is_enabled')
      .eq('user_id', user.id);

    if (error) {
      console.error("Error fetching notification settings:", error);
      throw error;
    }
    // Ensure we return an array, even if data is null/undefined
    return data || []; 
  }

  async updateNotificationSetting(eventType: string, isEnabled: boolean): Promise<DoctorNotificationSetting> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in to update notification settings.");

    const { data, error } = await supabase
      .from('doctor_notification_settings')
      .upsert(
        { 
          user_id: user.id, 
          event_type: eventType, 
          is_enabled: isEnabled,
        }, 
        { 
          onConflict: 'user_id, event_type',
        }
      )
      .select('event_type, is_enabled')
      .single();

    if (error) {
      console.error(`Error updating notification setting for ${eventType}:`, error);
      throw error;
    }
    if (!data) {
        throw new Error("Upsert operation did not return the expected data.");
    }
    return data as DoctorNotificationSetting; 
  }

  // --- Notification Fetching & Management ---

  // Fetch unread notifications count and the latest few unread messages
  async getUnreadNotifications(limit: number = 5): Promise<{ count: number; notifications: NotificationRow[] }> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { count: 0, notifications: [] }; 

    const { count, error: countError } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false);

    if (countError) {
      console.error("Error fetching unread notification count:", countError);
    }

    const { data: notificationsData, error: fetchError } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_read', false)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (fetchError) {
      console.error("Error fetching recent unread notifications:", fetchError);
      return { count: count ?? 0, notifications: [] };
    }

    return {
      count: count ?? 0,
      notifications: (notificationsData || []) as NotificationRow[],
    };
  }

  // Fetch all recent notifications (read or unread)
  async getRecentNotifications(limit: number = 10): Promise<NotificationRow[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error("Error fetching recent notifications:", error);
      throw error; 
    }
    return (data || []) as NotificationRow[];
  }

  // Mark a specific notification as read
  async markNotificationAsRead(notificationId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in.");

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId)
      .eq('user_id', user.id); 

    if (error) {
      console.error(`Error marking notification ${notificationId} as read:`, error);
      throw error;
    }
  }

  // Mark all notifications as read for the user
  async markAllNotificationsAsRead(): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User must be logged in.");

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('is_read', false); 

    if (error) {
      console.error("Error marking all notifications as read:", error);
      throw error;
    }
  }

  // Function to fetch patients for selection dropdowns/comboboxes
  async getPatientsForSelection(): Promise<{ id: string; name: string | null; email: string | null; phone: string | null; }[]> {
    const { data, error } = await supabase
      .from('patients')
      .select('id, name, email, phone') 
      .is('deleted_at', null) // Filter out soft-deleted
      .order('name', { ascending: true });

    if (error) {
      console.error("Error fetching patients for selection:", error);
      throw new Error(`Impossible de charger la liste des patients: ${error.message}`);
    }
    // Ensure the return type matches the expected structure, handle potential nulls
    return (data || []).map(patient => ({ 
        id: patient.id,
        name: patient.name ?? null,
        email: patient.email ?? null,
        phone: patient.phone ?? null
    }));
  }
  
  // Method to get patient details by ID
  async getPatientById(patientId: string): Promise<Patient | null> { 
    const { data, error } = await supabase
      .from('patients')
      .select('*') 
      .eq('id', patientId)
      .is('deleted_at', null) // Filter out soft-deleted
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null; // Patient not found
      }
      console.error(`Error fetching patient by ID ${patientId}:`, error);
      throw error;
    }
    
    if (!data) return null;
    
    const patient = data as Patient;
    
    // Fetch profile photo for this patient
    try {
      const profilePhotoUrl = await this.getPatientProfilePhoto(patient.id);
      return {
        ...patient,
        profile_photo_url: profilePhotoUrl
      };
    } catch (error) {
      console.error(`Error fetching profile photo for patient ${patient.id}:`, error);
      return {
        ...patient,
        profile_photo_url: null
      };
    }
  }

  async searchPatients(query: string): Promise<Patient[]> {
    const { data, error } = await supabase
      .from('patients')
      .select('*') 
      .ilike('name', `%${query}%`)
      .is('deleted_at', null); // Filter out soft-deleted

    if (error) {
      console.error(`Error searching for patients:`, error);
      throw error;
    }
    return (data || []) as Patient[];
  }

  // Method to get all patients (ensuring it's correctly defined and placed)
  async getAllPatients(): Promise<Patient[]> {
    const { data, error } = await supabase
      .from('patients')
      .select('*')
      .is('deleted_at', null); // Filter out soft-deleted

    if (error) {
      console.error(`Error fetching all patients:`, error);
      throw error;
    }
    
    const patients = (data || []) as Patient[];
    
    // Fetch profile photos for all patients
    const patientsWithPhotos = await Promise.all(patients.map(async (patient) => {
      try {
        const profilePhotoUrl = await this.getPatientProfilePhoto(patient.id);
        return {
          ...patient,
          profile_photo_url: profilePhotoUrl
        };
      } catch (error) {
        console.error(`Error fetching profile photo for patient ${patient.id}:`, error);
        return {
          ...patient,
          profile_photo_url: null
        };
      }
    }));
    
    return patientsWithPhotos;
  }



  /**
   * Creates a new portal link with specific documents and questionnaires
   * @param patientId The patient ID
   * @param consultationId The consultation ID
   * @param documentIds Array of document IDs to include in this portal link
   * @param questionnaireIds Optional array of questionnaire template IDs to include in this portal link
   * @returns The new portal token
   */
  async createPortalLinkWithDocuments(
    patientId: string,
    consultationId: string,
    documentIds: string[],
    questionnaireIds?: string[]
  ): Promise<string> {
    if (!patientId || !consultationId || !documentIds.length) {
      throw new Error("Patient ID, consultation ID, and at least one document ID are required");
    }

    const { data, error } = await supabase.rpc(
      'create_portal_link_with_documents' as any,
      {
        p_patient_id: patientId,
        p_consultation_id: consultationId,
        p_document_ids: documentIds,
        p_questionnaire_ids: questionnaireIds || null
      }
    );

    if (error) {
      console.error('Error creating portal link with documents:', error);
      throw error;
    }

    return data as string;
  }

  /**
   * Fetches documents associated with a portal token
   * @param token The portal access token
   * @returns An array of generated document rows
   */
  async getDocumentsByPortalToken(token: string): Promise<GeneratedDocumentRowWithTemplate[]> {
    if (!token) {
      throw new Error("Portal token is required");
    }

    console.log(`Getting documents for portal token: ${token}`);

    // Ensure token is properly formatted for the UUID type in Postgres
    let formattedToken;
    try {
      formattedToken = token.replace(/[^a-zA-Z0-9-]/g, '');
      if (!formattedToken.includes('-')) {
        formattedToken = [
          formattedToken.slice(0, 8),
          formattedToken.slice(8, 12),
          formattedToken.slice(12, 16),
          formattedToken.slice(16, 20),
          formattedToken.slice(20)
        ].join('-');
      }
      console.log(`Formatted token for RPC call: ${formattedToken}`);
    } catch (err) {
      console.error("Error formatting token:", err);
      formattedToken = token;
    }

    // Get the portal details first to verify the token
    const { data: portalData, error: portalError } = await supabase.rpc(
      'get_consultation_details_for_portal',
      { p_portal_token: formattedToken }
    );

    console.log("Portal details response:", { data: portalData, error: portalError });

    if (portalError || !portalData || portalData.length === 0) {
      console.error("Error fetching portal details:", portalError);
      throw new Error("Invalid or expired portal token");
    }

    const consultationId = portalData[0].consultation_id;
    const doctorId = portalData[0].doctor_id;

    try {
      // First try to get documents specifically linked to this portal token
      const { data: portalDocs, error: portalDocsError } = await supabase.rpc(
        'get_portal_documents' as any,
        { p_token: formattedToken }
      );

      if (!portalDocsError && portalDocs && portalDocs.length > 0) {
        console.log("Found documents via portal_documents table:", portalDocs.length);
        return portalDocs as GeneratedDocumentRowWithTemplate[];
      }

      // Fallback 1: Check clinic settings for configured portal content
      console.log("No documents found via portal_documents, checking clinic settings...");
      try {
        const { data: clinicSettings, error: settingsError } = await supabase
          .from('clinic_settings')
          .select('post_transcription_enabled, post_transcription_portal_content')
          .eq('user_id', doctorId)
          .single();

        if (!settingsError && clinicSettings && 
            'post_transcription_enabled' in clinicSettings && 
            'post_transcription_portal_content' in clinicSettings && 
            clinicSettings.post_transcription_enabled && 
            clinicSettings.post_transcription_portal_content) {
          const portalContent = Array.isArray(clinicSettings.post_transcription_portal_content) 
            ? clinicSettings.post_transcription_portal_content 
            : [];
          
          const documentTemplateIds = portalContent
            .filter((item: any) => item.type === 'document')
            .map((item: any) => item.templateId);

          if (documentTemplateIds.length > 0) {
            console.log(`Found ${documentTemplateIds.length} document templates in clinic settings`);
            
            const { data: templates, error: templatesError } = await supabase
              .from('document_templates')
              .select('*')
              .in('id', documentTemplateIds);

            if (!templatesError && templates && templates.length > 0) {
              const placeholderDocs: GeneratedDocumentRowWithTemplate[] = templates.map(template => ({
                id: `placeholder-${template.id}`,
                created_at: new Date().toISOString(),
                patient_id: portalData[0].patient_id,
                consultation_id: consultationId,
                document_type: template.template_key,
                filename: `${template.name.toLowerCase().replace(/\s+/g, '_')}.pdf`,
                status: 'configured',
                signed_at: null,
                storage_path: template.storage_path,
                access_token: null,
                template_data: null,
                signature_data: null,
                updated_at: new Date().toISOString(),
                user_id: doctorId,
                template_id: template.id,
                content: null,
                template_type: template.template_type,
                isRawPdf: template.template_type === 'pdf',
                actualStoragePath: template.template_type === 'pdf' ? template.storage_path : null,
              }));

              console.log(`Created ${placeholderDocs.length} placeholder documents from clinic settings`);
              return placeholderDocs;
            }
          }
        }
      } catch (settingsError) {
        console.log("Could not fetch clinic settings, continuing to legacy method");
      }

      // Fallback 2: Legacy method - get all documents for the consultation
      console.log("No documents found via settings, trying legacy method");
      const { data: legacyData, error: legacyError } = await supabase
        .from('generated_documents')
        .select(`
          *,
          document_templates:template_id (
            template_type,
            storage_path
          )
        `)
        .eq('consultation_id', consultationId);

      if (legacyError) {
        console.error("Error fetching documents via legacy method:", legacyError);
        throw legacyError;
      }

      return (legacyData || []).map(doc => ({
        ...doc,
        template_type: doc.document_templates?.template_type || 'html',
        storage_path: doc.document_templates?.storage_path || null
      }));
    } catch (fetchError) {
      console.error("Error in document fetch process:", fetchError);
      throw new Error("Failed to fetch documents for this portal link");
    }
  }

  /**
   * Get questionnaire templates that are linked to a specific portal token
   * @param token The portal token
   * @returns Array of questionnaire templates linked to this token
   */
  async getQuestionnairesByPortalToken(token: string): Promise<QuestionnaireTemplateRow[]> {
    if (!token) return [];

    try {
      // First, get consultation details to find the doctor ID
      const { data: portalData, error: portalError } = await supabase.rpc(
        'get_consultation_details_for_portal',
        { p_portal_token: token }
      );

      if (portalError || !portalData || portalData.length === 0) {
        console.log(`No consultation found for portal token ${token}`);
        return [];
      }

      const doctorIdForQuestionnaires = portalData[0].doctor_id;

      // Call the RPC function with explicit token parameter
      const { data, error } = await supabase.rpc(
        'get_questionnaires_by_portal_token' as any,
        { token }
      );

      // Check if we got questionnaires from the direct portal links
      if (!error && data && Array.isArray(data) && data.length > 0) {
        console.log(`Found ${data.length} questionnaires via portal_questionnaires table`);
        return data as unknown as QuestionnaireTemplateRow[];
      }

      // Fallback: Check clinic settings for configured questionnaires
      console.log("No questionnaires found via portal_questionnaires, checking clinic settings...");
      try {
        const { data: clinicSettings, error: settingsError } = await supabase
          .from('clinic_settings')
          .select('post_transcription_enabled, post_transcription_portal_content')
          .eq('user_id', doctorIdForQuestionnaires)
          .single();

        if (!settingsError && clinicSettings && 
            'post_transcription_enabled' in clinicSettings && 
            'post_transcription_portal_content' in clinicSettings && 
            clinicSettings.post_transcription_enabled && 
            clinicSettings.post_transcription_portal_content) {
          const portalContent = Array.isArray(clinicSettings.post_transcription_portal_content) 
            ? clinicSettings.post_transcription_portal_content 
            : [];
          
          const questionnaireTemplateIds = portalContent
            .filter((item: any) => item.type === 'questionnaire')
            .map((item: any) => item.templateId);

          if (questionnaireTemplateIds.length > 0) {
            console.log(`Found ${questionnaireTemplateIds.length} questionnaire templates in clinic settings`);
            
            const { data: templates, error: templatesError } = await supabase
              .from('questionnaire_templates')
              .select('*')
              .in('id', questionnaireTemplateIds)
              .eq('is_active', true);

            if (!templatesError && templates) {
              console.log(`Retrieved ${templates.length} active questionnaire templates from settings`);
              return templates;
            }
          }
        }
      } catch (settingsError) {
        console.log("Could not fetch clinic settings for questionnaires");
      }

      console.log(`No questionnaire data returned for token ${token}`);
      return [];
    } catch (error) {
      console.error(`Error fetching questionnaires for portal token ${token}:`, error);
      return [];
    }
  }

  /**
   * Upload a PDF file as a non-editable document template
   * @param file The PDF file to upload
   * @param templateName Name for the template
   * @param templateKey Unique key for the template
   * @returns The created document template record
   */
  async uploadPdfDocumentTemplate(
    file: File, 
    templateName: string, 
    templateKey: string
  ): Promise<DocumentTemplateRow> {
    try {
      // Step 1: Get the current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User must be authenticated to upload templates');

      // Step 2: Create a clean filename
      const cleanFilename = templateKey.replace(/[^a-z0-9_-]/gi, '_') + '.pdf';
      
      // Step 3: Define a storage path with user ID to ensure uniqueness
      const storagePath = `${user.id}/${cleanFilename}`;
      
      console.log(`Uploading PDF to path: ${storagePath} in templates bucket`);

      // Step 4: Upload the file to storage
      const { data: fileData, error: storageError } = await supabase.storage
        .from('templates')
        .upload(storagePath, file, {
          contentType: 'application/pdf',
          cacheControl: '3600',
          upsert: true
        });

      if (storageError) throw storageError;

      // Step 5: Create the template record in the database
      const { data: template, error: dbError } = await supabase
        .from('document_templates')
        .insert({
          name: templateName,
          template_key: templateKey,
          template_type: 'pdf',
          is_editable: false,
          storage_path: storagePath,
          user_id: user.id
        })
        .select()
        .single();

      if (dbError) {
        // If DB insert fails, try to remove the uploaded file
        try {
          await supabase.storage.from('templates').remove([storagePath]);
          console.log("Cleaned up file after DB error");
        } catch (cleanupError) {
          console.error("Error cleaning up file:", cleanupError);
        }
        throw dbError;
      }

      return template;
    } catch (error) {
      console.error('Error in uploadPdfDocumentTemplate:', error);
      throw error;
    }
  }

  /**
   * Updates a document template with new properties.
   * @param id The UUID of the document template to update
   * @param updates The properties to update
   */
  async updateDocumentTemplateProperties(
    id: string, 
    updates: {
      name?: string;
      template_key?: string;
      is_signable?: boolean; // New property to determine if document is signable
    }
  ): Promise<DocumentTemplateRow> {
    // Get the current user
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      console.error("Error getting current user:", userError);
      throw userError;
    }
    
    const userId = userData.user?.id;
    if (!userId) {
      throw new Error("No user ID found. User may not be authenticated.");
    }
    
    // If is_signable is provided, modify the template_key accordingly
    let templateUpdates = { ...updates };
    
    // If updating to make signable, ensure template_key starts with 'consentement_'
    if (updates.is_signable === true && updates.template_key) {
      if (!updates.template_key.startsWith('consentement_')) {
        templateUpdates.template_key = 'consentement_' + updates.template_key;
      }
    }
    // If updating to make non-signable, remove 'consentement_' prefix
    else if (updates.is_signable === false && updates.template_key) {
      if (updates.template_key.startsWith('consentement_')) {
        templateUpdates.template_key = updates.template_key.replace(/^consentement_/, '');
      }
    }
    
    // Remove is_signable from updates as it's not a database column
    delete (templateUpdates as any).is_signable;
    
    // Add updated_at timestamp using an object with all the properties
    const finalUpdates = {
      ...templateUpdates,
      updated_at: new Date().toISOString()
    };
    
    const { data, error } = await supabase
      .from('document_templates')
      .update(finalUpdates)
      .eq('id', id)
      .select()
      .single();
    
    if (error) {
      console.error(`Error updating document template properties for ID ${id}:`, error);
      throw error;
    }
    
    return data;
  }

  /**
   * Gets a generated document by its ID
   * @param documentId - The document ID
   * @returns The document data or null if not found
   */
  async getGeneratedDocumentById(documentId: string): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('generated_documents')
        .select('*')
        .eq('id', documentId)
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error fetching generated document by ID:', error);
      return null;
    }
  }

  /**
   * Updates a generated document's field values
   * @param documentId - The document ID
   * @param fieldValues - The field values to update
   * @returns The updated document data
   */
  async updateGeneratedDocumentFieldValues(documentId: string, fieldValues: Record<string, string>): Promise<any> {
    try {
      const { data, error } = await supabase
        .from('generated_documents')
        .update({
          template_data: fieldValues,
          updated_at: new Date().toISOString()
        })
        .eq('id', documentId)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error updating generated document field values:', error);
      throw error;
    }
  }



  /**
   * Updates a generated document's properties
   * @param documentId - The ID of the document to update
   * @param updates - The properties to update
   * @returns The updated document data
   */
  async updateGeneratedDocument(
    documentId: string,
    updates: Partial<Omit<GeneratedDocumentRow, 'id' | 'created_at'>> & {
      // Allow passing template_data as an object for convenience
      template_data?: string | Json;
    }
  ): Promise<GeneratedDocumentRow> {
    try {
      // If template_data is an object, convert it to JSON string
      if (updates.template_data && typeof updates.template_data === 'object') {
        updates.template_data = JSON.stringify(updates.template_data);
      }

      const { data, error } = await supabase
        .from('generated_documents')
        .update(updates)
        .eq('id', documentId)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error updating generated document:', error);
      throw error;
    }
  }

  /**
   * Get invoices for a specific patient
   */
  async getInvoicesByPatient(patientId: string): Promise<Invoice[]> {
    try {
      console.log(`Fetching invoices for patient: ${patientId}`);
      
      // Add cache busting timestamp
      const timestamp = new Date().getTime();
      
      // Use 'from' with string literal to avoid TypeScript issues with missing table
      const { data, error } = await supabase
        .from('invoices' as any)
        .select('*')
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false });

      if (error) {
        console.error("Error fetching invoices by patient:", error);
        throw error;
      }

      console.log(`Received ${data?.length || 0} invoices from database at ${timestamp}`);
      
      if (data && Array.isArray(data) && data.length > 0) {
        const invoiceIds = data.map((inv: any) => inv.id).join(", ");
        console.log("Invoice IDs received:", invoiceIds);
      }

      // Parse the items JSON and ensure type safety
      const invoices = (data || []).map((invoice: any) => ({
        ...invoice,
        items: typeof invoice.items === 'string' ? JSON.parse(invoice.items) : invoice.items,
        // Ensure operation_type exists as it's added to our type
        operation_type: invoice.operation_type || null
      }));
      
      return invoices as Invoice[];
    } catch (error) {
      console.error("Error in getInvoicesByPatient:", error);
      throw error;
    }
  }

  /**
   * Generate a sequential invoice number
   */
  async generateInvoiceNumber(): Promise<string> {
    try {
      // Get the current date
      const now = new Date();
      const year = now.getFullYear().toString().slice(-2); // Last two digits of year
      const month = (now.getMonth() + 1).toString().padStart(2, '0'); // Month as 2 digits
      
      // Get count of existing invoices for this month/year to generate sequence
      const { count, error } = await supabase
        .from('invoices')
        .select('*', { count: 'exact', head: true })
        .like('invoice_number', `${year}${month}%`);
    
      if (error) {
        console.error("Error getting invoice count:", error);
        throw error;
      }
      
      // Generate the sequential number (count + 1) with padding
      const sequence = ((count || 0) + 1).toString().padStart(4, '0');
      
      // Format: YYMM-XXXX (e.g., 2305-0001)
      return `${year}${month}-${sequence}`;
    } catch (error) {
      console.error("Error generating invoice number:", error);
      // Fallback to timestamp-based number if needed
      const timestamp = Date.now().toString().slice(-6);
      return `INV-${timestamp}`;
    }
  }

  /**
   * Get invoice settings for a user
   */
  async getInvoiceSettings(userId?: string): Promise<InvoiceSettings | null> {
    console.log("[getInvoiceSettings] Called with userId:", userId);
    try {
      let userIdToUse = userId;
      if (!userIdToUse) {
        console.log("[getInvoiceSettings] No userId provided, attempting to get current user from auth.");
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) {
          console.error("[getInvoiceSettings] Auth error while getting user:", authError);
          throw authError;
        }
        if (!user) {
          console.warn("[getInvoiceSettings] User not authenticated, cannot fetch settings.");
          throw new Error("User not authenticated for getInvoiceSettings");
        }
        userIdToUse = user.id;
        console.log("[getInvoiceSettings] Using authenticated user ID:", userIdToUse);
      }

      console.log(`[getInvoiceSettings] Fetching settings for user_id: ${userIdToUse}`);
      const { data, error } = await supabase
        .from('invoice_settings')
        .select('*')
        .eq('user_id', userIdToUse)
        .maybeSingle();

      if (error) {
        console.error("[getInvoiceSettings] Error fetching invoice settings from DB:", error);
        throw error;
      }
      
      console.log("[getInvoiceSettings] Fetched invoice settings data from DB:", data);
      if (data) {
        console.log("[getInvoiceSettings] logo_path from fetched data:", data.logo_path);
      } else {
        console.log("[getInvoiceSettings] No settings data found for user.");
      }

      return data as InvoiceSettings | null;
    } catch (error) {
      console.error("[getInvoiceSettings] Catch block error:", error);
      return null;
    }
  }

  /**
   * Create or update invoice settings
   */
  async saveInvoiceSettings(settings: Partial<InvoiceSettings>, userId?: string): Promise<InvoiceSettings> {
    try {
      // If userId is not provided, get the current user
      let userIdToUse = userId;
      
      if (!userIdToUse) {
        // Get current user from auth
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          throw new Error("User not authenticated");
        }
        userIdToUse = user.id;
      }
      
      // Check if settings exist
      const existingSettings = await this.getInvoiceSettings(userIdToUse);
      
      if (existingSettings) {
        // Update
        const { data, error } = await supabase
          .from('invoice_settings')
          .update({
            ...settings,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', userIdToUse)
          .select('*')
          .single();

        if (error) {
          console.error("Error updating invoice settings:", error);
          throw error;
        }

        return (data as unknown) as InvoiceSettings;
      } else {
        // Insert
        const { data, error } = await supabase
          .from('invoice_settings')
          .insert({
            user_id: userIdToUse,
            ...settings,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .select('*')
          .single();

        if (error) {
          console.error("Error creating invoice settings:", error);
          throw error;
        }

        return (data as unknown) as InvoiceSettings;
      }
    } catch (error) {
      console.error("Error in saveInvoiceSettings:", error);
      throw error;
    }
  }

  /**
   * Create a new invoice
   */
  async createInvoice(invoice: InvoiceInsert): Promise<Invoice> {
    try {
      // Generate sequential invoice number if not provided
      if (!invoice.invoice_number) {
        invoice.invoice_number = await this.generateInvoiceNumber();
      }

      // Handle any JSON serializations needed
      if (invoice.items && typeof invoice.items === 'object') {
        invoice.items = JSON.stringify(invoice.items);
      }

      // Ensure delivery_date is null if it's an empty string or undefined
      // Other dates like issue_date and due_date are assumed to be always provided
      // and correctly formatted by the frontend form.
      const deliveryDate = invoice.delivery_date ? invoice.delivery_date : null;

      // Create the invoice
      const { data, error } = await supabase
        .from('invoices')
        .insert({
          ...invoice,
          delivery_date: deliveryDate, // Use the processed deliveryDate
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select('*')
        .single();

      if (error) {
        console.error("Error creating invoice:", error);
        throw error;
      }

      // Parse the items back to an object for the return value
      const result = (data as unknown) as Invoice;
      result.items = typeof result.items === 'string' ? JSON.parse(result.items) : result.items;
      
      return result;
    } catch (error) {
      console.error("Error in createInvoice:", error);
      throw error;
    }
  }

  /**
   * Update an existing invoice
   */
  async updateInvoice(invoiceId: string, invoice: Partial<InvoiceInsert>): Promise<Invoice> {
    try {
      // Handle any JSON serializations needed
      let processedItems = invoice.items;
      if (invoice.items && typeof invoice.items === 'object') {
        processedItems = JSON.stringify(invoice.items);
      }

      // Ensure delivery_date is null if it's an empty string or undefined
      const deliveryDate = invoice.delivery_date ? invoice.delivery_date : null;

      // Update the invoice
      const { data, error } = await supabase
        .from('invoices')
        .update({
          ...invoice,
          items: processedItems,
          delivery_date: deliveryDate,
          updated_at: new Date().toISOString()
        })
        .eq('id', invoiceId)
        .select('*')
        .single();

      if (error) {
        console.error("Error updating invoice:", error);
        throw error;
      }

      // Parse the items back to an object for the return value
      const result = (data as unknown) as Invoice;
      result.items = typeof result.items === 'string' ? JSON.parse(result.items) : result.items;
      
      return result;
    } catch (error) {
      console.error("Error in updateInvoice:", error);
      throw error;
    }
  }

  /**
   * Update an invoice status
   */
  async updateInvoiceStatus(invoiceId: string, status: 'pending' | 'paid' | 'cancelled' | 'overdue'): Promise<void> {
    try {
      const { error } = await supabase
        .from('invoices' as any)
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', invoiceId);

      if (error) {
        console.error("Error updating invoice status:", error);
        throw error;
      }
      return; // Add explicit return
    } catch (error) {
      console.error("Error in updateInvoiceStatus:", error);
      throw error;
    }
  }

  /**
   * Delete an invoice
   */
  async deleteInvoice(invoiceId: string): Promise<void> {
    try {
      // Get current user for logging
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error("User must be logged in to delete invoices");
      }
      
      console.log(`Deleting invoice ${invoiceId} by user ${user.id}`);
      
      // Verify invoice exists before deletion
      const { data: invoiceData, error: getError } = await supabase
        .from('invoices')
        .select('id')
        .eq('id', invoiceId)
        .single();
        
      if (getError || !invoiceData) {
        console.error(`Invoice ${invoiceId} not found or cannot be accessed:`, getError);
        throw new Error(`Invoice ${invoiceId} not found or cannot be accessed`);
      }
      
      // Delete the invoice
      const { error } = await supabase
        .from('invoices')
        .delete()
        .eq('id', invoiceId);

      if (error) {
        console.error(`Error deleting invoice ${invoiceId}:`, error);
        throw error;
      }
      
      // Verify deletion was successful
      const { data: checkData, error: checkError } = await supabase
        .from('invoices')
        .select('id')
        .eq('id', invoiceId);
        
      if (checkError) {
        console.error(`Error verifying invoice deletion:`, checkError);
      } else if (checkData && checkData.length > 0) {
        console.warn(`Invoice ${invoiceId} still exists after deletion attempt`);
        throw new Error(`Failed to delete invoice ${invoiceId}`);
      } else {
        console.log(`Successfully deleted invoice ${invoiceId}`);
      }
    } catch (error) {
      console.error("Error in deleteInvoice:", error);
      throw error;
    }
  }

  /**
   * Upload logo for invoice settings
   */
  async uploadInvoiceLogo(file: File): Promise<string> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error("User must be logged in to upload logo");
      }

      console.log('Starting logo upload for user:', user.id);
      
      // Generate a unique filename
      const fileExt = file.name.split('.').pop();
      const fileName = `invoice-logo-${user.id}-${Date.now()}.${fileExt}`;
      const filePath = `invoice-logos/${fileName}`;

      console.log('Generated file path:', filePath);
      
      // Upload the file to Supabase Storage
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('invoice-assets')
        .upload(filePath, file);

      if (uploadError) {
        console.error("Error uploading logo:", uploadError);
        throw uploadError;
      }

      console.log('Upload successful:', uploadData);
      
      // Get the public URL
      const { data: urlData } = supabase.storage
        .from('invoice-assets')
        .getPublicUrl(filePath);

      console.log('Public URL data:', urlData);
      const publicUrl = urlData.publicUrl;
      console.log('Generated public URL:', publicUrl);
      
      // Save logo path to invoice_settings table directly using saveInvoiceSettings
      // This is more reliable than the update/insert logic that was previously here
      await this.saveInvoiceSettings({ logo_path: filePath });
      
      // Double-check that the setting was saved correctly
      const { data: verifySettings } = await supabase
        .from('invoice_settings')
        .select('logo_path')
        .eq('user_id', user.id)
        .single();
      
      if (verifySettings) {
        console.log('Verified logo_path in database:', verifySettings.logo_path);
        if (!verifySettings.logo_path) {
          console.warn('Warning: Logo path verification shows it is still null!');
        }
      }

      // Return the public URL for preview
      return publicUrl;
    } catch (error) {
      console.error("Error in uploadInvoiceLogo:", error);
      throw error;
    }
  }

  /**
   * Generate PDF for an invoice
   */
  async generateInvoicePdf(invoiceId: string): Promise<string> {
    try {
      // Get invoice data
      const { data: invoice, error: invoiceError } = await supabase
        .from('invoices')
        .select(`
          *,
          patients:patient_id (
            name,
            first_name,
            last_name,
            email,
            address
          )
        `)
        .eq('id', invoiceId)
        .single();

      if (invoiceError) {
        console.error("Error fetching invoice:", invoiceError);
        throw invoiceError;
      }

      // Parse items if they're stored as a string
      let invoiceItems: any[] = [];
      if (typeof invoice.items === 'string') {
        try {
          invoiceItems = JSON.parse(invoice.items);
        } catch (e) {
          console.error("Error parsing invoice items:", e);
          invoiceItems = [];
        }
      } else if (Array.isArray(invoice.items)) {
        invoiceItems = invoice.items;
      }

      // Get invoice settings
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error("User not authenticated");
      }

      const { data: settings, error: settingsError } = await supabase
        .from('invoice_settings')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (settingsError && settingsError.code !== 'PGRST116') {
        console.error("Error fetching invoice settings:", settingsError);
        // Continue with default settings if none found
      }

      // Load the HTML template
      const response = await fetch('/templates/invoice.html');
      let template = await response.text();

      // Format dates
      const issueDate = new Date(invoice.issue_date).toLocaleDateString('fr-FR');
      const dueDate = new Date(invoice.due_date).toLocaleDateString('fr-FR');
      const deliveryDate = invoice.delivery_date 
        ? new Date(invoice.delivery_date).toLocaleDateString('fr-FR') 
        : '';

      // Get patient name and address
      const patientName = invoice.patients?.name || 
                         `${invoice.patients?.first_name || ''} ${invoice.patients?.last_name || ''}`.trim();
      const patientAddress = invoice.patients?.address || '';
      const patientEmail = invoice.patients?.email || '';

      // Prepare clinic info from settings or defaults
      const clinicInfo = settings || {
        clinic_name: 'Nom de la clinique',
        doctor_name: 'Nom du médecin',
        clinic_address: 'Adresse de la clinique',
        clinic_phone: 'Téléphone',
        clinic_email: 'Email',
        clinic_website: 'Site web',
        logo_path: null,
        footer_text: 'Merci pour votre confiance',
        siret_number: null,
        rpps_number: null,
        vat_number: null,
        bank_account: null
      };

      // Prepare logo URL if exists
      let logoUrl = '';
      if (clinicInfo.logo_path) {
        try {
          console.log('Found logo_path in settings:', clinicInfo.logo_path);
          
          // Get the public URL properly with the storage API
          const { data } = supabase.storage
            .from('invoice-assets')
            .getPublicUrl(clinicInfo.logo_path);
          
          console.log('getPublicUrl response data:', data);
          
          if (data && data.publicUrl) {
            logoUrl = data.publicUrl;
            console.log('Logo URL set successfully:', logoUrl);
          } else {
            console.error('No public URL returned for logo:', clinicInfo.logo_path);
          }
        } catch (e) {
          console.error('Error getting logo URL:', e);
        }
      } else {
        // Double-check for logo_path with a direct query as a fallback
        try {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            const { data: settingsData } = await supabase
              .from('invoice_settings')
              .select('logo_path')
              .eq('user_id', user.id)
              .single();
            
            if (settingsData && settingsData.logo_path) {
              console.log('Found logo_path from direct query:', settingsData.logo_path);
              const { data } = supabase.storage
                .from('invoice-assets')
                .getPublicUrl(settingsData.logo_path);
              
              if (data && data.publicUrl) {
                logoUrl = data.publicUrl;
                console.log('Logo URL set from direct query:', logoUrl);
              }
            }
          }
        } catch (fallbackError) {
          console.error('Error in logo path fallback check:', fallbackError);
        }
        
        if (!logoUrl) {
          console.log('No logo_path found in invoice settings');
        }
      }

      // Helper function to replace Handlebars-style tags
      const replaceTags = (template: string, data: Record<string, any>) => {
        // Replace simple variables with values
        for (const [key, value] of Object.entries(data)) {
          const regex = new RegExp(`{{${key}}}`, 'g');
          template = template.replace(regex, value?.toString() || '');
        }

        // Handle conditional blocks
        // {{#if variable}}...content...{{/if}}
        const conditionalRegex = /{{#if ([^}]+)}}([\s\S]*?){{\/if}}/g;
        template = template.replace(conditionalRegex, (match, variable, content) => {
          return data[variable] ? content : '';
        });

        return template;
      };

      // Generate items HTML
      let itemsHtml = '';
      for (const item of invoiceItems) {
        const itemTotal = (item.quantity * item.unit_price).toFixed(2);
        itemsHtml += `
          <tr>
            <td class="description">${item.description || ''}</td>
            <td class="quantity text-right">${item.quantity || 0}</td>
            <td class="unit-price text-right">${(item.unit_price || 0).toFixed(2)} €</td>
            <td class="tax-rate text-right">${item.tax_rate || 0}%</td>
            <td class="total text-right">${itemTotal} €</td>
          </tr>
        `;
      }

      // Prepare data for replacement
      const templateData = {
        logo_url: logoUrl,
        clinic_name: clinicInfo.clinic_name,
        doctor_name: clinicInfo.doctor_name,
        clinic_address: clinicInfo.clinic_address,
        clinic_phone: clinicInfo.clinic_phone,
        clinic_email: clinicInfo.clinic_email,
        clinic_website: clinicInfo.clinic_website,
        siret_number: clinicInfo.siret_number || '',
        rpps_number: clinicInfo.rpps_number || '',
        vat_number: clinicInfo.vat_number || '',
        bank_account: clinicInfo.bank_account || '',
        invoice_number: invoice.invoice_number || 'Sans numéro',
        issue_date: issueDate,
        due_date: dueDate,
        delivery_date: deliveryDate,
        patient_name: patientName,
        patient_address: patientAddress,
        patient_email: patientEmail,
        operation_type: invoice.operation_type,
        items: itemsHtml,
        subtotal: invoice.subtotal.toFixed(2) + ' €',
        tax_rate: invoice.tax_rate,
        tax_amount: invoice.tax_amount.toFixed(2) + ' €',
        total_amount: invoice.total_amount.toFixed(2) + ' €',
        payment_terms: invoice.payment_terms || '',
        notes: invoice.notes,
        footer_text: clinicInfo.footer_text || 'Merci pour votre confiance'
      };

      // Replace all tags
      const renderedTemplate = replaceTags(template, templateData);
      return renderedTemplate;
    } catch (error) {
      console.error("Error generating invoice PDF:", error);
      throw error;
    }
  }

  /**
   * Send invoice by email
   */
  async sendInvoiceByEmail(invoiceId: string, recipientEmail: string, emailOptions?: {
    subject?: string;
    body?: string;
    attachments?: Array<{
      filename: string;
      content: string;
      encoding: string;
      mimeType: string;
    }>;
  }): Promise<void> {
    try {
      // Get current user ID
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        console.error("Error getting current user:", userError);
        throw new Error("User not authenticated");
      }

      // Get invoice HTML content (if no custom body is provided)
      const htmlContent = emailOptions?.body || await this.generateInvoicePdf(invoiceId);
      
      // Get invoice data for email subject and details
      const { data: invoice, error: invoiceError } = await supabase
        .from('invoices')
        .select('*')
        .eq('id', invoiceId)
        .single();

      if (invoiceError) {
        console.error("Error fetching invoice for email:", invoiceError);
        throw invoiceError;
      }

      // Get clinic settings for sender details
      const { data: settings } = await supabase
        .from('invoice_settings')
        .select('*')
        .eq('user_id', user.id)
        .single();

      // Prepare email data
      const emailData = {
        to: recipientEmail,
        subject: emailOptions?.subject || `Facture ${invoice.invoice_number || 'sans numéro'}`,
        html: htmlContent,
        from_name: settings?.clinic_name || 'Clinique Médicale',
        reply_to: settings?.clinic_email || user.email,
        attachments: emailOptions?.attachments || [],
        userId: user.id // Add userId to the payload
      };

      // Call edge function to send email
      const { data, error } = await supabase.functions.invoke('send-email', {
        body: emailData
      });

      if (error) {
        console.error("Error sending invoice email:", error);
        throw error;
      }
    } catch (error) {
      console.error("Error in sendInvoiceByEmail:", error);
      throw error;
    }
  }

  /**
   * Save PDF placeholder mapping for a document template
   */
  async savePdfPlaceholderMapping(templateId: string, mapping: PlaceholderMapping): Promise<void> {
    try {
      await supabase
        .from('document_templates')
        .update({ 
          placeholder_mapping: mapping as unknown as Json, 
          updated_at: new Date().toISOString()
        })
        .eq('id', templateId);
    } catch (error) {
      console.error('Error saving PDF placeholder mapping:', error);
      throw error;
    }
  }

  /**
   * Get PDF placeholder mapping for a document template
   */
  async getPdfPlaceholderMapping(templateId: string): Promise<PlaceholderMapping | null> {
    try {
      const { data, error } = await supabase
        .from('document_templates')
        .select('placeholder_mapping')
        .eq('id', templateId)
        .single();
    
      if (error) throw error;
    
      return data.placeholder_mapping as unknown as PlaceholderMapping;
    } catch (error) {
      console.error('Error getting PDF placeholder mapping:', error);
      return null;
    }
  }

  /**
   * Fill PDF with data using placeholders
   * This method will fill a PDF with data using the placeholder mapping
   */
  async fillPdfWithPlaceholders(
    templateId: string,
    data: Record<string, string>,
    outputFilename: string
  ): Promise<Blob> {
    try {
      // Get the template record
      const template = await this.getDocumentTemplateById(templateId);
      if (!template || !template.storage_path) {
        throw new Error('Template not found or has no storage path');
      }

      // Get the placeholder mapping
      const mapping = await this.getPdfPlaceholderMapping(templateId);
      if (!mapping) {
        throw new Error('No placeholder mapping found for this template');
      }

      // Download the PDF file
      const { data: fileData, error: fileError } = await supabase.storage
        .from('templates')
        .download(template.storage_path);
      
      if (fileError) {
        throw fileError;
      }

      // Fill the PDF with data based on the placeholder mapping
      const filledPdf = await pdfService.fillPdfWithCoordinates(
        await fileData.arrayBuffer(),
        mapping,
        data
      );

      return filledPdf;
    } catch (error) {
      console.error('Error filling PDF with placeholders:', error);
      throw error;
    }
  }

  /**
   * Get the most recent photo for a patient to use as profile picture.
   * Returns null if no photos exist.
   * Uses local cache for performance.
   */
  async getPatientProfilePhoto(patientId: string): Promise<string | null> {
    if (!patientId) return null;

    // First, try to get from cache
    const cachedUrl = PhotoCacheManager.getCachedPhoto(patientId);
    if (cachedUrl) {
      return cachedUrl;
    }

    // If not in cache or expired, fetch from database
    const { data: photoRecord, error: dbError } = await supabase
      .from('patient_photos')
      .select('storage_path')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (dbError) {
      // If no photos found, just return null (not an error)
      if (dbError.code === 'PGRST116') {
        return null;
      }
      console.error(`Error fetching profile photo for patient ${patientId}:`, dbError);
      throw dbError;
    }

    if (!photoRecord) return null;

    // Generate signed URL for the profile photo
    const { data: urlData, error: urlError } = await supabase
      .storage
      .from('patient-photos')
      .createSignedUrl(photoRecord.storage_path, 60 * 60); // 1 hour expiration

    if (urlError) {
      console.error(`Error creating signed URL for profile photo ${photoRecord.storage_path}:`, urlError);
      return null;
    }

    const signedUrl = urlData.signedUrl;
    
    // Cache the URL for future use
    PhotoCacheManager.setPhotoCache(patientId, signedUrl);
    
    return signedUrl;
  }

  /**
   * Smart Procedures
   */
  async getManualSmartProcedures(): Promise<{ id: string; name: string; trigger_type: string }[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.error("getManualSmartProcedures: User not logged in.");
      return [];
    }

    const { data, error } = await supabase
      .from('smart_procedures')
      .select('id, name, trigger_type')
      .eq('user_id', user.id)
      .eq('is_enabled', true)
      .in('trigger_type', ['manualConsultationTrigger', 'consultationTranscribed', 'afterConsultation'])
      .order('name', { ascending: true });

    if (error) {
      console.error("Error fetching manual smart procedures:", error);
      throw error;
    }

    return (data || []) as { id: string; name: string; trigger_type: string }[];
  }

  /**
   * Photos / Images End
   */
} // End of SupabaseService class

const supabaseService = new SupabaseService();
export default supabaseService;
