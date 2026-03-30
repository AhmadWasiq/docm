import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import AppointmentTypesSettings from '@/components/settings/AppointmentTypesSettings';

interface RDVSettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function RDVSettingsDialog({ isOpen, onClose }: RDVSettingsDialogProps) {
  return (
    <BlurredDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Paramètres des RDV</DialogTitle>
        </DialogHeader>
        <div className="flex-grow overflow-y-auto pr-2">
          <AppointmentTypesSettings />
        </div>
      </DialogContent>
    </BlurredDialog>
  );
}
