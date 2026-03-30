import { useEffect, useState } from "react";
import { Calendar, Clock, Video, AlertCircle, Loader2, ExternalLink } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

import { format, isToday, startOfDay, endOfDay } from "date-fns";
import { fr } from "date-fns/locale";
import AppointmentTypesService from '@/services/appointmentTypesService';
import { AppointmentType } from '@/types/appointmentTypes';
import { useAuth } from '@/contexts/AuthContext';
import { CardTitle, CardHeader, CardContent, Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Define types more explicitly to match the expected query result
interface FetchedPatient {
  id: string;
  name: string | null;
  // Add other patient fields if accessed, e.g., email, phone
}

interface FetchedAppointment {
  id: string;
  appointment_datetime: string | null; // Comes as string from DB, will be parsed
  status: string | null; // Or a more specific enum if you have one for appointments table status
  appointment_type: string | null;
  duration_minutes: number | null;
  notes: string | null;
  patient_id: string | null;
  // Add any other fields selected from the appointments table by '*'
  patients: FetchedPatient | null; // This is the nested patient data
}

// This will be the type for the state
type AppointmentDisplayItem = {
  id: string;
  appointment_datetime: string | null;
  patientName: string | null;
  appointment_type?: string | null;
  appointment_type_id?: string | null;
  status?: string | null;
  duration_minutes?: number | null;
  // Add other fields needed for display, e.g. type, link to appointment details
  patients: FetchedPatient | null; // Keep patient data if needed for links or other info
};

export default function UpcomingConsultations() {
  const [appointments, setAppointments] = useState<AppointmentDisplayItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appointmentTypes, setAppointmentTypes] = useState<AppointmentType[]>([]);
  const [appointmentTypeColors, setAppointmentTypeColors] = useState<Record<string, string>>({});
  const { toast } = useToast();
  const { user } = useAuth();

  // Helper function to get subtle color for appointment type
  const getAppointmentTypeColor = (appointment: AppointmentDisplayItem) => {
    const appointmentTypeColor = appointment.appointment_type ? appointmentTypeColors[appointment.appointment_type] : null;
    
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
          borderColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.3)`,
          backgroundColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.05)`,
        };
      }
    }
    
    return null;
  };

  const fetchTodaysAppointments = async () => {
    try {
      setLoading(true);
      setError(null);
      
      if (!user) {
        setAppointments([]);
        return;
      }
      
      const now = new Date();
      const todayStart = startOfDay(now).toISOString();
      const todayEnd = endOfDay(now).toISOString();

      const { data, error: supabaseError } = await supabase
        .from('appointments')
        .select(`
          id, 
          appointment_datetime, 
          status, 
          appointment_type, 
          appointment_type_id,
          duration_minutes, 
          notes, 
          patient_id,
          user_id,
          patients (id, name)
        `)
        .eq('user_id', user.id)
        .gte('appointment_datetime', todayStart)
        .lte('appointment_datetime', todayEnd)
        .order('appointment_datetime', { ascending: true })
        .limit(4);

      if (supabaseError) {
        throw supabaseError;
      }
      
      if (data) {
        const mappedAppointments: AppointmentDisplayItem[] = data.map((appt: any) => ({
          id: appt.id,
          appointment_datetime: appt.appointment_datetime,
          patientName: appt.patients?.name || 'Patient inconnu',
          appointment_type: appt.appointment_type,
          appointment_type_id: appt.appointment_type_id,
          status: appt.status,
          duration_minutes: appt.duration_minutes,
          patients: appt.patients
        }));
        
        setAppointments(mappedAppointments);
      } else {
        setAppointments([]);
      }

    } catch (error: any) {
      console.error("Error fetching today's appointments:", error);
      setError("Impossible de charger les consultations d'aujourd'hui");
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "Impossible de charger les consultations d'aujourd'hui"
      });
    } finally {
      setLoading(false);
    }
  };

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

  useEffect(() => {
    if (user) {
      fetchTodaysAppointments();
    }
    // Consider adding a Supabase real-time subscription for appointments table if needed
  }, [user]);

  // Format date to display "Aujourd'hui", "Demain", or actual date
  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    // For this component, it will always be "Aujourd'hui" if appointments are found
    // but keeping the logic for robustness or future use if the filter changes
    if (isToday(date)) {
      return "Aujourd'hui";
    }
    // This part might not be reached if strictly filtering for today
    const tomorrow = new Date();
    tomorrow.setDate(new Date().getDate() + 1);
    if (date.toDateString() === tomorrow.toDateString()) {
      return "Demain";
    }
    return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' });
  };

  // Format time from date string
  const formatTime = (dateString: string | null) => {
    if (!dateString) return "";
    
    const date = new Date(dateString);
    // Add 1 hour to create an end time (simple assumption for demo)
    const endDate = new Date(date);
    endDate.setHours(endDate.getHours() + 1);
    
    return `${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} - ${endDate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  };

  const ConsultationSkeleton = () => (
    <div className="p-4 rounded-lg border border-border bg-background shadow-sm">
      <div className="flex justify-between items-start">
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-20" />
        </div>
        <Skeleton className="h-8 w-16" />
      </div>
    </div>
  );

  if (error) {
    return (
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-lg font-semibold">
            Aujourd'hui
          </CardTitle>
          <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={fetchTodaysAppointments} disabled={loading}>
            <Loader2 className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent className="pt-0 pb-4">
          <div className="bg-red-50 border border-red-200 text-red-600 p-4 rounded-lg flex items-center">
            <AlertCircle className="h-5 w-5 mr-2" />
            <span>{error}</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between">
        <CardTitle className="text-lg font-semibold">
          Aujourd'hui
        </CardTitle>
        <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={fetchTodaysAppointments} disabled={loading}>
          <Loader2 className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent className="pt-0 pb-4">
        {loading ? (
          <div className="space-y-3">
            <ConsultationSkeleton />
            <ConsultationSkeleton />
            <ConsultationSkeleton />
          </div>
        ) : appointments.length > 0 ? (
          <div className="space-y-3">
            {appointments.map((appointment) => {
              const typeColors = getAppointmentTypeColor(appointment);
              
              return (
                <div 
                  key={appointment.id} 
                  className="p-3 rounded-md border border-border bg-background relative"
                  style={typeColors || {}}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex-1 space-y-1 mr-2">
                      <div className="font-medium text-sm truncate">
                        {appointment.patientName}
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center">
                        <Clock className="h-3 w-3 mr-1.5 opacity-80" />
                        {formatTime(appointment.appointment_datetime)}
                        {appointment.appointment_type && (
                          <>
                            <span className="mx-1">•</span>
                            <span className="truncate">{appointment.appointment_type}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {typeColors && (
                      <div 
                        className="w-3 h-3 rounded-full absolute top-3 right-3 opacity-60"
                        style={{ backgroundColor: typeColors.borderColor }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col justify-center items-center h-24 text-muted-foreground text-sm space-y-2">
            <Calendar className="h-8 w-8 opacity-50" />
            <span>Aucune consultation aujourd'hui</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
