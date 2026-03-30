import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from 'lucide-react';
import supabaseService from '@/services/api/supabaseService';
import { useToast } from '@/hooks/use-toast';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';



// Define the shape of the template data passed for editing
interface EmailTemplateData {
    id: string;
    name: string;
    subject: string | null;
    body: string | null;
}

interface EmailTemplateEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void; // Callback after successful save
  templateToEdit?: EmailTemplateData | null; // Pass template data if editing
}

const EmailTemplateEditorModal: React.FC<EmailTemplateEditorModalProps> = ({
  isOpen,
  onClose,
  onSave,
  templateToEdit,
}) => {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState(''); // This will hold HTML content from Quill
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Quill modules configuration
  const quillModules = {
    toolbar: [
      [{ 'header': [1, 2, 3, false] }],
      ['bold', 'italic', 'underline','strike', 'blockquote'],
      [{'list': 'ordered'}, {'list': 'bullet'}, {'indent': '-1'}, {'indent': '+1'}],
      ['link'],
      ['clean']
    ],
  };

  // Quill formats configuration
  const quillFormats = [
    'header', 'font', 'size',
    'bold', 'italic', 'underline', 'strike', 'blockquote',
    'list', 'bullet', 'indent',
    'link', 'image'
  ];

  // Effect to load template data when editing
  useEffect(() => {
    if (isOpen && templateToEdit?.id) {
      setIsLoading(true);
      // Populate state from props
      setName(templateToEdit.name || '');
      setSubject(templateToEdit.subject || '');
      setBody(templateToEdit.body || '');
      setIsLoading(false); // Assuming data is passed directly
      
    } else if (isOpen && !templateToEdit) {
      // Reset form for creating a new template
      setName('');
      setSubject('');
      setBody('');
      setIsLoading(false);
    }
  }, [isOpen, templateToEdit]);

  const handleSave = async () => {
    if (!name) {
      toast({ title: "Erreur", description: "Le nom du modèle est requis.", variant: "destructive" });
      return;
    }

    console.log('Saving email template with body content:', body);
    
    setIsSaving(true);
    try {
      if (templateToEdit?.id) {
        // Update existing template
        await supabaseService.updateEmailTemplate(templateToEdit.id, { name, subject, body });
        toast({ title: "Succès", description: `Modèle '${name}' mis à jour.` });
      } else {
        // Create new template
        await supabaseService.createEmailTemplate({ name, subject, body });
        toast({ title: "Succès", description: `Modèle '${name}' créé.` });
      }
      onSave(); // Notify parent to refresh list
      onClose(); // Close modal
    } catch (error: any) {
      console.error("Error saving email template:", error);
      toast({ 
        title: "Erreur Sauvegarde", 
        description: error.message || "Une erreur est survenue.", 
        variant: "destructive" 
      });
    } finally {
      setIsSaving(false);
    }
  };

  const renderEditor = () => {
    return (
      <ReactQuill 
        theme="snow" 
        value={body} 
        onChange={(content) => {
          console.log('Email template content changed:', content);
          setBody(content);
        }}
        modules={quillModules}
        formats={quillFormats}
        style={{ height: '300px', marginBottom: '50px' }}
        placeholder="Tapez le contenu de votre email ici..."
      />
    );
  };

  return (
    <BlurredDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[600px] md:max-w-[800px] lg:max-w-[1000px]"> 
        <DialogHeader>
          <DialogTitle>{templateToEdit ? 'Modifier le modèle d\'email' : 'Créer un nouveau modèle d\'email'}</DialogTitle>
          <DialogDescription>
            {templateToEdit ? 'Modifiez les détails de votre modèle.' : 'Configurez votre nouveau modèle d\'email.'}
          </DialogDescription>
        </DialogHeader>
        
        {isLoading ? (
           <div className="flex justify-center items-center h-40">
             <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
           </div>
        ) : (
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="template-name" className="text-right">
                Nom
              </Label>
              <Input 
                id="template-name" 
                value={name} 
                onChange={(e) => setName(e.target.value)} 
                className="col-span-3" 
                placeholder="Nom du modèle (ex: Relance RDV)"
              />
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="template-subject" className="text-right">
                Sujet
              </Label>
              <div className="col-span-3">
                <Input 
                  id="template-subject" 
                  value={subject} 
                  onChange={(e) => setSubject(e.target.value)} 
                  placeholder="Sujet de l'email"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  <strong>Factures/RDV:</strong> Utilisez <code>{`{patientName}`}</code> ou <code>{`{{patientName}}`}</code> • <strong>Autres emails:</strong> Utilisez <code>((nomPatient))</code> pour l'IA
                </p>
              </div>
            </div>
            <div className="grid grid-cols-4 items-start gap-4"> {/* items-start for label alignment */}
              <Label htmlFor="template-body" className="text-right pt-2"> {/* Add padding-top */}
                Corps
              </Label>
              <div className="col-span-3">
                {renderEditor()}
                <div className="mt-2 p-3 bg-muted/50 rounded-md">
                  <p className="text-xs text-muted-foreground font-medium mb-2">Formats de variables</p>
                  <div className="text-xs text-muted-foreground space-y-2">
                    <div>
                      <strong>Factures et RDV (valeurs prédéfinies):</strong>
                      <p><code>{`{patientName}`}</code>, <code>{`{invoiceNumber}`}</code>, <code>{`{appointmentDate}`}</code></p>
                    </div>
                    <div>
                      <strong>Emails intelligents (IA):</strong>
                      <p><code>((nomPatient))</code>, <code>((age))</code>, <code>((diagnostic))</code></p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" onClick={onClose}>
              Annuler
            </Button>
          </DialogClose>
          <Button type="button" onClick={handleSave} disabled={isSaving || isLoading}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isSaving ? 'Sauvegarde...' : 'Sauvegarder le modèle'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </BlurredDialog>
  );
};

export default EmailTemplateEditorModal; 