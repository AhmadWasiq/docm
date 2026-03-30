import { useEffect, useState } from "react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { Database } from "@/integrations/supabase/types";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Link } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";

type Patient = Database["public"]["Tables"]["patients"]["Row"];

// Fonction pour obtenir un statut aléatoire pour la démo - Supprimée
// const statuses = ["Actif", "Inactif", "En attente", "Nouveau"];
// const getRandomStatus = () => statuses[Math.floor(Math.random() * statuses.length)];

export function RecentPatients() {
  const [recentPatients, setRecentPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const { user } = useAuth(); // 🔒 Add authentication

  useEffect(() => {
    const fetchRecentPatients = async () => {
      setLoading(true);
      setError(null);
      
      if (!user) {
        setRecentPatients([]);
        setLoading(false);
        return;
      }
      
      try {
        const { data, error } = await supabase
          .from('patients')
          .select('*') // Peut être optimisé pour ne sélectionner que les champs nécessaires
          .eq('user_id', user.id) // 🔒 CRITICAL: Filter by authenticated user
          .is('deleted_at', null) // Filter out deleted patients
          .order('created_at', { ascending: false })
          .limit(5);

        if (error) {
          throw error;
        }
        setRecentPatients(data || []);
      } catch (error) {
        console.error("Error fetching recent patients:", error);
        setError("Impossible de charger les patients récents.");
        toast({
          variant: "destructive",
          title: "Erreur",
          description: "Impossible de charger les patients récents."
        });
      } finally {
        setLoading(false);
      }
    };

    fetchRecentPatients();
    
    // Optional: Add Supabase real-time subscription if needed
    const channel = supabase
      .channel('public:patients:recent')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'patients' }, () => fetchRecentPatients())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };

  }, [toast, user]); // 🔒 Add user to dependencies

  return (
    <Card className="w-full animate-fadeInUp delay-100">
      <CardHeader>
        <CardTitle className="text-xl font-bold text-gray-800">Patients Récents</CardTitle>
        <CardDescription>Les 5 derniers patients ajoutés.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[250px]">Patient</TableHead>
              <TableHead className="text-right">Date d'ajout</TableHead>
              {/* <TableHead>Status</TableHead> -- Colonne Status Supprimée */}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index}>
                  <TableCell>
                    <div className="flex items-center space-x-3">
                      <Skeleton className="h-10 w-10 rounded-full" />
                      <div className="space-y-1">
                        <Skeleton className="h-4 w-[150px]" />
                        <Skeleton className="h-3 w-[120px]" />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right"><Skeleton className="h-4 w-[80px] float-right" /></TableCell>
                  {/* <TableCell><Skeleton className="h-6 w-[70px]" /></TableCell> -- Skeleton Status Supprimé */}
                </TableRow>
              ))
            ) : error ? (
              <TableRow>
                <TableCell colSpan={2} className="text-center text-red-600">
                  {error}
                </TableCell>
              </TableRow>
            ) : recentPatients.length === 0 ? (
               <TableRow>
                <TableCell colSpan={2} className="text-center text-muted-foreground">
                  Aucun patient récent trouvé.
                </TableCell>
              </TableRow>
            ) : (
              recentPatients.map((patient) => (
                <TableRow key={patient.id} className="hover:bg-muted/50 cursor-pointer">
                  <TableCell>
                     <Link to={`/patients/${patient.id}`} className="flex items-center space-x-3 group">
                      <Avatar className="h-10 w-10 border border-border/20">
                        {/* AvatarImage commenté car patient.avatar_url n'existe probablement pas */}
                        {/* <AvatarImage src={patient.avatar_url || undefined} alt={patient.name} /> */}
                        <AvatarFallback>{patient.name?.split(' ').map(n => n[0]).join('').substring(0,2).toUpperCase() || 'P'}</AvatarFallback>
                      </Avatar>
                      <div>
                        <div className="font-medium group-hover:text-primary transition-colors">{patient.name || 'Patient Inconnu'}</div>
                        <div className="text-sm text-muted-foreground">{patient.email}</div>
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell className="text-right text-sm text-muted-foreground">
                    {patient.created_at ? format(new Date(patient.created_at), 'PP', { locale: fr }) : 'N/A'}
                  </TableCell>
                   {/* <TableCell>
                    <Badge variant="outline">{getRandomStatus()}</Badge> -- Badge Status Supprimé
                  </TableCell> */}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export default RecentPatients;
