import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Phone, Mail, Calendar, Stethoscope, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

interface PatientCardProps {
  id: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  email: string;
  phone: string;
  status?: string;
  statusType?: "default" | "success" | "info" | "warning";
  lastConsultation?: string;
  nextConsultation?: string;
  profile_photo_url?: string | null;
}

export function PatientCard({
  id,
  name,
  first_name,
  last_name,
  email,
  phone,
  status,
  statusType = "default",
  lastConsultation,
  nextConsultation,
  profile_photo_url,
}: PatientCardProps) {
  // Display full name using first_name and last_name if available, otherwise fall back to name
  const displayName = first_name && last_name 
    ? `${first_name} ${last_name}`
    : name || 'Inconnu';

  // Get initials for avatar (preferring first_name and last_name)
  const getInitials = () => {
    if (first_name && last_name) {
      return `${first_name[0]}${last_name[0]}`.toUpperCase();
    }
    return name?.substring(0, 2)?.toUpperCase() || '??';
  };

  return (
    <Card className="group relative overflow-hidden border-0 bg-gradient-to-br from-white via-white to-blue-50/30 shadow-sm hover:shadow-xl hover:shadow-primary/5 transition-all duration-300 hover:-translate-y-1 h-full flex flex-col">
      {/* Subtle background gradient overlay on hover */}
      <div className="absolute inset-0 bg-gradient-to-br from-transparent via-transparent to-primary/3 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
      
      <CardHeader className="relative pb-3 pt-6">
        <Link to={`/patients/${id}`} className="flex items-start gap-4 group/link">
          <Avatar className="h-12 w-12 ring-2 ring-white shadow-md group-hover:ring-primary/20 transition-all duration-300 group-hover:scale-105">
            <AvatarImage src={profile_photo_url || undefined} alt={displayName} />
            <AvatarFallback className="bg-gradient-to-br from-primary/10 to-primary/5 text-primary font-semibold">
              {getInitials()}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <CardTitle className="text-lg font-semibold text-gray-900 truncate group-hover/link:text-primary transition-colors duration-200">
              {displayName}
            </CardTitle>
            {status && (
              <div className="mt-2">
                <Badge
                  variant="secondary"
                  className={`
                    text-xs font-medium border-0 shadow-sm
                    ${statusType === "success"
                      ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                      : statusType === "info"
                      ? "bg-blue-100 text-blue-700 hover:bg-blue-200"
                      : statusType === "warning"
                      ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }
                  `}
                >
                  {status}
                </Badge>
              </div>
            )}
          </div>
        </Link>
      </CardHeader>

      <CardContent className="relative flex-grow px-6 pb-4">
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-sm text-gray-600 group/item hover:text-gray-900 transition-colors">
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center group-hover/item:bg-primary/10 transition-colors">
              <Mail className="h-4 w-4" />
            </div>
            <span className="truncate font-medium">{email}</span>
          </div>
          
          <div className="flex items-center gap-3 text-sm text-gray-600 group/item hover:text-gray-900 transition-colors">
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center group-hover/item:bg-primary/10 transition-colors">
              <Phone className="h-4 w-4" />
            </div>
            <span className="font-medium">{phone}</span>
          </div>
          
          {lastConsultation && (
            <div className="flex items-center gap-3 text-sm text-gray-600 group/item hover:text-gray-900 transition-colors">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center group-hover/item:bg-primary/10 transition-colors">
                <Calendar className="h-4 w-4" />
              </div>
              <span className="truncate">
                <span className="text-gray-500">Dernière visite:</span>
                <span className="ml-1 font-medium">{lastConsultation}</span>
              </span>
            </div>
          )}
          
          {nextConsultation && (
            <div className="flex items-center gap-3 text-sm group/item">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                <Calendar className="h-4 w-4 text-primary" />
              </div>
              <span className="truncate">
                <span className="text-gray-500">Prochain RDV:</span>
                <span className="ml-1 font-semibold text-primary">{nextConsultation}</span>
              </span>
            </div>
          )}
        </div>
      </CardContent>

      {/* Modern consultation button */}
      <div className="relative p-6 pt-4">
        <Button 
          asChild 
          className="w-full bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary text-white border-0 shadow-md hover:shadow-lg group/btn transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] h-11"
        >
          <Link to={`/consultations/${id}`}>
            <div className="flex items-center justify-center gap-2 w-full">
              <div className="p-1.5 bg-white/20 rounded-full group-hover/btn:bg-white/30 transition-colors duration-200">
                <Stethoscope className="h-4 w-4" />
              </div>
              <span className="font-semibold">Nouvelle Consultation</span>
              <ChevronRight className="h-4 w-4 group-hover/btn:translate-x-1 transition-transform duration-200" />
            </div>
          </Link>
        </Button>
      </div>
    </Card>
  );
}

export default PatientCard;
