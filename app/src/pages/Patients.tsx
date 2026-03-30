import { useState, useEffect, useMemo } from "react";
import { Helmet } from "react-helmet";
import { Plus, Filter, Loader2, AlertTriangle, List, LayoutGrid, Phone, Mail, ArrowUpDown, User, Stethoscope, ChevronRight } from "lucide-react";
import Layout from "@/components/layout/Layout";
import PatientCard from "@/components/patients/PatientCard";
import { PatientForm } from "@/components/patients/PatientForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link, useLocation } from "react-router-dom";
import supabaseService from "@/services/api/supabaseService";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Define the Patient type based on Supabase schema
// type Patient = Database["public"]["Tables"]["patients"]["Row"]; // Commented out - using any for now
type Patient = any;

// Define sort key and direction types
type SortKey = 'name' | 'email'; // Extendable
type SortDirection = 'asc' | 'desc';

export default function Patients() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">(() =>
    (localStorage.getItem('patients_view_mode') as "grid" | "list") || "list"
  );
  const [sortKey, setSortKey] = useState<SortKey>('name'); // Default sort by name
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc'); // Default ascending
  
  const location = useLocation();
  const { user } = useAuth(); // 🔒 Add authentication

  // Function to fetch patients
  const fetchPatients = async () => {
    setIsLoading(true);
    setError(null);
    
    if (!user) {
      setPatients([]);
      setIsLoading(false);
      return;
    }
    
    try {
      const data = await supabaseService.getPatients(user.id); // 🔒 Pass user ID
      setPatients(data);
    } catch (err) {
      console.error("Failed to fetch patients:", err);
      setError(err instanceof Error ? err.message : "Une erreur est survenue lors du chargement des patients.");
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch patients on component mount
  useEffect(() => {
    fetchPatients();
  }, [user]); // 🔒 Add user to dependencies

  // Persist view mode preference locally per user/device
  useEffect(() => {
    try {
      localStorage.setItem('patients_view_mode', viewMode);
    } catch (e) {
      // noop
    }
  }, [viewMode]);

  // Sync search term with URL parameters
  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const searchParam = urlParams.get('search');
    setSearchTerm(searchParam || '');
  }, [location.search]);

  // Memoize filtered and sorted patients
  const processedPatients = useMemo(() => {
    let processed = patients.filter(patient => {
      const matchesSearch = 
        (patient.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false) ||
        (patient.last_name?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false) ||
        (patient.name?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false) ||
        (patient.email?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false) ||
        (patient.phone?.includes(searchTerm) ?? false);
      return matchesSearch;
    });

    // Apply sorting
    processed.sort((a, b) => {
      // Special handling for name sorting when first_name and last_name are available
      if (sortKey === 'name') {
        // If first_name and last_name are available, use them for sorting
        const nameA = a.first_name && a.last_name ? `${a.last_name} ${a.first_name}` : a.name ?? '';
        const nameB = b.first_name && b.last_name ? `${b.last_name} ${b.first_name}` : b.name ?? '';
        
        let comparison = 0;
        if (nameA > nameB) {
          comparison = 1;
        } else if (nameA < nameB) {
          comparison = -1;
        }
        
        return sortDirection === 'desc' ? (comparison * -1) : comparison;
      }
      // Default sorting for other fields
      const valA = a[sortKey] ?? '';
      const valB = b[sortKey] ?? '';
      
      let comparison = 0;
      if (valA > valB) {
        comparison = 1;
      } else if (valA < valB) {
        comparison = -1;
      }
      
      return sortDirection === 'desc' ? (comparison * -1) : comparison;
    });

    return processed;
  }, [patients, searchTerm, sortKey, sortDirection]);

  // Handle sorting changes
  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      // Toggle direction if same key is clicked
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      // Set new key and default to ascending
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  // Handle opening the form
  const handleAddNewPatient = () => {
    setIsFormOpen(true);
  };

  // Handle successful form submission (refetch patients)
  const handleFormSuccess = () => {
    fetchPatients(); // Force refresh when new patient is added
  };

  // Skeleton component for Patient Card
  const PatientCardSkeleton = () => (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-8 w-8 rounded-full" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-4 w-40 mb-2" />
        <Skeleton className="h-4 w-32" />
      </CardContent>
    </Card>
  );

  // Render Content
  return (
    <Layout>
      <Helmet>
        <title>Patients | Medical App</title>
      </Helmet>
      
      {/* Add consistent page container */}
      <div className="w-full max-w-none space-y-6">
        <div className="flex flex-col sm:flex-row md:flex-row lg:flex-row justify-between items-start sm:items-center md:items-center lg:items-center mb-6 gap-4">
          <h1 className="page-title mb-0">Patients</h1>
          <Button onClick={handleAddNewPatient} className="shrink-0">
            <Plus className="mr-2 h-4 w-4" />
            Nouveau patient
          </Button>
        </div>
        
        <div className="flex flex-col sm:flex-row md:flex-row lg:flex-row gap-4 mb-6 justify-end items-start sm:items-center">
          {/* Sorting and View Mode Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Add sorting controls here if desired, e.g., dropdown */}
            {/* View Mode Toggle */}
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(value) => { if (value) setViewMode(value as "grid" | "list"); }}
              aria-label="Mode d'affichage"
            >
              <ToggleGroupItem value="grid" aria-label="Vue grille">
                <LayoutGrid className="h-4 w-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="list" aria-label="Vue liste">
                <List className="h-4 w-4" />
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div> 
        
        {/* Conditional Rendering for Grid or List */}
        {viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 md:gap-6">
            {isLoading ? (
              // Render skeletons when loading
              Array.from({ length: 8 }).map((_, index) => (
                <PatientCardSkeleton key={`skel-${index}`} />
              ))
            ) : processedPatients.length > 0 ? (
              // Render actual cards when loaded and have data
              processedPatients.map((patient) => (
                <PatientCard
                  key={patient.id}
                  id={patient.id}
                  name={patient.name ?? 'Nom inconnu'}
                  first_name={patient.first_name}
                  last_name={patient.last_name}
                  email={patient.email ?? 'Email inconnu'}
                  phone={patient.phone ?? 'Téléphone inconnu'}
                  profile_photo_url={patient.profile_photo_url}
                />
              ))
            ) : (
              // Empty state handled later
              null
            )}
          </div>
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead 
                    className="cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={() => handleSort('name')}
                  >
                    <div className="flex items-center gap-1">
                      Nom
                      <ArrowUpDown className="h-3 w-3 opacity-50" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={() => handleSort('email')}
                  >
                    <div className="flex items-center gap-1">
                      Email
                      <ArrowUpDown className="h-3 w-3 opacity-50" />
                    </div>
                  </TableHead>
                  <TableHead>Téléphone</TableHead>
                  <TableHead className="text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                   // Render skeletons for table rows
                  Array.from({ length: 5 }).map((_, index) => (
                    <TableRow key={`skel-row-${index}`}>
                      <TableCell><Skeleton className="h-6 w-48" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-40" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-24" /></TableCell>
                    </TableRow>
                  ))
                ) : processedPatients.length > 0 ? (
                  // Render actual rows
                  processedPatients.map((patient) => (
                    <TableRow 
                      key={patient.id}
                      className="odd:bg-muted/30 hover:bg-muted/50 transition-colors cursor-pointer"
                    >
                      <TableCell>
                        {/* Wrap cell content in Link for full row click (alternative) */}
                        <Link to={`/patients/${patient.id}`} className="flex items-center gap-3 group">
                          <Avatar className="h-9 w-9">
                            <AvatarImage src={patient.profile_photo_url || undefined} alt={patient.name ?? ''} />
                            <AvatarFallback>
                              {patient.first_name && patient.last_name 
                                ? `${patient.first_name[0]}${patient.last_name[0]}`.toUpperCase()
                                : patient.name?.substring(0, 2)?.toUpperCase() ?? '??'}
                            </AvatarFallback>
                          </Avatar>
                          <span className="font-medium group-hover:underline group-hover:text-primary">
                            {patient.first_name && patient.last_name 
                              ? `${patient.first_name} ${patient.last_name}`
                              : patient.name ?? 'Nom inconnu'}
                          </span>
                        </Link>
                      </TableCell>
                      <TableCell>
                         {/* Make email clickable? */} 
                         <a href={`mailto:${patient.email}`} className="hover:underline hover:text-primary">{patient.email ?? 'N/A'}</a>
                      </TableCell>
                      <TableCell>
                        {/* Make phone clickable? */} 
                        <a href={`tel:${patient.phone}`} className="hover:underline hover:text-primary">{patient.phone ?? 'N/A'}</a>
                      </TableCell>
                      <TableCell className="text-center">
                        <Button 
                          asChild 
                          className="bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary text-white border-0 shadow-md hover:shadow-lg group/btn transition-all duration-300 hover:scale-105 active:scale-95 min-w-[140px] h-9"
                        >
                          <Link to={`/consultations/${patient.id}`}>
                            <div className="flex items-center justify-center gap-1.5 w-full">
                              <div className="p-1 bg-white/20 rounded-full group-hover/btn:bg-white/30 transition-colors duration-200">
                                <Stethoscope className="h-3 w-3" />
                              </div>
                              <span className="font-medium text-sm">Consultation</span>
                              <ChevronRight className="h-3 w-3 group-hover/btn:translate-x-0.5 transition-transform duration-200" />
                            </div>
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                   // Empty state handled later
                   null
                )}
              </TableBody>
            </Table>
          </Card>
        )}
        
        {/* Empty/Error State Display (Outside Grid/Table) */}
        {!isLoading && processedPatients.length === 0 && (
          <div className="text-center py-12 text-muted-foreground">
            <User className="mx-auto h-12 w-12 opacity-50" />
            <h3 className="mt-2 text-lg font-medium">Aucun patient trouvé</h3>
            <p className="mt-1 text-sm">
              Essayez d'ajuster votre recherche ou <Button variant="link" className="p-0 h-auto" onClick={handleAddNewPatient}>ajoutez un nouveau patient</Button>.
            </p>
          </div>
        )}
        {error && !isLoading && (
          <div className="text-center py-12 text-red-600">
             <AlertTriangle className="mx-auto h-12 w-12 opacity-70" />
             <h3 className="mt-2 text-lg font-medium">Erreur de chargement</h3>
             <p className="mt-1 text-sm">{error}</p>
      </div> 
        )}
      
        {/* Patient Form Dialog */}
      {isFormOpen && (
        <PatientForm 
          isOpen={isFormOpen} 
          onOpenChange={setIsFormOpen}
          onSuccess={handleFormSuccess}
        />
      )}
      </div> {/* End container py-6 */} 
    </Layout>
  );
}