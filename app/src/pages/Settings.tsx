import { useState, useEffect } from "react";
import { Helmet } from "react-helmet";
import { Check, Save, User, Bell, Shield, Globe, Moon, Sun, Smartphone, Mail, Plug, CalendarDays } from "lucide-react";
import Header from "@/components/layout/Header";
import Sidebar from "@/components/layout/Sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import GoogleAuthButton from "@/components/GoogleAuthButton";
// Theme removed - using single blue theme
import { cn } from "@/lib/utils";
import NotificationSettings from './Settings/NotificationSettings';

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export default function Settings() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  // Theme removed - using single blue theme
  
  // State for the Google Calendar toggle
  const [showExternalGCalEventsUI, setShowExternalGCalEventsUI] = useState(false);
  const [isLoadingGCalToggle, setIsLoadingGCalToggle] = useState(true);
  const [isGoogleConnected, setIsGoogleConnected] = useState<boolean | null>(null); // To enable/disable toggle based on connection
  
  // NEW state for dynamic profile fields
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [contactEmail, setContactEmail] = useState(""); // For clinic_email
  const [professionalStatement, setProfessionalStatement] = useState("");
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);

  // Mock settings data - RETAIN FOR OTHER TABS FOR NOW, REMOVE .profile
  const [settings, setSettings] = useState({
    notifications: {
      emailAlerts: true,
      smsAlerts: false,
      appointmentReminders: true,
      marketingEmails: false
    },
    appearance: {
      theme: "light",
    }
  });

  // Effect to fetch profile data from clinic_settings
  useEffect(() => {
    const fetchProfileData = async () => {
      if (!user) {
        setIsLoadingProfile(false);
        return;
      }
      setIsLoadingProfile(true);
      try {
        const { data, error } = await supabase
          .from('clinic_settings')
          .select('doctor_first_name, doctor_last_name, doctor_personal_phone_number, clinic_email, doctor_professional_statement')
          .eq('user_id', user.id)
          .single();

        if (error && error.code !== 'PGRST116') { // PGRST116 means no rows found, which is fine
          console.error("Error fetching profile data:", error);
          toast({ title: "Erreur", description: "Impossible de charger les informations du profil.", variant: "destructive" });
        } else if (data) {
          const profileData = data as any; // Cast to any to resolve linter errors for now
          setFirstName(profileData.doctor_first_name || "");
          setLastName(profileData.doctor_last_name || "");
          setPhoneNumber(profileData.doctor_personal_phone_number || "");
          setContactEmail(profileData.clinic_email || "");
          setProfessionalStatement(profileData.doctor_professional_statement || "");
        }
      } catch (err) {
        console.error("Exception fetching profile data:", err);
        toast({ title: "Erreur", description: "Une exception s'est produite lors du chargement du profil.", variant: "destructive" });
      } finally {
        setIsLoadingProfile(false);
      }
    };

    fetchProfileData();
  }, [user, toast]);

  // Restore the generic updateSetting function for other tabs
  const updateSetting = (category, key, value) => {
    setSettings(prevSettings => ({
      ...prevSettings,
      [category]: {
        ...prevSettings[category],
        [key]: value
      }
    }));
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    
    if (!user) {
      toast({ title: "Erreur", description: "Utilisateur non authentifié.", variant: "destructive" });
      setSaving(false);
      return;
    }

    const profileUpdate = {
      user_id: user.id, // Important for upsert
      doctor_first_name: firstName,
      doctor_last_name: lastName,
      doctor_personal_phone_number: phoneNumber,
      clinic_email: contactEmail,
      doctor_professional_statement: professionalStatement,
      // Ensure other fields in clinic_settings that should persist or have defaults are handled
      // For now, we only update these specific ones.
      // If there are other settings like 'clinic_name' managed elsewhere or should be preserved,
      // this logic might need to fetch existing settings first if not all are on this form.
    };

    try {
      const { error } = await supabase
        .from('clinic_settings')
        .upsert(profileUpdate, { onConflict: 'user_id' });

      if (error) {
        console.error("Error saving profile settings:", error);
        toast({
          title: "Échec de la sauvegarde",
          description: error.message,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Paramètres du profil mis à jour",
          description: "Vos informations de profil ont été enregistrées.",
        });
      }
    } catch (err) {
      console.error("Exception saving profile settings:", err);
      toast({ title: "Erreur", description: "Une exception s'est produite lors de la sauvegarde.", variant: "destructive" });
    }

    setSaving(false);
  };

  // Effect to fetch Google connection status (simplified from Appointments page)
  useEffect(() => {
    let isMounted = true;
    const checkGoogleConnection = async () => {
      if (!isMounted) return;
      try {
        const { data, error } = await supabase.functions.invoke('check-google-connection');
        if (!isMounted) return;
        if (error) {
          setIsGoogleConnected(false);
        } else {
          setIsGoogleConnected(data.isConnected);
        }
      } catch (err) {
        if (!isMounted) setIsGoogleConnected(false);
      }
    };
    checkGoogleConnection();
    return () => { isMounted = false; };
  }, []);

  // Effect to fetch the calendar display preference
  useEffect(() => {
    let isMounted = true;
    const fetchDisplayPreference = async () => {
      if (!isMounted) return;
      setIsLoadingGCalToggle(true);
      try {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError || !authData.user) {
          console.error("Settings: User not auth, cannot fetch GCal pref.", authError);
          if (isMounted) setShowExternalGCalEventsUI(false);
          return;
        }
        const { data: setting, error: dbError } = await supabase
          .from('user_preferences')
          .select('show_external_calendar')
          .eq('user_id', authData.user.id)
          .single();

        if (dbError) {
          if (dbError.code === 'PGRST116') {
            if (isMounted) setShowExternalGCalEventsUI(false); // Default to false if no setting exists
          } else {
            console.error("Settings: Error fetching GCal display pref:", dbError);
            if (isMounted) setShowExternalGCalEventsUI(false);
            toast({ title: "Erreur", description: "Impossible de charger la préférence d'affichage du calendrier externe.", variant: "destructive" });
          }
        } else if (setting && isMounted) {
          setShowExternalGCalEventsUI(setting.show_external_calendar);
        } else if (isMounted) {
          setShowExternalGCalEventsUI(false);
        }
      } catch (err) {
        console.error("Settings: Exception fetching GCal display pref:", err);
        if (isMounted) setShowExternalGCalEventsUI(false);
        toast({ title: "Erreur", description: "Une exception s'est produite lors du chargement des paramètres d'affichage.", variant: "destructive" });
      } finally {
        if (isMounted) setIsLoadingGCalToggle(false);
      }
    };

    fetchDisplayPreference();
    return () => { isMounted = false; };
  }, []);

  const handleToggleExternalGCalEventsPersistence = async (checked: boolean) => {
    setShowExternalGCalEventsUI(checked);
    setIsLoadingGCalToggle(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        toast({ title: "Erreur d'authentification", description: "Veuillez vous reconnecter.", variant: "destructive" });
        setShowExternalGCalEventsUI(!checked); 
        return;
      }
      const { error: updateError } = await supabase
        .from('user_preferences')
        .upsert({ user_id: authData.user.id, show_external_calendar: checked }, { onConflict: 'user_id' });

      if (updateError) {
        toast({ title: "Erreur de sauvegarde", description: "Impossible de sauvegarder la préférence.", variant: "destructive" });
        setShowExternalGCalEventsUI(!checked); 
      } else {
        toast({ title: "Paramètre sauvegardé", description: `Affichage des événements Google Agenda externes ${checked ? 'activé' : 'désactivé'}.` });
      }
    } catch (err) {
      toast({ title: "Erreur", description: "Une exception s'est produite.", variant: "destructive" });
      setShowExternalGCalEventsUI(!checked); 
    } finally {
      setIsLoadingGCalToggle(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Paramètres | Medical App</title>
      </Helmet>
      
      <div className="flex h-screen w-full">
        <Sidebar />
        <div className="flex-1 flex flex-col w-full overflow-hidden">
          <Header onOpenSettings={() => {}} />
          <main className="flex-1 w-full overflow-y-auto">
            <div className="w-full max-w-none">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                <h1 className="page-title mb-0">Paramètres</h1>
                <Button 
                  onClick={handleSaveSettings} 
                  isLoading={saving}
                  disabled={saving}
                  className="w-full sm:w-auto"
                >
                  {!saving && (
                    <>
                      <Save className="mr-2 h-4 w-4" />
                      <span className="hidden sm:inline">Enregistrer les modifications</span>
                      <span className="sm:hidden">Enregistrer</span>
                    </>
                  )}
                </Button>
              </div>
              
              <div className="bg-card rounded-lg shadow overflow-hidden">
                <Tabs defaultValue="general">
                  <TabsList className="bg-background p-0 border-b grid grid-cols-2">
                    <TabsTrigger 
                      value="general"
                      className="py-3 rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none focus:ring-0 hover:bg-muted/50 transition-colors text-xs sm:text-sm"
                    >
                      <User className="h-4 w-4 mr-1 sm:mr-2" />
                      <span>Général</span>
                    </TabsTrigger>
                    <TabsTrigger 
                      value="integrations" 
                      className="py-3 rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none focus:ring-0 hover:bg-muted/50 transition-colors text-xs sm:text-sm"
                    >
                      <Plug className="h-4 w-4 mr-1 sm:mr-2" />
                      <span>Intégrations</span>
                    </TabsTrigger>
                  </TabsList>
                  
                  <div className="p-6">
                    <TabsContent value="general" className="mt-0">
                      <section className="mb-8">
                        <h2 className="text-xl font-semibold mb-6">Profil</h2>
                        {isLoadingProfile ? (
                          <p>Chargement du profil...</p>
                        ) : (
                          <div className="space-y-6">
                            <div className="grid grid-cols-1 sm:grid-cols-1 lg:grid-cols-2 gap-6">
                              <div>
                                <Label htmlFor="profile-auth-email">Adresse e-mail de connexion (non modifiable)</Label>
                                <Input
                                  id="profile-auth-email"
                                  type="email"
                                  value={user?.email || ''}
                                  readOnly
                                  className="mt-1 bg-muted/50"
                                />
                              </div>
                              <div>
                                <Label htmlFor="profile-contact-email">Adresse e-mail de contact</Label>
                                <Input
                                  id="profile-contact-email"
                                  type="email"
                                  value={contactEmail}
                                  onChange={(e) => setContactEmail(e.target.value)}
                                  className="mt-1"
                                  placeholder="contact@votraclinique.com"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-1 lg:grid-cols-2 gap-6">
                              <div>
                                <Label htmlFor="profile-first-name">Prénom</Label>
                                <Input
                                  id="profile-first-name"
                                  value={firstName}
                                  onChange={(e) => setFirstName(e.target.value)}
                                  className="mt-1"
                                  placeholder="Jean"
                                />
                              </div>
                              <div>
                                <Label htmlFor="profile-last-name">Nom de famille</Label>
                                <Input
                                  id="profile-last-name"
                                  value={lastName}
                                  onChange={(e) => setLastName(e.target.value)}
                                  className="mt-1"
                                  placeholder="Dupont"
                                />
                              </div>
                            </div>
                            <div>
                              <Label htmlFor="profile-phone">Numéro de téléphone</Label>
                              <Input
                                id="profile-phone"
                                type="tel"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value)}
                                className="mt-1"
                                placeholder="+33 6 12 34 56 78"
                              />
                            </div>
                            <div>
                              <Label htmlFor="profile-professional-statement">Présentation professionnelle (optionnel)</Label>
                              <Textarea
                                id="profile-professional-statement"
                                value={professionalStatement}
                                onChange={(e) => setProfessionalStatement(e.target.value)}
                                className="mt-1"
                                placeholder="Spécialisé en..."
                                rows={3}
                              />
                            </div>
                          </div>
                        )}
                      </section>

                      <Separator className="my-8" />

                      <section className="mb-8">
                        <h2 className="text-xl font-semibold mb-6">Notifications</h2>
                        <NotificationSettings />
                      </section>


                    </TabsContent>
                    
                    <TabsContent value="integrations" className="mt-0">
                      <h2 className="text-lg font-medium mb-4">Intégrations externes</h2>
                      <div className="space-y-6">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-medium">Gmail</h3>
                            <p className="text-sm text-muted-foreground">
                              Connectez votre compte Gmail pour envoyer des emails
                            </p>
                          </div>
                          <GoogleAuthButton variant="outline" />
                        </div>
                        <Separator />
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-medium flex items-center">
                              <CalendarDays className="h-4 w-4 mr-2" />
                              Google Calendar
                            </h3>
                            <p className="text-sm text-muted-foreground">
                              Affiche vos événements personnels de Google Agenda (ceux non créés dans cette application) aux côtés de vos rendez-vous planifiés.
                            </p>
                          </div>
                          <Switch
                            id="show-external-gcal-toggle"
                            checked={showExternalGCalEventsUI}
                            onCheckedChange={handleToggleExternalGCalEventsPersistence}
                            disabled={isLoadingGCalToggle || isGoogleConnected === null || !isGoogleConnected}
                          />
                        </div>
                        <Label htmlFor="show-external-gcal-toggle" className="text-xs text-muted-foreground pl-[24px]">
                          {isGoogleConnected === false ? "Connectez Google pour activer cette option." : (isLoadingGCalToggle ? "Chargement du paramètre..." : "")}
                        </Label>
                      </div>
                    </TabsContent>
                  </div>
                </Tabs>
              </div>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
