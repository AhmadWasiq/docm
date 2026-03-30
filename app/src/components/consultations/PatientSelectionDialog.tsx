import { useState, useEffect } from "react";
import { calculateAge } from "@/lib/ageUtils";
import { DateInput } from "@/components/ui/date-input";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { CenteredDialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import supabaseService, { PatientInsert } from "@/services/api/supabaseService";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";

// Use a simpler Patient type that matches what the service returns
type Patient = any;

// Define the form schema using Zod
const patientFormSchema = z.object({
  first_name: z.string().min(2, { message: "Le prénom doit contenir au moins 2 caractères." }),
  last_name: z.string().min(2, { message: "Le nom doit contenir au moins 2 caractères." }),
  email: z.string().email({ message: "Veuillez entrer une adresse email valide." }).optional().or(z.literal("")),
  phone: z.string().optional(),
  date_of_birth: z.string().optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  address: z.string().optional(),
  medical_history: z.string().optional(),
});

type PatientFormValues = z.infer<typeof patientFormSchema>;

interface PatientSelectionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPatient: (patientId: string) => void;
}

export function PatientSelectionDialog({
  isOpen,
  onClose,
  onSelectPatient,
}: PatientSelectionDialogProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [calculatedAge, setCalculatedAge] = useState<string | null>(null);
  const { toast } = useToast();
  const { user } = useAuth(); // 🔒 Add authentication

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

  useEffect(() => {
    if (isOpen) {
      fetchPatients();
    }
  }, [isOpen, user]); // 🔒 Add user to dependencies

  const fetchPatients = async () => {
    setLoading(true);
    
    if (!user) {
      setPatients([]);
      setLoading(false);
      return;
    }
    
    try {
      const fetchedPatients = await supabaseService.getPatients(user.id); // 🔒 Pass user ID
      setPatients(fetchedPatients);
    } catch (error) {
      console.error("Error fetching patients:", error);
      toast({
        title: "Erreur",
        description: "Impossible de charger la liste des patients.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const filteredPatients = patients.filter(patient => {
    const fullName = patient.first_name && patient.last_name 
      ? `${patient.first_name} ${patient.last_name}`.toLowerCase() 
      : patient.name?.toLowerCase() || '';
      
    return fullName.includes(searchQuery.toLowerCase()) ||
      patient.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      patient.phone?.toLowerCase().includes(searchQuery.toLowerCase());
  });

  async function onSubmit(values: PatientFormValues) {
    setIsSubmitting(true);
    try {
      const patientData = {
        first_name: values.first_name,
        last_name: values.last_name,
        name: `${values.first_name} ${values.last_name}`, // Keep name for backward compatibility
        email: values.email || null,
        date_of_birth: values.date_of_birth || null,
        gender: values.gender || null,
        address: values.address || null,
        medical_history: values.medical_history || null,
        phone: values.phone || null,
        user_id: null, // Add user_id as null to satisfy the PatientInsert type
      };
      
      const newPatient = await supabaseService.createPatient(patientData);
      
      toast({
        title: "Patient créé",
        description: `Le patient ${values.first_name} ${values.last_name} a été ajouté avec succès.`,
      });

      form.reset();
      onSelectPatient(newPatient.id);
      onClose();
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
    <BlurredDialog open={isOpen} onOpenChange={() => onClose()}>
      <CenteredDialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Sélectionner ou créer un patient</DialogTitle>
          <DialogDescription>
            Choisissez un patient existant ou créez-en un nouveau pour démarrer la consultation.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="search">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="search">Rechercher</TabsTrigger>
            <TabsTrigger value="create">Créer</TabsTrigger>
          </TabsList>

          <TabsContent value="search" className="mt-4">
            <div className="flex flex-col gap-4">
              <Input
                placeholder="Rechercher un patient..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <ScrollArea className="h-[400px] pr-4">
                {loading ? (
                  <div className="flex justify-center items-center h-full">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredPatients.map((patient) => (
                      <Button
                        key={patient.id}
                        variant="outline"
                        className="w-full justify-start h-auto py-3"
                        onClick={() => onSelectPatient(patient.id)}
                      >
                        <div className="text-left">
                          <div className="font-medium">
                            {patient.first_name && patient.last_name
                              ? `${patient.first_name} ${patient.last_name}`
                              : patient.name || 'Inconnu'}
                          </div>
                          <div className="text-sm text-muted-foreground">
                            {patient.email || patient.phone}
                          </div>
                        </div>
                      </Button>
                    ))}
                    {filteredPatients.length === 0 && (
                      <div className="text-center text-muted-foreground py-4">
                        Aucun patient trouvé
                      </div>
                    )}
                  </div>
                )}
              </ScrollArea>
            </div>
          </TabsContent>

          <TabsContent value="create" className="mt-4">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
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
                </div>
                <FormField
                  control={form.control}
                  name="address"
                  render={({ field }) => (
                    <FormItem>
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
                    <FormItem>
                      <FormLabel>Antécédents médicaux</FormLabel>
                      <FormControl><Textarea placeholder="Allergies, conditions pré-existantes..." {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => onClose()} disabled={isSubmitting}>
                    Annuler
                  </Button>
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {isSubmitting ? 'Sauvegarde...' : 'Créer et sélectionner'}
                  </Button>
                </div>
              </form>
            </Form>
          </TabsContent>
        </Tabs>
      </CenteredDialogContent>
    </BlurredDialog>
  );
} 