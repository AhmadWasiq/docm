"use client";

import { useState, useEffect } from "react";
import { Save, User, Bell, Plug, CalendarDays, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { useToast } from "@/hooks/use-toast";
// Theme removed - using single blue theme
import { cn } from "@/lib/utils";
import NotificationSettings from '@/pages/Settings/NotificationSettings'; // Adjusted path
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import GoogleAuthButton from "@/components/GoogleAuthButton"; // Added for integrations tab
import { Switch } from "@/components/ui/switch"; // Import Switch

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  // Theme removed - using single blue theme
  
  const [showExternalGCalEventsUI, setShowExternalGCalEventsUI] = useState(false);
  const [isLoadingGCalToggle, setIsLoadingGCalToggle] = useState(true);
  const [isGoogleConnected, setIsGoogleConnected] = useState<boolean | null>(null);
  
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [professionalStatement, setProfessionalStatement] = useState("");
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);

  // This state is for non-profile settings that might still be managed locally within the modal
  const [otherSettings, setOtherSettings] = useState({
    notifications: {
      // This will be handled by NotificationSettings component directly
    }
    // Theme removed - using single blue theme
  });

  // Effect to fetch profile data from clinic_settings
  useEffect(() => {
    if (!isOpen || !user) {
      setIsLoadingProfile(false);
      return;
    }
    const fetchProfileData = async () => {
      setIsLoadingProfile(true);
      try {
        const { data, error } = await supabase
          .from('clinic_settings')
          .select('doctor_first_name, doctor_last_name, doctor_personal_phone_number, clinic_email, doctor_professional_statement')
          .eq('user_id', user.id)
          .single();

        if (error && error.code !== 'PGRST116') {
          console.error("Error fetching profile data:", error);
          toast({ title: "Erreur", description: "Impossible de charger les informations du profil.", variant: "destructive" });
        } else if (data) {
          const profileData = data as any;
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
  }, [user, toast, isOpen]);

  const handleSaveProfileSettings = async () => {
    setSaving(true);
    if (!user) {
      toast({ title: "Erreur", description: "Utilisateur non authentifié.", variant: "destructive" });
      setSaving(false);
      return;
    }
    const profileUpdate = {
      user_id: user.id,
      doctor_first_name: firstName,
      doctor_last_name: lastName,
      doctor_personal_phone_number: phoneNumber,
      clinic_email: contactEmail,
      doctor_professional_statement: professionalStatement,
    };
    try {
      const { error } = await supabase
        .from('clinic_settings')
        .upsert(profileUpdate, { onConflict: 'user_id' });
      if (error) {
        toast({ title: "Échec de la sauvegarde du profil", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Profil mis à jour", description: "Vos informations de profil ont été enregistrées." });
        onClose(); // Close modal on successful save
      }
    } catch (err) {
      toast({ title: "Erreur", description: "Une exception s'est produite lors de la sauvegarde du profil.", variant: "destructive" });
    }
    setSaving(false);
  };

  // Effects for Google Connection and Calendar Preference (copied from Settings.tsx, adapted for modal context)
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    const checkGoogleConnection = async () => {
      // ... (logic from Settings.tsx, ensuring isMounted checks)
      if (!isMounted) return;
      try {
        const { data, error } = await supabase.functions.invoke('check-google-connection');
        if (!isMounted) return;
        if (error) setIsGoogleConnected(false);
        else setIsGoogleConnected(data.isConnected);
      } catch (err) {
        if (isMounted) setIsGoogleConnected(false);
      }
    };
    checkGoogleConnection();
    return () => { isMounted = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    const fetchDisplayPreference = async () => {
      // ... (logic from Settings.tsx, ensuring isMounted and user checks)
       if (!isMounted || !user) {
        if(isMounted) setIsLoadingGCalToggle(false);
        return;
      }
      setIsLoadingGCalToggle(true);
      try {
        const { data: setting, error: dbError } = await supabase
          .from('user_preferences')
          .select('show_external_calendar')
          .eq('user_id', user.id)
          .single();
        if(isMounted){
          if (dbError && dbError.code !== 'PGRST116') {
            setShowExternalGCalEventsUI(false);
          } else if (setting) {
            setShowExternalGCalEventsUI(setting.show_external_calendar);
          } else {
            setShowExternalGCalEventsUI(false);
          }
        }
      } catch (err) {
         if(isMounted) setShowExternalGCalEventsUI(false);
      } finally {
        if (isMounted) setIsLoadingGCalToggle(false);
      }
    };
    fetchDisplayPreference();
    return () => { isMounted = false; };
  }, [isOpen, user]);

  const handleToggleExternalGCalEventsPersistence = async (checked: boolean) => {
    // ... (logic from Settings.tsx, using user directly)
    if (!user) return;
    setShowExternalGCalEventsUI(checked);
    setIsLoadingGCalToggle(true);
    try {
      const { error: updateError } = await supabase
        .from('user_preferences')
        .upsert({ user_id: user.id, show_external_calendar: checked }, { onConflict: 'user_id' });
      if (updateError) {
         toast({ title: "Erreur de sauvegarde", description: "Impossible de sauvegarder la préférence GCal.", variant: "destructive" });
         setShowExternalGCalEventsUI(!checked);
      } else {
        toast({ title: "Paramètre GCal sauvegardé" });
      }
    } catch (err) {
       toast({ title: "Erreur GCal", variant: "destructive" });
       setShowExternalGCalEventsUI(!checked);
    } finally {
      setIsLoadingGCalToggle(false);
    }
  };


  return (
    <BlurredDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Paramètres</DialogTitle>
        </DialogHeader>
        
        <div className="flex-grow overflow-y-auto pr-2"> {/* Added pr-2 for scrollbar spacing */}
          <Tabs defaultValue="general" className="h-full flex flex-col">
            <TabsList className="bg-background p-0 border-b grid grid-cols-2 sticky top-0 z-10">
              <TabsTrigger value="general" className="py-3 data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none focus:ring-0 hover:bg-muted/50 transition-colors">
                <User className="h-4 w-4 mr-2" />
                Général
              </TabsTrigger>
              <TabsTrigger value="integrations" className="py-3 data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none focus:ring-0 hover:bg-muted/50 transition-colors">
                <Plug className="h-4 w-4 mr-2" />
                Intégrations
              </TabsTrigger>
            </TabsList>
            
            <div className="flex-grow overflow-y-auto pt-6"> {/* Added pt-6 for spacing */}
              <TabsContent value="general" className="mt-0">
                <section className="mb-8">
                  <h3 className="text-lg font-semibold mb-4">Profil</h3>
                  {isLoadingProfile ? ( <p>Chargement du profil...</p> ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="modal-profile-auth-email">E-mail de connexion</Label>
                          <Input id="modal-profile-auth-email" type="email" value={user?.email || ''} readOnly className="mt-1 bg-muted/50"/>
                        </div>
                        <div>
                          <Label htmlFor="modal-profile-contact-email">E-mail de contact</Label>
                          <Input id="modal-profile-contact-email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="mt-1" placeholder="contact@votraclinique.com"/>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="modal-profile-first-name">Prénom</Label>
                          <Input id="modal-profile-first-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="mt-1" placeholder="Jean"/>
                        </div>
                        <div>
                          <Label htmlFor="modal-profile-last-name">Nom de famille</Label>
                          <Input id="modal-profile-last-name" value={lastName} onChange={(e) => setLastName(e.target.value)} className="mt-1" placeholder="Dupont"/>
                        </div>
                      </div>
                      <div>
                        <Label htmlFor="modal-profile-phone">Numéro de téléphone</Label>
                        <Input id="modal-profile-phone" type="tel" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} className="mt-1" placeholder="+33 6 12 34 56 78"/>
                      </div>
                      <div>
                        <Label htmlFor="modal-profile-professional-statement">Présentation professionnelle</Label>
                        <Textarea id="modal-profile-professional-statement" value={professionalStatement} onChange={(e) => setProfessionalStatement(e.target.value)} className="mt-1" placeholder="Spécialisé en..." rows={3}/>
                      </div>
                    </div>
                  )}
                </section>
                <Separator className="my-6" />
                <section className="mb-8">
                  <h3 className="text-lg font-semibold mb-4">Notifications</h3>
                  <NotificationSettings />
                </section>

              </TabsContent>
              
              <TabsContent value="integrations" className="mt-0">
                <h3 className="text-lg font-semibold mb-4">Intégrations externes</h3>
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-4 border rounded-lg">
                    <div>
                      <h4 className="font-medium">Gmail</h4>
                      <p className="text-sm text-muted-foreground">Connectez votre compte Gmail pour envoyer des emails.</p>
                    </div>
                    <GoogleAuthButton variant="outline" />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between p-4 border rounded-lg">
                    <div>
                      <h4 className="font-medium flex items-center"><CalendarDays className="h-4 w-4 mr-2" />Google Calendar</h4>
                      <p className="text-sm text-muted-foreground">Affichez vos événements Google Agenda externes.</p>
                    </div>
                    <Switch
                      id="modal-show-external-gcal-toggle"
                      checked={showExternalGCalEventsUI}
                      onCheckedChange={handleToggleExternalGCalEventsPersistence}
                      disabled={isLoadingGCalToggle || isGoogleConnected === null || !isGoogleConnected}
                    />
                  </div>
                   <Label htmlFor="modal-show-external-gcal-toggle" className="text-xs text-muted-foreground pl-1 pt-1">
                    {isGoogleConnected === false ? "Connectez Google pour activer." : (isLoadingGCalToggle ? "Chargement..." : "")}
                  </Label>
                </div>
              </TabsContent>
            </div>
          </Tabs>
        </div>
        <DialogFooter className="pt-4 border-t">
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={handleSaveProfileSettings} isLoading={saving} disabled={saving}>
            <Save className="mr-2 h-4 w-4" />
            Enregistrer Profil
          </Button>
        </DialogFooter>
      </DialogContent>
    </BlurredDialog>
  );
} 