import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Plus, Trash2, Edit } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import supabaseService from '@/services/api/supabaseService';

// Simplified field types - only basic ones
type SimpleFieldType = 'text' | 'textarea' | 'select' | 'radio' | 'checkbox';

interface SimpleField {
  id: string;
  name: string;
  label: string;
  type: SimpleFieldType;
  required: boolean;
  options?: string[]; // Simple array of strings for select/radio
}

interface SimpleQuestionnaireTemplate {
  id: string | null;
  name: string;
  description: string;
  fields: SimpleField[];
}

interface SimpleQuestionnaireBuilderProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void;
  templateToEdit?: any | null; // Will be loaded from existing template
}

export const SimpleQuestionnaireBuilder: React.FC<SimpleQuestionnaireBuilderProps> = ({
  isOpen,
  onClose,
  onSave,
  templateToEdit,
}) => {
  const { toast } = useToast();
  const [questionnaire, setQuestionnaire] = useState<SimpleQuestionnaireTemplate>({
    id: null,
    name: '',
    description: '',
    fields: []
  });
  const [isSaving, setIsSaving] = useState(false);
  const [editingField, setEditingField] = useState<SimpleField | null>(null);
  const [isFieldEditorOpen, setIsFieldEditorOpen] = useState(false);

  // Load template when editing
  React.useEffect(() => {
    if (isOpen) {
      if (templateToEdit) {
        // Convert from existing complex format to simple format
        setQuestionnaire({
          id: templateToEdit.id,
          name: templateToEdit.name,
          description: templateToEdit.description || '',
          fields: parseComplexToSimple(templateToEdit.schema) // Convert complex schema
        });
      } else {
        // New questionnaire
        setQuestionnaire({
          id: null,
          name: '',
          description: '',
          fields: []
        });
      }
    }
  }, [isOpen, templateToEdit]);

  // Convert complex schema to simple fields
  const parseComplexToSimple = (schema: any): SimpleField[] => {
    if (!schema?.properties) return [];
    
    const fields: SimpleField[] = [];
    const requiredFields = new Set(schema.required || []);

    Object.entries(schema.properties).forEach(([name, prop]: [string, any]) => {
      let type: SimpleFieldType = 'text';
      let options: string[] | undefined;

      if (prop.type === 'string') {
        if (prop['ui:widget'] === 'textarea') {
          type = 'textarea';
        } else if (prop.enum) {
          type = prop['ui:widget'] === 'radio' ? 'radio' : 'select';
          options = prop.enum;
        } else {
          type = 'text';
        }
      } else if (prop.type === 'boolean') {
        type = 'checkbox';
      }

      fields.push({
        id: crypto.randomUUID(),
        name,
        label: prop.title || name,
        type,
        required: requiredFields.has(name),
        options
      });
    });

    return fields;
  };

  // Convert simple fields to JSON schema
  const generateSimpleSchema = (fields: SimpleField[], title: string) => {
    const schema = {
      title,
      type: "object",
      properties: {} as any,
      required: [] as string[]
    };

    fields.forEach(field => {
      const property: any = {
        title: field.label
      };

      switch (field.type) {
        case 'text':
          property.type = 'string';
          break;
        case 'textarea':
          property.type = 'string';
          property['ui:widget'] = 'textarea';
          break;
        case 'select':
          property.type = 'string';
          property.enum = field.options || [];
          break;
        case 'radio':
          property.type = 'string';
          property.enum = field.options || [];
          property['ui:widget'] = 'radio';
          break;
        case 'checkbox':
          property.type = 'boolean';
          break;
      }

      schema.properties[field.name] = property;
      if (field.required) {
        schema.required.push(field.name);
      }
    });

    if (schema.required.length === 0) {
      delete schema.required;
    }

    return schema;
  };

  const handleSave = async () => {
    if (!questionnaire.name.trim()) {
      toast({ title: "Erreur", description: "Le nom du questionnaire est requis.", variant: "destructive" });
      return;
    }

    if (questionnaire.fields.length === 0) {
      toast({ title: "Erreur", description: "Ajoutez au moins un champ.", variant: "destructive" });
      return;
    }

    setIsSaving(true);
    try {
      const schema = generateSimpleSchema(questionnaire.fields, questionnaire.name);
      
      const payload = {
        name: questionnaire.name,
        description: questionnaire.description,
        schema,
        is_active: true
      };

      if (questionnaire.id) {
        await supabaseService.updateQuestionnaireTemplate(questionnaire.id, payload);
        toast({ title: "Succès", description: "Questionnaire mis à jour." });
      } else {
        await supabaseService.createQuestionnaireTemplate(payload);
        toast({ title: "Succès", description: "Questionnaire créé." });
      }

      onSave();
      onClose();
    } catch (error: any) {
      console.error("Error saving questionnaire:", error);
      toast({ title: "Erreur", description: error.message || "Erreur de sauvegarde", variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddField = () => {
    setEditingField({
      id: crypto.randomUUID(),
      name: '',
      label: '',
      type: 'text',
      required: false
    });
    setIsFieldEditorOpen(true);
  };

  const handleEditField = (field: SimpleField) => {
    setEditingField({ ...field });
    setIsFieldEditorOpen(true);
  };

  const handleSaveField = () => {
    if (!editingField?.name || !editingField?.label) {
      toast({ title: "Erreur", description: "Nom et libellé requis.", variant: "destructive" });
      return;
    }

    // Check for duplicate names
    const isDuplicate = questionnaire.fields.some(f => 
      f.id !== editingField.id && f.name === editingField.name
    );

    if (isDuplicate) {
      toast({ title: "Erreur", description: "Ce nom de champ existe déjà.", variant: "destructive" });
      return;
    }

    if ((editingField.type === 'select' || editingField.type === 'radio') && 
        (!editingField.options || editingField.options.length === 0)) {
      toast({ title: "Erreur", description: "Ajoutez au moins une option.", variant: "destructive" });
      return;
    }

    setQuestionnaire(prev => {
      const existingIndex = prev.fields.findIndex(f => f.id === editingField.id);
      if (existingIndex >= 0) {
        // Update existing
        const newFields = [...prev.fields];
        newFields[existingIndex] = editingField;
        return { ...prev, fields: newFields };
      } else {
        // Add new
        return { ...prev, fields: [...prev.fields, editingField] };
      }
    });

    setIsFieldEditorOpen(false);
    setEditingField(null);
  };

  const handleDeleteField = (fieldId: string) => {
    setQuestionnaire(prev => ({
      ...prev,
      fields: prev.fields.filter(f => f.id !== fieldId)
    }));
  };

  const getFieldTypeLabel = (type: SimpleFieldType) => {
    switch (type) {
      case 'text': return 'Texte';
      case 'textarea': return 'Texte long';
      case 'select': return 'Liste déroulante';
      case 'radio': return 'Choix unique';
      case 'checkbox': return 'Case à cocher';
      default: return type;
    }
  };

  return (
    <>
      <BlurredDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>
              {questionnaire.id ? 'Modifier le questionnaire' : 'Créer un questionnaire'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {/* Basic Info */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="q-name">Nom du questionnaire</Label>
                <Input
                  id="q-name"
                  value={questionnaire.name}
                  onChange={(e) => setQuestionnaire(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="Ex: Consultation pré-opératoire"
                />
              </div>
              <div>
                <Label htmlFor="q-desc">Description (optionnel)</Label>
                <Input
                  id="q-desc"
                  value={questionnaire.description}
                  onChange={(e) => setQuestionnaire(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Description courte"
                />
              </div>
            </div>

            {/* Fields List */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">Champs ({questionnaire.fields.length})</h3>
                <Button onClick={handleAddField} variant="outline" size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Ajouter un champ
                </Button>
              </div>

              {questionnaire.fields.length === 0 ? (
                <Card>
                  <CardContent className="py-8 text-center text-muted-foreground">
                    Aucun champ ajouté. Cliquez sur "Ajouter un champ" pour commencer.
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-2">
                  {questionnaire.fields.map((field, index) => (
                    <Card key={field.id}>
                      <CardContent className="py-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-medium">{index + 1}. {field.label}</div>
                            <div className="text-sm text-muted-foreground">
                              {field.name} • {getFieldTypeLabel(field.type)}
                              {field.required && ' • Requis'}
                              {field.options && ` • ${field.options.length} options`}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEditField(field)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteField(field.id)}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={isSaving}>
              Annuler
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {questionnaire.id ? 'Sauvegarder' : 'Créer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </BlurredDialog>

      {/* Field Editor Dialog */}
      <BlurredDialog open={isFieldEditorOpen} onOpenChange={setIsFieldEditorOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingField?.id && questionnaire.fields.find(f => f.id === editingField.id) 
                ? 'Modifier le champ' 
                : 'Ajouter un champ'
              }
            </DialogTitle>
          </DialogHeader>

          {editingField && (
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="field-label">Libellé (question)</Label>
                  <Input
                    id="field-label"
                    value={editingField.label}
                    onChange={(e) => setEditingField(prev => prev ? { ...prev, label: e.target.value } : null)}
                    placeholder="Ex: Quel est votre âge ?"
                  />
                </div>
                <div>
                  <Label htmlFor="field-name">Nom technique</Label>
                  <Input
                    id="field-name"
                    value={editingField.name}
                    onChange={(e) => setEditingField(prev => prev ? { 
                      ...prev, 
                      name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') 
                    } : null)}
                    placeholder="Ex: age"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="field-type">Type de champ</Label>
                <Select 
                  value={editingField.type} 
                  onValueChange={(value: SimpleFieldType) => 
                    setEditingField(prev => prev ? { 
                      ...prev, 
                      type: value,
                      options: (value === 'select' || value === 'radio') ? [''] : undefined
                    } : null)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text">Texte court</SelectItem>
                    <SelectItem value="textarea">Texte long</SelectItem>
                    <SelectItem value="select">Liste déroulante</SelectItem>
                    <SelectItem value="radio">Choix unique</SelectItem>
                    <SelectItem value="checkbox">Case à cocher</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Options for select/radio */}
              {(editingField.type === 'select' || editingField.type === 'radio') && (
                <div>
                  <Label>Options</Label>
                  <div className="space-y-2 mt-2">
                    {editingField.options?.map((option, index) => (
                      <div key={index} className="flex gap-2">
                        <Input
                          value={option}
                          onChange={(e) => {
                            const newOptions = [...(editingField.options || [])];
                            newOptions[index] = e.target.value;
                            setEditingField(prev => prev ? { ...prev, options: newOptions } : null);
                          }}
                          placeholder={`Option ${index + 1}`}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            const newOptions = editingField.options?.filter((_, i) => i !== index);
                            setEditingField(prev => prev ? { ...prev, options: newOptions } : null);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const newOptions = [...(editingField.options || []), ''];
                        setEditingField(prev => prev ? { ...prev, options: newOptions } : null);
                      }}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Ajouter une option
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex items-center space-x-2">
                <Switch
                  checked={editingField.required}
                  onCheckedChange={(checked) => 
                    setEditingField(prev => prev ? { ...prev, required: checked } : null)
                  }
                />
                <Label>Champ obligatoire</Label>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsFieldEditorOpen(false)}>
              Annuler
            </Button>
            <Button onClick={handleSaveField}>
              Sauvegarder
            </Button>
          </DialogFooter>
        </DialogContent>
      </BlurredDialog>
    </>
  );
}; 