"use client";

import { useState, useEffect } from 'react';
import { calculateAge } from '@/lib/ageUtils';
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose
} from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from '@/integrations/supabase/client'; // Assuming direct client usage might be needed or use service
import supabaseService, { PatientInsert } from '@/services/api/supabaseService';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import type { Database } from '@/types/database.types';

// Define the form schema using Zod
const patientFormSchema = z.object({
  first_name: z.string().min(2, { message: "Le prénom doit contenir au moins 2 caractères." }),
  last_name: z.string().min(2, { message: "Le nom doit contenir au moins 2 caractères." }),
  email: z.string().email({ message: "Veuillez entrer une adresse email valide." }).optional().or(z.literal("")),
  phone: z.string().optional(),
  date_of_birth: z.string().optional(), // Consider using a date picker component later
  gender: z.enum(['male', 'female', 'other']).optional(),
  address: z.string().optional(),
  medical_history: z.string().optional(),
});

type PatientFormValues = z.infer<typeof patientFormSchema>;

interface PatientFormProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void; // Callback after successful creation
}

export function PatientForm({ isOpen, onOpenChange, onSuccess }: PatientFormProps) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [calculatedAge, setCalculatedAge] = useState<string | null>(null);

  const form = useForm<PatientFormValues>({
    resolver: zodResolver(patientFormSchema),
    defaultValues: {
      first_name: "",
      last_name: "",
      email: "",
      phone: "",
      date_of_birth: "",
      gender: undefined,
      address: "",
      medical_history: "",
    },
  });

  // Watch for changes in date_of_birth and calculate age
  useEffect(() => {
    const subscription = form.watch((value, { name }) => {
      if (name === 'date_of_birth') {
        const age = calculateAge(value.date_of_birth || '');
        setCalculatedAge(age);
      }
    });
    return () => subscription.unsubscribe();
  }, [form]);

  async function onSubmit(values: PatientFormValues) {
    setIsSubmitting(true);
    try {
      // Prepare data for Supabase (ensure nulls for optional empty strings if needed by DB)
      const patientData: PatientInsert = {
        first_name: values.first_name,
        last_name: values.last_name,
        name: `${values.first_name} ${values.last_name}`, // Maintain name field for backward compatibility
        email: values.email || null,
        date_of_birth: values.date_of_birth || null,
        gender: values.gender || null,
        address: values.address || null,
        medical_history: values.medical_history || null,
        phone: values.phone || null,
        user_id: null, // Add user_id as null to satisfy the PatientInsert type
      };
      
      await supabaseService.createPatient(patientData);
      
      toast({
        title: "Patient créé",
        description: `Le patient ${values.first_name} ${values.last_name} a été ajouté avec succès.`,
      });
      form.reset(); // Reset form after successful submission
      onSuccess(); // Trigger callback (e.g., refetch list)
      onOpenChange(false); // Close the dialog
    } catch (error) {
      console.error("Error creating patient:", error);
      toast({
        title: "Erreur",
        description: error instanceof Error ? error.message : "Impossible de créer le patient.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <BlurredDialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Nouveau Patient</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 py-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="first_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Prénom *</FormLabel>
                    <FormControl><Input placeholder="Jean" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="last_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nom *</FormLabel>
                    <FormControl><Input placeholder="Dupont" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl><Input type="email" placeholder="jean.dupont@email.com" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Téléphone</FormLabel>
                    <FormControl><Input placeholder="+33 6 12 34 56 78" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
               <FormField
                control={form.control}
                name="date_of_birth"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Date de naissance</FormLabel>
                    <FormControl><DateInput {...field} /></FormControl>
                    {calculatedAge && (
                      <div className="text-sm text-muted-foreground mt-1">
                        Âge: {calculatedAge}
                      </div>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
               <FormField
                  control={form.control}
                  name="gender"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Genre</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Sélectionner..." />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="male">Homme</SelectItem>
                          <SelectItem value="female">Femme</SelectItem>
                          <SelectItem value="other">Autre</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="address"
                  render={({ field }) => (
                    <FormItem className="md:col-span-2">
                      <FormLabel>Adresse</FormLabel>
                      <FormControl><Textarea placeholder="123 Rue Exemple, 75001 Paris" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                 <FormField
                  control={form.control}
                  name="medical_history"
                  render={({ field }) => (
                    <FormItem className="md:col-span-2">
                      <FormLabel>Antécédents médicaux</FormLabel>
                      <FormControl><Textarea placeholder="Allergies, conditions pré-existantes..." {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
            </div>
            <DialogFooter>
              <DialogClose asChild>
                 <Button type="button" variant="outline" disabled={isSubmitting}>Annuler</Button>
              </DialogClose>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isSubmitting ? 'Sauvegarde...' : 'Ajouter Patient'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </BlurredDialog>
  );
} 