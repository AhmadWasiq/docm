import { useState, useEffect, useRef } from "react";
import { useParams, Link, useLocation, useNavigate } from "react-router-dom";
import Layout from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { Loader2, FileText, Calendar, MessageSquare, Plus, Download, Printer, Stethoscope, Image as ImageIcon, Upload, X, Trash2, Pencil, Save, UserCircle, Phone, MapPin, MailIcon, User, Edit, ChevronRight, ArrowLeftRight, Play, Info, Eye } from "lucide-react";
import supabaseService from "@/services/api/supabaseService";
import { cleanFilenameForDisplay } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger, DialogClose, DialogFooter } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import PatientEmails from "@/components/patients/PatientEmails";
import PatientInvoices from "@/components/patients/PatientInvoices";
import { DocumentViewerModal } from "@/components/portal/DocumentViewerModal";
import { calculateAge } from "@/lib/ageUtils";


// Trigger rebuild comment
// Temporarily use 'any' until Supabase types are generated
// type Patient = Database["public"]["Tables"]["patients"]["Row"];
// type Consultation = Database["public"]["Tables"]["consultations"]["Row"];
// type GeneratedDocument = Database["public"]["Tables"]["generated_documents"]["Row"];
// type QuestionnaireResponse = Database["public"]["Tables"]["questionnaire_responses"]["Row"] & {
//   questionnaire_templates?: { name: string; schema?: any } | null;
// };
type Patient = {
  id: string;
  name: string;
  first_name?: string | null;
  last_name?: string | null;
  email: string;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: 'male' | 'female' | 'other' | null;
  address?: string | null;
  medical_history?: string | null;
  notes?: string | null;
  profile_photo_url?: string | null;
  [key: string]: any;
};

type Consultation = any;
type GeneratedDocument = any;
// type QuestionnaireResponse = any;  // Hidden for now

// Define structure for photos (assuming based on storage/database)
type PatientPhoto = {
  id: string; // Assuming a DB record ID
  name: string; // Filename
  url: string; // Public or signed URL for display
  created_at: string;
  // Add other metadata like description if needed
};

export default function PatientDossier() {
  const { patientId } = useParams<{ patientId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [documents, setDocuments] = useState<GeneratedDocument[]>([]);
  // const [questionnaireResponses, setQuestionnaireResponses] = useState<QuestionnaireResponse[]>([]);  // Hidden for now
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [patientPhotos, setPatientPhotos] = useState<PatientPhoto[]>([]);
  const [isPhotosLoading, setIsPhotosLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [selectedPhotoUrl, setSelectedPhotoUrl] = useState<string | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [viewingDocument, setViewingDocument] = useState<GeneratedDocument | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  // State for editable fields
  const [isEditingPersonalInfo, setIsEditingPersonalInfo] = useState(false);
  const [isEditingMedicalHistory, setIsEditingMedicalHistory] = useState(false);
  const [editablePatientData, setEditablePatientData] = useState<Partial<Patient>>({});
  const [editableMedicalHistory, setEditableMedicalHistory] = useState<string | undefined | null>(undefined);
  const [isSavingMedicalHistory, setIsSavingMedicalHistory] = useState(false);
  const [editableNotes, setEditableNotes] = useState<string | undefined | null>(undefined);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  // Add state for questionnaire modal - Hidden for now
  // const [isQuestionnaireModalOpen, setIsQuestionnaireModalOpen] = useState(false);
  // const [viewingQuestionnaire, setViewingQuestionnaire] = useState<QuestionnaireResponse | null>(null);

  // New state for drag and drop
  const [isDragging, setIsDragging] = useState(false);
  const dropzoneRef = useRef<HTMLDivElement>(null);

  // New state for before/after modal
  const [beforePhoto, setBeforePhoto] = useState<PatientPhoto | null>(null);
  const [afterPhoto, setAfterPhoto] = useState<PatientPhoto | null>(null);
  const [isBeforeAfterModalOpen, setIsBeforeAfterModalOpen] = useState(false);
  const [isCreatingBeforeAfter, setIsCreatingBeforeAfter] = useState(false);
  const beforeAfterCanvasRef = useRef<HTMLCanvasElement>(null);



  const defaultTab = location.state?.defaultTab || 'photos';

  useEffect(() => {
    const fetchPatientData = async () => {
      if (!patientId) return;
      
      setLoading(true);
      setIsPhotosLoading(true);
      try {
        // Fetch patient details
        const patientData = await supabaseService.getPatient(patientId) as Patient;
        setPatient(patientData);
        // Initialize editable fields with fetched data
        setEditablePatientData({
          name: patientData?.name,
          first_name: patientData?.first_name,
          last_name: patientData?.last_name,
          email: patientData?.email,
          phone: patientData?.phone,
          gender: patientData?.gender as Patient['gender'],
          address: patientData?.address,
        });
        setEditableMedicalHistory(patientData?.medical_history);
        setEditableNotes(patientData?.notes);

        // Fetch patient's consultations
        const consultationsData = await supabaseService.getConsultationsByPatient(patientId);
        setConsultations(consultationsData);

        // Fetch patient's documents
        const documentsData = await supabaseService.getGeneratedDocumentsByPatient(patientId);
        setDocuments(documentsData);

        // Fetch patient's questionnaire responses
        const responsesData = await supabaseService.getQuestionnaireResponses();
        const patientResponses = responsesData.filter(response => response.patient_id === patientId);
        // setQuestionnaireResponses(patientResponses);

        // Fetch patient's photos
        try {
          const photosData = await supabaseService.getPatientPhotos(patientId);
          setPatientPhotos(photosData || []);
        } catch (photoError) {
          console.error("Error fetching patient photos:", photoError);
          toast({
            title: "Erreur Photos",
            description: "Impossible de charger les photos du patient.",
            variant: "destructive",
          });
          setPatientPhotos([]);
        }

      } catch (error) {
        console.error("Error fetching patient data:", error);
        toast({
          title: "Erreur",
          description: "Impossible de charger les données du patient.",
          variant: "destructive",
        });
      } finally {
        setLoading(false);
        setIsPhotosLoading(false);
      }
    };

    fetchPatientData();
  }, [patientId, toast]);

  // Handler for deleting a patient
  const handleDeletePatient = async () => {
    if (!patientId) return;

    try {
      await supabaseService.deletePatient(patientId);
      toast({
        title: "Succès",
        description: "Patient supprimé avec succès.",
      });
      setIsDeleteDialogOpen(false);
      navigate("/patients"); // Redirect to patients list
    } catch (error) {
      console.error("Error deleting patient:", error);
      toast({
        title: "Erreur",
        description: "Impossible de supprimer le patient.",
        variant: "destructive",
      });
      setIsDeleteDialogOpen(false);
    }
  };

  const handlePrintDocument = async (document: GeneratedDocument) => {
    try {
      // If it's a generated PDF, download it locally (same as Télécharger button)
      if (document.storage_path && document.storage_path.toLowerCase().endsWith('.pdf')) {
        const path = document.storage_path.replace(/^\/+/, '');
        const { data, error } = await supabase.storage
          .from('documents')
          .createSignedUrl(path, 300); // 5 minutes validity

        if (error || !data?.signedUrl) {
          throw error || new Error('URL signée introuvable');
        }

        // Download PDF as blob (same as Télécharger functionality)
        try {
          const response = await fetch(data.signedUrl);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }

          const blob = await response.blob();
          const blobUrl = window.URL.createObjectURL(blob);

          const link = window.document.createElement('a');
          link.href = blobUrl;
          link.download = document.filename || 'document.pdf';
          link.style.display = 'none';

          // Add to DOM temporarily and trigger download
          window.document.body.appendChild(link);
          link.click();

          // Clean up
          setTimeout(() => {
            window.document.body.removeChild(link);
            window.URL.revokeObjectURL(blobUrl);
          }, 100);

          // Show success message
          toast({
            title: "Téléchargement démarré",
            description: "Le PDF a été téléchargé. Vous pouvez l'ouvrir et l'imprimer localement.",
          });
        } catch (fetchError) {
          console.error('Fetch error:', fetchError);
          throw new Error('Erreur lors du téléchargement');
        }

        return;
      }

      // For non-PDF documents, download them via the viewer
      const downloadWindow = window.open(`/patient-docs/${document.access_token}?download=true`, '_blank');
      if (!downloadWindow) {
        toast({
          title: "Erreur",
          description: "Impossible d'ouvrir la fenêtre de téléchargement. Veuillez vérifier les paramètres de votre navigateur.",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('Error downloading document:', error);
      toast({
        title: "Erreur",
        description: "Impossible de télécharger le document.",
        variant: "destructive",
      });
    }
  };

  const handleViewDocument = (doc: GeneratedDocument) => {
    setViewingDocument(doc);
    setIsViewerOpen(true);
  };

  // const handleDownloadQuestionnaire = async (response: QuestionnaireResponse) => {  // Hidden for now
  //   const pdf = new jsPDF();
  //   const pageHeight = pdf.internal.pageSize.height;
  //   const pageWidth = pdf.internal.pageSize.width;
  //   const margin = 20;
  //   let yPosition = margin;

  //   // Title
  //   pdf.setFontSize(18);
  //   pdf.setFont('helvetica', 'bold');
  //   pdf.text(`Questionnaire: ${response.questionnaire_templates?.name || 'Sans nom'}`, margin, yPosition);
  //   yPosition += 20;

  //   // Submission date
  //   pdf.setFontSize(12);
  //   pdf.setFont('helvetica', 'normal');
  //   pdf.text(`Soumis le: ${new Date(response.submitted_at).toLocaleDateString('fr-FR')}`, margin, yPosition);
  //   yPosition += 15;

  //   // Patient info
  //   if (patient) {
  //     pdf.text(`Patient: ${patient.name}`, margin, yPosition);
  //     yPosition += 10;
  //     if (patient.email) {
  //       pdf.text(`Email: ${patient.email}`, margin, yPosition);
  //       yPosition += 10;
  //     }
  //   }
  //   yPosition += 10;

  //   // Questionnaire responses
  //   if (response.response_data && typeof response.response_data === 'object') {
  //     pdf.setFont('helvetica', 'bold');
  //     pdf.text('Réponses:', margin, yPosition);
  //     yPosition += 15;

  //     Object.entries(response.response_data as Record<string, any>).forEach(([key, value]) => {
  //       if (['id', 'template_id', 'patient_id', 'consultation_id', 'submitted_at'].includes(key) || typeof value === 'object') {
  //         return;
  //       }

  //       // Try to get field label from schema
  //       let fieldLabel = key;
  //       try {
  //         const schema = response.questionnaire_templates?.schema as any;
  //         if (schema?.properties?.[key]?.title) {
  //           fieldLabel = schema.properties[key].title;
  //         }
  //       } catch (e) {
  //         // Fallback to using the key
  //       }

  //       pdf.setFont('helvetica', 'bold');
  //       pdf.text(`${fieldLabel}:`, margin, yPosition);
  //       yPosition += 8;
  //       
  //       pdf.setFont('helvetica', 'normal');
  //       const responseText = String(value);
  //       const lines = pdf.splitTextToSize(responseText, pageWidth - 2 * margin);
  //       
  //       lines.forEach((line: string) => {
  //         if (yPosition > pageHeight - margin) {
  //           pdf.addPage();
  //           yPosition = margin;
  //         }
  //         pdf.text(line, margin + 10, yPosition);
  //         yPosition += 6;
  //       });
  //       yPosition += 8;
  //     });
  //   }

  //   // Download
  //   const filename = `${response.questionnaire_templates?.name || 'Questionnaire'}_${new Date(response.submitted_at).toLocaleDateString('fr-FR')}.pdf`;
  //   pdf.save(filename);
  // };

  // const handlePrintQuestionnaire = async (response: QuestionnaireResponse) => {  // Hidden for now
  //   // Create a new window for printing
  //   const printWindow = window.open('', '_blank');
  //   if (!printWindow) return;

  //   let content = `
  //     <html>
  //       <head>
  //         <title>Questionnaire - ${response.questionnaire_templates?.name || 'Sans nom'}</title>
  //         <style>
  //           body { font-family: Arial, sans-serif; margin: 20px; }
  //           .header { margin-bottom: 20px; }
  //           .title { font-size: 24px; font-weight: bold; margin-bottom: 10px; }
  //           .subtitle { font-size: 14px; color: #666; margin-bottom: 20px; }
  //           .response-item { margin-bottom: 15px; }
  //           .question { font-weight: bold; margin-bottom: 5px; }
  //           .answer { margin-left: 20px; }
  //         </style>
  //       </head>
  //       <body>
  //         <div class="header">
  //           <div class="title">Questionnaire: ${response.questionnaire_templates?.name || 'Sans nom'}</div>
  //           <div class="subtitle">Soumis le: ${new Date(response.submitted_at).toLocaleDateString('fr-FR')}</div>
  //           ${patient ? `<div class="subtitle">Patient: ${patient.name}</div>` : ''}
  //         </div>
  //   `;

  //   if (response.response_data && typeof response.response_data === 'object') {
  //     Object.entries(response.response_data as Record<string, any>).forEach(([key, value]) => {
  //       if (['id', 'template_id', 'patient_id', 'consultation_id', 'submitted_at'].includes(key) || typeof value === 'object') {
  //         return;
  //       }

  //       let fieldLabel = key;
  //       try {
  //         const schema = response.questionnaire_templates?.schema as any;
  //         if (schema?.properties?.[key]?.title) {
  //           fieldLabel = schema.properties[key].title;
  //         }
  //       } catch (e) {
  //         // Fallback
  //       }

  //       content += `
  //         <div class="response-item">
  //           <div class="question">${fieldLabel}:</div>
  //           <div class="answer">${String(value)}</div>
  //         </div>
  //       `;
  //     });
  //   }

  //   content += `
  //       </body>
  //     </html>
  //   `;

  //   printWindow.document.write(content);
  //   printWindow.document.close();
  //   printWindow.focus();
  //   printWindow.print();
  // };

  // --- Upload Photo Handler ---
  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0 || !patientId) return;

    await uploadFiles(Array.from(files));
  };

  // New method for handling multiple file uploads
  const uploadFiles = async (files: File[]) => {
    if (files.length === 0 || !patientId) return;

    setIsUploading(true);
    const uploadPromises = [];
    const failedUploads: string[] = [];

    try {
      // Process each file in parallel
      for (const file of files) {
        uploadPromises.push(
          supabaseService.uploadPatientPhoto(patientId, file)
            .then(newPhoto => {
              if (newPhoto) {
                return newPhoto;
              } else {
                failedUploads.push(file.name);
                return null;
              }
            })
            .catch(error => {
              console.error(`Error uploading photo ${file.name}:`, error);
              failedUploads.push(file.name);
              return null;
            })
        );
      }

      const results = await Promise.all(uploadPromises);
      const successfulUploads = results.filter(Boolean) as PatientPhoto[];

      // Update state with new photos
      if (successfulUploads.length > 0) {
        setPatientPhotos(prev => [...successfulUploads, ...prev]);
        
        // Success message
        if (successfulUploads.length === files.length) {
          toast({ 
            title: "Succès", 
            description: files.length === 1 
              ? "Photo téléversée." 
              : `${files.length} photos téléversées.`
          });
        } else {
          toast({ 
            title: "Téléversement partiel", 
            description: `${successfulUploads.length} sur ${files.length} photos téléversées.`,
            variant: "default"
          });
        }
      }

      // Show error if some uploads failed
      if (failedUploads.length > 0) {
        toast({
          title: "Erreur Téléversement",
          description: failedUploads.length === 1
            ? `Impossible de téléverser ${failedUploads[0]}.`
            : `Impossible de téléverser ${failedUploads.length} photos.`,
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Error in upload process:", error);
      toast({
        title: "Erreur Téléversement",
        description: error instanceof Error ? error.message : "Impossible de téléverser les photos.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  // New handlers for drag and drop
  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    
    // Only set isDragging to false if we're leaving the dropzone entirely
    // and not just moving between child elements
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX;
    const y = e.clientY;
    
    if (
      x < rect.left || 
      x >= rect.right || 
      y < rect.top || 
      y >= rect.bottom
    ) {
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      // Filter for image files only
      const imageFiles = Array.from(e.dataTransfer.files).filter(
        file => file.type.startsWith('image/')
      );
      
      if (imageFiles.length === 0) {
        toast({
          title: "Type de fichier non supporté",
          description: "Veuillez téléverser uniquement des images.",
          variant: "destructive",
        });
        return;
      }
      
      uploadFiles(imageFiles);
    }
  };

  // --- Delete Photo Handler ---
  const handleDeletePhoto = async (photoId: string) => {
     if (!patientId || !confirm("Êtes-vous sûr de vouloir supprimer cette photo ?")) return;

     // Optimistic UI: Remove immediately
     const originalPhotos = [...patientPhotos];
     setPatientPhotos(prev => prev.filter(p => p.id !== photoId));

     try {
        // Assumes deletePatientPhoto handles storage deletion and DB record removal
        await supabaseService.deletePatientPhoto(patientId, photoId);
        toast({ title: "Succès", description: "Photo supprimée." });
     } catch (error) {
        console.error("Error deleting photo:", error);
        toast({
          title: "Erreur Suppression",
          description: "Impossible de supprimer la photo.",
          variant: "destructive",
        });
        // Revert if error
        setPatientPhotos(originalPhotos);
     }
  };

  // --- Download Photo Handler ---
  const handleDownloadPhoto = async (photo: PatientPhoto) => {
     try {
        // Option 1: If URL is already a direct download link (less likely with signed URLs)
        // window.open(photo.url, '_blank'); 

        // Option 2: Assume URL is displayable, fetch blob and create download link
        const response = await fetch(photo.url);
        if (!response.ok) throw new Error('Failed to fetch photo');
        const blob = await response.blob();
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = photo.name || 'patient-photo.jpg'; // Use original filename or default
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl); // Clean up

     } catch (error) {
        console.error("Error downloading photo:", error);
        toast({
          title: "Erreur Téléchargement",
          description: "Impossible de télécharger la photo.",
          variant: "destructive",
        });
     }
  };

  // --- Preview Modal Handlers ---
  const openPreview = (url: string) => {
    setSelectedPhotoUrl(url);
    setIsPreviewOpen(true);
  };
  const closePreview = () => {
    setIsPreviewOpen(false);
    setSelectedPhotoUrl(null);
  };

  const handlePersonalInfoChange = (field: keyof Patient, value: string) => {
    setEditablePatientData(prev => ({ ...prev, [field]: value }));
  };

  const handleSavePersonalInfo = async () => {
    if (!patientId || !patient) return;
    try {
      // Generate name from first_name and last_name if they exist
      let updatedFields: Partial<Patient> = { ...editablePatientData };
      if (updatedFields.first_name && updatedFields.last_name) {
        updatedFields.name = `${updatedFields.first_name} ${updatedFields.last_name}`;
      }
      
      // Include notes in the update
      updatedFields.notes = editableNotes;
      
      // Optimistically update UI
      const updatedPatient = { ...patient, ...updatedFields };
      setPatient(updatedPatient);
      
      await supabaseService.updatePatient(patientId, updatedFields);
      setIsEditingPersonalInfo(false);
      toast({
        title: "Informations sauvegardées",
        description: "Les informations du patient ont été mises à jour avec succès.",
      });
    } catch (error) {
      console.error("Error updating patient info:", error);
      toast({
        title: "Erreur",
        description: "Impossible de mettre à jour les informations du patient.",
        variant: "destructive",
      });
      // Revert optimistic update if error
      const originalPatientData = await supabaseService.getPatient(patientId) as Patient;
      setPatient(originalPatientData);
      setEditablePatientData({
        name: originalPatientData?.name,
        first_name: originalPatientData?.first_name,
        last_name: originalPatientData?.last_name,
        email: originalPatientData?.email,
        phone: originalPatientData?.phone,
        gender: originalPatientData?.gender as Patient['gender'],
        address: originalPatientData?.address,
      });
      setEditableNotes(originalPatientData?.notes);
    }
  };

  const handleSaveMedicalHistory = async () => {
    if (!patientId || !patient) return;
    
    setIsSavingMedicalHistory(true);
    try {
      const updatedFields: Partial<Patient> = {
        medical_history: editableMedicalHistory
      };
      
      await supabaseService.updatePatient(patientId, updatedFields);
      
      // Update UI after successful save
      const updatedPatient = { ...patient, ...updatedFields };
      setPatient(updatedPatient as Patient);
      
      toast({ title: "Succès", description: "Antécédents médicaux mis à jour." });
      setIsEditingMedicalHistory(false);
    } catch (error) {
      console.error("Error updating medical history:", error);
      toast({ title: "Erreur", description: "Impossible de mettre à jour les antécédents médicaux.", variant: "destructive" });
      // Revert editable field on error
      setEditableMedicalHistory(patient?.medical_history);
    } finally {
      setIsSavingMedicalHistory(false);
    }
  };

  // Profile picture upload handler
  const handleProfilePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !patientId) return;

    setIsUploading(true);
    try {
      // Use the existing photo upload service
      const newPhoto = await supabaseService.uploadPatientPhoto(patientId, file);
      if (newPhoto) {
        // Add the new photo to the beginning of the list
        setPatientPhotos(prev => [newPhoto, ...prev]);
        
        // Use the first photo as the profile picture (update UI)
        if (patient) {
          setPatient({
            ...patient,
            profile_photo_url: newPhoto.url
          });
        }
        
        toast({ title: "Succès", description: "Photo de profil téléversée." });
      } else {
        throw new Error("Upload function did not return photo data.");
      }
    } catch (error) {
      console.error("Error uploading profile photo:", error);
      toast({
        title: "Erreur Téléversement",
        description: error instanceof Error ? error.message : "Impossible de téléverser la photo de profil.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
      // Reset file input
      if (event.target.files) {
        event.target.value = "";
      }
    }
  };

  // Add a function to handle viewing questionnaire responses - Hidden for now
  // const handleViewQuestionnaire = async (response: QuestionnaireResponse) => {
  //   setViewingQuestionnaire(response);
  //   setIsQuestionnaireModalOpen(true);
  //   
  //   // Optionally fetch the full template to get the schema with field labels
  //   if (response.template_id) {
  //     try {
  //       const template = await supabaseService.getQuestionnaireTemplate(response.template_id);
  //       if (template && template.schema) {
  //         // Update the response with the full template data
  //         setViewingQuestionnaire(prev => prev ? {
  //           ...prev,
  //           questionnaire_templates: template
  //         } : response);
  //       }
  //     } catch (err) {
  //       console.error("Error fetching full questionnaire template:", err);
  //     }
  //   }
  // };

  // Add a function to close the questionnaire modal - Hidden for now
  // const handleCloseQuestionnaireModal = () => {
  //   setIsQuestionnaireModalOpen(false);
  //   setViewingQuestionnaire(null);
  // };

  // Render the questionnaire response modal - Hidden for now
  // const renderQuestionnaireResponseModal = () => (
  //   <BlurredDialog open={isQuestionnaireModalOpen} onOpenChange={setIsQuestionnaireModalOpen}>
  //     <DialogContent className="sm:max-w-lg">
  //       <DialogHeader>
  //         <DialogTitle>
  //           {viewingQuestionnaire?.questionnaire_templates?.name || "Questionnaire"}
  //         </DialogTitle>
  //         <DialogDescription>
  //           Rempli le {viewingQuestionnaire ? new Date(viewingQuestionnaire.submitted_at).toLocaleString('fr-FR') : ''}
  //         </DialogDescription>
  //       </DialogHeader>
  //       <div className="max-h-[60vh] overflow-y-auto p-6 space-y-4">
  //         {viewingQuestionnaire?.response_data && typeof viewingQuestionnaire.response_data === 'object' ? 
  //           Object.entries(viewingQuestionnaire.response_data as Record<string, any>).map(([key, value]) => {
  //             // Skip technical fields
  //             if (['id', 'template_id', 'patient_id', 'consultation_id', 'submitted_at'].includes(key)) {
  //               return null;
  //             }

  //             // Skip if value is an object
  //             if (typeof value === 'object') {
  //               return null;
  //             }

  //             // Try to get field label from schema if available
  //             let fieldLabel = key;
  //             try {
  //               const schema = viewingQuestionnaire.questionnaire_templates?.schema as any;
  //               if (schema?.properties?.[key]?.title) {
  //                 fieldLabel = schema.properties[key].title;
  //               }
  //             } catch (e) {
  //               // Fallback to using the key if schema parsing fails
  //             }
              
  //             return (
  //               <div key={key} className="border-b pb-3">
  //                 <div className="font-medium text-sm text-muted-foreground mb-1">{fieldLabel}</div>
  //                 <div className="text-base">{String(value)}</div>
  //               </div>
  //             );
  //           })
  //           : (
  //             <div className="text-center py-4 text-muted-foreground">
  //               Aucune donnée de réponse disponible
  //             </div>
  //           )
  //         }
  //       </div>
  //     </DialogContent>
  //   </BlurredDialog>
  // );

  // Select a photo as "before" or "after"
  const selectBeforeAfterPhoto = (photo: PatientPhoto, type: 'before' | 'after') => {
    if (type === 'before') {
      setBeforePhoto(photo);
    } else {
      setAfterPhoto(photo);
    }
    
    // Update preview after selection is made
    if (type === 'before' && afterPhoto) {
      // If selecting before photo and after is already selected
      setTimeout(() => updatePreview(photo, afterPhoto), 50);
    } else if (type === 'after' && beforePhoto) {
      // If selecting after photo and before is already selected
      setTimeout(() => updatePreview(beforePhoto, photo), 50);
    }
  };
  
  // New function to update preview canvas
  const updatePreview = async (before: PatientPhoto, after: PatientPhoto) => {
    if (!beforeAfterCanvasRef.current) return;
    
    try {
      const canvas = beforeAfterCanvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error("Could not get canvas context");

      // Load both images
      const [beforeImg, afterImg] = await Promise.all([
        loadImage(before.url),
        loadImage(after.url)
      ]);

      // Calculate dimensions while maintaining aspect ratios
      const MAX_HEIGHT = 300; // Reasonable height for the preview
      const MAX_SINGLE_WIDTH = 400; // Max width for a single image
      
      // Calculate scaled dimensions
      let beforeWidth = beforeImg.width;
      let beforeHeight = beforeImg.height;
      let afterWidth = afterImg.width;
      let afterHeight = afterImg.height;
      
      // Scale down large images
      const beforeAspect = beforeWidth / beforeHeight;
      const afterAspect = afterWidth / afterHeight;
      
      // Scale heights to be the same
      if (beforeHeight > MAX_HEIGHT) {
        beforeHeight = MAX_HEIGHT;
        beforeWidth = beforeHeight * beforeAspect;
      }
      
      if (afterHeight > MAX_HEIGHT) {
        afterHeight = MAX_HEIGHT;
        afterWidth = afterHeight * afterAspect;
      }
      
      // Further scale width if needed
      if (beforeWidth > MAX_SINGLE_WIDTH) {
        const scale = MAX_SINGLE_WIDTH / beforeWidth;
        beforeWidth = MAX_SINGLE_WIDTH;
        beforeHeight = beforeHeight * scale;
      }
      
      if (afterWidth > MAX_SINGLE_WIDTH) {
        const scale = MAX_SINGLE_WIDTH / afterWidth;
        afterWidth = MAX_SINGLE_WIDTH;
        afterHeight = afterHeight * scale;
      }
      
      // Make both images the same height for better presentation
      const commonHeight = Math.min(MAX_HEIGHT, beforeHeight, afterHeight);
      beforeWidth = beforeAspect * commonHeight;
      beforeHeight = commonHeight;
      afterWidth = afterAspect * commonHeight;
      afterHeight = commonHeight;
      
      // Set canvas dimensions
      const totalWidth = beforeWidth + afterWidth;
      canvas.width = totalWidth;
      canvas.height = commonHeight;
      
      // Clear canvas
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      // Draw images side by side
      ctx.drawImage(beforeImg, 0, 0, beforeWidth, beforeHeight);
      ctx.drawImage(afterImg, beforeWidth, 0, afterWidth, afterHeight);
      
      // Add "Avant" and "Après" labels
      ctx.font = 'bold 20px Arial';
      ctx.fillStyle = 'white';
      ctx.strokeStyle = 'black';
      ctx.lineWidth = 2;
      
      // Avant label
      ctx.textAlign = 'left';
      ctx.strokeText('AVANT', 10, 30);
      ctx.fillText('AVANT', 10, 30);
      
      // Après label
      ctx.textAlign = 'right';
      ctx.strokeText('APRÈS', canvas.width - 10, 30);
      ctx.fillText('APRÈS', canvas.width - 10, 30);
      
    } catch (err) {
      console.error("Error updating preview:", err);
    }
  };

  // Helper function to load an image and return a promise
  const loadImage = (src: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous"; // Important for canvas security
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
      img.src = src;
    });
  };

  // Modify the existing handleCreateBeforeAfter function to use the same approach
  const handleCreateBeforeAfter = async () => {
    if (!beforePhoto || !afterPhoto || !patientId || !beforeAfterCanvasRef.current) {
      toast({
        title: "Erreur",
        description: "Veuillez sélectionner une photo avant et une photo après.",
        variant: "destructive",
      });
      return;
    }

    setIsCreatingBeforeAfter(true);

    try {
      const canvas = beforeAfterCanvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error("Could not get canvas context");

      // Load both images
      const [beforeImg, afterImg] = await Promise.all([
        loadImage(beforePhoto.url),
        loadImage(afterPhoto.url)
      ]);

      // Calculate dimensions while maintaining aspect ratios
      const MAX_HEIGHT = 800; // Higher resolution for saved image
      const MAX_SINGLE_WIDTH = 800; // Max width for a single image
      
      // Calculate scaled dimensions
      let beforeWidth = beforeImg.width;
      let beforeHeight = beforeImg.height;
      let afterWidth = afterImg.width;
      let afterHeight = afterImg.height;
      
      // Scale down large images
      const beforeAspect = beforeWidth / beforeHeight;
      const afterAspect = afterWidth / afterHeight;
      
      // Scale heights to be the same
      if (beforeHeight > MAX_HEIGHT) {
        beforeHeight = MAX_HEIGHT;
        beforeWidth = beforeHeight * beforeAspect;
      }
      
      if (afterHeight > MAX_HEIGHT) {
        afterHeight = MAX_HEIGHT;
        afterWidth = afterHeight * afterAspect;
      }
      
      // Further scale width if needed
      if (beforeWidth > MAX_SINGLE_WIDTH) {
        const scale = MAX_SINGLE_WIDTH / beforeWidth;
        beforeWidth = MAX_SINGLE_WIDTH;
        beforeHeight = beforeHeight * scale;
      }
      
      if (afterWidth > MAX_SINGLE_WIDTH) {
        const scale = MAX_SINGLE_WIDTH / afterWidth;
        afterWidth = MAX_SINGLE_WIDTH;
        afterHeight = afterHeight * scale;
      }
      
      // Make both images the same height for better presentation
      const commonHeight = Math.min(MAX_HEIGHT, beforeHeight, afterHeight);
      beforeWidth = beforeAspect * commonHeight;
      beforeHeight = commonHeight;
      afterWidth = afterAspect * commonHeight;
      afterHeight = commonHeight;
      
      // Set canvas dimensions
      const totalWidth = beforeWidth + afterWidth;
      canvas.width = totalWidth;
      canvas.height = commonHeight;
      
      // Clear canvas
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      // Draw images side by side
      ctx.drawImage(beforeImg, 0, 0, beforeWidth, beforeHeight);
      ctx.drawImage(afterImg, beforeWidth, 0, afterWidth, afterHeight);
      
      // Add "Avant" and "Après" labels
      ctx.font = 'bold 28px Arial';
      ctx.fillStyle = 'white';
      ctx.strokeStyle = 'black';
      ctx.lineWidth = 3;
      
      // Avant label
      ctx.textAlign = 'left';
      ctx.strokeText('AVANT', 20, 40);
      ctx.fillText('AVANT', 20, 40);
      
      // Après label
      ctx.textAlign = 'right';
      ctx.strokeText('APRÈS', canvas.width - 20, 40);
      ctx.fillText('APRÈS', canvas.width - 20, 40);
      
      // Convert canvas to blob
      const blob = await new Promise<Blob>((resolve) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else throw new Error("Failed to create image blob");
        }, 'image/jpeg', 0.9);
      });
      
      // Create a file from the blob with descriptive name
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = new File([blob], `avant-apres-${timestamp}.jpg`, { type: 'image/jpeg' });
      
      // Upload the file using the existing service
      const newPhoto = await supabaseService.uploadPatientPhoto(patientId, file);
      
      // Add the new photo to the gallery
      if (newPhoto) {
        setPatientPhotos(prev => [newPhoto, ...prev]);
        toast({ 
          title: "Succès", 
          description: "Image avant/après créée et enregistrée."
        });
        // Reset selection and close modal
        resetBeforeAfterSelection();
        setIsBeforeAfterModalOpen(false);
      }
    } catch (err) {
      console.error("Error creating before/after image:", err);
      toast({
        title: "Erreur",
        description: err instanceof Error ? err.message : "Impossible de créer l'image avant/après.",
        variant: "destructive",
      });
    } finally {
      setIsCreatingBeforeAfter(false);
    }
  };

  // Reset the before/after selection and clear the canvas
  const resetBeforeAfterSelection = () => {
    setBeforePhoto(null);
    setAfterPhoto(null);
    
    // Clear the canvas
    if (beforeAfterCanvasRef.current) {
      const ctx = beforeAfterCanvasRef.current.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, beforeAfterCanvasRef.current.width, beforeAfterCanvasRef.current.height);
      }
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="w-full max-w-none space-y-6">
          <div className="flex justify-center items-center h-64">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!patient) {
    return (
      <Layout>
        <div className="w-full max-w-none space-y-6">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-900">Patient non trouvé</h1>
            <p className="mt-2 text-gray-600">Le patient demandé n'existe pas ou a été supprimé.</p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="w-full max-w-none space-y-6">
        {/* Patient Header */}
        <div className="flex items-start justify-between mb-6">
          <div className="flex items-center gap-4">
            <div className="relative">
              {patient.profile_photo_url ? (
                <Avatar className="h-16 w-16">
                  <img 
                    src={patient.profile_photo_url} 
                    alt={patient.name} 
                    className="h-full w-full object-cover" 
                  />
                  <AvatarFallback>{patient.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
              ) : (
                <Avatar className="h-16 w-16">
                  <AvatarFallback>{patient.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
              )}
              <Input 
                type="file" 
                accept="image/*" 
                id="profile-photo-upload" 
                className="hidden" 
                onChange={handleProfilePhotoUpload}
              />
              <label 
                htmlFor="profile-photo-upload" 
                className="absolute -bottom-2 -right-2 bg-primary text-white rounded-full p-1 cursor-pointer hover:bg-primary/90"
                title="Changer la photo de profil"
              >
                <Upload className="h-3.5 w-3.5" />
              </label>
            </div>
            <div>
              <h1 className="text-2xl font-bold">
                {patient.first_name && patient.last_name
                  ? `${patient.first_name} ${patient.last_name}`
                  : patient.name}
              </h1>
              <div className="flex items-center gap-2 text-sm text-gray-600 mt-1">
                <span>{patient.email}</span>
                {patient.phone && (
                  <>
                    <span>•</span>
                    <span>{patient.phone}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          
          {/* Delete Patient Button */}
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => setIsDeleteDialogOpen(true)}
              className="text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300 hover:text-red-700"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Supprimer Patient
            </Button>
          </div>
        </div>

        {/* Patient Information Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-medium">Informations personnelles</CardTitle>
              {isEditingPersonalInfo ? (
                <Button variant="ghost" size="sm" onClick={handleSavePersonalInfo}><Save className="h-4 w-4 mr-1" /> Enregistrer</Button>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setIsEditingPersonalInfo(true)}><Pencil className="h-4 w-4 mr-1" /> Modifier</Button>
              )}
            </CardHeader>
            <CardContent className="text-sm">
              <dl className="space-y-3">
                <div>
                  <dt className="text-gray-500">Prénom</dt>
                  {isEditingPersonalInfo ? (
                    <Input 
                      className="mt-1"
                      value={editablePatientData.first_name || patient.first_name || ''} 
                      onChange={(e) => handlePersonalInfoChange('first_name', e.target.value)} 
                    />
                  ) : (
                    <dd>{patient.first_name || 'Non renseigné'}</dd>
                  )}
                </div>
                <div>
                  <dt className="text-gray-500">Nom</dt>
                  {isEditingPersonalInfo ? (
                    <Input 
                      className="mt-1"
                      value={editablePatientData.last_name || patient.last_name || ''} 
                      onChange={(e) => handlePersonalInfoChange('last_name', e.target.value)} 
                    />
                  ) : (
                    <dd>{patient.last_name || 'Non renseigné'}</dd>
                  )}
                </div>
                <div>
                  <dt className="text-gray-500">Email</dt>
                  {isEditingPersonalInfo ? (
                    <Input 
                      className="mt-1"
                      type="email"
                      value={editablePatientData.email || ''} 
                      onChange={(e) => handlePersonalInfoChange('email', e.target.value)} 
                    />
                  ) : (
                    <dd>{patient.email}</dd>
                  )}
                </div>
                <div>
                  <dt className="text-gray-500">Téléphone</dt>
                  {isEditingPersonalInfo ? (
                    <Input 
                      className="mt-1"
                      type="tel"
                      value={editablePatientData.phone || ''} 
                      onChange={(e) => handlePersonalInfoChange('phone', e.target.value)} 
                    />
                  ) : (
                    <dd>{patient.phone || 'Non renseigné'}</dd>
                  )}
                </div>
                {patient.date_of_birth && (
                  <div>
                    <dt className="text-gray-500">Date de naissance</dt>
                    <dd>
                      {new Date(patient.date_of_birth).toLocaleDateString()}
                      {calculateAge(patient.date_of_birth) && (
                        <span className="ml-2 text-sm text-muted-foreground">
                          ({calculateAge(patient.date_of_birth)})
                        </span>
                      )}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-gray-500">Genre</dt>
                  {isEditingPersonalInfo ? (
                    <Select
                      value={editablePatientData.gender || patient.gender}
                      onValueChange={(value) => handlePersonalInfoChange('gender', value)}
                    >
                      <SelectTrigger className="mt-1">
                        <SelectValue placeholder="Sélectionner le genre" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="male">Homme</SelectItem>
                        <SelectItem value="female">Femme</SelectItem>
                        <SelectItem value="other">Autre</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <dd>{patient.gender === 'male' ? 'Homme' : patient.gender === 'female' ? 'Femme' : patient.gender === 'other' ? 'Autre' : 'Non renseigné'}</dd>
                  )}
                </div>
                <div>
                  <dt className="text-gray-500">Adresse</dt>
                  {isEditingPersonalInfo ? (
                    <Input 
                      className="mt-1"
                      value={editablePatientData.address || patient.address || ''} 
                      onChange={(e) => handlePersonalInfoChange('address', e.target.value)} 
                    />
                  ) : (
                    <dd>{patient.address || 'Non renseignée'}</dd>
                  )}
                </div>
                <div>
                  <dt className="text-gray-500">Notes</dt>
                  {isEditingPersonalInfo ? (
                    <Textarea
                      className="mt-1"
                      value={editableNotes || ''}
                      onChange={(e) => setEditableNotes(e.target.value)}
                      placeholder="Ajouter des notes ici..."
                    />
                  ) : (
                    <dd className="whitespace-pre-wrap">{editableNotes || patient?.notes || 'Aucune note'}</dd>
                  )}
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-medium">Antécédents médicaux</CardTitle>
              {isEditingMedicalHistory ? (
                <div className="flex gap-2">
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={() => {
                      setIsEditingMedicalHistory(false);
                      setEditableMedicalHistory(patient?.medical_history);
                    }}
                    disabled={isSavingMedicalHistory}
                  >
                    Annuler
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={handleSaveMedicalHistory}
                    disabled={isSavingMedicalHistory}
                  >
                    {isSavingMedicalHistory ? (
                      <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4 mr-1" />
                    )}
                    Enregistrer
                  </Button>
                </div>
              ) : (
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => {
                    setEditableMedicalHistory(patient?.medical_history);
                    setIsEditingMedicalHistory(true);
                  }}
                >
                  <Pencil className="h-4 w-4 mr-1" /> Modifier
                </Button>
              )}
            </CardHeader>
            <CardContent className="text-sm">
              {isEditingMedicalHistory ? (
                <Textarea 
                  value={editableMedicalHistory || patient.medical_history || ''} 
                  onChange={(e) => setEditableMedicalHistory(e.target.value)} 
                  rows={5}
                  placeholder="Détailler les antécédents médicaux..."
                />
              ) : patient.medical_history ? (
                <p className="whitespace-pre-wrap">{patient.medical_history}</p>
              ) : (
                <p className="text-gray-500">Aucun antécédent médical renseigné</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Statistiques</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <p className="text-2xl font-bold">{consultations.length}</p>
                  <p className="text-sm text-gray-500">Consultations</p>
                </div>
                <div>
                  <p className="text-2xl font-bold">{documents.length}</p>
                  <p className="text-sm text-gray-500">Documents</p>
                </div>
                {/* <div>
                  <p className="text-2xl font-bold">{questionnaireResponses.length}</p>
                  <p className="text-sm text-gray-500">Questionnaires</p>
                </div> */}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs for different sections */}
        <Tabs defaultValue={defaultTab} className="space-y-4">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="consultations">Consultations</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            {/* <TabsTrigger value="questionnaires">Questionnaires</TabsTrigger> */}
            <TabsTrigger value="photos">Photos</TabsTrigger>
            <TabsTrigger value="facture">Facture</TabsTrigger>
            <TabsTrigger value="email">Email</TabsTrigger>
          </TabsList>
          <Separator className="my-4" />

          <TabsContent value="consultations">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">Historique des consultations</h2>
              <Button 
                onClick={() => navigate(`/consultations/${patientId}`)}
              >
                <Plus className="mr-2 h-4 w-4" />
                Nouvelle consultation
              </Button>
            </div>
            {consultations.filter(c => c.status === 'completed' || (c.transcription && c.transcription.trim() !== '')).length > 0 ? (
              <div className="space-y-4">
                {consultations
                  .filter(c => c.status === 'completed' || (c.transcription && c.transcription.trim() !== ''))
                  .map((consultation) => (
                  <div key={consultation.id} className="border rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="font-medium">
                          {new Date(consultation.date).toLocaleDateString('fr-FR', {
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                          <Button
                            variant="ghost"
                            size="icon"
                            asChild
                            title="Voir détails"
                            className="h-10 w-10 bg-white hover:bg-primary/10 hover:shadow-md hover:scale-105 transition-all duration-300 border border-gray-200 hover:border-primary/30 shadow-sm"
                          >
                            <Link to={`/consultation/${consultation.id}`} state={{ referrer: 'patient-profile' }}>
                              <Info className="h-4 w-4 text-gray-700 hover:text-primary transition-colors" />
                              <span className="sr-only">Détails</span>
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            asChild
                            title="Continuer consultation"
                            className="h-10 w-10 bg-white hover:bg-primary/10 hover:shadow-md hover:scale-105 transition-all duration-300 border border-gray-200 hover:border-primary/30 shadow-sm"
                          >
                            <Link to={`/consultations/${patientId}?resume=${consultation.id}`}>
                              <Play className="h-4 w-4 text-gray-700 hover:text-primary transition-colors" />
                              <span className="sr-only">Continuer</span>
                            </Link>
                          </Button>
                      </div>
                    </div>
                    {consultation.transcription && (
                      <>
                        <Separator className="my-2" />
                        <p className="text-sm text-gray-600 line-clamp-2">{consultation.transcription}</p>
                      </>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-6 text-gray-500">
                <p>Aucune consultation terminée ou transcrite enregistrée</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="documents" style={{ height: 'auto', overflow: 'visible', maxHeight: 'none' }}>
            <div className="flex flex-row items-center justify-between mb-4">
              <div>
                <h2 className="text-xl font-semibold">Documents générés</h2>
              </div>
            </div>
            
            {documents.length > 0 ? (
              <div className="space-y-4" style={{ height: 'auto', overflow: 'visible' }}>
                {documents.map((document) => {
                  const consultation = consultations.find(c => c.id === document.consultation_id);
                  
                  return (
                    <div key={document.id} className="flex items-center justify-between border rounded-lg p-4 hover:bg-accent/5 transition-colors">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5">
                          <FileText className="h-5 w-5 text-blue-500" />
                        </div>
                        <div>
                          <p className="font-medium text-base">{cleanFilenameForDisplay(document.filename)}</p>
                          <div className="text-sm text-muted-foreground space-y-0.5">
                            {consultation && (
                              <p className="flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                Consultation du {new Date(consultation.date).toLocaleDateString('fr-FR')}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        {consultation && (
                          <Button
                            variant="ghost"
                            size="icon"
                            asChild
                            title="Voir consultation"
                            className="h-10 w-10 bg-white/50 hover:bg-primary/20 hover:shadow-md hover:scale-105 transition-all duration-300 border border-gray-200 hover:border-primary/30"
                          >
                            <Link to={`/consultation/${consultation.id}`}>
                              <Stethoscope className="h-4 w-4 text-gray-600 hover:text-primary transition-colors" />
                              <span className="sr-only">Consultation</span>
                            </Link>
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handlePrintDocument(document)}
                          title="Imprimer"
                          className="h-10 w-10 bg-white/50 hover:bg-primary/20 hover:shadow-md hover:scale-105 transition-all duration-300 border border-gray-200 hover:border-primary/30"
                        >
                          <Printer className="h-4 w-4 text-gray-600 hover:text-primary transition-colors" />
                          <span className="sr-only">Imprimer</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleViewDocument(document)}
                          title="Voir"
                          className="h-10 w-10 bg-white/50 hover:bg-primary/20 hover:shadow-md hover:scale-105 transition-all duration-300 border border-gray-200 hover:border-primary/30"
                        >
                          <Eye className="h-4 w-4 text-gray-600 hover:text-primary transition-colors" />
                          <span className="sr-only">Voir</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-12">
                <FileText className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
                <p className="text-muted-foreground">Aucun document généré</p>
              </div>
            )}
          </TabsContent>

          {/* <TabsContent value="questionnaires">
            <h2 className="text-xl font-semibold mb-4">Questionnaires remplis</h2>
            <p className="text-sm text-muted-foreground mb-4">Historique des questionnaires complétés par le patient</p>
            
            {questionnaireResponses.length > 0 ? (
              <div className="space-y-4">
                {questionnaireResponses.map((response) => (
                  <div key={response.id} className="flex items-center justify-between border rounded-lg p-4 hover:bg-accent/5 transition-colors">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5">
                        <ClipboardList className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="font-medium text-base">
                          {response.questionnaire_templates?.name || "Questionnaire"}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Rempli le {new Date(response.submitted_at).toLocaleDateString('fr-FR', {
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        onClick={() => handlePrintDocument(response)}
                        title="Imprimer"
                      >
                        <Printer className="h-4 w-4" />
                        <span className="sr-only">Imprimer</span>
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        onClick={() => handleViewQuestionnaire(response)} 
                        title="Voir les réponses"
                      >
                        <Eye className="h-4 w-4" />
                        <span className="sr-only">Voir les réponses</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12">
                <ClipboardList className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
                <p className="text-muted-foreground">Aucun questionnaire rempli</p>
              </div>
            )}
          </TabsContent> */}

          <TabsContent value="photos">
            <div className="flex flex-row items-center justify-between mb-4">
              <div>
                <h2 className="text-xl font-semibold">Photos du patient</h2>
              </div>
              <div className="flex gap-2">
                <Button 
                  variant="outline"
                  onClick={() => setIsBeforeAfterModalOpen(true)}
                  disabled={patientPhotos.length < 2}
                >
                  <ArrowLeftRight className="mr-2 h-4 w-4" />
                  Créer Avant/Après
                </Button>
                <Button 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                >
                  {isUploading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="mr-2 h-4 w-4" />
                  )}
                  Téléverser
                </Button>
                <Input 
                  ref={fileInputRef} 
                  type="file" 
                  className="hidden" 
                  accept="image/*" 
                  onChange={handlePhotoUpload} 
                  multiple
                />
              </div>
            </div>
            {isPhotosLoading ? (
              <div className="flex justify-center items-center py-12">
                 <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : patientPhotos.length > 0 ? (
              <div
                ref={dropzoneRef}
                className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 relative rounded-lg border-2 border-dashed p-4 transition-colors ${
                  isDragging ? 'border-primary bg-primary/5' : 'border-border'
                }`}
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                {/* Overlay with instructions when dragging */}
                {isDragging && (
                  <div className="absolute inset-0 bg-primary/10 rounded-lg flex flex-col items-center justify-center z-10">
                    <Upload className="h-12 w-12 text-primary mb-2" />
                    <p className="text-primary font-medium text-lg">Déposer vos photos ici</p>
                    <p className="text-muted-foreground text-sm">Formats supportés: JPG, PNG, GIF, etc.</p>
                  </div>
                )}
                
                {patientPhotos.map((photo) => (
                  <div key={photo.id} className="relative group aspect-square border rounded-md overflow-hidden">
                    <img 
                      src={photo.url} 
                      alt={`Photo patient ${photo.name}`} 
                      className="object-cover w-full h-full transition-transform group-hover:scale-105"
                    />
                    {/* Overlay with actions on hover */} 
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      <div className="flex gap-2">
                        <Button variant="ghost" size="icon" title="Voir" onClick={() => openPreview(photo.url)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Télécharger" onClick={() => handleDownloadPhoto(photo)}>
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button variant="destructive" size="icon" title="Supprimer" onClick={() => handleDeletePhoto(photo.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    {/* Optional: Display filename or date subtly */}
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/50 to-transparent p-1.5">
                      <p className="text-xs text-white truncate" title={photo.name}>{photo.name}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div 
                ref={dropzoneRef}
                className={`text-center border-2 border-dashed rounded-lg p-12 transition-colors ${
                  isDragging ? 'border-primary bg-primary/5' : 'border-border'
                }`}
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                {isDragging ? (
                  <>
                    <Upload className="mx-auto h-12 w-12 text-primary mb-4" />
                    <p className="text-primary font-medium">Déposer vos photos ici</p>
                    <p className="text-sm text-muted-foreground mt-1">Formats supportés: JPG, PNG, GIF, etc.</p>
                  </>
                ) : (
                  <>
                    <ImageIcon className="mx-auto h-12 w-12 mb-4 text-muted-foreground" />
                    <p className="text-muted-foreground">Aucune photo téléversée pour ce patient.</p>
                    <p className="text-sm text-muted-foreground mt-1">Glissez-déposez vos images ou utilisez le bouton ci-dessous</p>
                    <Button 
                      variant="outline"
                      className="mt-4"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                    >
                      <Upload className="mr-2 h-4 w-4" />
                      Téléverser des photos
                    </Button>
                  </>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="facture">
            {patient && (
              <PatientInvoices 
                patientId={patient.id}
                patientName={patient.first_name && patient.last_name 
                  ? `${patient.first_name} ${patient.last_name}`
                  : patient.name}
                patientAddress={patient.address}
                patientEmail={patient.email}
              />
            )}
          </TabsContent>

          <TabsContent value="email">
            {/* Replace the loading placeholder with the PatientEmails component */}
            {patient && (
              <PatientEmails 
                patientEmail={patient.email} 
                patientName={patient.first_name && patient.last_name 
                  ? `${patient.first_name} ${patient.last_name}`
                  : patient.name}
              />
            )}
          </TabsContent>
        </Tabs>

        {/* --- Photo Preview Modal --- */}
        <BlurredDialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
          <DialogContent className="max-w-3xl p-0">
            <VisuallyHidden asChild>
              <DialogTitle>Aperçu de la photo du patient</DialogTitle>
            </VisuallyHidden>
            <VisuallyHidden asChild>
               <DialogDescription>Affiche une version agrandie de la photo sélectionnée.</DialogDescription>
            </VisuallyHidden>
            <DialogHeader className="absolute top-2 right-2 z-10">
               <DialogClose asChild>
                   <Button variant="ghost" size="icon" className="rounded-full bg-black/30 hover:bg-black/50 text-white hover:text-white">
                      <X className="h-4 w-4" />
                   </Button>
               </DialogClose>
            </DialogHeader>
            {selectedPhotoUrl && (
              <img src={selectedPhotoUrl} alt="Aperçu photo patient" className="w-full h-auto max-h-[80vh] object-contain" />
            )}
          </DialogContent>
        </BlurredDialog>

        {/* Before/After Modal */}
        <BlurredDialog open={isBeforeAfterModalOpen} onOpenChange={setIsBeforeAfterModalOpen}>
          <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Créer une comparaison Avant/Après</DialogTitle>
              <DialogDescription>
                Sélectionnez une photo "Avant" et une photo "Après" pour créer une comparaison.
              </DialogDescription>
            </DialogHeader>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-4">
              {/* Before photo selection */}
              <div className="space-y-3">
                <h3 className="font-medium text-center">Photo "Avant"</h3>
                {beforePhoto ? (
                  <div className="relative aspect-square border rounded-md overflow-hidden">
                    <img 
                      src={beforePhoto.url} 
                      alt="Photo avant" 
                      className="object-cover w-full h-full"
                    />
                    <Button 
                      variant="destructive" 
                      size="icon"
                      className="absolute top-2 right-2"
                      onClick={() => setBeforePhoto(null)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <div className="flex justify-center items-center aspect-square border border-dashed rounded-md bg-muted/20">
                    <p className="text-muted-foreground text-sm">Sélectionnez une photo "Avant"</p>
                  </div>
                )}
              </div>
              
              {/* After photo selection */}
              <div className="space-y-3">
                <h3 className="font-medium text-center">Photo "Après"</h3>
                {afterPhoto ? (
                  <div className="relative aspect-square border rounded-md overflow-hidden">
                    <img 
                      src={afterPhoto.url} 
                      alt="Photo après" 
                      className="object-cover w-full h-full"
                    />
                    <Button 
                      variant="destructive" 
                      size="icon"
                      className="absolute top-2 right-2"
                      onClick={() => setAfterPhoto(null)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <div className="flex justify-center items-center aspect-square border border-dashed rounded-md bg-muted/20">
                    <p className="text-muted-foreground text-sm">Sélectionnez une photo "Après"</p>
                  </div>
                )}
              </div>
            </div>
            
            {/* Preview of the combined image */}
            {beforePhoto && afterPhoto && (
              <div className="mt-2 border rounded-md p-4">
                <h3 className="font-medium mb-2 text-center">Aperçu</h3>
                <div className="flex justify-center">
                  <canvas 
                    ref={beforeAfterCanvasRef} 
                    className="max-w-full max-h-[250px] rounded-md border shadow-sm"
                  ></canvas>
                </div>
              </div>
            )}
            
            {/* Photo grid for selection */}
            <div className="mt-4 max-h-60 overflow-y-auto border rounded-md p-2">
              <h3 className="font-medium mb-2">Photos du patient</h3>
              <div className="grid grid-cols-4 gap-2">
                {patientPhotos.map((photo) => (
                  <div 
                    key={photo.id} 
                    className={`relative aspect-square border rounded-md overflow-hidden cursor-pointer hover:opacity-90 transition-opacity ${
                      beforePhoto?.id === photo.id || afterPhoto?.id === photo.id ? 'ring-2 ring-primary' : ''
                    }`}
                  >
                    <img 
                      src={photo.url} 
                      alt={photo.name} 
                      className="object-cover w-full h-full"
                    />
                    <div className="absolute inset-0 flex justify-center items-center gap-2 opacity-0 hover:opacity-100 bg-black/30 transition-opacity">
                      <Button 
                        variant="secondary" 
                        size="sm"
                        onClick={() => selectBeforeAfterPhoto(photo, 'before')}
                        disabled={afterPhoto?.id === photo.id}
                      >
                        Avant
                      </Button>
                      <Button 
                        variant="secondary" 
                        size="sm"
                        onClick={() => selectBeforeAfterPhoto(photo, 'after')}
                        disabled={beforePhoto?.id === photo.id}
                      >
                        Après
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            
            <DialogFooter className="gap-2 sm:gap-0 mt-4">
              <Button 
                type="button" 
                variant="secondary" 
                onClick={resetBeforeAfterSelection}
              >
                Recommencer
              </Button>
              <Button 
                type="button" 
                onClick={handleCreateBeforeAfter}
                disabled={!beforePhoto || !afterPhoto || isCreatingBeforeAfter}
              >
                {isCreatingBeforeAfter ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                Enregistrer
              </Button>
            </DialogFooter>
          </DialogContent>
        </BlurredDialog>

        {/* Document Viewer Modal for documents */}
        <DocumentViewerModal 
          document={viewingDocument as any}
          isOpen={isViewerOpen}
          onClose={() => {
            setIsViewerOpen(false);
            setViewingDocument(null);
          }}
        />

        {/* renderQuestionnaireResponseModal() - Hidden for now */}

        {/* Delete Patient Confirmation Dialog */}
        <BlurredDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Confirmer la suppression</DialogTitle>
              <DialogDescription>
                Êtes-vous sûr de vouloir supprimer ce patient ? Cette action est irréversible.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
                Annuler
              </Button>
              <Button variant="destructive" onClick={handleDeletePatient}>
                Supprimer Patient
              </Button>
            </DialogFooter>
          </DialogContent>
        </BlurredDialog>
      </div>
    </Layout>
  );
} 