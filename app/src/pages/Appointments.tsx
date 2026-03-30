import React, { useState, useEffect } from "react";
import { format } from "date-fns";
import { Calendar, Plus, Users, Link2, Loader2, Tag } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Layout from "@/components/layout/Layout";
import AppointmentCalendar from "@/components/appointments/AppointmentCalendar";

import AppointmentList from "@/components/appointments/AppointmentList";
import AppointmentForm from "@/components/appointments/AppointmentForm";
import RDVSettingsDialog from "@/components/appointments/RDVSettingsDialog";
import googleCalendarService from "@/services/api/googleCalendarService";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

export default function Appointments() {
  const [currentView, setCurrentView] = useState<"calendar" | "list">(() =>
    (localStorage.getItem('appointments_view') as "calendar" | "list") || "calendar"
  );
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAppointmentId, setEditingAppointmentId] = useState<string | undefined>(undefined);
  const [isGoogleConnected, setIsGoogleConnected] = useState<boolean | null>(null);
  const [isLoadingConnection, setIsLoadingConnection] = useState<boolean>(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [upcomingAppointment, setUpcomingAppointment] = useState<{
    patientName: string;
    type: string;
    time: string;
  } | null>(null);
  const [todayCount, setTodayCount] = useState(0);
  const [monthlyCount, setMonthlyCount] = useState(0);
  const [lastMonthCount, setLastMonthCount] = useState(0);
  const [listRefreshKey, setListRefreshKey] = useState(0);
  const [calendarRefreshKey, setCalendarRefreshKey] = useState(0);
  const [showExternalGCalEvents, setShowExternalGCalEvents] = useState(false);
  const [isRDVSettingsOpen, setIsRDVSettingsOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const checkConnection = async () => {
      if (!isMounted) return;
      console.log("Appointments: Checking Google connection...");
      setIsLoadingConnection(true);
      setConnectionError(null);
      try {
        const { data, error } = await supabase.functions.invoke('check-google-connection');
        if (!isMounted) return;

        if (error) {
          console.error("Error checking Google connection:", error);
          setIsGoogleConnected(false);
          setConnectionError(error.message || "Erreur lors de la vérification de la connexion Google.");
        } else {
          console.log("Appointments: Google connection status:", data.isConnected);
          setIsGoogleConnected(data.isConnected);
          if (data.isConnected) {
            fetchAppointmentStats();
          }
        }
      } catch (err: any) {
        if (!isMounted) return;
        console.error("Exception checking Google connection:", err);
        setIsGoogleConnected(false);
        setConnectionError(err.message || "Une exception s'est produite lors de la vérification.");
      } finally {
        if (isMounted) setIsLoadingConnection(false);
      }
    };

    checkConnection();

    // --- Fetch Setting (Simulated) ---
    // TODO: Replace this with actual fetching from user/clinic settings in Supabase
    const fetchDisplayPreference = async () => {
        if (!isMounted) return;
        console.log("Appointments: Fetching calendar display preference from Supabase for calendar use...");
        try {
            const { data: authData, error: authError } = await supabase.auth.getUser();
            if (authError || !authData.user) {
                console.error("User not authenticated, cannot fetch settings.", authError);
                // Default to false if user not found or error
                if (isMounted) setShowExternalGCalEvents(false);
                return;
            }

            const { data: setting, error: dbError } = await supabase
                .from('user_preferences')
                .select('show_external_calendar')
                .eq('user_id', authData.user.id)
                .single();

            if (dbError) {
                if (dbError.code === 'PGRST116') { // PGRST116: Row not found
                    console.log("No setting found for show_external_calendar in user_preferences, defaulting to false.");
                    if (isMounted) setShowExternalGCalEvents(false);
                    // Optionally, create a default preference row here if it's guaranteed not to exist
                    // and upsert isn't configured to create it implicitly on first write.
                    // Example: await supabase.from('user_preferences').insert({ user_id: authData.user.id, show_external_calendar: false, theme_preference: 'default' });
                    // However, the upsert in handleToggleExternalGCalEvents should handle creation.
                } else {
                    console.error("Error fetching show_external_calendar setting from user_preferences:", dbError);
                    toast({ title: "Erreur", description: "Impossible de charger la préférence d'affichage du calendrier externe.", variant: "destructive" });
                    if (isMounted) setShowExternalGCalEvents(false); // Default on error
                }
            } else if (setting && isMounted) {
                setShowExternalGCalEvents(setting.show_external_calendar);
                console.log("Fetched show_external_calendar:", setting.show_external_calendar);
            } else if (isMounted) {
                 setShowExternalGCalEvents(false); // Default if setting is null/undefined for some reason
            }
        } catch (err) {
            console.error("Appointments: Exception fetching display preference:", err);
            if (isMounted) setShowExternalGCalEvents(false);
            // Toast can be removed if settings page handles its own errors for fetching
            // toast({ title: "Erreur", description: "Une exception s'est produite lors du chargement des paramètres d'affichage.", variant: "destructive" });
        } finally {
            // if (isMounted) setIsLoadingSettings(false); // Removed
        }
    };
    fetchDisplayPreference(); 

    return () => { isMounted = false; };
  }, []);

  const handleConnectGoogle = async () => {
    setIsLoadingConnection(true);
    setConnectionError(null);
    const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    const redirectUri = `${window.location.origin}/google-callback`;
    const scopes = [
        'https://www.googleapis.com/auth/gmail.modify', 
        'https://www.googleapis.com/auth/gmail.compose', 
        'https://www.googleapis.com/auth/gmail.send', 
        'https://www.googleapis.com/auth/calendar', 
        'https://www.googleapis.com/auth/calendar.events'
    ].join(' ');
    
    const oauthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    oauthUrl.searchParams.set('client_id', googleClientId);
    oauthUrl.searchParams.set('redirect_uri', redirectUri);
    oauthUrl.searchParams.set('response_type', 'code');
    oauthUrl.searchParams.set('scope', scopes);
    oauthUrl.searchParams.set('access_type', 'offline');
    
    window.location.href = oauthUrl.toString();
  };

  const fetchAppointmentStats = async () => {
    console.log("Appointments: Fetching stats because Google connection is confirmed.");
    try {
      const today = new Date();
      const todayStart = new Date(today);
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date(today);
      todayEnd.setHours(23, 59, 59, 999);
      
      const todayResponse = await googleCalendarService.listEvents('primary', todayStart, todayEnd);
      if (todayResponse && todayResponse.items) {
        setTodayCount(todayResponse.items.length);
        
        const now = new Date();
        const upcomingEvents = todayResponse.items
          .filter((event: any) => new Date(event.start.dateTime) > now)
          .sort((a: any, b: any) => new Date(a.start.dateTime).getTime() - new Date(b.start.dateTime).getTime());
        
        if (upcomingEvents.length > 0) {
          const nextEvent = upcomingEvents[0];
          const startTime = new Date(nextEvent.start.dateTime);
          const minutesUntil = Math.floor((startTime.getTime() - now.getTime()) / 60000);
          
          let patientName = nextEvent.summary;
          let appointmentType = '';
          
          if (nextEvent.description) {
            const descriptionLines = nextEvent.description.split('\n');
            const patientLine = descriptionLines.find((line: string) => line.startsWith('Patient:'));
            const typeLine = descriptionLines.find((line: string) => line.startsWith('Type:'));
            
            if (patientLine) {
              patientName = patientLine.replace('Patient:', '').trim();
            }
            
            if (typeLine) {
              appointmentType = typeLine.replace('Type:', '').trim();
            }
          } else if (nextEvent.summary.includes(' - ')) {
            const parts = nextEvent.summary.split(' - ');
            patientName = parts[0].trim();
            appointmentType = parts[1].trim();
          }
          
          setUpcomingAppointment({
            patientName,
            type: appointmentType || 'Consultation',
            time: minutesUntil <= 60 ? `Dans ${minutesUntil} minutes` : format(startTime, 'HH:mm')
          });
        } else {
          setUpcomingAppointment(null);
        }
      } else {
         setTodayCount(0);
         setUpcomingAppointment(null);
      }
      
      const thisMonth = new Date();
      const firstDayOfMonth = new Date(thisMonth.getFullYear(), thisMonth.getMonth(), 1);
      const lastDayOfMonth = new Date(thisMonth.getFullYear(), thisMonth.getMonth() + 1, 0, 23, 59, 59);
      
      const thisMonthResponse = await googleCalendarService.listEvents(
        'primary', 
        firstDayOfMonth, 
        lastDayOfMonth,
        250
      );
      setMonthlyCount(thisMonthResponse?.items?.length || 0);
      
      const lastMonth = new Date();
      lastMonth.setMonth(lastMonth.getMonth() - 1);
      const firstDayOfLastMonth = new Date(lastMonth.getFullYear(), lastMonth.getMonth(), 1);
      const lastDayOfLastMonth = new Date(lastMonth.getFullYear(), lastMonth.getMonth() + 1, 0, 23, 59, 59);
      
      const lastMonthResponse = await googleCalendarService.listEvents(
        'primary', 
        firstDayOfLastMonth, 
        lastDayOfLastMonth,
        250
      );
      setLastMonthCount(lastMonthResponse?.items?.length || 0);
      
    } catch (error: any) {
      console.error('Error fetching appointment stats:', error);
      if (error instanceof Error && (error.message.includes('401') || error.message.includes('Unauthorized') || error.message.includes('token expired') || error.message.includes('Google account not connected'))) {
        console.warn("Setting Google Connected to false due to error during stats fetch.");
        setIsGoogleConnected(false);
        setConnectionError("La session Google est invalide ou a expiré. Veuillez reconnecter.");
      } else {
        toast({ title: "Erreur", description: "Impossible de charger les statistiques d'agenda.", variant: "destructive" });
      }
      setTodayCount(0);
      setMonthlyCount(0);
      setLastMonthCount(0);
      setUpcomingAppointment(null);
    }
  };

  const handleNewAppointment = (date?: Date) => {
    if (date) {
      setSelectedDate(date);
    }
    setEditingAppointmentId(undefined); // Clear any editing state
    setIsFormOpen(true);
  };

  const handleEditAppointment = (appointmentId: string) => {
    setEditingAppointmentId(appointmentId);
    setIsFormOpen(true);
  };

  const handleAppointmentSaved = () => {
    setIsFormOpen(false);
    setEditingAppointmentId(undefined); // Clear editing state
    setListRefreshKey(prevKey => prevKey + 1);
    setCalendarRefreshKey(prevKey => prevKey + 1); // Also refresh calendar
    if (isGoogleConnected) {
      fetchAppointmentStats();
    }
  };

  const calculatePercentageChange = () => {
    if (lastMonthCount === 0 && monthlyCount > 0) return 100;
    if (lastMonthCount === 0) return 0;
    return Math.round(((monthlyCount - lastMonthCount) / lastMonthCount) * 100);
  };

  const percentageChange = calculatePercentageChange();

  const renderContent = () => {
     if (isLoadingConnection || isGoogleConnected === null) {
      return (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Vérification de la connexion Google Agenda...</span>
        </div>
      );
    }

    if (!isGoogleConnected) {
      return (
        <div className="flex items-center justify-center h-full p-6">
          <Alert variant={connectionError ? "destructive" : "default"}>
             <Link2 className="h-4 w-4" />
             <AlertTitle>
               {connectionError ? "Erreur de connexion" : "Connexion à Google Agenda requise"}
             </AlertTitle>
             <AlertDescription>
                {connectionError 
                  ? connectionError 
                  : "Pour afficher et gérer vos rendez-vous, veuillez connecter votre compte Google Agenda."}
               <Button 
                 onClick={handleConnectGoogle} 
                 className="mt-4 ml-auto block"
                 disabled={isLoadingConnection}
               >
                 {isLoadingConnection ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                 {connectionError ? "Réessayer la connexion" : "Connecter Google Agenda"}
               </Button>
             </AlertDescription>
           </Alert>
        </div>
      );
    }
    
    return (
        <Tabs value={currentView} onValueChange={(value) => {
          setCurrentView(value as "calendar" | "list");
          try { localStorage.setItem('appointments_view', value); } catch {}
        }}>
          <div className="flex justify-between items-center mb-6">
            <TabsList>
              <TabsTrigger value="calendar">Calendrier</TabsTrigger>
              <TabsTrigger value="list">Liste</TabsTrigger>
            </TabsList>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setIsRDVSettingsOpen(true)}
                title="Configurer les types de RDV"
                className="hover:bg-primary/10 hover:border-primary/20 hover:text-primary transition-colors"
              >
                <Tag className="h-4 w-4" />
              </Button>
              <Button variant="default" onClick={() => handleNewAppointment()}>
                <Plus className="mr-2 h-4 w-4" />
                Nouveau RDV
              </Button>
            </div>
          </div>
          <TabsContent value="calendar">
            <AppointmentCalendar 
                selectedDate={selectedDate} 
                onDateChange={setSelectedDate} 
                onCreateAppointment={handleNewAppointment}
                onEditAppointment={handleEditAppointment}
                isConnected={isGoogleConnected}
                showGoogleCalendarEvents={showExternalGCalEvents}
                refreshKey={calendarRefreshKey}
            />
          </TabsContent>
          <TabsContent value="list">
            <AppointmentList isConnected={isGoogleConnected} refreshKey={listRefreshKey} showGoogleCalendarEvents={showExternalGCalEvents} onEditAppointment={handleEditAppointment} />
          </TabsContent>
        </Tabs>
    );
  };

  return (
    <Layout>
      <div className="space-y-8">
        {renderContent()}

      </div>

      {/* Appointment Form Modal */}
      {isFormOpen && (
        <AppointmentForm
          open={isFormOpen}
          onOpenChange={setIsFormOpen}
          selectedDate={selectedDate}
          appointmentId={editingAppointmentId}
          onAppointmentCreated={handleAppointmentSaved}
          isConnected={isGoogleConnected}
        />
      )}

      {/* RDV Settings Dialog */}
      <RDVSettingsDialog
        isOpen={isRDVSettingsOpen}
        onClose={() => setIsRDVSettingsOpen(false)}
      />
    </Layout>
  );
}
