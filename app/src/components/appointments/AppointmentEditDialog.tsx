import React, { useState, useEffect } from "react";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import googleCalendarService from "@/services/api/googleCalendarService";
import { useAuth } from "@/contexts/AuthContext";

interface AppointmentEditData {
  id: string;
  appointment_datetime: string;
  duration_minutes?: number;
  appointmentType?: string;
  appointmentTypeId?: string;
  notes?: string;
  patientName?: string;
  patient_id?: string;
  google_event_id?: string;
}

interface AppointmentEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: AppointmentEditData | null;
  onSave?: () => void;
}

interface AppointmentType {
  id: string;
  name: string;
  duration_minutes: number;
  color: string;
}

const editFormSchema = z.object({
  date: z.date({
    required_error: "La date est requise",
  }),
  time: z.string().min(1, "L'heure est requise"),
  duration: z.string().min(1, "La durée est requise"),
  appointmentTypeId: z.string().min(1, "Le type de rendez-vous est requis"),
  notes: z.string().optional(),
});

type EditFormValues = z.infer<typeof editFormSchema>;

export default function AppointmentEditDialog({
  open,
  onOpenChange,
  appointment,
  onSave,
}: AppointmentEditDialogProps) {
  const { user } = useAuth();
  const [isUpdating, setIsUpdating] = useState(false);
  const [appointmentTypes, setAppointmentTypes] = useState<AppointmentType[]>([]);
  const [isLoadingTypes, setIsLoadingTypes] = useState(false);

  const form = useForm<EditFormValues>({
    resolver: zodResolver(editFormSchema),
    defaultValues: {
      date: new Date(),
      time: "10:00",
      duration: "60",
      appointmentTypeId: "",
      notes: "",
    },
  });

  // Load appointment types
  useEffect(() => {
    const fetchAppointmentTypes = async () => {
      if (!user?.id) return;
      
      setIsLoadingTypes(true);
      try {
        const { data, error } = await supabase
          .from('appointment_types')
          .select('*')
          .eq('user_id', user.id)
          .order('name');

        if (error) {
          console.error("Error fetching appointment types:", error);
          toast({
            title: "Erreur",
            description: "Impossible de charger les types de rendez-vous.",
            variant: "destructive"
          });
        } else {
          setAppointmentTypes(data || []);
        }
      } catch (error) {
        console.error("Error fetching appointment types:", error);
      } finally {
        setIsLoadingTypes(false);
      }
    };

    if (open) {
      fetchAppointmentTypes();
    }
  }, [open, user?.id]);

  // Load appointment data when dialog opens
  useEffect(() => {
    if (appointment && open) {
      const appointmentDate = new Date(appointment.appointment_datetime);
      
      form.reset({
        date: appointmentDate,
        time: format(appointmentDate, "HH:mm"),
        duration: (appointment.duration_minutes || 60).toString(),
        appointmentTypeId: appointment.appointmentTypeId || "",
        notes: appointment.notes || "",
      });
    }
  }, [appointment, open, form]);

  const onSubmit = async (values: EditFormValues) => {
    if (!appointment || !user?.id) return;

    setIsUpdating(true);
    try {
      // Combine date and time
      const [hours, minutes] = values.time.split(':').map(Number);
      const appointmentDateTime = new Date(values.date);
      appointmentDateTime.setHours(hours, minutes, 0, 0);

      // Update in Supabase
      const { error: supabaseError } = await supabase
        .from('appointments')
        .update({
          appointment_datetime: appointmentDateTime.toISOString(),
          duration_minutes: parseInt(values.duration),
          appointment_type_id: values.appointmentTypeId,
          notes: values.notes || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', appointment.id);

      if (supabaseError) {
        throw supabaseError;
      }

      // Update in Google Calendar if it has google_event_id
      if (appointment.google_event_id) {
        try {
          const endDateTime = new Date(appointmentDateTime);
          endDateTime.setMinutes(endDateTime.getMinutes() + parseInt(values.duration));
          
          const selectedType = appointmentTypes.find(t => t.id === values.appointmentTypeId);
          
          await googleCalendarService.updateEvent(appointment.google_event_id, {
            summary: `${appointment.patientName} - ${selectedType?.name || 'Rendez-vous'}`,
            description: values.notes,
            start: {
              dateTime: appointmentDateTime.toISOString(),
              timeZone: 'Europe/Paris',
            },
            end: {
              dateTime: endDateTime.toISOString(),
              timeZone: 'Europe/Paris',
            },
          });
          
          toast({
            title: "Rendez-vous modifié",
            description: "Le rendez-vous a été mis à jour dans Supabase et Google Calendar.",
          });
        } catch (gcalError) {
          console.error("Error updating Google Calendar:", gcalError);
          toast({
            title: "Mise à jour partielle",
            description: "Rendez-vous mis à jour dans Supabase, mais erreur lors de la mise à jour dans Google Calendar.",
            variant: "destructive"
          });
        }
      } else {
        toast({
          title: "Rendez-vous modifié",
          description: "Le rendez-vous a été mis à jour avec succès.",
        });
      }

      onOpenChange(false);
      if (onSave) {
        onSave();
      }

    } catch (error) {
      console.error("Error updating appointment:", error);
      toast({
        title: "Erreur",
        description: "Impossible de modifier le rendez-vous.",
        variant: "destructive"
      });
    } finally {
      setIsUpdating(false);
    }
  };

  if (!appointment) return null;

  return (
    <BlurredDialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Modifier le rendez-vous</DialogTitle>
          <DialogDescription className="text-lg font-medium">
            {appointment.patientName}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              {/* Date */}
              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem className="space-y-2">
                    <FormLabel>Date</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant={"outline"}
                            className={cn(
                              "w-full h-10 pl-3 text-left font-normal justify-start",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            {field.value ? (
                              format(field.value, "PPP", { locale: fr })
                            ) : (
                              <span>Sélectionner une date</span>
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
                          disabled={(date) =>
                            date < new Date(new Date().setHours(0, 0, 0, 0))
                          }
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Time */}
              <FormField
                control={form.control}
                name="time"
                render={({ field }) => (
                  <FormItem className="space-y-2">
                    <FormLabel>Heure</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Clock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                        <Input
                          type="time"
                          className="h-10 pl-10"
                          {...field}
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              {/* Type */}
              <FormField
                control={form.control}
                name="appointmentTypeId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Type de rendez-vous</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Sélectionner un type" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {appointmentTypes.map((type) => (
                          <SelectItem key={type.id} value={type.id}>
                            {type.name} ({type.duration_minutes} min)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Duration */}
              <FormField
                control={form.control}
                name="duration"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Durée (minutes)</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Durée" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="15">15 minutes</SelectItem>
                        <SelectItem value="30">30 minutes</SelectItem>
                        <SelectItem value="45">45 minutes</SelectItem>
                        <SelectItem value="60">1 heure</SelectItem>
                        <SelectItem value="90">1h 30</SelectItem>
                        <SelectItem value="120">2 heures</SelectItem>
                        <SelectItem value="150">2h 30</SelectItem>
                        <SelectItem value="180">3 heures</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Notes */}
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Notes sur le rendez-vous..."
                      className="min-h-[80px]"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isUpdating}
              >
                Annuler
              </Button>
              <Button type="submit" disabled={isUpdating}>
                {isUpdating ? "Mise à jour..." : "Enregistrer"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </BlurredDialog>
  );
}