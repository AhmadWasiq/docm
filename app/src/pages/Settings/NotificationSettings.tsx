import React, { useState, useEffect } from 'react';
import { Helmet } from 'react-helmet';
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle, ListChecks } from 'lucide-react';
import supabaseService, { DoctorNotificationSetting } from '@/services/api/supabaseService';
import { useToast } from "@/hooks/use-toast";

// Define the available notification types and their user-friendly labels
// Expand this list as more notification types are implemented in the backend
const eventTypes = [
  { event_type: 'appointment_created', label: 'Nouveau Rendez-vous' },
  { event_type: 'consultation_completed', label: 'Consultation Terminée' },
  { event_type: 'document_generated', label: 'Document Généré' },
  // { event_type: 'questionnaire_submitted', label: 'Questionnaire Soumis par Patient' },  // Hidden for now
  { event_type: 'patient_message', label: 'Nouveau Message Patient' },
];

export default function NotificationSettings() {
  const [settings, setSettings] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    const fetchSettings = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const fetchedSettings: DoctorNotificationSetting[] = await supabaseService.getNotificationSettings();
        
        // Initialize settings state with defaults (true) and override with fetched values
        const initialSettings = eventTypes.reduce((acc, type) => {
          acc[type.event_type] = true; // Default to enabled
          return acc;
        }, {} as Record<string, boolean>);

        fetchedSettings.forEach(setting => {
          if (initialSettings.hasOwnProperty(setting.event_type)) {
            initialSettings[setting.event_type] = setting.is_enabled;
          }
        });
        
        setSettings(initialSettings);
      } catch (err) {
        console.error("Error fetching notification settings:", err);
        setError(err instanceof Error ? err.message : "Impossible de charger les paramètres de notification.");
        toast({
          title: "Erreur",
          description: "Impossible de charger vos paramètres de notification.",
          variant: "destructive",
        });
      } finally {
        setIsLoading(false);
      }
    };

    fetchSettings();
  }, [toast]);

  const handleSettingChange = async (eventType: string, isEnabled: boolean) => {
    // Optimistic UI update
    setSettings(prev => ({ ...prev, [eventType]: isEnabled }));

    try {
      await supabaseService.updateNotificationSetting(eventType, isEnabled);
      toast({
        title: "Paramètre mis à jour",
        description: `Notifications pour "${eventTypes.find(t => t.event_type === eventType)?.label || eventType}" ${isEnabled ? 'activées' : 'désactivées'}.`,
      });
    } catch (err) {
      console.error(`Error updating setting for ${eventType}:`, err);
      // Revert optimistic update on error
      setSettings(prev => ({ ...prev, [eventType]: !isEnabled }));
      toast({
        title: "Erreur de mise à jour",
        description: `Impossible de sauvegarder le paramètre pour ${eventType}.`,
        variant: "destructive",
      });
    }
  };

  return (
    <>
      <Helmet>
        <title>Paramètres Notifications - Docm</title>
      </Helmet>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <ListChecks className="mr-2 h-5 w-5" />
              Préférences de Notification
            </CardTitle>
            <CardDescription>
              Choisissez les événements pour lesquels vous souhaitez recevoir des notifications dans l'application.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading && (
              <div className="space-y-4">
                {eventTypes.map((type) => (
                  <div key={type.event_type} className="flex items-center justify-between space-x-4">
                    <Skeleton className="h-5 w-48" />
                    <Skeleton className="h-5 w-10" />
                  </div>
                ))}
              </div>
            )}

            {error && !isLoading && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Erreur de chargement</AlertTitle>
                <AlertDescription>
                  {error} Veuillez réessayer plus tard.
                </AlertDescription>
              </Alert>
            )}

            {!isLoading && !error && (
              <div className="space-y-4">
                {eventTypes.map((type) => (
                  <div key={type.event_type} className="flex items-center justify-between space-x-4 p-3 border rounded-md hover:bg-accent/50 transition-colors">
                    <Label htmlFor={`switch-${type.event_type}`} className="flex-1 cursor-pointer text-sm font-medium">
                      {type.label}
                    </Label>
                    <Switch
                      id={`switch-${type.event_type}`}
                      checked={settings[type.event_type] ?? true} // Default to true if somehow undefined
                      onCheckedChange={(checked) => handleSettingChange(type.event_type, checked)}
                      aria-label={`Activer/Désactiver les notifications pour ${type.label}`}
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
} 