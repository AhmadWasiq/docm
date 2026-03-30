import React, { useEffect, useState } from 'react';
import { 
  Bell, 
  MessageSquare, 
  FileText, 
  Calendar as CalendarIcon,
  AlertCircle,
  CalendarClock,
  FileCheck,
  Info,
  Loader2
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import supabaseService, { NotificationRow } from '@/services/api/supabaseService';
import { useToast } from '@/hooks/use-toast';
import { formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';

// Renamed and expecting this to align with NotificationRow.event_type values
type NotificationEventType = 
  | 'new_message'
  | 'document_signed'
  | 'appointment_reminder'
  | 'patient_portal_opened'
  // | 'questionnaire_submitted'  // Hidden for now
  | 'system_update'
  | 'generic_alert'
  | string; 

// Updated getIcon function to use NotificationEventType and new icons if needed
const getIcon = (type: NotificationEventType | null | undefined) => {
  switch (type) {
    case 'new_message':
      return <MessageSquare className="h-5 w-5 text-blue-500" />;
    case 'document_signed':
      return <FileCheck className="h-5 w-5 text-green-500" />;
    case 'appointment_reminder':
      return <CalendarClock className="h-5 w-5 text-purple-500" />;
    case 'patient_portal_opened':
      return <Info className="h-5 w-5 text-indigo-500" />;
    case 'questionnaire_submitted':
      return <FileText className="h-5 w-5 text-teal-500" />;
    case 'system_update':
      return <Info className="h-5 w-5 text-gray-500" />;
    case 'generic_alert':
      return <AlertCircle className="h-5 w-5 text-red-600" />;
    default:
      return <Bell className="h-5 w-5 text-muted-foreground" />;
  }
};

export function NotificationsList() {
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { toast } = useToast();

  const fetchRecentNotifications = async () => {
    setLoading(true);
    setError(null);
    try {
      const recentNotifs = await supabaseService.getRecentNotifications(7); // Fetch last 7 notifications
      setNotifications(recentNotifs);
    } catch (err) {
      console.error("Error fetching recent notifications:", err);
      setError("Impossible de charger les notifications récentes.");
      toast({
        title: "Erreur",
        description: "Impossible de charger les notifications récentes.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecentNotifications();
    // Optionally, add a real-time listener here if needed for this specific list,
    // though the header already has a global one.
  }, []); // No dependencies, fetch once on mount

  const handleNotificationClick = async (notification: NotificationRow) => {
    if (!notification.is_read) {
      // Optimistically update UI
      setNotifications(prev => 
        prev.map(n => n.id === notification.id ? { ...n, is_read: true } : n)
      );
      try {
        await supabaseService.markNotificationAsRead(notification.id);
      } catch (err) {
        console.error("Error marking notification as read:", err);
        // Revert UI update on error
        setNotifications(prev => 
          prev.map(n => n.id === notification.id ? { ...n, is_read: false } : n)
        );
        toast({
          title: "Erreur",
          description: "Impossible de marquer la notification comme lue.",
          variant: "destructive",
        });
      }
    }

    // Navigation logic (mirroring Header.tsx)
    if (notification.related_table_name && notification.related_entity_id) {
      if (notification.patient_id) {
        let targetTab = 'informations'; // Default tab
        // if (notification.related_table_name === 'questionnaire_responses') {  // Hidden for now
        //   targetTab = 'questionnaires';
        // } else 
        if (notification.related_table_name === 'generated_documents') {
          targetTab = 'documents';
        } else if (notification.related_table_name === 'consultations' || notification.related_table_name === 'appointments') {
          targetTab = 'consultations'; // Or a specific tab for appointments/consultations
        }
        navigate(`/patients/${notification.patient_id}`, { state: { defaultTab: targetTab } });
      } else if (notification.related_table_name === 'generated_documents') {
        navigate(`/documents?view=${notification.related_entity_id}`);
      } else if (notification.related_table_name === 'consultations' || notification.related_table_name === 'appointments') {
        navigate(`/appointments/${notification.related_entity_id}`); // Or /consultations/
      }
      // Add more navigation rules as needed
    } else {
      // Generic fallback or no navigation if no related entity
      // For instance, a system update might not navigate anywhere.
      console.log("Notification clicked, no specific navigation target defined:", notification);
    }
  };

  const NotificationSkeleton = () => (
    <div className="p-3 flex items-start gap-3">
      <Skeleton className="h-5 w-5 rounded-full flex-shrink-0 mt-0.5" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/4" />
      </div>
      <Skeleton className="h-2 w-2 rounded-full bg-muted mt-1" />
    </div>
  );

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-xl font-semibold text-gray-800 dark:text-white">Notifications Récentes</CardTitle>
        <Button variant="ghost" size="icon" onClick={fetchRecentNotifications} className="h-8 w-8 p-0" disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4 text-muted-foreground" />}
        </Button>
      </CardHeader>
      <CardContent className="flex-grow p-0">
        <ScrollArea className="h-[380px]">
          {loading && (
            <div className="space-y-1 p-3">
              <NotificationSkeleton />
              <NotificationSkeleton />
              <NotificationSkeleton />
              <NotificationSkeleton />
            </div>
          )}
          {!loading && error && (
            <div className="text-center text-red-600 py-10 px-4">
              <AlertCircle className="mx-auto h-8 w-8 mb-2" />
              {error}
            </div>
          )}
          {!loading && !error && notifications.length === 0 && (
            <div className="text-center text-muted-foreground py-10 px-4">
              <CalendarIcon className="mx-auto h-8 w-8 mb-2 opacity-50" />
              Aucune notification récente.
            </div>
          )}
          {!loading && !error && notifications.length > 0 && (
            <div className="divide-y divide-border">
              {notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={cn(
                    "p-3 hover:bg-muted/30 dark:hover:bg-muted/10 cursor-pointer transition-colors flex items-start gap-3",
                    !notification.is_read && "bg-primary/5 dark:bg-primary/10 hover:bg-primary/10 dark:hover:bg-primary/20"
                  )}
                  onClick={() => handleNotificationClick(notification)}
                >
                  <div className="mt-0.5 flex-shrink-0">{getIcon(notification.event_type)}</div>
                  <div className="flex-1 text-sm space-y-0.5">
                    <p className={cn("leading-snug text-card-foreground", !notification.is_read && "font-semibold")}>
                      {notification.message}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true, locale: fr })}
                    </p>
                  </div>
                  {!notification.is_read && (
                    <div className="h-2.5 w-2.5 rounded-full bg-primary mt-1 flex-shrink-0" title="Non lue"></div>
                  )}
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

export default NotificationsList;
