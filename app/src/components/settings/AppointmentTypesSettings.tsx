import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, GripVertical, Clock, Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Dialog } from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import AppointmentTypesService from '@/services/appointmentTypesService';
import { AppointmentType, AppointmentTypeInsert, AppointmentTypeUpdate } from '@/types/appointmentTypes';
import { useAuth } from '@/contexts/AuthContext';

const appointmentTypeSchema = z.object({
  name: z.string().min(1, { message: 'Le nom est requis' }).max(255, { message: 'Le nom ne peut pas dépasser 255 caractères' }),
  duration_minutes: z.number().min(5, { message: 'La durée minimum est de 5 minutes' }).max(480, { message: 'La durée maximum est de 8 heures' }),
  color: z.string().regex(/^#[0-9A-F]{6}$/i, { message: 'Couleur invalide' }),
  description: z.string().max(500, { message: 'La description ne peut pas dépasser 500 caractères' }).optional().or(z.literal('')),
});

type AppointmentTypeFormValues = z.infer<typeof appointmentTypeSchema>;

const COLOR_PRESETS = [
  '#3B82F6', // Blue
  '#10B981', // Green
  '#8B5CF6', // Purple
  '#F59E0B', // Yellow
  '#DC2626', // Red
  '#06B6D4', // Cyan
  '#84CC16', // Lime
  '#F97316', // Orange
  '#EC4899', // Pink
  '#6366F1', // Indigo
];

function AppointmentTypesSettings() {
  const [appointmentTypes, setAppointmentTypes] = useState<AppointmentType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingType, setEditingType] = useState<AppointmentType | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const { user } = useAuth();

  const form = useForm<AppointmentTypeFormValues>({
    resolver: zodResolver(appointmentTypeSchema),
    defaultValues: {
      name: '',
      duration_minutes: 60,
      color: '#3B82F6',
      description: '',
    },
  });

  const fetchAppointmentTypes = async () => {
    try {
      setIsLoading(true);
      const types = await AppointmentTypesService.getAllAppointmentTypes();
      setAppointmentTypes(types);
    } catch (error) {
      console.error('Error fetching appointment types:', error);
      toast({
        title: 'Erreur',
        description: 'Impossible de charger les types de rendez-vous.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAppointmentTypes();
  }, []);

  const handleCreateNew = () => {
    setEditingType(null);
    form.reset({
      name: '',
      duration_minutes: 60,
      color: '#3B82F6',
      description: '',
    });
    setIsDialogOpen(true);
  };

  const handleEdit = (appointmentType: AppointmentType) => {
    setEditingType(appointmentType);
    form.reset({
      name: appointmentType.name,
      duration_minutes: appointmentType.duration_minutes,
      color: appointmentType.color,
      description: appointmentType.description || '',
    });
    setIsDialogOpen(true);
  };

  const handleDelete = async (appointmentType: AppointmentType) => {
    try {
      await AppointmentTypesService.deleteAppointmentType(appointmentType.id);
      toast({
        title: 'Type supprimé',
        description: `Le type "${appointmentType.name}" a été supprimé. Les rendez-vous existants ont été mis à jour.`,
      });
      await fetchAppointmentTypes();
    } catch (error) {
      console.error('Error deleting appointment type:', error);
      toast({
        title: 'Erreur',
        description: 'Impossible de supprimer le type de rendez-vous.',
        variant: 'destructive',
      });
    }
  };

  const onSubmit = async (data: AppointmentTypeFormValues) => {
    if (!user) return;

    try {
      setIsSubmitting(true);

      if (editingType) {
        // Update existing type
        const updates: AppointmentTypeUpdate = {
          name: data.name,
          duration_minutes: data.duration_minutes,
          color: data.color,
          description: data.description,
        };
        await AppointmentTypesService.updateAppointmentType(editingType.id, updates);
        toast({
          title: 'Type modifié',
          description: `Le type "${data.name}" a été mis à jour.`,
        });
      } else {
        // Create new type
        const newType: AppointmentTypeInsert = {
          user_id: user.id,
          name: data.name,
          duration_minutes: data.duration_minutes,
          color: data.color,
          description: data.description,
          is_active: true, // Default to active since we always want new types to be active
          sort_order: appointmentTypes.length + 1,
        };
        await AppointmentTypesService.createAppointmentType(newType);
        toast({
          title: 'Type créé',
          description: `Le type "${data.name}" a été créé.`,
        });
      }

      setIsDialogOpen(false);
      await fetchAppointmentTypes();
    } catch (error) {
      console.error('Error saving appointment type:', error);
      toast({
        title: 'Erreur',
        description: 'Impossible de sauvegarder le type de rendez-vous.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDuration = (minutes: number): string => {
    if (minutes < 60) {
      return `${minutes} min`;
    }
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    if (remainingMinutes === 0) {
      return `${hours}h`;
    }
    return `${hours}h ${remainingMinutes}min`;
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Types de rendez-vous</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center p-8">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
              <p className="mt-2 text-sm text-muted-foreground">Chargement...</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Types de rendez-vous</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Configurez les types de consultation avec leurs durées automatiques
            </p>
          </div>
          <Button onClick={handleCreateNew}>
            <Plus className="h-4 w-4 mr-2" />
            Nouveau type
          </Button>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {appointmentTypes.map((type) => (
              <div
                key={type.id}
                className="flex items-center justify-between p-4 border rounded-lg"
              >
                <div className="flex items-center space-x-4">
                  <div
                    className="w-4 h-4 rounded-full border"
                    style={{ backgroundColor: type.color }}
                  />
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="font-medium">{type.name}</h4>
                    </div>
                    <div className="flex items-center space-x-4 text-sm text-muted-foreground">
                      <div className="flex items-center space-x-1">
                        <Clock className="h-3 w-3" />
                        <span>{formatDuration(type.duration_minutes)}</span>
                      </div>
                      {type.description && <span>{type.description}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleEdit(type)}
                  >
                    <Edit2 className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(type)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>
              {editingType ? 'Modifier le type' : 'Nouveau type de rendez-vous'}
            </DialogTitle>
            <DialogDescription>
              Configurez le nom, la durée et la couleur de ce type de consultation.
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nom du type</FormLabel>
                    <FormControl>
                      <Input placeholder="ex: Consultation cheveux" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="duration_minutes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Durée (minutes)</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={5}
                          max={480}
                          {...field}
                          onChange={(e) => field.onChange(Number(e.target.value))}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="color"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Couleur</FormLabel>
                      <FormControl>
                        <div className="space-y-2">
                          <Input type="color" {...field} className="h-10" />
                          <div className="flex flex-wrap gap-1">
                            {COLOR_PRESETS.map((color) => (
                              <button
                                key={color}
                                type="button"
                                className="w-6 h-6 rounded border-2 border-gray-300 hover:border-gray-400"
                                style={{ backgroundColor: color }}
                                onClick={() => field.onChange(color)}
                              />
                            ))}
                          </div>
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Description (optionnelle)</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Description de ce type de consultation..."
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
                  onClick={() => setIsDialogOpen(false)}
                >
                  Annuler
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting
                    ? 'Enregistrement...'
                    : editingType
                    ? 'Modifier'
                    : 'Créer'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default AppointmentTypesSettings;