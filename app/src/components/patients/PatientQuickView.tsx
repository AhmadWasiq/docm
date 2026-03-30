import React from "react";
import { 
  FileCheck, 
  Calendar, 
  User, 
  Mail, 
  Phone, 
  ChevronRight 
} from "lucide-react";
import { 
  Card, 
  CardContent, 
  CardFooter,
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface PatientQuickViewProps {
  id: string;
  name?: string;
  first_name?: string;
  last_name?: string; 
  email: string;
  phone: string;
  lastConsultation?: string;
  nextAppointment?: string;
  treatmentType?: string;
  onViewDetails?: () => void;
}

export function PatientQuickView({
  id,
  name,
  first_name,
  last_name,
  email,
  phone,
  lastConsultation,
  nextAppointment,
  treatmentType,
  onViewDetails
}: PatientQuickViewProps) {
  
  // Display full name using first_name and last_name if available, otherwise fall back to name
  const displayName = first_name && last_name 
    ? `${first_name} ${last_name}`
    : name || 'Inconnu';
    
  const getTreatmentBadge = () => {
    if (!treatmentType) return null;
    
    if (treatmentType.includes("Greffe")) {
      return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">{treatmentType}</Badge>;
    } else if (treatmentType.includes("PRP")) {
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">{treatmentType}</Badge>;
    } else if (treatmentType.includes("Consultation")) {
      return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">{treatmentType}</Badge>;
    } else {
      return <Badge variant="outline">{treatmentType}</Badge>;
    }
  };
  
  return (
    <Card className="w-full hover:shadow-md transition-shadow">
      <CardHeader className="pb-2">
        <div className="flex justify-between items-start">
          <CardTitle className="text-lg">{displayName}</CardTitle>
          {getTreatmentBadge()}
        </div>
      </CardHeader>
      <CardContent className="pb-2">
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-muted-foreground" />
            <span>{email}</span>
          </div>
          <div className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-muted-foreground" />
            <span>{phone}</span>
          </div>
          {lastConsultation && (
            <div className="flex items-center gap-2">
              <FileCheck className="h-4 w-4 text-muted-foreground" />
              <span>Dernière consultation: {lastConsultation}</span>
            </div>
          )}
          {nextAppointment && (
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <span>Prochain RDV: {nextAppointment}</span>
            </div>
          )}
        </div>
      </CardContent>
      <CardFooter>
        <Button 
          variant="ghost" 
          className="w-full justify-between"
          onClick={onViewDetails}
        >
          Voir le dossier
          <ChevronRight className="h-4 w-4" />
        </Button>
      </CardFooter>
    </Card>
  );
}

export default PatientQuickView;
