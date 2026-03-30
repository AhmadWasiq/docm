import { Button } from "@/components/ui/button";
import { Video } from "lucide-react";
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { useState } from "react";

interface ConsultationHeaderProps {
  patientName?: string;
}

const ConsultationHeader = ({ patientName = "Consultation" }: ConsultationHeaderProps) => {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  
  return (
    <div className="flex justify-between items-center mb-6">
      <h1 className="text-3xl font-bold">
        Consultation{patientName !== "Consultation" ? ` - ${patientName}` : ""}
      </h1>
      <div>
        <Button 
          className="flex items-center gap-2"
          onClick={() => setIsDialogOpen(true)}
        >
          <Video className="h-4 w-4" />
          <span>Consultation en ligne</span>
        </Button>
        
        <BlurredDialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Démarrer une consultation en ligne</DialogTitle>
              <DialogDescription>
                Envoyez un lien de consultation vidéo au patient pour démarrer une session à distance.
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center space-x-2 mt-2">
              <div className="grid flex-1 gap-2">
                <label htmlFor="link" className="sr-only">Lien</label>
                <input
                  id="link"
                  defaultValue="https://meet.the-clinic.fr/consultation-123456"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  readOnly
                />
              </div>
              <Button type="button" size="sm" className="px-3">
                Copier
              </Button>
            </div>
            <DialogFooter className="mt-4 sm:justify-start">
              <Button 
                type="button" 
                variant="secondary"
                onClick={() => setIsDialogOpen(false)}
              >
                Fermer
              </Button>
              <Button type="button">
                Envoyer par email
              </Button>
            </DialogFooter>
          </DialogContent>
        </BlurredDialog>
      </div>
    </div>
  );
};

export default ConsultationHeader;
