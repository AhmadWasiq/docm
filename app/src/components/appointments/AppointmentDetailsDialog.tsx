import React from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Calendar, Clock, User, MessageSquare, Trash2, Pencil, X } from "lucide-react";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

interface AppointmentDetailsData {
  id: string;
  appointment_datetime: string;
  duration_minutes?: number;
  status?: "pending" | "confirmed" | "cancelled" | "completed" | "rescheduled" | "external";
  appointmentType?: string;
  appointmentTypeId?: string;
  google_event_id?: string;
  notes?: string;
  patientName?: string;
  patient_id?: string;
  isExternal?: boolean;
}

interface AppointmentDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: AppointmentDetailsData | null;
  onEdit?: (appointment: AppointmentDetailsData) => void;
  onDelete?: (appointment: AppointmentDetailsData) => void;
}

export default function AppointmentDetailsDialog({
  open,
  onOpenChange,
  appointment,
  onEdit,
  onDelete
}: AppointmentDetailsDialogProps) {
  if (!appointment) return null;

  const startDate = new Date(appointment.appointment_datetime);
  const endDate = new Date(startDate.getTime() + (appointment.duration_minutes || 60) * 60000);

  const handleEdit = () => {
    if (onEdit) {
      onEdit(appointment);
    }
    onOpenChange(false);
  };

  const handleDelete = () => {
    if (onDelete) {
      onDelete(appointment);
    }
    onOpenChange(false);
  };

  const isExternal = appointment.isExternal || appointment.status === 'external';

  return (
    <BlurredDialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[450px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Détails du rendez-vous
          </DialogTitle>
          <DialogDescription>
            Informations du rendez-vous sélectionné
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Patient Info */}
          <div className="flex items-start gap-3">
            <User className="h-5 w-5 mt-0.5 text-muted-foreground" />
            <div className="flex-1">
              <p className="font-medium">{appointment.patientName || 'Patient inconnu'}</p>
              {isExternal && (
                <Badge variant="secondary" className="mt-1">
                  Événement externe
                </Badge>
              )}
            </div>
          </div>

          <Separator />

          {/* Date and Time */}
          <div className="flex items-start gap-3">
            <Calendar className="h-5 w-5 mt-0.5 text-muted-foreground" />
            <div className="flex-1">
              <p className="font-medium">Date</p>
              <p className="text-sm text-muted-foreground">
                {format(startDate, "EEEE d MMMM yyyy", { locale: fr })}
              </p>
            </div>
          </div>

          {/* Duration */}
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 mt-0.5 text-muted-foreground" />
            <div className="flex-1">
              <p className="font-medium">Horaire</p>
              <p className="text-sm text-muted-foreground">
                {format(startDate, "HH:mm", { locale: fr })} - {format(endDate, "HH:mm", { locale: fr })}
                <span className="ml-2 text-xs">({appointment.duration_minutes || 60} min)</span>
              </p>
            </div>
          </div>

          {/* Appointment Type */}
          {appointment.appointmentType && (
            <div className="flex items-start gap-3">
              <MessageSquare className="h-5 w-5 mt-0.5 text-muted-foreground" />
              <div className="flex-1">
                <p className="font-medium">Type</p>
                <p className="text-sm text-muted-foreground">
                  {appointment.appointmentType}
                </p>
              </div>
            </div>
          )}

          {/* Notes */}
          {appointment.notes && (
            <div className="flex items-start gap-3">
              <MessageSquare className="h-5 w-5 mt-0.5 text-muted-foreground" />
              <div className="flex-1">
                <p className="font-medium">Notes</p>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  {appointment.notes}
                </p>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex justify-between sm:justify-between">
          <div className="flex gap-2">
            {!isExternal && onEdit && (
              <Button variant="outline" onClick={handleEdit}>
                <Pencil className="h-4 w-4 mr-2" />
                Modifier
              </Button>
            )}
            {!isExternal && onDelete && (
              <Button 
                variant="outline" 
                onClick={handleDelete}
                className="text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300 hover:text-red-700"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Supprimer
              </Button>
            )}
            {isExternal && (
              <p className="text-sm text-muted-foreground self-center">
                Les événements externes ne peuvent pas être modifiés
              </p>
            )}
          </div>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            <X className="h-4 w-4 mr-2" />
            Fermer
          </Button>
        </DialogFooter>
      </DialogContent>
    </BlurredDialog>
  );
}