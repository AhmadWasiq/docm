import React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Settings, Save } from "lucide-react";

interface ConfigDialogProps {
  automation: any;
  selectedAutomation: any;
  setSelectedAutomation: (automation: any) => void;
  updateAutomationConfig: () => void;
  children?: React.ReactNode;
}

const ConfigDialog = ({
  automation,
  selectedAutomation,
  setSelectedAutomation,
  updateAutomationConfig,
  children
}: ConfigDialogProps) => {
  return (
    <BlurredDialog>
      <DialogTrigger asChild>
        <Button 
          variant="outline" 
          size="sm" 
          className="w-full"
          disabled={!automation.configurable}
          onClick={() => setSelectedAutomation(automation)}
        >
          <Settings className="mr-2 h-4 w-4" />
          Configurer
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        {selectedAutomation && (
          <>
            <DialogHeader>
              <DialogTitle>Configuration de {selectedAutomation.name}</DialogTitle>
              <DialogDescription>
                Personnalisez les paramètres de cet agent IA selon vos besoins.
              </DialogDescription>
            </DialogHeader>
            
            <div className="py-4 space-y-6 overflow-y-auto" style={{ maxHeight: "calc(90vh - 200px)" }}>
              {children}
            </div>
            
            <DialogFooter className="mt-6">
              <Button variant="outline" onClick={() => setSelectedAutomation(null)}>
                Annuler
              </Button>
              <Button onClick={updateAutomationConfig}>
                <Save className="mr-2 h-4 w-4" />
                Sauvegarder
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </BlurredDialog>
  );
};

export default ConfigDialog; 