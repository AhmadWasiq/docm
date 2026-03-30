import React, { useState, useEffect } from "react";
import { format, isToday, isPast, isFuture, startOfDay, endOfDay, addDays, differenceInCalendarDays, parseISO, differenceInMinutes } from "date-fns";
import { fr } from "date-fns/locale";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow,
  TableFooter
} from "@/components/ui/table";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
// Badge import removed for simplified workflow
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Search,
  Filter,
  Calendar as CalendarIcon,
  Clock as ClockIcon,
  MoreVertical,
  AlertCircle,
  Pencil,
  Trash2
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client"; // Corrected path
import { PostgrestError } from "@supabase/supabase-js";
import googleCalendarService from "@/services/api/googleCalendarService"; // Re-added for sync
import { useNavigate } from 'react-router-dom'; // Added for navigation
import { useAuth } from "@/contexts/AuthContext";
import AppointmentEditDialog from "./AppointmentEditDialog";

interface Appointment {
  id: string; // from appointments.id
  patient_id?: string; // from appointments.patient_id
  patientName: string; // from joined patients.name
  email?: string; // from joined patients.email
  phoneNumber?: string; // from joined patients.phone
  type?: string; // from appointments.appointment_type
  appointmentTypeId?: string; // from appointments.appointment_type_id
  date: Date; // from appointments.appointment_datetime
  duration?: number; // from appointments.duration_minutes
  status: AppointmentStatus; // from appointments.status (our enum)
  notes?: string; // from appointments.notes
  google_event_id?: string; // from appointments.google_event_id
}

// Align with the Supabase ENUM: public.appointment_status_enum
type AppointmentStatus = "pending" | "confirmed" | "cancelled" | "completed" | "rescheduled" | "external";

type Period = "all" | "upcoming" | "past" | "today" | "week" | "month";

// StatusBadge component removed for simplified workflow

// Get relative time string
const getRelativeTimeString = (date: Date): string => {
  const days = differenceInCalendarDays(date, new Date());
  
  if (isToday(date)) return "Aujourd'hui";
  if (days === 1) return "Demain";
  if (days === -1) return "Hier";
  if (days > 0 && days < 7) return `Dans ${days} jours`;
  if (days < 0 && days > -7) return `Il y a ${Math.abs(days)} jours`;
  
  return "";
};

// Define props interface
interface AppointmentListProps {
  isConnected: boolean | null;
  refreshKey?: number; // Added refreshKey prop
  showGoogleCalendarEvents?: boolean; // Added showGoogleCalendarEvents prop
  onEditAppointment?: (appointmentId: string) => void; // Added onEditAppointment prop
}

export default function AppointmentList({ isConnected, refreshKey, showGoogleCalendarEvents, onEditAppointment }: AppointmentListProps) { // Added onEditAppointment to destructuring
  const navigate = useNavigate(); // Added hook for navigation
  const { user } = useAuth(); // Add authentication
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [filteredAppointments, setFilteredAppointments] = useState<Appointment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingAppointment, setEditingAppointment] = useState<Appointment | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState<Period>("today");
  // Removed status filter for simplified workflow
  const [currentPage, setCurrentPage] = useState(1);
  
  const itemsPerPage = 10;
  
  useEffect(() => {
    if (isConnected === true && user) { 
       setIsLoading(true); 
       fetchAppointments();
    } else {
       setAppointments([]); 
       setFilteredAppointments([]);
       setIsLoading(false); 
       // Consider a more generic error if isConnected is not just for Google Calendar anymore
       if (!user) {
         setError("User not authenticated.");
       } else {
         setError("Not connected or Supabase client not available.");
       }
    }
  }, [isConnected, refreshKey, user, showGoogleCalendarEvents]); // Added showGoogleCalendarEvents to dependencies
  
  useEffect(() => {
    applyFilters(appointments);
  }, [searchQuery, selectedPeriod, appointments]);
  
  const fetchAppointments = async () => {
    try {
      setIsLoading(true);
      setError(null);

      if (!user) {
        setAppointments([]);
        return;
      }

      let finalAppointments: Appointment[] = [];

      // --- Fetch Supabase Appointments ---
      const { data: fetchedAppointments, error: supabaseError } = await supabase
        .from('appointments') // Changed from 'consultations' to 'appointments'
        .select(`
          id,
          appointment_datetime, 
          status,
          notes,
          appointment_type,
          duration_minutes,
          google_event_id,
          patient_id,
          user_id,
          patients (
            name,
            email,
            phone
          )
        `)
        .eq('user_id', user.id) // 🔒 CRITICAL: Filter by authenticated user
        .order('appointment_datetime', { ascending: false }); // Adjust order as needed

      if (supabaseError) {
        console.error('[List] Error fetching appointments from Supabase:', supabaseError);
        setError(`Erreur chargement Supabase: ${supabaseError.message}`);
      }
      
      if (fetchedAppointments) {
        const mappedAppointments: Appointment[] = fetchedAppointments.map((appt: any) => {
          const patientData = appt.patients || {}; 
          return {
            id: appt.id,
            patient_id: appt.patient_id,
            patientName: patientData.name || 'Patient Inconnu',
            email: patientData.email,
            phoneNumber: patientData.phone,
            type: appt.appointment_type,
            date: new Date(appt.appointment_datetime), 
            duration: appt.duration_minutes,
            status: appt.status as AppointmentStatus, 
            notes: appt.notes,
            google_event_id: appt.google_event_id,
          };
        });
        finalAppointments = mappedAppointments;
      }

      // --- Fetch Google Calendar External Events (if enabled) ---
      if (showGoogleCalendarEvents && isConnected) {
        console.log("[List] Fetching external Google Calendar events...");
        try {
          // Create a wide date range to fetch all external events (e.g., past year to next year)
          const startDate = new Date();
          startDate.setFullYear(startDate.getFullYear() - 1);
          const endDate = new Date();
          endDate.setFullYear(endDate.getFullYear() + 1);

          const supabaseEventIds = new Set(finalAppointments.map(a => a.google_event_id).filter(id => id));

          const gcalResponse = await googleCalendarService.listEvents(
            'primary', 
            startDate,
            endDate,
            500 // Max results for list view
          );

          if (gcalResponse && gcalResponse.items) {
            const externalAppointments: Appointment[] = gcalResponse.items
              .filter(gEvent => gEvent.id && !supabaseEventIds.has(gEvent.id)) // Filter out events already present in Supabase
              .map((gEvent: any) => {
                let duration = 60; // Default duration
                let startDt: Date | null = null;
                let endDt: Date | null = null;
                try { 
                  startDt = gEvent.start?.dateTime ? parseISO(gEvent.start.dateTime) : (gEvent.start?.date ? parseISO(gEvent.start.date) : null);
                  endDt = gEvent.end?.dateTime ? parseISO(gEvent.end.dateTime) : (gEvent.end?.date ? parseISO(gEvent.end.date) : null);
                  if (startDt && endDt) {
                    duration = differenceInMinutes(endDt, startDt);
                  }
                } catch(e) { console.warn("Error parsing GCal event dates:", e); }
                
                return {
                  id: gEvent.id, // Use GCal ID
                  patient_id: undefined,
                  patientName: gEvent.summary || 'Événement externe',
                  email: undefined,
                  phoneNumber: undefined,
                  type: 'Externe',
                  date: startDt || new Date(),
                  duration: duration,
                  status: 'external' as AppointmentStatus,
                  notes: gEvent.description,
                  google_event_id: gEvent.id,
                };
              });

            console.log("[List] Found external events to merge:", externalAppointments);
            finalAppointments = [...finalAppointments, ...externalAppointments];
          }
        } catch (gcalError: any) {
          console.error("[List] Error fetching Google Calendar events:", gcalError);
          setError(prev => `${prev ? prev + "; " : ""}Erreur chargement GCal: ${gcalError.message || 'Inconnue'}`);
        }
      }

      setAppointments(finalAppointments);
      
    } catch (error) {
      console.error('Error fetching appointments:', error);
      const postgrestError = error as PostgrestError;
      setError(`Impossible de récupérer les rendez-vous: ${postgrestError.message || 'Erreur inconnue'}`);
    } finally {
      setIsLoading(false);
    }
  };
  
  const applyFilters = (appointmentsToFilter: Appointment[]) => {
    console.log("[ApplyFilters] Raw appointments received:", appointmentsToFilter);
    console.log(`[ApplyFilters] Filtering by: Period=${selectedPeriod}, Query=${searchQuery}`);
    
    setCurrentPage(1); // Reset to first page when filters change
    
    let filtered = [...appointmentsToFilter];
    
    // Apply search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(appointment => 
        appointment.patientName.toLowerCase().includes(query) || 
        appointment.type.toLowerCase().includes(query) ||
        (appointment.notes && appointment.notes.toLowerCase().includes(query))
      );
    }
    
    // Apply period filter
    const today = new Date();
    switch (selectedPeriod) {
      case 'upcoming':
        filtered = filtered.filter(appointment => isFuture(appointment.date));
        break;
      case 'past':
        filtered = filtered.filter(appointment => isPast(appointment.date));
        break;
      case 'today':
        filtered = filtered.filter(appointment => isToday(appointment.date));
        break;
      case 'week':
        const weekFromNow = addDays(today, 7);
        filtered = filtered.filter(appointment => 
          isFuture(appointment.date) && 
          differenceInCalendarDays(appointment.date, today) <= 7
        );
        break;
      case 'month':
        const monthFromNow = addDays(today, 30);
        filtered = filtered.filter(appointment => 
          isFuture(appointment.date) && 
          differenceInCalendarDays(appointment.date, today) <= 30
        );
        break;
      // 'all' doesn't need filtering
    }
    
    console.log("[ApplyFilters] After period filter:", filtered.length, "items");

    // Sort by date (upcoming first, then past)
    filtered.sort((a, b) => {
      if (isFuture(a.date) && isPast(b.date)) return -1;
      if (isPast(a.date) && isFuture(b.date)) return 1;
      return a.date.getTime() - b.date.getTime();
    });
    
    console.log("[ApplyFilters] Final filtered/sorted list:", filtered);
    setFilteredAppointments(filtered);
  };
  
  // Removed status update functionality for simplified workflow
  
  const handleEditAppointment = (appointmentId: string) => {
    const appointment = appointments.find(a => a.id === appointmentId);
    if (appointment && appointment.status !== 'external') {
      setEditingAppointment(appointment);
      setIsEditDialogOpen(true);
    }
  };
  
  const handleDeleteAppointment = async (appointment: Appointment) => {
    const originalAppointments = [...appointments];
    setAppointments(prev => prev.filter(app => app.id !== appointment.id));

    try {
      // Step 1: Delete from Supabase
      const { error: supabaseDeleteError } = await supabase
        .from('appointments')
        .delete()
        .eq('id', appointment.id);

      if (supabaseDeleteError) {
        throw supabaseDeleteError;
      }
      
      toast({
        title: "Rendez-vous supprimé (Supabase)",
        description: "Le rendez-vous a été supprimé de Supabase. Synchronisation avec Google Calendar...",
      });

      // Step 2: Delete from Google Calendar if google_event_id exists
      if (appointment.google_event_id) {
        try {
          await googleCalendarService.deleteEvent(appointment.google_event_id);
          toast({
            title: "Synchronisation Google Calendar",
            description: "Rendez-vous supprimé de Google Calendar.",
          });
        } catch (gcalError) {
          console.error('Error deleting Google Calendar event:', gcalError);
          toast({
            title: "Erreur Google Calendar",
            description: "Le rendez-vous dans Supabase est supprimé, mais la suppression de Google Calendar a échoué.",
            variant: "destructive",
          });
        }
      }

    } catch (error) {
      setAppointments(originalAppointments);
      console.error('Error deleting appointment:', error);
      const postgrestError = error as PostgrestError;
      toast({
        title: "Erreur Supabase",
        description: `Impossible de supprimer le rendez-vous de Supabase: ${postgrestError.message || 'Erreur inconnue'}`,
        variant: "destructive",
      });
    }
  };
  
  // Pagination calculations
  const totalPages = Math.ceil(filteredAppointments.length / itemsPerPage);
  const currentItems = filteredAppointments.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );
  
  // Render pagination controls
  const renderPagination = () => {
    if (totalPages <= 1) return null;
    
    return (
      <Pagination>
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious 
              onClick={() => currentPage > 1 ? setCurrentPage(prev => prev - 1) : undefined}
              aria-disabled={currentPage === 1}
              className={currentPage === 1 ? "pointer-events-none opacity-50" : ""}
            />
          </PaginationItem>
          
          {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
            const pageNumber = i + 1;
            return (
              <PaginationItem key={pageNumber}>
                <PaginationLink
                  onClick={() => setCurrentPage(pageNumber)}
                  isActive={pageNumber === currentPage}
                >
                  {pageNumber}
                </PaginationLink>
              </PaginationItem>
            );
          })}
          
          {totalPages > 5 && (
            <>
              <PaginationItem>
                <PaginationEllipsis />
              </PaginationItem>
              <PaginationItem>
                <PaginationLink onClick={() => setCurrentPage(totalPages)}>
                  {totalPages}
                </PaginationLink>
              </PaginationItem>
            </>
          )}
          
          <PaginationItem>
            <PaginationNext
              onClick={() => currentPage < totalPages ? setCurrentPage(prev => prev + 1) : undefined}
              aria-disabled={currentPage === totalPages}
              className={currentPage === totalPages ? "pointer-events-none opacity-50" : ""}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    );
  };
  
  return (
    <Card className="w-full">
      <CardHeader className="flex flex-col space-y-2 md:flex-row md:items-center md:justify-between md:space-y-0">
        <div>
          <CardTitle>Tous les rendez-vous</CardTitle>
          <CardDescription>Gérez et recherchez vos rendez-vous</CardDescription>
        </div>
        
        {!isConnected && (
          <Alert variant="destructive" className="max-w-md mt-2">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Google Calendar non connecté</AlertTitle>
            <AlertDescription>
              Connectez-vous à Google Calendar pour synchroniser vos rendez-vous.
            </AlertDescription>
          </Alert>
        )}
      </CardHeader>
      
      <CardContent>
        <div className="flex flex-col space-y-4">
          <div className="flex flex-col space-y-2 md:flex-row md:items-center md:space-x-2 md:space-y-0">
            <div className="relative flex-1">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Rechercher un patient..."
                className="pl-8"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            
            <div className="flex items-center space-x-2">
              <Select
                value={selectedPeriod}
                onValueChange={(value) => setSelectedPeriod(value as Period)}
              >
                <SelectTrigger className="w-[150px]">
                  <SelectValue placeholder="Période" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Période</SelectLabel>
                    <SelectItem value="upcoming">À venir</SelectItem>
                    <SelectItem value="past">Passés</SelectItem>
                    <SelectItem value="today">Aujourd'hui</SelectItem>
                    <SelectItem value="week">Cette semaine</SelectItem>
                    <SelectItem value="month">Ce mois</SelectItem>
                    <SelectItem value="all">Tous</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              
              
              <Button variant="outline" size="icon" onClick={() => fetchAppointments()}>
                <Filter className="h-4 w-4" />
                <span className="sr-only">Filtrer</span>
              </Button>
            </div>
          </div>
          
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="flex flex-col items-center space-y-2">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                <p className="text-sm text-muted-foreground">Chargement des rendez-vous...</p>
              </div>
            </div>
          ) : error ? (
            <Alert variant="destructive" className="my-4">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Erreur</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : filteredAppointments.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8">
              <CalendarIcon className="h-12 w-12 text-muted-foreground/50 mb-4" />
              <p className="text-muted-foreground">Aucun rendez-vous trouvé</p>
              <p className="text-xs text-muted-foreground">Ajustez vos filtres ou créez un nouveau rendez-vous</p>
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Patient</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Heure</TableHead>
                    <TableHead className="hidden md:table-cell">Durée</TableHead>
                    <TableHead className="w-[60px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {currentItems.map((appointment) => (
                    <TableRow key={appointment.id} className="cursor-pointer hover:bg-muted/50">
                      <TableCell className="font-medium">{appointment.patientName}</TableCell>
                      <TableCell>{appointment.type}</TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                            {format(appointment.date, "d MMM yyyy", { locale: fr })}
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {getRelativeTimeString(appointment.date)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <ClockIcon className="h-4 w-4 text-muted-foreground" />
                          {format(appointment.date, "HH:mm", { locale: fr })}
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{appointment.duration} min</TableCell>

                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <MoreVertical className="h-4 w-4" />
                              <span className="sr-only">Actions</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {appointment.status !== 'external' && (
                              <>
                                <DropdownMenuItem 
                                  className="flex items-center gap-2 cursor-pointer"
                                  onClick={() => handleEditAppointment(appointment.id)}
                                >
                                  <Pencil className="h-4 w-4" /> Modifier
                                </DropdownMenuItem>
                                
                                <DropdownMenuSeparator />
                                
                                <DropdownMenuItem 
                                  className="flex items-center gap-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                                  onClick={() => handleDeleteAppointment(appointment)}
                                >
                                  <Trash2 className="h-4 w-4" /> Supprimer
                                </DropdownMenuItem>
                              </>
                            )}
                            {appointment.status === 'external' && (
                              <DropdownMenuItem disabled>
                                <span className="text-muted-foreground">Événement externe - Aucune action disponible</span>
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                {totalPages > 1 && (
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={6} className="text-right">
                        <div className="flex items-center justify-end gap-1 text-sm text-muted-foreground">
                          Page {currentPage} sur {totalPages} ({filteredAppointments.length} résultats)
                        </div>
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          )}
        </div>
      </CardContent>
      
      {totalPages > 1 && (
        <CardFooter className="flex justify-center pt-2">
          {renderPagination()}
        </CardFooter>
      )}

      <AppointmentEditDialog
        open={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        appointment={editingAppointment ? {
          id: editingAppointment.id,
          appointment_datetime: editingAppointment.date.toISOString(),
          duration_minutes: editingAppointment.duration,
          appointmentType: editingAppointment.type,
          appointmentTypeId: editingAppointment.appointmentTypeId,
          notes: editingAppointment.notes,
          patientName: editingAppointment.patientName,
          patient_id: editingAppointment.patient_id,
          google_event_id: editingAppointment.google_event_id,
        } : null}
        onSave={() => {
          setIsEditDialogOpen(false);
          setEditingAppointment(null);
          fetchAppointments(); // Refresh list
        }}
      />
    </Card>
  );
}

// Sample appointment data for when not connected to Google Calendar
const SAMPLE_APPOINTMENTS: Appointment[] = [
  {
    id: "1",
    patientName: "Martin Dupont",
    email: "martin.dupont@example.com",
    phoneNumber: "0612345678",
    type: "Consultation initiale",
    date: new Date(2025, 3, 7, 10, 30),
    duration: 60,
    status: "confirmed",
    notes: "Premier rendez-vous pour évaluation"
  },
  {
    id: "2",
    patientName: "Sophie Martin",
    email: "sophie.martin@example.com",
    type: "Suivi",
    date: new Date(2025, 3, 7, 14, 0),
    duration: 30,
    status: "confirmed"
  },
  {
    id: "3",
    patientName: "Jean Petit",
    phoneNumber: "0687654321",
    type: "Traitement",
    date: new Date(2025, 3, 7, 16, 30),
    duration: 120,
    status: "pending",
    notes: "Traitement complet nécessaire"
  },
  {
    id: "4",
    patientName: "Louise Dubois",
    type: "Consultation initiale",
    date: new Date(2025, 3, 8, 9, 0),
    duration: 60,
    status: "confirmed"
  },
  {
    id: "5",
    patientName: "Pierre Lefebvre",
    type: "Suivi",
    date: new Date(2025, 3, 9, 11, 0),
    duration: 30,
    status: "confirmed"
  },
  {
    id: "6",
    patientName: "Marie Leroy",
    email: "marie.leroy@example.com",
    type: "Consultation virtuelle",
    date: new Date(2025, 3, 10, 15, 30),
    duration: 45,
    status: "confirmed"
  },
  {
    id: "7",
    patientName: "Thomas Bernard",
    type: "Traitement",
    date: new Date(2025, 3, 11, 10, 0),
    duration: 120,
    status: "cancelled",
    notes: "Client a annulé pour raisons personnelles"
  },
];
