import React, { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { 
  Table, TableBody, TableCaption, TableCell, TableHead, 
  TableHeader, TableRow 
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  Check,
  CalendarIcon,
  Clock,
  Plus,
  Trash2,
  Info,
  AlertCircle,
  ChevronDown,
  Save,
  Settings,
  Undo2,
  Calendar as CalendarIcon2,
  Loader2,
} from "lucide-react";
import { format, isWeekend, parseISO, addMinutes, isSameDay } from "date-fns";
import { fr } from "date-fns/locale";
import { useToast } from "@/components/ui/use-toast";
import googleCalendarService from "@/services/api/googleCalendarService";
import googleAuthService from '@/services/api/googleAuthService';
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";

// Business hours config
interface TimeSlot {
  start: string;
  end: string;
}

interface WorkingHours {
  [key: number]: TimeSlot[];
}

interface DateOverride {
  date: Date;
  available: boolean;
  slots?: TimeSlot[];
}

// Time slot options (for dropdown)
const TIME_SLOTS = Array.from({ length: 24 * 4 }, (_, i) => {
  const hour = Math.floor(i / 4);
  const minute = (i % 4) * 15;
  return `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;
});

// Buffer time options
const BUFFER_OPTIONS = [
  { value: "0", label: "Aucun tampon" },
  { value: "5", label: "5 minutes" },
  { value: "10", label: "10 minutes" },
  { value: "15", label: "15 minutes" },
  { value: "30", label: "30 minutes" },
  { value: "60", label: "1 heure" },
];

const DAYS_OF_WEEK = [
  { value: 1, label: "Lundi" },
  { value: 2, label: "Mardi" },
  { value: 3, label: "Mercredi" },
  { value: 4, label: "Jeudi" },
  { value: 5, label: "Vendredi" },
  { value: 6, label: "Samedi" },
  { value: 0, label: "Dimanche" },
];

// Default working hours (Mon-Fri, 9am-5pm)
const DEFAULT_WORKING_HOURS: WorkingHours = {
  1: [{ start: "09:00", end: "17:00" }],
  2: [{ start: "09:00", end: "17:00" }],
  3: [{ start: "09:00", end: "17:00" }],
  4: [{ start: "09:00", end: "17:00" }],
  5: [{ start: "09:00", end: "17:00" }],
};

export default function AvailabilitySettings() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  
  // State for settings
  const [workingHours, setWorkingHours] = useState<WorkingHours>(DEFAULT_WORKING_HOURS);
  const [dateOverrides, setDateOverrides] = useState<DateOverride[]>([]);
  const [bufferTime, setBufferTime] = useState("15");
  const [minimumNotice, setMinimumNotice] = useState("60");
  
  // Calendar for date selection
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  
  // Check authentication status
  useEffect(() => {
    const checkAuth = () => {
      const isAuthed = googleAuthService.isAuthorized();
      setIsAuthenticated(isAuthed);
      return isAuthed;
    };

    if (checkAuth()) {
      // Load settings from local storage for now
      // In a real implementation, these could be stored in the database
      loadSettings();
    }
  }, []);
  
  // Mark changes as unsaved whenever settings are modified
  useEffect(() => {
    setHasUnsavedChanges(true);
  }, [workingHours, dateOverrides, bufferTime, minimumNotice]);
  
  const loadSettings = async () => {
    setLoading(true);
    try {
      // TODO: Replace with actual API call
      // For now, just simulate loading with default values
      setTimeout(() => {
        setWorkingHours(DEFAULT_WORKING_HOURS);
        setDateOverrides([]);
        setBufferTime("15");
        setMinimumNotice("60");
        setLoading(false);
      }, 500);
    } catch (error) {
      toast({
        title: "Erreur lors du chargement des paramètres",
        description: "Une erreur est survenue lors du chargement de vos paramètres de disponibilité.",
        variant: "destructive",
      });
      setLoading(false);
    }
  };
  
  const saveSettings = async () => {
    setSaving(true);
    try {
      // TODO: Replace with actual API call
      // For now, just simulate saving
      setTimeout(() => {
        toast({
          title: "Paramètres enregistrés",
          description: "Vos paramètres de disponibilité ont été enregistrés avec succès.",
        });
        setSaving(false);
      }, 500);
    } catch (error) {
      toast({
        title: "Erreur lors de l'enregistrement",
        description: "Une erreur est survenue lors de l'enregistrement de vos paramètres.",
        variant: "destructive",
      });
      setSaving(false);
    }
  };
  
  const resetToDefaults = () => {
    setWorkingHours(DEFAULT_WORKING_HOURS);
    setDateOverrides([]);
    setBufferTime("15");
    setMinimumNotice("60");
    toast({
      title: "Paramètres réinitialisés",
      description: "Vos paramètres ont été réinitialisés aux valeurs par défaut.",
    });
  };
  
  const addTimeSlot = (day: number) => {
    const updatedHours = { ...workingHours };
    if (!updatedHours[day]) {
      updatedHours[day] = [];
    }
    updatedHours[day].push({ start: "09:00", end: "17:00" });
    setWorkingHours(updatedHours);
  };
  
  const removeTimeSlot = (day: number, index: number) => {
    const updatedHours = { ...workingHours };
    if (updatedHours[day] && updatedHours[day].length > index) {
      updatedHours[day].splice(index, 1);
      if (updatedHours[day].length === 0) {
        delete updatedHours[day];
      }
      setWorkingHours(updatedHours);
    }
  };
  
  const updateTimeSlot = (day: number, index: number, field: "start" | "end", value: string) => {
    const updatedHours = { ...workingHours };
    if (updatedHours[day] && updatedHours[day].length > index) {
      updatedHours[day][index][field] = value;
      setWorkingHours(updatedHours);
    }
  };
  
  const addDateOverride = (date: Date, available: boolean = false) => {
    // Check if date already exists
    const existingIndex = dateOverrides.findIndex(
      (override) => isSameDay(override.date, date)
    );
    
    if (existingIndex >= 0) {
      // Update existing override
      const updatedOverrides = [...dateOverrides];
      updatedOverrides[existingIndex] = {
        ...updatedOverrides[existingIndex],
        available,
      };
      setDateOverrides(updatedOverrides);
    } else {
      // Add new override
      setDateOverrides([
        ...dateOverrides,
        { date, available, slots: available ? [{ start: "09:00", end: "17:00" }] : [] },
      ]);
    }
    
    setSelectedDate(undefined);
    toast({
      title: available ? "Date spéciale ajoutée" : "Date bloquée",
      description: `${format(date, "d MMMM yyyy", { locale: fr })} a été marquée comme ${
        available ? "disponible" : "indisponible"
      }.`,
    });
  };
  
  const removeDateOverride = (index: number) => {
    const updatedOverrides = [...dateOverrides];
    const dateToRemove = updatedOverrides[index].date;
    updatedOverrides.splice(index, 1);
    setDateOverrides(updatedOverrides);
    
    toast({
      title: "Date supprimée",
      description: `${format(dateToRemove, "d MMMM yyyy", { locale: fr })} a été supprimée des dates spéciales.`,
    });
  };
  
  const renderWorkingHoursTab = () => {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {DAYS_OF_WEEK.map((day) => (
            <Card key={day.value}>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">{day.label}</CardTitle>
                <CardDescription>
                  {workingHours[day.value]?.length
                    ? "Heures d'ouverture configurées"
                    : "Indisponible"}
                </CardDescription>
              </CardHeader>
              <CardContent className="pb-2">
                {workingHours[day.value]?.map((slot, index) => (
                  <div key={index} className="flex items-center gap-2 mb-3">
                    <Select
                      value={slot.start}
                      onValueChange={(value) => updateTimeSlot(day.value, index, "start", value)}
                    >
                      <SelectTrigger className="w-24">
                        <SelectValue placeholder="Début" />
                      </SelectTrigger>
                      <SelectContent>
                        {TIME_SLOTS.map((time) => (
                          <SelectItem key={time} value={time}>
                            {time}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <span>à</span>
                    <Select
                      value={slot.end}
                      onValueChange={(value) => updateTimeSlot(day.value, index, "end", value)}
                    >
                      <SelectTrigger className="w-24">
                        <SelectValue placeholder="Fin" />
                      </SelectTrigger>
                      <SelectContent>
                        {TIME_SLOTS.map((time) => (
                          <SelectItem key={time} value={time}>
                            {time}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeTimeSlot(day.value, index)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </CardContent>
              <CardFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => addTimeSlot(day.value)}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Ajouter une plage horaire
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      </div>
    );
  };
  
  const renderSpecialDatesTab = () => {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Dates indisponibles</CardTitle>
            <CardDescription>
              Sélectionnez des dates pour les marquer comme indisponibles.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={setSelectedDate}
              className="rounded-md border"
              locale={fr}
              modifiers={{
                unavailable: dateOverrides
                  .filter((override) => !override.available)
                  .map((override) => override.date),
                special: dateOverrides
                  .filter((override) => override.available)
                  .map((override) => override.date),
              }}
              modifiersClassNames={{
                unavailable: "bg-red-100 text-red-900",
                special: "bg-green-100 text-green-900",
              }}
            />
          </CardContent>
          <CardFooter className="flex justify-between">
            <Button
              variant="outline"
              onClick={() => selectedDate && addDateOverride(selectedDate, true)}
              disabled={!selectedDate}
            >
              <Plus className="h-4 w-4 mr-2" />
              Marquer comme disponible
            </Button>
            <Button
              variant="destructive"
              onClick={() => selectedDate && addDateOverride(selectedDate, false)}
              disabled={!selectedDate}
            >
              <AlertCircle className="h-4 w-4 mr-2" />
              Bloquer cette date
            </Button>
          </CardFooter>
        </Card>
        
        <Card>
          <CardHeader>
            <CardTitle>Dates spéciales et exceptions</CardTitle>
            <CardDescription>
              Liste des dates avec des disponibilités spéciales ou bloquées.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[300px]">
              {dateOverrides.length === 0 ? (
                <div className="py-6 text-center text-muted-foreground">
                  Aucune date spéciale configurée
                </div>
              ) : (
                <div className="space-y-2">
                  {dateOverrides.map((override, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between border p-3 rounded-md"
                    >
                      <div className="flex items-center gap-2">
                        <Avatar className={override.available ? "bg-green-100" : "bg-red-100"}>
                          <AvatarFallback
                            className={
                              override.available ? "text-green-900" : "text-red-900"
                            }
                          >
                            {format(override.date, "dd")}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="font-medium">
                            {format(override.date, "d MMMM yyyy", { locale: fr })}
                          </div>
                          <div className="text-sm text-muted-foreground">
                            {override.available
                              ? "Disponible (horaires spéciaux)"
                              : "Indisponible toute la journée"}
                          </div>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removeDateOverride(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </CardContent>
        </Card>
      </div>
    );
  };
  
  const renderAdvancedTab = () => {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Paramètres avancés</CardTitle>
            <CardDescription>
              Configurez les paramètres supplémentaires pour vos rendez-vous.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="buffer-time">Temps tampon entre les rendez-vous</Label>
              <Select value={bufferTime} onValueChange={setBufferTime}>
                <SelectTrigger id="buffer-time">
                  <SelectValue placeholder="Choisir un temps tampon" />
                </SelectTrigger>
                <SelectContent>
                  {BUFFER_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                Un temps de pause entre les rendez-vous pour vous préparer.
              </p>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="minimum-notice">Préavis minimum</Label>
              <div className="flex space-x-2">
                <Input
                  id="minimum-notice"
                  type="number"
                  placeholder="60"
                  value={minimumNotice}
                  onChange={(e) => setMinimumNotice(e.target.value)}
                  className="w-24"
                />
                <Select defaultValue="minutes">
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minutes">minutes</SelectItem>
                    <SelectItem value="hours">heures</SelectItem>
                    <SelectItem value="days">jours</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-sm text-muted-foreground">
                Le préavis minimum requis pour prendre rendez-vous.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  };
  
  if (loading) {
    return (
      <div className="flex items-center justify-center w-full py-12">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <span className="ml-2">Chargement des paramètres...</span>
      </div>
    );
  }
  
  return (
    <div className="space-y-6">
      {!isAuthenticated && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Google Calendar non connecté</AlertTitle>
          <AlertDescription>
            Connectez-vous à Google Calendar pour gérer vos disponibilités.
          </AlertDescription>
        </Alert>
      )}
      
      <Tabs defaultValue="working-hours">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="working-hours">Heures de travail</TabsTrigger>
          <TabsTrigger value="special-dates">Dates spéciales</TabsTrigger>
          <TabsTrigger value="advanced">Paramètres avancés</TabsTrigger>
        </TabsList>
        <TabsContent value="working-hours" className="mt-6">
          {renderWorkingHoursTab()}
        </TabsContent>
        <TabsContent value="special-dates" className="mt-6">
          {renderSpecialDatesTab()}
        </TabsContent>
        <TabsContent value="advanced" className="mt-6">
          {renderAdvancedTab()}
        </TabsContent>
      </Tabs>
      
      <div className="flex justify-between">
        <Button variant="outline" onClick={resetToDefaults}>
          Réinitialiser les valeurs par défaut
        </Button>
        <Button onClick={saveSettings} disabled={saving}>
          {saving ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Enregistrement...
            </>
          ) : (
            <>
              <Save className="mr-2 h-4 w-4" />
              Enregistrer les modifications
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
