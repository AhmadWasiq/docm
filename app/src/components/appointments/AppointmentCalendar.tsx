import React, { useState, useEffect } from "react";
import { format, addDays, startOfWeek, addWeeks, subWeeks, addMonths, subMonths, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isSameDay, isToday, getDay, getDate, getMonth, getYear, parseISO, addMinutes, setHours, getHours, getMinutes, startOfToday, endOfWeek, addHours, differenceInMinutes } from "date-fns";
import { fr } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, AlertCircle, Grid3X3, LayoutList, Clock, Loader2, PlusCircle, RefreshCcw, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import googleAuthService from '@/services/api/googleAuthService';
import GoogleAuthButton from '@/components/GoogleAuthButton';
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import AvailabilitySettings from "./AvailabilitySettings";
import { supabase } from '@/integrations/supabase/client';
import { PostgrestError } from "@supabase/supabase-js";
import googleCalendarService from '@/services/api/googleCalendarService';
import AppointmentTypesService from '@/services/appointmentTypesService';
import { AppointmentType } from '@/types/appointmentTypes';
import { useAuth } from '@/contexts/AuthContext';
import AppointmentDetailsDialog from './AppointmentDetailsDialog';
import AppointmentEditDialog from './AppointmentEditDialog';

type AppointmentCalendarProps = {
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  onCreateAppointment?: (date?: Date) => void;
  onEditAppointment?: (appointmentId: string) => void;
  isConnected: boolean | null;
  showGoogleCalendarEvents: boolean;
  refreshKey?: number; // Add refresh key prop
};

type CalendarView = "week" | "month";

interface AppointmentCalendarData {
  id: string;
  patient_id?: string;
  patientName?: string;
  appointmentType?: string;
  appointmentTypeId?: string;
  appointment_datetime: string;
  duration_minutes?: number;
  status?: "pending" | "confirmed" | "cancelled" | "completed" | "rescheduled" | "external";
  notes?: string;
  google_event_id?: string;
  isExternal?: boolean;
}

export default function AppointmentCalendar({ selectedDate, onDateChange, onCreateAppointment, onEditAppointment, isConnected, showGoogleCalendarEvents, refreshKey }: AppointmentCalendarProps) {
  const [currentView, setCurrentView] = useState<CalendarView>("week");
  const [currentWeek, setCurrentWeek] = useState(startOfWeek(selectedDate, { weekStartsOn: 1 }));
  const [currentMonth, setCurrentMonth] = useState(startOfMonth(selectedDate));
  const [events, setEvents] = useState<AppointmentCalendarData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const { user } = useAuth(); // Add authentication
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  
  // Appointment details dialog state
  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentCalendarData | null>(null);
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<AppointmentCalendarData | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  
  // Appointment types for color mapping
  const [appointmentTypes, setAppointmentTypes] = useState<AppointmentType[]>([]);
  const [appointmentTypeColors, setAppointmentTypeColors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (user) {
      fetchEvents();
    }
  }, [currentView, currentWeek, currentMonth, isConnected, refreshKey, user]);

  // Fetch appointment types for color mapping
  useEffect(() => {
    const fetchAppointmentTypes = async () => {
      try {
        const types = await AppointmentTypesService.getAppointmentTypes();
        setAppointmentTypes(types);
        
        // Create color mapping by appointment type name
        const colorMap: Record<string, string> = {};
        types.forEach(type => {
          colorMap[type.name] = type.color;
        });
        setAppointmentTypeColors(colorMap);
      } catch (error) {
        console.error('Error fetching appointment types:', error);
      }
    };

    fetchAppointmentTypes();
  }, []);

  // Helper function to get event color based on appointment type
  const getEventColor = (event: AppointmentCalendarData) => {
    // For external events, always use cyan
    if (event.isExternal) {
      return {
        background: 'bg-cyan-100',
        text: 'text-cyan-800',
        border: 'border-cyan-300',
        darkText: 'text-cyan-700'
      };
    }

    // Get appointment type color if available
    const appointmentTypeColor = event.appointmentType ? appointmentTypeColors[event.appointmentType] : null;
    
    if (appointmentTypeColor) {
      // Convert hex color to RGB for alpha transparency
      const hexToRgb = (hex: string) => {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? {
          r: parseInt(result[1], 16),
          g: parseInt(result[2], 16),
          b: parseInt(result[3], 16)
        } : null;
      };

      const rgb = hexToRgb(appointmentTypeColor);
      if (rgb) {
        return {
          background: '',
          text: '',
          border: '',
          darkText: '',
          customStyle: {
            backgroundColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.15)`,
            color: appointmentTypeColor,
            borderColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.3)`,
            borderWidth: '1px',
            borderStyle: 'solid'
          }
        };
      }
    }

    // Fallback to status-based colors
    switch (event.status) {
      case 'confirmed':
        return {
          background: 'bg-green-100',
          text: 'text-green-800',
          border: 'border-green-300',
          darkText: 'text-green-700'
        };
      case 'pending':
        return {
          background: 'bg-yellow-100',
          text: 'text-yellow-800',
          border: 'border-yellow-300',
          darkText: 'text-yellow-700'
        };
      case 'cancelled':
        return {
          background: 'bg-red-50',
          text: 'text-red-600',
          border: 'border-red-200',
          darkText: 'text-red-600'
        };
      case 'completed':
        return {
          background: 'bg-blue-100',
          text: 'text-blue-800',
          border: 'border-blue-300',
          darkText: 'text-blue-700'
        };
      case 'rescheduled':
        return {
          background: 'bg-purple-100',
          text: 'text-purple-800',
          border: 'border-purple-300',
          darkText: 'text-purple-700'
        };
      default:
        return {
          background: 'bg-gray-100',
          text: 'text-gray-800',
          border: 'border-gray-300',
          darkText: 'text-gray-700'
        };
    }
  };

  const fetchEvents = async () => {
    try {
      setIsLoading(true);
      setError(null);
      let finalEvents: AppointmentCalendarData[] = [];

      if (!user) {
        setEvents([]);
        return;
      }

      let startDate, endDate;
      if (currentView === "week") {
        startDate = currentWeek;
        endDate = addDays(currentWeek, 7);
      } else { // month
        startDate = startOfWeek(startOfMonth(currentMonth));
        endDate = endOfMonth(addDays(startDate, 35));
      }

      // --- Fetch Supabase Appointments --- 
      const { data: supabaseAppointments, error: supabaseError } = await supabase
        .from('appointments')
        .select('*, patients(name, email, phone)') // Fetch necessary fields
        .eq('user_id', user.id) // 🔒 CRITICAL: Filter by authenticated user
        .gte('appointment_datetime', startDate.toISOString())
        .lt('appointment_datetime', endDate.toISOString());
        // Removed status filter here to ensure we get cancelled/completed if needed later?
        // .in('status', ['pending', 'confirmed', 'rescheduled']);

      if (supabaseError) {
        console.error('[Calendar] Error fetching appointments from Supabase:', supabaseError);
        // Don't throw yet, try fetching GCal if enabled
        setError(`Erreur chargement Supabase: ${supabaseError.message}`);
      }
      
      const mappedSupabaseEvents: AppointmentCalendarData[] = (supabaseAppointments || []).map((appt: any) => ({
        id: appt.id,
        appointment_datetime: appt.appointment_datetime,
        duration_minutes: appt.duration_minutes,
        status: appt.status as AppointmentCalendarData['status'],
        appointmentType: appt.appointment_type,
        appointmentTypeId: appt.appointment_type_id,
        google_event_id: appt.google_event_id,
        notes: appt.notes,
        patientName: appt.patients?.name || 'Patient Inconnu',
        patient_id: appt.patient_id,
        isExternal: false, // Mark as internal
      }));
      finalEvents = mappedSupabaseEvents;
      const supabaseEventIds = new Set(mappedSupabaseEvents.map(e => e.google_event_id).filter(id => id));

      // --- Fetch Google Calendar Events (if enabled and connected) ---
      if (showGoogleCalendarEvents && isConnected) {
          console.log("[Calendar] Fetching external Google Calendar events...");
          try {
              // Ensure startDate and endDate are valid Date objects
              if (!(startDate instanceof Date) || !(endDate instanceof Date)) {
                  console.error("[Calendar] Invalid dates for GCal fetch. startDate:", startDate, "endDate:", endDate);
                  // Skip GCal fetching if dates are invalid
              } else {
                  console.log(`[Calendar] GCal fetch range: START: ${startDate.toISOString()} END: ${endDate.toISOString()}`);
                  const gcalResponse = await googleCalendarService.listEvents(
                      'primary', 
                      startDate, // Pass Date object directly
                      endDate,   // Pass Date object directly
                      250 // Max results
                  );

                  if (gcalResponse && gcalResponse.items) {
                      const externalEvents: AppointmentCalendarData[] = gcalResponse.items
                          .filter(gEvent => gEvent.id && !supabaseEventIds.has(gEvent.id)) // Filter out events already present in Supabase via google_event_id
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
                                  appointment_datetime: gEvent.start?.dateTime || gEvent.start?.date, // Keep as string
                                  duration_minutes: duration,
                                  status: 'external', // Mark as external (or use gEvent.status mapping if needed)
                                  appointmentType: 'Externe', // Default type for external
                                  google_event_id: gEvent.id,
                                  notes: gEvent.description,
                                  patientName: gEvent.summary || 'Événement externe', // Use summary as name
                                  patient_id: undefined, // No patient link
                                  isExternal: true, // Mark as external
                              };
                          });
                      console.log("[Calendar] Found external events to merge:", externalEvents);
                      finalEvents = [...finalEvents, ...externalEvents];
                  } else {
                     console.log("[Calendar] No external GCal events found or invalid response.");
                  }
              }
          } catch(gcalError: any) {
              console.error("[Calendar] Error fetching Google Calendar events:", gcalError);
              // Append GCal error to existing error message if any
              setError(prev => `${prev ? prev + "; " : ""}Erreur chargement GCal: ${gcalError.message || 'Inconnue'}`);
          }
      }

      // Sort final list before setting state (optional)
      finalEvents.sort((a, b) => {
        if (!a.appointment_datetime || !b.appointment_datetime) return 0;
        try {
             return parseISO(a.appointment_datetime).getTime() - parseISO(b.appointment_datetime).getTime();
        } catch(e) { return 0; }
      });

      setEvents(finalEvents);
      console.log('[Calendar] Final events set (Supabase + External if enabled):', finalEvents);

    } catch (error) { // Catch outer errors (e.g., initial Supabase error if we re-throw)
      // ... (existing catch block might need adjustment if Supabase errors are handled earlier) ...
      console.error('[Calendar] General error in fetchEvents:', error);
      setError(prev => `${prev ? prev + "; " : ""}Erreur générale: ${error.message || 'Inconnue'}`);
      setEvents([]); // Clear events on major error
    } finally {
      setIsLoading(false);
    }
  };

  const handlePrevious = () => {
    if (currentView === "week") {
      setCurrentWeek(subWeeks(currentWeek, 1));
    } else {
      setCurrentMonth(subMonths(currentMonth, 1));
    }
  };

  const handleNext = () => {
    if (currentView === "week") {
      setCurrentWeek(addWeeks(currentWeek, 1));
    } else {
      setCurrentMonth(addMonths(currentMonth, 1));
    }
  };

  const handleToday = () => {
    const today = new Date();
    if (currentView === "week") {
      setCurrentWeek(startOfWeek(today, { weekStartsOn: 1 }));
    } else {
      setCurrentMonth(startOfMonth(today));
    }
    onDateChange(today);
  };

  const handleViewChange = (value: CalendarView) => {
    if (value) setCurrentView(value);
  };

  const handleRefresh = () => {
    fetchEvents();
  };

  const handleSelectTimeSlot = (day: Date, hour: number) => {
    const newDate = new Date(day);
    newDate.setHours(hour);
    newDate.setMinutes(0);
    onDateChange(newDate);
    if (onCreateAppointment) {
      onCreateAppointment();
    }
  };

  const handleSelectDay = (day: Date) => {
    onDateChange(day);
    if (currentView === "month") {
      // Open create dialog directly at a sensible default time instead of switching views
      if (onCreateAppointment) {
        const defaultDateTime = new Date(day);
        defaultDateTime.setHours(10, 0, 0, 0);
        onDateChange(defaultDateTime);
        onCreateAppointment(defaultDateTime);
      }
    }
  };

  const getEventsForDay = (day: Date): AppointmentCalendarData[] => {
    return events.filter(event => {
      if (!event.appointment_datetime) return false;
      const eventStartDate = parseISO(event.appointment_datetime);
      return isSameDay(eventStartDate, day);
    }).sort((a, b) => {
      if (!a.appointment_datetime || !b.appointment_datetime) return 0;
      return parseISO(a.appointment_datetime).getTime() - parseISO(b.appointment_datetime).getTime();
    });
  };

  const getEventsForDayAndHour = (day: Date, hour: number): AppointmentCalendarData[] => {
    return events.filter(event => {
      if (!event.appointment_datetime) return false;
      const eventStartDate = parseISO(event.appointment_datetime);
      const eventEndDate = addMinutes(eventStartDate, event.duration_minutes || 60); 
      
      const slotStart = setHours(day, hour);
      const slotEnd = addHours(slotStart, 1);

      return isSameDay(eventStartDate, day) && 
             eventStartDate < slotEnd && 
             eventEndDate > slotStart;
    }).sort((a, b) => {
      if (!a.appointment_datetime || !b.appointment_datetime) return 0;
      return parseISO(a.appointment_datetime).getTime() - parseISO(b.appointment_datetime).getTime();
    });
  };

  const renderWeekDays = () => {
    const days = eachDayOfInterval({ start: currentWeek, end: addDays(currentWeek, 6) });
    return days.map(day => (
      <div 
        key={day.toISOString()}
        className={cn(
          "p-2 border-r", 
          "flex flex-col items-center", 
          isToday(day) && "bg-primary/10 font-semibold text-primary",
          day < startOfToday() && "text-muted-foreground/70"
        )}
        onClick={() => onDateChange(day)}
      >
        <div>{format(day, "EEE", { locale: fr })}</div>
        <div className="text-2xl">{format(day, "d")}</div>
        {getEventsForDay(day).length > 0 && (
           <div className="mt-1 h-1.5 w-1.5 rounded-full bg-primary/50 mx-auto"></div>
        )}
      </div>
    ));
  };

  const renderTimeSlots = () => {
    const hours = Array.from({ length: (22 - 6) + 1 }, (_, i) => i + 6);
    const daysInWeek = eachDayOfInterval({ start: currentWeek, end: addDays(currentWeek, 6) });

    return (
      <div className="grid grid-cols-[60px_1fr] flex-grow">
        <div className="border-r">
          <div className="h-8 border-b sticky top-0 bg-background z-20"></div>
          {hours.map(hour => (
            <div key={`time-${hour}`} className="h-16 border-b text-xs text-muted-foreground p-1 text-center sticky left-0 bg-background z-10 flex items-center justify-center">
              {format(setHours(new Date(), hour), 'HH:mm')}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 col-span-1">
          {daysInWeek.map(day => (
            <div key={`daycol-${day.toISOString()}`} className="col-span-1 border-r relative">
              <div className="h-8 border-b sticky top-0 bg-background z-20"></div>
              {hours.map(hour => {
                const eventsInSlot = getEventsForDayAndHour(day, hour);
                return (
                  <div
                    key={`slot-${day.toISOString()}-${hour}`}
                    className="h-16 border-b relative p-0.5 group hover:bg-primary/5 cursor-pointer transition-colors duration-150 ease-in-out"
                    onClick={() => handleSlotClick(setHours(day, hour))}
                  >
                    {!isLoading && eventsInSlot.length === 0 && (
                       <PlusCircle className="w-4 h-4 text-primary/40 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity" />
                    )}
                    {eventsInSlot.map(event => {
                      if (!event.appointment_datetime) return null;
                      const eventStart = parseISO(event.appointment_datetime);
                      const eventEnd = addMinutes(eventStart, event.duration_minutes || 60);
                      
                      const slotStartDateTime = setHours(day, hour);

                      let topOffset = 0;
                      if (isSameDay(eventStart, day) && getHours(eventStart) === hour) {
                        topOffset = (getMinutes(eventStart) / 60) * 100;
                      } else if (eventStart < slotStartDateTime) {
                        topOffset = 0;
                      }

                      let currentSlotEventDurationMinutes = 0;
                      if (eventStart >= addHours(slotStartDateTime, 1)) {
                         currentSlotEventDurationMinutes = 0;
                      } else if (eventEnd <= slotStartDateTime) {
                         currentSlotEventDurationMinutes = 0;
                      } else {
                        const effectiveEventStartInSlot = eventStart < slotStartDateTime ? slotStartDateTime : eventStart;
                        const effectiveEventEndInSlot = eventEnd > addHours(slotStartDateTime, 1) ? addHours(slotStartDateTime, 1) : eventEnd;
                        currentSlotEventDurationMinutes = (effectiveEventEndInSlot.getTime() - effectiveEventStartInSlot.getTime()) / (1000 * 60);
                      }
                      
                      currentSlotEventDurationMinutes = Math.max(currentSlotEventDurationMinutes, 0);

                      const height = Math.min((currentSlotEventDurationMinutes / 60) * 100, 100 - topOffset);

                      if (height <= 0) return null;

                      const eventColors = getEventColor(event);
                      
                      return (
                        <div
                          key={event.id}
                          className={cn(
                            "absolute left-0.5 right-0.5 p-1 rounded text-[10px] overflow-hidden shadow border",
                            "cursor-pointer hover:shadow-lg hover:scale-[1.01] hover:brightness-105 transition-all duration-150 ease-in-out",
                            event.status === 'cancelled' && "line-through",
                            // Use appointment type colors or fallback to status colors
                            !eventColors.customStyle && eventColors.background,
                            !eventColors.customStyle && eventColors.text,
                            !eventColors.customStyle && eventColors.border
                          )}
                          style={{ 
                              top: `${topOffset}%`, 
                              height: `${height}%`,
                              // Use custom style for appointment type colors
                              ...(eventColors.customStyle || {})
                          }}
                          title={`${format(eventStart, 'HH:mm')} - ${format(eventEnd, 'HH:mm')} ${event.patientName || ''} (${event.appointmentType || 'N/A'})`}
                          onClick={(e) => { e.stopPropagation(); handleEventClick(event);}}
                        >
                          <div className="font-semibold truncate">{format(eventStart, 'HH:mm')} {event.patientName || ''}</div>
                          <div className="text-[9px] truncate">{event.appointmentType || 'Consultation'}</div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderMonthDays = () => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });

    const days = eachDayOfInterval({ start: startDate, end: endDate });
    const weeks: Date[][] = [];
    let currentWeekSlice: Date[] = [];

    days.forEach((day, index) => {
      currentWeekSlice.push(day);
      if ((index + 1) % 7 === 0) {
        weeks.push(currentWeekSlice);
        currentWeekSlice = [];
      }
    });

    return (
      <div className="grid grid-cols-7">
        {weeks.length > 0 && weeks[0].map(dayInFirstWeek => (
          <div key={`header-${getDay(dayInFirstWeek)}`} className="py-2 text-center font-medium text-muted-foreground text-sm border-b border-r">
            {format(dayInFirstWeek, "EEE", { locale: fr })}
          </div>
        ))}

        {weeks.map((week, weekIndex) => (
          <React.Fragment key={`week-${weekIndex}`}>
            {week.map(day => {
              const isCurrentMonthDay = isSameMonth(day, currentMonth);
              const appointmentsOnDay = getEventsForDay(day);
              const hasAppointments = appointmentsOnDay.length > 0;
              return (
                <div
                  key={day.toISOString()}
                  className={cn(
                    "group h-32 border-b border-r p-1.5 overflow-y-auto relative",
                    !isCurrentMonthDay && "bg-muted/30 text-muted-foreground/50",
                    isToday(day) && isCurrentMonthDay && "bg-primary/5",
                    isCurrentMonthDay ? "hover:bg-primary/10 cursor-pointer" : "cursor-default"
                  )}
                  onClick={() => isCurrentMonthDay && handleSelectDay(day)}
                >
                  <div className={cn("font-medium mb-1", isToday(day) && isCurrentMonthDay && "text-primary")}>
                    {format(day, "d")}
                  </div>
                  {isCurrentMonthDay && appointmentsOnDay.slice(0, 3).map(event => {
                    if (!event.appointment_datetime) return null;
                    const eventStart = parseISO(event.appointment_datetime);
                    const eventColors = getEventColor(event);
                    
                    return (
                      <div
                        key={event.id}
                        className={cn(
                          "p-0.5 mb-0.5 rounded text-[10px] overflow-hidden truncate",
                          event.status === 'cancelled' && "line-through",
                          // Use appointment type colors or fallback to status colors
                          !eventColors.customStyle && eventColors.background,
                          !eventColors.customStyle && eventColors.darkText
                        )}
                        style={eventColors.customStyle || {}}
                        title={`${format(eventStart, 'HH:mm')} ${event.patientName || ''}`}
                        onClick={(e) => {e.stopPropagation(); handleEventClick(event);}}
                      >
                        {format(eventStart, "HH:mm")} {event.patientName || ''}
                      </div>
                    );
                  })}
                  {isCurrentMonthDay && appointmentsOnDay.length > 3 && (
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      + {appointmentsOnDay.length - 3} de plus
                    </div>
                  )}
                  {isCurrentMonthDay && (
                     <button 
                        onClick={(e) => { e.stopPropagation(); onCreateAppointment && onCreateAppointment(day); }}
                        className="absolute bottom-1 right-1 p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Ajouter un RDV ce jour"
                      >
                        <PlusCircle className="w-4 h-4 text-primary/70 hover:text-primary" />
                      </button>
                  )}
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    );
  };

  const handleEventClick = (event: AppointmentCalendarData) => {
    console.log("[Calendar] Clicked event:", event);
    setSelectedAppointment(event);
    setIsDetailsDialogOpen(true);
  };

  const handleSlotClick = (dateTime: Date) => {
    console.log("[Calendar] Clicked slot:", dateTime);
    if (onCreateAppointment) {
      onCreateAppointment(dateTime);
    }
  };

    const handleEditAppointment = (appointment: AppointmentCalendarData) => {
    console.log("Edit appointment:", appointment);

    if (appointment.isExternal) {
      toast({
        title: "Action non autorisée",
        description: "Les événements externes ne peuvent pas être modifiés.",
        variant: "destructive"
      });
      return;
    }

    // Close details dialog and open edit dialog
    setIsDetailsDialogOpen(false);
    setEditingAppointment(appointment);
    setIsEditDialogOpen(true);
  };

  const handleDeleteAppointment = async (appointment: AppointmentCalendarData) => {
    console.log("Delete appointment:", appointment);
    
    if (appointment.isExternal) {
      toast({
        title: "Action non autorisée",
        description: "Les événements externes ne peuvent pas être supprimés.",
        variant: "destructive"
      });
      return;
    }

    try {
      // Delete from Supabase
      const { error: supabaseError } = await supabase
        .from('appointments')
        .delete()
        .eq('id', appointment.id);

      if (supabaseError) {
        throw supabaseError;
      }

      // Delete from Google Calendar if it has a google_event_id
      if (appointment.google_event_id) {
        try {
          await googleCalendarService.deleteEvent(appointment.google_event_id);
          toast({
            title: "Rendez-vous supprimé",
            description: "Le rendez-vous a été supprimé de Supabase et Google Calendar.",
          });
        } catch (gcalError) {
          console.error("Error deleting from Google Calendar:", gcalError);
          toast({
            title: "Suppression partielle",
            description: "Rendez-vous supprimé de Supabase, mais erreur lors de la suppression dans Google Calendar.",
            variant: "destructive"
          });
        }
      } else {
        toast({
          title: "Rendez-vous supprimé",
          description: "Le rendez-vous a été supprimé avec succès.",
        });
      }

      // Refresh the calendar
      fetchEvents();
      
    } catch (error) {
      console.error("Error deleting appointment:", error);
      toast({
        title: "Erreur",
        description: "Impossible de supprimer le rendez-vous.",
        variant: "destructive"
      });
    }
  };

  if (!isConnected) {
    return (
      <div className="flex flex-col items-center justify-center h-[500px] p-6 bg-gray-50 rounded-lg">
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" />
        <h3 className="text-lg font-medium mb-2">Connexion Google Requise</h3>
        <p className="text-sm text-muted-foreground text-center mb-6">
          Connectez votre compte Google pour afficher et gérer vos rendez-vous Calendar.
        </p>
        <GoogleAuthButton variant="default" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-4">
          <div className="flex gap-1">
            <Button variant="outline" size="icon" onClick={handlePrevious}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" onClick={handleNext}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          
          <Button variant="outline" onClick={handleToday}>
            Aujourd'hui
          </Button>
          
          <div className="text-xl font-bold">
            {currentView === "week"
              ? `${format(currentWeek, "d", { locale: fr })} - ${format(addDays(currentWeek, 6), "d MMMM yyyy", { locale: fr })}`
              : format(currentMonth, "MMMM yyyy", { locale: fr })}
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          <ToggleGroup type="single" value={currentView} onValueChange={handleViewChange}>
            <ToggleGroupItem value="week">
              <LayoutList className="w-4 h-4 mr-1" />
              Semaine
            </ToggleGroupItem>
            <ToggleGroupItem value="month">
              <Grid3X3 className="w-4 h-4 mr-1" />
              Mois
            </ToggleGroupItem>
          </ToggleGroup>
          
          <Button
            variant="outline"
            size="icon"
            onClick={handleRefresh}
            disabled={isLoading}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCcw className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>
      
      {!isConnected && (
        <Alert variant="default">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Connectez votre calendrier Google</AlertTitle>
          <AlertDescription>
            Pour voir et gérer vos rendez-vous, connectez-vous à Google Calendar.
            <div className="mt-2">
              <GoogleAuthButton />
            </div>
          </AlertDescription>
        </Alert>
      )}
      
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Erreur</AlertTitle>
          <AlertDescription>
            {error}
            <Button 
              variant="outline" 
              size="sm" 
              onClick={fetchEvents}
              className="mt-2"
            >
              Réessayer
            </Button>
          </AlertDescription>
        </Alert>
      )}
      
      {isConnected && !error && (
        <div className="border rounded-md overflow-hidden">
          {currentView === "week" ? (
            <div className="flex flex-col">
              <div className="grid grid-cols-[60px_1fr] border-b">
                <div className="border-r h-full"></div>
                <div className="grid grid-cols-7">
                  {renderWeekDays()}
                </div>
              </div>
              {renderTimeSlots()}
            </div>
          ) : (
            renderMonthDays()
          )}
        </div>
      )}
      
      <BlurredDialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Paramètres de disponibilité</DialogTitle>
            <DialogDescription>
              Configurez vos heures de disponibilité et jours de fermeture.
            </DialogDescription>
          </DialogHeader>
          <AvailabilitySettings />
        </DialogContent>
      </BlurredDialog>

      {/* Appointment Details Dialog */}
              <AppointmentDetailsDialog
          open={isDetailsDialogOpen}
          onOpenChange={setIsDetailsDialogOpen}
          appointment={selectedAppointment}
          onEdit={handleEditAppointment}
          onDelete={handleDeleteAppointment}
        />

        <AppointmentEditDialog
          open={isEditDialogOpen}
          onOpenChange={setIsEditDialogOpen}
          appointment={editingAppointment}
          onSave={() => {
            setIsEditDialogOpen(false);
            setEditingAppointment(null);
            fetchEvents(); // Refresh calendar
          }}
        />
    </div>
  );
}
