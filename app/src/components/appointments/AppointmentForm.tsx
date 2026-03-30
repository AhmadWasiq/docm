import React, { useState, useEffect } from "react";
import { format, addMinutes } from "date-fns";
import { fr } from "date-fns/locale";
import { CalendarIcon, Clock, AlertCircle, Check, ChevronsUpDown, Info, Loader2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "@/hooks/use-toast";
import googleCalendarService from "@/services/api/googleCalendarService";
import gmailService from "@/services/api/gmailService";
import { supabase } from "@/integrations/supabase/client";
import supabaseService from "@/services/api/supabaseService";
import Combobox, { ComboboxOption } from "@/components/ui/combobox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import AppointmentTypesService from "@/services/appointmentTypesService";
import { AppointmentType } from "@/types/appointmentTypes";

// Define Google Calendar specific status type
type GoogleCalendarEventStatus = 'confirmed' | 'cancelled' | 'tentative';

// Assuming Appointment type can be imported from AppointmentList or defined here similarly
// For now, let's define a local version for clarity, ensure it matches the one in AppointmentList eventually
interface AppointmentForForm {
  id: string;
  patient_id?: string;
  patientName: string; 
  email?: string;
  phoneNumber?: string;
  type?: string; 
  date: Date; 
  duration?: number;
  status: "pending" | "confirmed" | "cancelled" | "completed" | "rescheduled"; 
  notes?: string;
  google_event_id?: string;
}

// Add Duration options
const DURATION_OPTIONS = [
  { value: "15", label: "15 min" },
  { value: "30", label: "30 min" },
  { value: "45", label: "45 min" },
  { value: "60", label: "60 min" },
  { value: "75", label: "75 min" },
  { value: "90", label: "90 min" },
  { value: "120", label: "120 min" },
];

// Time slots
const TIME_SLOTS = [
  "08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30",
  "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30",
  "16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00"
];

// Form schema - made more permissive, validation logic handled in submit
const formSchema = z.object({
  patient_id: z.string().optional(), // Will hold the ID of the selected existing patient
  patientName: z.string().optional(), // Keep for backward compatibility
  // Made optional here, will validate in submit function based on mode
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  email: z.string().email({ message: "Adresse e-mail invalide" }).optional().or(z.literal("")),
  phoneNumber: z.string().min(10, { message: "Numéro de téléphone invalide" }).optional().or(z.literal("")),
  appointmentTypeId: z.string().min(1, { message: "Le type de rendez-vous est requis" }),
  date: z.date({ required_error: "La date est requise" }),
  time: z.string({ required_error: "L\'heure est requise" }),
  duration: z.string({ required_error: "La durée est requise" }), // Stays as string from select, will parse to int
  notes: z.string().max(1000, { message: "Les notes ne peuvent pas dépasser 1000 caractères" }).optional().or(z.literal("")),
  sendReminderEmail: z.boolean().default(true),
});

type AppointmentFormValues = z.infer<typeof formSchema>;

interface AppointmentFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAppointmentCreated?: () => void; // Prop to notify parent of save
  selectedDate?: Date;
  appointmentId?: string; // For editing existing appointment
  isConnected: boolean | null; // Re-added isConnected prop
}

const TEMPLATE_NAME_APPOINTMENT_REMINDER = "Rappel de Rendez-vous Automatique";

// Placeholder replacement utility function
function replacePlaceholders(templateString: string, values: Record<string, string | undefined>): string {
  let result = templateString;
  // Handle simple placeholders like {patientName}
  for (const key in values) {
    if (values[key] !== undefined) {
      result = result.replace(new RegExp(`{${key}}`, 'g'), values[key]!);
    }
  }
  // Handle conditional block for appointmentNotes
  if (values.appointmentNotes && values.appointmentNotes.trim() !== '') {
    result = result.replace(/{hasAppointmentNotesStart}([^]*?){hasAppointmentNotesEnd}/g, '$1');
  } else {
    result = result.replace(/{hasAppointmentNotesStart}[^]*?{hasAppointmentNotesEnd}/g, '');
  }
  return result;
}

function AppointmentForm({ 
  open, 
  onOpenChange, 
  selectedDate, 
  onAppointmentCreated,
  appointmentId, // For editing
  isConnected // Re-added to destructuring
}: AppointmentFormProps) {
  console.log("--- AppointmentForm component mounted/rendered ---");
  const [isCreatingOrUpdating, setIsCreatingOrUpdating] = useState(false); // Renamed from isCreating
  const [patientOptions, setPatientOptions] = useState<ComboboxOption[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(false);
  const [patientEntryMode, setPatientEntryMode] = useState<'search' | 'manual'>('search');
  const [isExistingPatientSelected, setIsExistingPatientSelected] = useState(false);
  const [selectedPatientName, setSelectedPatientName] = useState<string | undefined>(undefined);
  
  // Appointment types state
  const [appointmentTypes, setAppointmentTypes] = useState<AppointmentType[]>([]);
  const [isLoadingAppointmentTypes, setIsLoadingAppointmentTypes] = useState(false);
  
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<AppointmentForForm | null>(null);
  const [currentAppointmentStatus, setCurrentAppointmentStatus] = useState<AppointmentForForm['status']>('pending');

  // Get the current authenticated user
  const { user } = useAuth();

  // Initialize form with default values
  const form = useForm<AppointmentFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      patient_id: undefined,
      patientName: "",
      first_name: "",
      last_name: "",
      email: "",
      phoneNumber: "",
      appointmentTypeId: "",
      date: selectedDate || new Date(),
      time: "10:00",
      duration: "60", // Default duration
      notes: "",
      sendReminderEmail: true,
    },
  });
  
  // Effect to load appointment data if appointmentId is provided (Edit Mode)
  useEffect(() => {
    if (appointmentId && open) {
      setIsEditMode(true);
      const fetchAppointmentDetails = async () => {
        setIsCreatingOrUpdating(true); // Show loading state
        try {
          const { data: apptData, error } = await supabase
            .from('appointments')
            .select(`
              *, 
              patients (id, name, email, phone)
            `)
            .eq('id', appointmentId)
            .single();

          if (error) throw error;

          if (apptData) {
            // Create a type-safe patientDetails object from the query result 
            const patientDetails = {
              ...apptData.patients,
              // We know these fields exist in the database but might not be in the TypeScript types yet
              first_name: '',
              last_name: ''
            };
            
            // Get the patient details separately to include first_name and last_name
            try {
              const { data: patientData } = await supabase
                .from('patients')
                .select('first_name, last_name')
                .eq('id', apptData.patient_id)
                .single();
                
              if (patientData) {
                patientDetails.first_name = patientData.first_name || '';
                patientDetails.last_name = patientData.last_name || '';
              }
            } catch (err) {
              console.error("Error fetching patient details:", err);
              // Continue with empty first/last name
            }
            
            setEditingAppointment({
                ...apptData,
                patientName: apptData.patients?.name || '', // Populate patientName from related patient
                email: apptData.patients?.email || '',
                phoneNumber: apptData.patients?.phone || '',
                type: apptData.appointment_type,
                date: new Date(apptData.appointment_datetime),
                duration: apptData.duration_minutes,
                // status: apptData.status, // Status is not directly edited in this form typically
            } as AppointmentForForm); // Added type assertion
            
            setCurrentAppointmentStatus(apptData.status as AppointmentForForm['status'] || 'pending'); // Set current status in edit mode
            
            // Populate form
            form.reset({
              patient_id: apptData.patient_id || undefined,
              patientName: apptData.patients?.name || '',
              first_name: patientDetails.first_name,
              last_name: patientDetails.last_name,
              email: apptData.patients?.email || '',
              phoneNumber: apptData.patients?.phone || '',
              appointmentTypeId: apptData.appointment_type_id || '',
              date: new Date(apptData.appointment_datetime),
              time: format(new Date(apptData.appointment_datetime), "HH:mm"),
              duration: apptData.duration_minutes?.toString() || "60",
              notes: apptData.notes || "",
              sendReminderEmail: true, // Default or load if stored
            });
            setPatientEntryMode('manual'); // Switch to manual for editing, patient details are loaded
            setIsExistingPatientSelected(!!apptData.patient_id);
            setSelectedPatientName(apptData.patients?.name);
          }
        } catch (err: any) {
          console.error("Error fetching appointment for edit:", err);
          toast({ title: "Erreur", description: "Impossible de charger les détails du rendez-vous.", variant: "destructive" });
          onOpenChange(false); // Close modal on error
        } finally {
          setIsCreatingOrUpdating(false);
        }
      };
      fetchAppointmentDetails();
    } else {
      setIsEditMode(false);
      setEditingAppointment(null);
      // Reset form for create mode when dialog opens (if not already handled by existing useEffect)
      // This logic might be redundant if the other useEffect for 'open' handles reset well.
      if (open) {
        form.reset({
            patient_id: undefined,
            patientName: "",
            first_name: "",
            last_name: "",
            email: "",
            phoneNumber: "",
            appointmentTypeId: "",
            date: selectedDate || new Date(),
            time: "10:00", 
            duration: "60",
            notes: "",
            sendReminderEmail: true,
        });
        if (selectedDate) {
            const hour = selectedDate.getHours();
            if (hour >= 8 && hour <= 19) {
                const minutes = selectedDate.getMinutes() < 30 ? "00" : "30";
                form.setValue("time", `${String(hour).padStart(2, '0')}:${minutes}`);
            }
        }
        setCurrentAppointmentStatus('pending');
        setPatientEntryMode('search');
        setIsExistingPatientSelected(false);
        setSelectedPatientName(undefined);
      }
    }
  }, [appointmentId, open, form, selectedDate, onOpenChange]);

  // Effect to clear errors when switching between patient entry modes
  useEffect(() => {
    // Clear any existing validation errors when switching modes
    form.clearErrors();
  }, [patientEntryMode, form]);

  // Effect to fetch appointment types when modal opens
  useEffect(() => {
    if (open) {
      const fetchAppointmentTypes = async () => {
        try {
          setIsLoadingAppointmentTypes(true);
          const types = await AppointmentTypesService.getAppointmentTypes();
          setAppointmentTypes(types);
          
          // If no appointment type is selected and we have types, select the first one
          if (!form.getValues('appointmentTypeId') && types.length > 0) {
            const firstType = types[0];
            form.setValue('appointmentTypeId', firstType.id);
            form.setValue('duration', firstType.duration_minutes.toString());
          }
        } catch (error) {
          console.error('Error fetching appointment types:', error);
          toast({
            title: 'Erreur',
            description: 'Impossible de charger les types de rendez-vous.',
            variant: 'destructive',
          });
        } finally {
          setIsLoadingAppointmentTypes(false);
        }
      };

      fetchAppointmentTypes();
    }
  }, [open, form, toast]);

  // Effect to update duration when appointment type changes
  useEffect(() => {
    const subscription = form.watch((value, { name }) => {
      if (name === 'appointmentTypeId' && value.appointmentTypeId) {
        const selectedType = appointmentTypes.find(t => t.id === value.appointmentTypeId);
        if (selectedType) {
          form.setValue('duration', selectedType.duration_minutes.toString());
        }
      }
    });
    return () => subscription.unsubscribe();
  }, [form, appointmentTypes]);

  // Effect to fetch patients when the modal opens
  useEffect(() => {
    console.log("--- AppointmentForm: useEffect for fetching patients, open state:", open);
    if (open && patientEntryMode === 'search') {
      const fetchPatients = async () => {
        console.log("--- AppointmentForm: fetchPatients called ---");
        setLoadingPatients(true);
        
        if (!user) {
          setPatientOptions([]);
          setLoadingPatients(false);
          return;
        }
        
        try {
          const { data, error } = await supabase
            .from('patients')
            .select('id, name, email, phone') // Assuming correct columns
            .eq('user_id', user.id) // 🔒 CRITICAL: Filter by authenticated user
            .is('deleted_at', null) // Filter out deleted patients
            .order('name', { ascending: true });

          if (error) {
            throw error;
          }

          const options = (data || []).map(p => ({
            value: p.id, // Use patient ID as the value
            label: p.name || 'Unnamed Patient', // Display name as the label
            email: p.email || undefined,
            phone: p.phone || undefined
          }));
          setPatientOptions(options);

        } catch (error: any) {
          console.error("Error fetching patients:", error);
          toast({ title: "Erreur", description: "Impossible de charger la liste des patients.", variant: "destructive" });
          setPatientOptions([]); // Set empty options on error
        } finally {
          setLoadingPatients(false);
        }
      };
      fetchPatients();
    }
    // Clear options if switching away from search mode
    if (patientEntryMode !== 'search') {
      setPatientOptions([]);
    }
  }, [open, patientEntryMode, user]); // 🔒 Add user to dependencies

  // Reset form when dialog opens or closes
  useEffect(() => {
    if (open) {
      if (!appointmentId) { // Only reset for new appointments
        // Get the time from selectedDate if available, otherwise default to 10:00
        let defaultTime = "10:00";
        if (selectedDate) {
          const hour = selectedDate.getHours();
          if (hour >= 8 && hour <= 19) {
            const minutes = selectedDate.getMinutes() < 30 ? "00" : "30";
            defaultTime = `${String(hour).padStart(2, '0')}:${minutes}`;
          }
        }
        
        form.reset({
            patient_id: undefined,
            patientName: "",
            first_name: "",
            last_name: "",
            email: "",
            phoneNumber: "",
            appointmentTypeId: "",
            date: selectedDate || new Date(),
            time: defaultTime, // Use the calculated time from selectedDate
            duration: "60",
            notes: "",
            sendReminderEmail: true,
        });
        
        setCurrentAppointmentStatus('pending');
        setPatientEntryMode('search');
        setIsExistingPatientSelected(false);
        setSelectedPatientName(undefined);
      }
    }
  }, [open, form, selectedDate, appointmentId]);

  // Separate effect to update time when selectedDate changes (even if modal is already open)
  useEffect(() => {
    if (open && !appointmentId && selectedDate) {
      const hour = selectedDate.getHours();
      // Only auto-set time for business hours (8 AM - 7 PM)
      if (hour >= 8 && hour <= 19) {
        const minutes = selectedDate.getMinutes() < 30 ? "00" : "30";
        const timeString = `${String(hour).padStart(2, '0')}:${minutes}`;
        form.setValue("time", timeString);
        form.setValue("date", selectedDate);
      }
      // Outside business hours: keep default time (10:00) - this is intentional business logic
    }
  }, [selectedDate, open, appointmentId, form]);

  const onSubmit = async (data: AppointmentFormValues) => {
    setIsCreatingOrUpdating(true);
    
    // Check if user is authenticated
    if (!user) {
      toast({ 
        title: "Erreur d'authentification", 
        description: "Utilisateur non connecté.", 
        variant: "destructive" 
      });
      setIsCreatingOrUpdating(false);
      return;
    }
    
    // Custom validation based on patient entry mode
    if (patientEntryMode === 'manual') {
      // For manual entry, first_name and last_name are required
      if (!data.first_name || data.first_name.length < 2) {
        form.setError('first_name', { 
          type: 'manual', 
          message: 'Le prénom doit contenir au moins 2 caractères.' 
        });
        setIsCreatingOrUpdating(false);
        return;
      }
      if (!data.last_name || data.last_name.length < 2) {
        form.setError('last_name', { 
          type: 'manual', 
          message: 'Le nom doit contenir au moins 2 caractères.' 
        });
        setIsCreatingOrUpdating(false);
        return;
      }
    } else if (patientEntryMode === 'search') {
      // For search mode, patient_id is required
      if (!data.patient_id) {
        toast({ 
          title: "Erreur de validation", 
          description: "Veuillez sélectionner un patient.", 
          variant: "destructive" 
        });
        setIsCreatingOrUpdating(false);
        return;
      }
    }
    
    // -- Debugging patient ID --
    const patientIdFromData = data.patient_id;
    const patientIdFromFormState = form.getValues('patient_id');
    console.log(`onSubmit Start: patientId from data arg = ${patientIdFromData}, patientId from form.getValues = ${patientIdFromFormState}`);
    // -- End Debugging --
    
    try {
      const startDateTime = new Date(data.date);
      const [hours, minutes] = data.time.split(':').map(Number);
      startDateTime.setHours(hours, minutes, 0, 0);

      const durationMinutes = parseInt(data.duration, 10);
      if (isNaN(durationMinutes) || durationMinutes <= 0) {
        toast({ title: "Erreur de validation", description: "Durée invalide.", variant: "destructive" });
        setIsCreatingOrUpdating(false);
        return;
      }
      const endDateTime = addMinutes(startDateTime, durationMinutes);

      // Check for appointment conflicts before creating/updating
      try {
        console.log(`Checking for conflicts - New appointment: ${format(startDateTime, 'PPP HH:mm')} - ${format(endDateTime, 'HH:mm')}`);
        
        // Get all appointments for the same day (excluding cancelled ones)
        const dayStart = new Date(startDateTime);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(startDateTime);
        dayEnd.setHours(23, 59, 59, 999);

        let baseQuery = supabase
          .from('appointments')
          .select('id, appointment_datetime, duration_minutes, patients(name)')
          .eq('user_id', user.id)
          .neq('status', 'cancelled')
          .gte('appointment_datetime', dayStart.toISOString())
          .lte('appointment_datetime', dayEnd.toISOString());

        // For edit mode, exclude the current appointment being edited
        if (isEditMode && editingAppointment?.id) {
          baseQuery = baseQuery.neq('id', editingAppointment.id);
        }

        const { data: dayAppointments, error: dayError } = await baseQuery;

        if (dayError) {
          console.error("Error checking for appointment conflicts:", dayError);
          toast({ 
            title: "Erreur de vérification", 
            description: "Impossible de vérifier les conflits d'horaires.", 
            variant: "destructive" 
          });
          setIsCreatingOrUpdating(false);
          return;
        }

        // Check for conflicts with existing appointments
        const conflicts = dayAppointments?.filter(appt => {
          const apptStart = new Date(appt.appointment_datetime);
          const apptEnd = addMinutes(apptStart, appt.duration_minutes || 60);

          // Check if appointments overlap:
          // 1. New appointment starts during existing appointment
          // 2. New appointment ends during existing appointment  
          // 3. New appointment completely contains existing appointment
          // 4. Existing appointment completely contains new appointment
          const overlaps = (
            (startDateTime >= apptStart && startDateTime < apptEnd) ||          // Case 1
            (endDateTime > apptStart && endDateTime <= apptEnd) ||              // Case 2
            (startDateTime <= apptStart && endDateTime >= apptEnd) ||           // Case 3
            (apptStart <= startDateTime && apptEnd >= endDateTime)              // Case 4
          );

          return overlaps;
        }) || [];

        if (conflicts.length > 0) {
          const conflictDetails = conflicts.map(appt => {
            const apptStart = new Date(appt.appointment_datetime);
            const apptEnd = addMinutes(apptStart, appt.duration_minutes || 60);
            const patientName = (appt.patients as any)?.name || 'Patient inconnu';
            return `${patientName} (${format(apptStart, 'HH:mm')} - ${format(apptEnd, 'HH:mm')})`;
          }).join(', ');

          console.log(`Conflict detected with: ${conflictDetails}`);
          toast({ 
            title: "Conflit d'horaire détecté", 
            description: `Il existe déjà un rendez-vous à cette heure: ${conflictDetails}`, 
            variant: "destructive" 
          });
          setIsCreatingOrUpdating(false);
          return;
        }

        console.log("No conflicts found, proceeding with appointment creation/update");
      } catch (error) {
        console.error("Error during conflict checking:", error);
        toast({ 
          title: "Erreur de validation", 
          description: "Une erreur s'est produite lors de la vérification des conflits.", 
          variant: "destructive" 
        });
        setIsCreatingOrUpdating(false);
        return;
      }

      // Use the value directly fetched from form state
      let patientIdToUse = patientIdFromFormState; 
      let patientNameToUse = `${data.first_name} ${data.last_name}`;
      let patientEmailToUse = data.email;
      
      // For editing mode with existing patient or when a new patient is selected from dropdown
      if (isEditMode || isExistingPatientSelected) {
        console.log('Editing existing appointment or using a selected patient');
        // The rest of the logic for existing patients...
      }
      // For new patient creation in a new appointment
      else if (patientEntryMode === 'manual' && !patientIdToUse) {
        console.log('Creating new patient for appointment');
        try {
          // Create a new patient record first
          const patientData = {
            first_name: data.first_name,
            last_name: data.last_name,
            name: `${data.first_name} ${data.last_name}`, // Create composite name
            email: data.email || null,
            phone: data.phoneNumber || null,
            user_id: null, // Required field as per PatientInsert type
          };
          
          const { data: newPatient, error: patientError } = await supabase
            .from("patients")
            .insert(patientData)
            .select("id")
            .single();
          
          if (patientError) throw patientError;
          patientIdToUse = newPatient?.id;
        } catch (patientError) {
          console.error("Error creating new patient:", patientError);
          toast({ title: "Erreur", description: "Erreur lors de la création du patient.", variant: "destructive" });
          setIsCreatingOrUpdating(false);
          return;
        }
      }

      if (!patientIdToUse) {
        toast({ title: "Erreur", description: "Patient non sélectionné ou non créé.", variant: "destructive" });
        setIsCreatingOrUpdating(false);
        return;
      }

      const effectiveStatus: AppointmentForForm['status'] = isEditMode ? (editingAppointment?.status || currentAppointmentStatus) : currentAppointmentStatus;

      // Get the selected appointment type for the summary
      const selectedAppointmentType = appointmentTypes.find(t => t.id === data.appointmentTypeId);
      
      // Common data for Supabase
      const supabaseAppointmentData: any = {
        // Use the explicitly fetched ID
        patient_id: patientIdToUse, 
        appointment_datetime: startDateTime.toISOString(),
        duration_minutes: durationMinutes,
        appointment_type: selectedAppointmentType?.name || 'Consultation',
        appointment_type_id: data.appointmentTypeId,
        status: effectiveStatus,
        notes: data.notes,
        user_id: user.id, // Add the authenticated user's ID
      };

      // Common data for Google Calendar
      const googleCalendarEventDetails = {
        summary: `${patientNameToUse} - ${selectedAppointmentType?.name || 'Rendez-vous'}`,
        description: `Patient: ${patientNameToUse}\nType: ${selectedAppointmentType?.name || 'Rendez-vous'}\nStatut: ${effectiveStatus}\nNotes: ${data.notes || ''}`,
        start: { dateTime: startDateTime.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        end: { dateTime: endDateTime.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        status: (effectiveStatus === 'cancelled' ? 'cancelled' : (effectiveStatus === 'confirmed' ? 'confirmed' : 'tentative')) as GoogleCalendarEventStatus,
      };
      
      if (isEditMode && editingAppointment?.id) {
        // ----- EDIT MODE -----
        supabaseAppointmentData.google_event_id = editingAppointment.google_event_id; // Preserve existing GCal ID

        console.log("Supabase UPDATE payload:", supabaseAppointmentData); // Log update payload
        const { data: updatedAppt, error: supabaseUpdateError } = await supabase
          .from('appointments')
          .update(supabaseAppointmentData)
          .eq('id', editingAppointment.id)
          .select()
          .single();

        if (supabaseUpdateError) throw supabaseUpdateError;
        toast({ title: "Rendez-vous mis à jour (Supabase)", description: "Modifications enregistrées dans Supabase." });

        if (isConnected && updatedAppt) {
          try {
            if (updatedAppt.google_event_id) {
              // Update existing Google Calendar event
              await googleCalendarService.updateEvent(updatedAppt.google_event_id, googleCalendarEventDetails);
              toast({ title: "Google Calendar synchronisé", description: "Rendez-vous mis à jour dans Google Calendar." });
            } else {
              // No existing GCal event, create one now
              const newGoogleEvent = await googleCalendarService.createEvent(googleCalendarEventDetails);
              if (newGoogleEvent?.id) {
                // Link Google Event ID back to Supabase appointment
                const { error: updateGCalIdError } = await supabase
                  .from('appointments')
                  .update({ google_event_id: newGoogleEvent.id })
                  .eq('id', updatedAppt.id);
                if (updateGCalIdError) {
                    console.error("Error updating GCal ID after creating event during edit:", updateGCalIdError);
                    toast({ title: "Synchro partielle", description: "RDV mis à jour sur Supabase et créé sur GCal, mais lien échoué." });
                } else {
                    toast({ title: "Google Calendar créé et lié", description: "Nouveau RDV créé sur GCal et lié à Supabase." });
                }
              } else {
                 toast({ title: "Erreur création GCal (edit)", description: "RDV Supabase mis à jour, mais création GCal échouée." });
              }
            }
          } catch (gcalError) {
            console.error("Error syncing with Google Calendar during edit:", gcalError);
            toast({ title: "Erreur Google Calendar", description: "Échec de la synchronisation avec Google Calendar.", variant: "destructive" });
          }
        }

        // Send reminder email if toggled (EDIT MODE)
        if (data.sendReminderEmail && patientEmailToUse) {
          let emailSubject = "Mise à jour de votre rendez-vous";
          let emailBody = `
              <p>Bonjour ${patientNameToUse},</p>
              <p>Votre rendez-vous a été mis à jour avec les informations suivantes :</p>
              <ul>
                <li>Type : ${selectedAppointmentType?.name || 'Consultation'}</li>
                <li>Date : ${format(startDateTime, "PPP", { locale: fr })}</li>
                <li>Heure : ${data.time}</li>
                <li>Durée : ${data.duration} minutes</li>
              </ul>
              ${data.notes ? `<p>Notes additionnelles : ${data.notes}</p>` : ''}
              <p>Cordialement,</p>
              <p>Votre Cabinet</p>
            `;

          try {
            const reminderTemplate = await supabaseService.getEmailTemplateByName(TEMPLATE_NAME_APPOINTMENT_REMINDER);

            if (reminderTemplate && reminderTemplate.subject && reminderTemplate.body) {
              const placeholderValues = {
                patientName: patientNameToUse,
                appointmentType: selectedAppointmentType?.name || 'Consultation',
                appointmentDate: format(startDateTime, "PPP", { locale: fr }),
                appointmentTime: data.time,
                appointmentDuration: data.duration,
                appointmentNotes: data.notes,
                cabinetName: "Votre Cabinet", // Placeholder - can be fetched from settings later
                cabinetSignature: "L'équipe de Votre Cabinet" // Placeholder - can be fetched from settings later
              };
              emailSubject = replacePlaceholders(reminderTemplate.subject, placeholderValues);
              emailBody = replacePlaceholders(reminderTemplate.body, placeholderValues);
              toast({ title: "Modèle d'email utilisé", description: `Utilisation du modèle: ${reminderTemplate.name}` });
            } else {
              toast({ title: "Modèle d'email non trouvé", description: `Le modèle "${TEMPLATE_NAME_APPOINTMENT_REMINDER}" n'a pas été trouvé ou est incomplet. Utilisation de l'email standard.`, variant: "default", duration: 7000 });
              // Fallback to default hardcoded email if template not found/incomplete (already set above)
            }

            await gmailService.sendEmail({
              to: patientEmailToUse,
              subject: emailSubject,
              body: emailBody,
            });
            toast({
              title: "Email de rappel envoyé",
              description: `Email de mise à jour envoyé à ${patientEmailToUse}.`,
            });
          } catch (emailError) {
            console.error("Error sending update email:", emailError);
            toast({
              title: "Erreur d'envoi de l'email",
              description: "Le rendez-vous est mis à jour, mais l'email de confirmation n'a pas pu être envoyé.",
              variant: "destructive",
            });
          }
        }
        
        if (onAppointmentCreated) onAppointmentCreated();
        onOpenChange(false);

      } else {
        // ----- CREATE MODE -----
        console.log("Supabase INSERT payload:", supabaseAppointmentData); // Log insert payload
        const { data: newAppt, error: supabaseInsertError } = await supabase
          .from('appointments')
          .insert(supabaseAppointmentData)
          .select()
          .single();

        if (supabaseInsertError) throw supabaseInsertError;
        toast({ title: "Rendez-vous créé (Supabase)", description: "Sauvegardé dans Supabase." });

        if (isConnected && newAppt?.id) {
          try {
            const googleEvent = await googleCalendarService.createEvent(googleCalendarEventDetails);
            if (googleEvent?.id) {
              // Link Google Event ID back to Supabase appointment
              const { error: updateGCalIdError } = await supabase
                .from('appointments')
                .update({ google_event_id: googleEvent.id })
                .eq('id', newAppt.id);
              if (updateGCalIdError) {
                console.error("Error updating GCal ID after creating event:", updateGCalIdError);
                toast({ title: "Synchro GCal partielle", description: "RDV créé sur Supabase et GCal, mais lien échoué." });
              } else {
                toast({ title: "Google Calendar synchronisé", description: "Rendez-vous créé et synchronisé avec Google Calendar." });
              }
            } else {
              toast({ title: "Erreur création GCal", description: "RDV créé sur Supabase, mais création sur GCal a échoué (pas d'ID)." });
            }
          } catch (gcalError) {
            console.error("Error creating Google Calendar event:", gcalError);
            toast({ title: "Erreur Google Calendar", description: "RDV créé dans Supabase, mais échec de la création sur Google Calendar.", variant: "destructive" });
          }
        }

        // Send reminder email if toggled (CREATE MODE)
        if (data.sendReminderEmail && patientEmailToUse) {
          let emailSubject = "Confirmation de votre rendez-vous";
          let emailBody = `
              <p>Bonjour ${patientNameToUse},</p>
              <p>Votre rendez-vous est confirmé :</p>
              <ul>
                <li>Type : ${selectedAppointmentType?.name || 'Consultation'}</li>
                <li>Date : ${format(startDateTime, "PPP", { locale: fr })}</li>
                <li>Heure : ${data.time}</li>
                <li>Durée : ${data.duration} minutes</li>
              </ul>
              ${data.notes ? `<p>Notes additionnelles : ${data.notes}</p>` : ''}
              <p>Cordialement,</p>
              <p>Votre Cabinet</p>
            `;

          // Always define placeholder values for the email
          const placeholderValues = {
            patientName: patientNameToUse,
            appointmentType: selectedAppointmentType?.name || 'Consultation',
            appointmentDate: format(startDateTime, "PPP", { locale: fr }),
            appointmentTime: data.time,
            appointmentDuration: data.duration,
            appointmentNotes: data.notes,
            cabinetName: "Votre Cabinet",
            cabinetSignature: "L'équipe de Votre Cabinet"
          };

          try {
            const reminderTemplate = await supabaseService.getEmailTemplateByName(TEMPLATE_NAME_APPOINTMENT_REMINDER);

            if (reminderTemplate && reminderTemplate.subject && reminderTemplate.body) {
              emailSubject = replacePlaceholders(reminderTemplate.subject, placeholderValues);
              emailBody = replacePlaceholders(reminderTemplate.body, placeholderValues);
              toast({ title: "Modèle d'email utilisé", description: `Utilisation du modèle: ${reminderTemplate.name}` });
            } else {
              toast({ title: "Modèle d'email non trouvé", description: `Le modèle "${TEMPLATE_NAME_APPOINTMENT_REMINDER}" n'a pas été trouvé ou est incomplet. Utilisation de l'email standard.`, variant: "default", duration: 7000 });
            }

            await gmailService.sendEmail({
              to: patientEmailToUse,
              subject: emailSubject,
              body: emailBody,
              patientId: patientIdToUse,
              legacyPlaceholders: placeholderValues,
              additionalContext: {
                appointmentType: selectedAppointmentType?.name || 'Consultation',
                appointmentDate: format(startDateTime, "PPP", { locale: fr }),
                appointmentTime: data.time,
                appointmentDuration: data.duration,
                appointmentNotes: data.notes,
                cabinetName: "Votre Cabinet",
                cabinetSignature: "L'équipe de Votre Cabinet"
              }
            });
            toast({
              title: "Email de rappel envoyé",
              description: `Confirmation envoyée à ${patientEmailToUse}.`,
            });
          } catch (emailError) {
            console.error("Error sending confirmation email:", emailError);
            toast({
              title: "Erreur d'envoi de l'email",
              description: "Le rendez-vous est enregistré, mais l'email de confirmation n'a pas pu être envoyé.",
              variant: "destructive",
            });
          }
        }

        if (onAppointmentCreated) onAppointmentCreated();
        onOpenChange(false);
      }

    } catch (error: any) {
      console.error("Erreur lors de la soumission du formulaire de RDV:", error);
      const errorMessage = error.message || (typeof error === 'string' ? error : "Une erreur inconnue est survenue.");
      toast({
        title: "Échec de l'opération",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsCreatingOrUpdating(false);
    }
  };

  return (
    <BlurredDialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto flex flex-col">
        <DialogHeader>
          <DialogTitle>{isEditMode ? "Modifier le rendez-vous" : "Nouveau rendez-vous"}</DialogTitle>
          <DialogDescription>
            {isEditMode 
              ? "Modifiez les informations du rendez-vous ci-dessous."
              : "Créez un nouveau rendez-vous en remplissant le formulaire ci-dessous."}
          </DialogDescription>
        </DialogHeader>
        
        {!isConnected && (
          <Alert variant="destructive" className="mb-4">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Google Calendar non connecté</AlertTitle>
            <AlertDescription>
              Vous n'êtes pas connecté à Google Calendar. Le rendez-vous sera créé localement mais ne sera pas synchronisé.
            </AlertDescription>
          </Alert>
        )}
        
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 flex flex-col">
            <div className="space-y-4 flex-grow overflow-y-auto">
              <h3 className="text-sm font-medium">Informations du patient</h3>
              <Separator className="my-2" />

              <RadioGroup 
                defaultValue="search" 
                value={patientEntryMode} 
                onValueChange={(value: 'search' | 'manual') => {
                    setPatientEntryMode(value);
                    // When switching to manual mode, clear all fields
                    if (value === 'manual') {
                      form.setValue('patient_id', undefined);
                      form.setValue('patientName', '');
                      form.setValue('first_name', '');
                      form.setValue('last_name', '');
                      form.setValue('email', '');
                      form.setValue('phoneNumber', '');
                    } else {
                      // When switching to search mode
                      form.setValue('first_name', '');
                      form.setValue('last_name', '');
                    }
                    setIsExistingPatientSelected(false);
                    setSelectedPatientName(undefined);
                }}
                className="flex space-x-4 mb-4"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="search" id="searchPatient" />
                  <Label htmlFor="searchPatient">Rechercher existant</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="manual" id="manualPatient" />
                  <Label htmlFor="manualPatient">Entrer nouveau</Label>
                </div>
              </RadioGroup>

              {patientEntryMode === 'search' ? (
                <FormField
                  control={form.control}
                  name="patient_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Rechercher patient*</FormLabel>
                      <FormControl>
                        <Combobox
                          options={patientOptions}
                          value={patientEntryMode === 'search' && selectedPatientName ? selectedPatientName : field.value}
                          onChange={(selectedValue, selectedOption) => {
                            console.log(`Combobox onChange: selectedOption = ${JSON.stringify(selectedOption)}`); // Log 1
                            
                            field.onChange(selectedOption ? selectedOption.value : undefined); 
                            console.log(`Combobox onChange: form value AFTER patient_id field.onChange = ${form.getValues('patient_id')}`); // Log 2

                            if (selectedOption) {
                              form.setValue('patientName', selectedOption.label, { shouldValidate: true }); // Set patientName
                              form.setValue('email', selectedOption.email || '');
                              form.setValue('phoneNumber', selectedOption.phone || '');
                              
                              // Parse the patient name into first_name and last_name for existing patients
                              const nameParts = selectedOption.label.split(' ');
                              if (nameParts.length >= 2) {
                                form.setValue('first_name', nameParts[0]);
                                form.setValue('last_name', nameParts.slice(1).join(' '));
                              } else {
                                // If only one name part, use it as first name
                                form.setValue('first_name', nameParts[0] || '');
                                form.setValue('last_name', '');
                              }
                              
                              setIsExistingPatientSelected(true);
                              setSelectedPatientName(selectedOption.label);
                              console.log(`Combobox onChange: form value AFTER other form.setValue = ${form.getValues('patient_id')}`); // Log 3
                            } else {
                              field.onChange(undefined); // Ensure ID is cleared
                              form.setValue('patientName', '', { shouldValidate: true });
                              form.setValue('email', '');
                              form.setValue('phoneNumber', '');
                              setIsExistingPatientSelected(false);
                              setSelectedPatientName(undefined);
                            }
                          }}
                          placeholder="Rechercher un patient..."
                          searchPlaceholder="Taper pour rechercher..."
                          notFoundMessage={loadingPatients ? "Chargement..." : "Aucun patient trouvé."}
                          isLoading={loadingPatients}
                          allowCustomValue={false}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : (
                <FormField
                  control={form.control}
                  name="first_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Prénom du nouveau patient*</FormLabel>
                      <FormControl>
                        <Input placeholder="Entrer le prénom" {...field} value={field.value || ''} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              
              {patientEntryMode === 'manual' && (
                <FormField
                  control={form.control}
                  name="last_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Nom du nouveau patient*</FormLabel>
                      <FormControl>
                        <Input placeholder="Entrer le nom" {...field} value={field.value || ''} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              
              {patientEntryMode === 'manual' && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <FormField control={form.control} name="email" render={({ field }) => (
                     <FormItem>
                       <FormLabel>Email</FormLabel>
                       <FormControl><Input type="email" placeholder="email@example.com" {...field} /></FormControl>
                       <FormDescription className="text-xs">Pour les notifications</FormDescription>
                       <FormMessage />
                     </FormItem>
                  )} />
                  <FormField control={form.control} name="phoneNumber" render={({ field }) => (
                     <FormItem>
                       <FormLabel>Téléphone</FormLabel>
                       <FormControl><Input placeholder="0612345678" {...field} /></FormControl>
                       <FormMessage />
                     </FormItem>
                  )} />
                </div>
              )}
            </div>
            
            <div className="space-y-4 pt-2">
              <h3 className="text-sm font-medium">Détails du rendez-vous</h3>
              <Separator className="my-2" />
              
              <FormField
                control={form.control}
                name="appointmentTypeId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Type de rendez-vous*</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={isLoadingAppointmentTypes ? "Chargement..." : "Sélectionnez un type"} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {appointmentTypes.map((type) => (
                          <SelectItem key={type.id} value={type.id}>
                            <div className="flex items-center space-x-2">
                              <div
                                className="w-3 h-3 rounded-full"
                                style={{ backgroundColor: type.color }}
                              />
                              <span>{type.name}</span>
                              <span className="text-xs text-muted-foreground">
                                ({type.duration_minutes} min)
                              </span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                    {appointmentTypes.length === 0 && !isLoadingAppointmentTypes && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Aucun type configuré. Allez dans Paramètres &gt; RDV pour créer des types.
                      </p>
                    )}
                  </FormItem>
                )}
              />
              
              <FormField
                control={form.control}
                name="duration"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Durée*</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input 
                          {...field} 
                          readOnly 
                          className="bg-muted/50 cursor-not-allowed"
                          placeholder="Définie par le type"
                        />
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          min
                        </div>
                      </div>
                    </FormControl>
                    <FormDescription className="text-xs">
                      La durée est définie automatiquement par le type de rendez-vous sélectionné.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField
                  control={form.control}
                  name="date"
                  render={({ field }) => (
                    <FormItem className="space-y-2">
                      <FormLabel>Date*</FormLabel>
                      <Popover>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant="outline"
                              className={cn(
                                "w-full h-10 pl-3 text-left font-normal justify-start",
                                !field.value && "text-muted-foreground"
                              )}
                            >
                              {field.value ? (
                                format(field.value, "PPP", { locale: fr })
                              ) : (
                                <span>Choisir une date</span>
                              )}
                              <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={field.value}
                            onSelect={field.onChange}
                            initialFocus
                            className="p-3 pointer-events-auto"
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={form.control}
                  name="time"
                  render={({ field }) => (
                    <FormItem className="space-y-2">
                      <FormLabel>Heure*</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger className="h-10">
                            <SelectValue placeholder="Sélectionnez une heure" />
                            <Clock className="h-4 w-4 opacity-50" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {TIME_SLOTS.map((time) => (
                            <SelectItem key={time} value={time}>
                              {time}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              
              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notes</FormLabel>
                    <FormControl>
                      <Textarea 
                        placeholder="Notes additionnelles" 
                        className="resize-none" 
                        rows={3}
                        {...field} 
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              
              <FormField
                control={form.control}
                name="sendReminderEmail"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                    <div className="space-y-0.5">
                      <FormLabel>Envoyer un rappel par email</FormLabel>
                      <FormDescription>
                        Envoyer un email de confirmation et de rappel au patient
                      </FormDescription>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={!form.watch("email")}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
            
            <DialogFooter className="sticky bottom-0 pt-4 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="shadow-sm hover:shadow-md transition-shadow"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={isCreatingOrUpdating}
                className="shadow-sm hover:shadow-md transition-shadow"
              >
                {isCreatingOrUpdating
                  ? (isEditMode ? "Mise à jour..." : "Création en cours...")
                  : (isEditMode ? "Mettre à jour" : "Créer le rendez-vous")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </BlurredDialog>
  );
}

export default AppointmentForm;
