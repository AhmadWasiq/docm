import React, { useState, useEffect, Suspense, lazy, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, ChevronDown } from 'lucide-react';
import supabaseService from '@/services/api/supabaseService';
import { useToast } from '@/hooks/use-toast';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuGroup, 
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import { DOCUMENT_TEMPLATES, SpecificDocumentType } from '@/config/documentTemplates'; // Import template types

// Define placeholders (Consider moving to a shared config file)
const PLACEHOLDER_GROUPS = [
  {
    label: "Patient",
    placeholders: [
      { value: "[patientFirstName]", label: "Prénom" },
      { value: "[patientLastName]", label: "Nom" },
      { value: "[patientAddress]", label: "Adresse" },
      { value: "[patientBirthDate]", label: "Date Naissance" },
      { value: "[patientEmail]", label: "Email" }, 
    ]
  },
  {
    label: "Clinique/Docteur",
    placeholders: [
      { value: "[clinic_name]", label: "Nom Clinique" },
      { value: "[clinic_address]", label: "Adresse Clinique" },
      { value: "[clinic_phone]", label: "Téléphone Clinique" },
      { value: "[clinic_email]", label: "Email Clinique" },
      { value: "[clinic_website]", label: "Site Web Clinique" },
      { value: "[doctor_name]", label: "Nom Docteur" },
      { value: "[doctor_title]", label: "Titre Docteur" },
      { value: "[location]", label: "Lieu (Fait à)" },
    ]
  },
  {
    label: "Document/Consultation",
    placeholders: [
      { value: "[documentDate]", label: "Date Document" },
      { value: "[interventionDescription]", label: "Description Intervention" },
      { value: "[diagnosis]", label: "Diagnostique" },
      { value: "[treatment_plan]", label: "Plan Traitement" },
      { value: "[notes]", label: "Notes Consultation" }, 
    ]
  },
  {
    label: "Facturation/Devis",
    placeholders: [
      { value: "[invoiceNumber]", label: "Numéro Facture" },
      { value: "[dueDate]", label: "Date Échéance" },
      { value: "[totalAmount]", label: "Montant Total" },
      { value: "[doctorFee]", label: "Honoraires Médecin" },
      { value: "[technicalFee]", label: "Frais Techniques" }, 
      { value: "[prpSessionFee]", label: "Coût Séance PRP" }, 
      { value: "[recommendedPrpSessions]", label: "Nb Séances PRP" }, 
      { value: "[validityDate]", label: "Date Validité Devis" }, 
    ]
  },
    {
    label: "Ordonnance",
    placeholders: [
      { value: "[prescriptionItem1]", label: "Prescription 1" },
      { value: "[dosage1]", label: "Dosage 1" },
      { value: "[duration1]", label: "Durée 1" },
      { value: "[prescriptionItem2]", label: "Prescription 2" },
      { value: "[dosage2]", label: "Dosage 2" },
      { value: "[duration2]", label: "Durée 2" },
    ]
  },
];

// Dynamically import ReactQuill to avoid SSR issues
// @ts-ignore
const ReactQuill = lazy(() => 
  import('react-quill').then(module => ({ default: module.default }))
);

// Define the shape of the template data (can be full DB row if needed)
interface DocumentTemplateData {
    id: string;
    template_key: string; // Keep the key for identification
    name: string;
    content: string | null;
}

interface DocumentTemplateEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void; // Callback after successful save
  templateToEdit?: DocumentTemplateData | null; // Pass template data if editing
}

const DocumentTemplateEditorModal: React.FC<DocumentTemplateEditorModalProps> = ({
  isOpen,
  onClose,
  onSave,
  templateToEdit,
}) => {
  const { toast } = useToast();
  const quillRef = useRef<any>(null); // Ref for Quill instance
  const [name, setName] = useState('');
  const [content, setContent] = useState(''); // This will hold HTML content from Quill
  // Store template_key separately, especially needed for creation
  const [templateKey, setTemplateKey] = useState<string | null>(null); 
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isClient, setIsClient] = useState(false);

  // Quill modules configuration (example)
  const quillModules = {
    toolbar: [
      [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
      ['bold', 'italic', 'underline', 'strike'], // toggled buttons
      ['blockquote', 'code-block'],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      [{ 'script': 'sub'}, { 'script': 'super' }], // superscript/subscript
      [{ 'indent': '-1'}, { 'indent': '+1' }], // outdent/indent
      [{ 'direction': 'rtl' }], // text direction
      [{ 'size': ['small', false, 'large', 'huge'] }], // custom dropdown
      [{ 'color': [] }, { 'background': [] }], // dropdown with defaults from theme
      [{ 'font': [] }],
      [{ 'align': [] }],
      ['link', 'image', 'video'], // image/video if needed
      ['clean'] // remove formatting button
    ],
  };

  useEffect(() => {
    setIsClient(true);
  }, []);

  // Effect to load template data when editing or reset for creation
  useEffect(() => {
    if (isOpen) {
      if (templateToEdit?.id) {
        setIsLoading(true);
        // Fetch full content if needed, or use passed data
        // Assuming templateToEdit has the content from the list fetch for simplicity
        setName(templateToEdit.name || '');
        setContent(templateToEdit.content || '');
        setTemplateKey(templateToEdit.template_key);
        setIsLoading(false);
      } else {
        // Reset form for creating a new template
        setName('');
        setContent('');
        setTemplateKey(null); // Needs to be set by user for new template
        setIsLoading(false);
      }
    }
  }, [isOpen, templateToEdit]);

  // Function to insert placeholder text into Quill editor
  const handleInsertPlaceholder = (placeholder: string) => {
    const quill = quillRef.current?.getEditor();
    if (quill) {
      const range = quill.getSelection(true); 
      quill.insertText(range ? range.index : quill.getLength(), placeholder, 'user'); 
      quill.setSelection((range ? range.index : quill.getLength()) + placeholder.length, 0, 'user'); 
      quill.focus();
    }
  };

  const handleSave = async () => {
    if (!name) {
      toast({ title: "Erreur", description: "Le nom du modèle est requis.", variant: "destructive" });
      return;
    }
    // For new templates, ensure a base type (template_key) is selected
    if (!templateToEdit?.id && !templateKey) {
       toast({ title: "Erreur", description: "Veuillez choisir un type de document de base.", variant: "destructive" });
       return;
    }

    setIsSaving(true);
    try {
      if (templateToEdit?.id) {
        // Update existing template (only content and name can be updated this way)
        await supabaseService.updateDocumentTemplateContent(templateToEdit.id, content || '');
        // Optionally update name if needed via a different service call or combine
        // For now, just update content as per original logic
        toast({ title: "Succès", description: `Contenu du modèle '${templateToEdit.name}' mis à jour.` });
      } else if(templateKey) {
        // Create new template
        await supabaseService.createDocumentTemplate({ 
          name,
          template_key: templateKey, // Use the selected base type
          content: content || '' 
        });
        toast({ title: "Succès", description: `Modèle '${name}' créé.` });
      }
      onSave(); // Notify parent to refresh list
      onClose(); // Close modal
    } catch (error: any) {
      console.error("Error saving document template:", error);
      toast({ 
        title: "Erreur Sauvegarde", 
        description: error.message || "Une erreur est survenue.", 
        variant: "destructive" 
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Render fallback while Quill is loading or on server-side
  const renderEditor = () => {
    if (!isClient) {
      return <Textarea placeholder="Chargement de l'éditeur..." readOnly rows={15} className="min-h-[400px]"/>;
    }
    return (
      <Suspense fallback={<Textarea placeholder="Chargement de l'éditeur..." readOnly rows={15} className="min-h-[400px]"/>}>
        <ReactQuill 
          ref={quillRef} // Assign ref
          theme="snow" 
          value={content} 
          onChange={setContent} 
          modules={quillModules}
          style={{ height: '400px', marginBottom: '50px' }} // Increased height
        />
      </Suspense>
    );
  };

  return (
    <BlurredDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[700px] md:max-w-[900px] lg:max-w-[1100px]"> 
        <DialogHeader>
          <DialogTitle>{templateToEdit ? 'Modifier le modèle de document' : 'Créer un nouveau modèle de document'}</DialogTitle>
          <DialogDescription>
            {templateToEdit ? `Modifiez le contenu du modèle "${templateToEdit.name}".` : 'Configurez votre nouveau modèle de document personnalisé.'}
          </DialogDescription>
        </DialogHeader>
        
        {isLoading ? (
           <div className="flex justify-center items-center h-60">
             <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
           </div>
        ) : (
          <div className="grid gap-4 py-4">
            {/* Name Input (Always visible) */} 
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="template-name" className="text-right">
                Nom du Modèle
              </Label>
              <Input 
                id="template-name" 
                value={name} 
                onChange={(e) => setName(e.target.value)} 
                className="col-span-3" 
                placeholder="Nom personnalisé (ex: Devis Greffe V2)"
                // Disable name editing if editing an existing template (optional decision)
                // disabled={!!templateToEdit} 
              />
            </div>

            {/* Template Type Selector (Only for NEW templates) */} 
            {!templateToEdit && (
                 <div className="grid grid-cols-4 items-center gap-4">
                 <Label htmlFor="template-type" className="text-right">
                   Type de Base
                 </Label>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="col-span-3 justify-between">
                        {templateKey ? (DOCUMENT_TEMPLATES[templateKey as SpecificDocumentType]?.emailSubject || templateKey) : "Choisir un type de base..."}
                        <ChevronDown className="ml-2 h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-[--radix-dropdown-menu-trigger-width]">
                      <DropdownMenuLabel>Types de Documents Prédéfinis</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {Object.values(DOCUMENT_TEMPLATES).map(baseTemplate => (
                        <DropdownMenuItem key={baseTemplate.type} onSelect={() => setTemplateKey(baseTemplate.type)}>
                          {/* Display a user-friendly name, maybe from emailSubject or add a displayName */} 
                          {baseTemplate.emailSubject || baseTemplate.type} 
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
               </div>
            )}
            
            {/* Placeholder Dropdown */} 
            <div className="flex justify-end mb-2">
               <DropdownMenu>
                 <DropdownMenuTrigger asChild>
                   <Button variant="outline" size="sm">
                     Insérer un champ dynamique <ChevronDown className="ml-2 h-4 w-4" />
                   </Button>
                 </DropdownMenuTrigger>
                 <DropdownMenuContent className="w-64">
                   {PLACEHOLDER_GROUPS.map((group, index) => (
                     <DropdownMenuGroup key={group.label}>
                       <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                       {group.placeholders.map(p => (
                         <DropdownMenuItem key={p.value} onSelect={() => handleInsertPlaceholder(p.value)}>
                           {p.label} ({p.value})
                         </DropdownMenuItem>
                       ))}
                       {index < PLACEHOLDER_GROUPS.length - 1 && <DropdownMenuSeparator />} 
                     </DropdownMenuGroup>
                   ))}
                 </DropdownMenuContent>
               </DropdownMenu>
            </div>
            
             {/* Editor Area */}
            <div className="col-span-4">
              <Label htmlFor="template-body" className="sr-only">Corps</Label> {/* Screen reader label */}
              {renderEditor()}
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
            {isSaving ? 'Sauvegarde...' : (templateToEdit ? 'Sauvegarder les modifications' : 'Créer le modèle')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </BlurredDialog>
  );
};

export default DocumentTemplateEditorModal; 