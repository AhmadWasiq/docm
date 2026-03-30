import { useEffect, useState, useCallback } from "react";
import { Users, Calendar, BellRing, LineChart as ConsultationsIcon, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import supabaseService from "@/services/api/supabaseService";
import { useToast } from "@/components/ui/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { startOfDay, endOfDay, addDays } from 'date-fns'; // Import date-fns functions
import { useAuth } from "@/contexts/AuthContext";

// Types for the fetched stats
interface DashboardStatsData {
  patients: { current_count: number; previous_month_count: number } | null;
  upcomingAppointments: { count: number } | null;
  unreadNotifications: { current_count: number; previous_period_count?: number } | null;
  consultations: { current_month_count: number; previous_month_count: number } | null;
}

// Helper function to calculate percentage change
const calculatePercentageChange = (current: number, previous: number): number => {
  if (previous === 0) {
    return current > 0 ? 100 : 0; // Treat change from 0 to positive as 100% increase
  }
  return Math.round(((current - previous) / previous) * 100);
};

// Helper function to format comparison string
const formatComparison = (changePercentage: number | null, periodText: string): { text: string; trend: "up" | "down" | "neutral" } => {
  let trend: "up" | "down" | "neutral" = "neutral";
  let text = "";

  if (changePercentage === null || changePercentage === undefined) {
    text = periodText;
    trend = "neutral";
  } else if (changePercentage > 0) {
    trend = "up";
    text = `+${changePercentage}% ${periodText}`;
  } else if (changePercentage < 0) {
    trend = "down";
    text = `${changePercentage}% ${periodText}`; // Negative sign is included
  } else {
    text = `Aucun changement ${periodText}`;
  }
  return { text, trend };
};

interface StatCardProps {
  title: string;
  value: string;
  comparisonText: string;
  icon: React.ReactNode;
  trend: "up" | "down" | "neutral";
}

const StatCard = ({ title, value, comparisonText, icon, trend }: StatCardProps) => {
  const trendColorClass = 
    trend === "up" ? "text-green-600 dark:text-green-400" 
                  : trend === "down" ? "text-red-600" 
    : "text-muted-foreground";

  const TrendIcon = trend === "up" ? TrendingUp : trend === "down" ? TrendingDown : Minus;

  return (
    <div className="stat-card bg-card text-card-foreground p-6 rounded-lg border shadow-sm transition-shadow hover:shadow-md">
      <div className="flex justify-between items-start">
        <div className="font-medium text-sm text-muted-foreground">{title}</div>
        <div className="text-muted-foreground">{icon}</div>
      </div>
      <div className="mt-3">
        <div className="text-3xl font-bold tracking-tight">{value}</div>
        <div className={`flex items-center mt-1 text-xs ${trendColorClass}`}>
          <TrendIcon className="h-3 w-3 mr-1" />
          <span>{comparisonText}</span>
        </div>
      </div>
    </div>
  );
};

// Skeleton component for StatCard
const StatCardSkeleton = () => (
  <div className="stat-card bg-muted/30 backdrop-blur-sm p-6 rounded-lg shadow-sm">
    <div className="flex justify-between items-start">
      <Skeleton className="h-5 w-24 mb-1" />
      <Skeleton className="h-10 w-10 rounded-lg" />
    </div>
    <div className="mt-3">
      <Skeleton className="h-8 w-16 mb-2" />
      <Skeleton className="h-4 w-20" />
    </div>
  </div>
);

export function DashboardStats() {
  const [stats, setStats] = useState<DashboardStatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const { user } = useAuth(); // Add authentication

  // Use useCallback for the fetching function
  const fetchStats = useCallback(async () => {
    try {
        setLoading(true);
        setError(null);

        if (!user) {
          setStats({
            patients: null,
            upcomingAppointments: { count: 0 },
            unreadNotifications: null,
            consultations: null
          });
          return;
        }

        // Calculate date range for the next 7 days
        const todayStart = startOfDay(new Date()).toISOString();
        const sevenDaysEnd = endOfDay(addDays(new Date(), 7)).toISOString();

        // Fetch all stats concurrently with proper user filtering
        const [
            patientsResult,
            consultationsResult,
            unreadNotificationsData,
            upcomingAppointmentsResult
        ] = await Promise.all([
            // 🔒 Direct query for patients stats with user filtering
            supabase
              .from('patients')
              .select('id', { count: 'exact', head: true })
              .eq('user_id', user.id)
              .is('deleted_at', null),
            // 🔒 Direct query for consultations stats with user filtering
            supabase
              .from('consultations')
              .select('id', { count: 'exact', head: true })
              .eq('created_by', user.id),
            supabaseService.getUnreadNotifications(0),
            supabase
              .from('appointments')
              .select('id', { count: 'exact', head: true })
              .eq('user_id', user.id) // 🔒 CRITICAL: Filter by authenticated user
              .gte('appointment_datetime', todayStart)
              .lte('appointment_datetime', sevenDaysEnd)
        ]);

        // Check for errors in each result
        if (patientsResult.error) throw new Error(`Patients Stats: ${patientsResult.error.message}`);
        if (upcomingAppointmentsResult.error) throw new Error(`Upcoming Appointments Count: ${upcomingAppointmentsResult.error.message}`);
        if (consultationsResult.error) throw new Error(`Consultations Stats: ${consultationsResult.error.message}`);

        setStats({
            patients: { count: patientsResult.count ?? 0 },
            upcomingAppointments: { count: upcomingAppointmentsResult.count ?? 0 },
            unreadNotifications: {
                current_count: unreadNotificationsData.count,
            },
            consultations: { count: consultationsResult.count ?? 0 },
        });

    } catch (error: any) {
      console.error("Error fetching dashboard stats:", error);
      setError("Impossible de charger les statistiques du tableau de bord");
      toast({
        variant: "destructive",
        title: "Erreur",
        description: error.message || "Une erreur inconnue est survenue."
      });
    } finally {
      setLoading(false);
    }
  }, [toast, user]); // Add user dependency for the useCallback

  useEffect(() => {
    fetchStats(); // Initial fetch
    
    // Set up real-time subscriptions
    // Consider which tables actually warrant a full stats refresh
    const patientsChannel = supabase
      .channel('public:patients:dashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'patients' },
          (payload) => { console.log('Patient change, refetching stats:', payload); fetchStats(); }
      )
      .subscribe();
      
    const consultationsChannel = supabase
      .channel('public:consultations:dashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'consultations' },
          (payload) => { console.log('Consultation change, refetching stats:', payload); fetchStats(); }
      )
       .subscribe();

    const notificationsChannel = supabase
        .channel('public:notifications:dashboard')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'is_read=eq.false' }, // Only trigger on unread changes?
            (payload) => { console.log('Notification change, refetching stats:', payload); fetchStats(); }
      )
      .subscribe();
    
    // Clean up subscriptions
    return () => {
      supabase.removeChannel(patientsChannel);
      supabase.removeChannel(consultationsChannel);
      supabase.removeChannel(notificationsChannel);
    };
  }, [fetchStats]); // Depend on the memoized fetchStats

  // --- Prepare data for rendering ---
  const patientsData = stats?.patients;
  const patientsChange = patientsData ? calculatePercentageChange(patientsData.current_count, patientsData.previous_month_count) : 0;
  const patientsComparison = formatComparison(patientsChange, "vs mois dernier"); // Using previous month count logic

  const appointmentsData = stats?.upcomingAppointments;
  const appointmentsValue = appointmentsData?.count ?? 0;
  // Comparison text can remain "Cette semaine" as it fits the 7-day context
  const appointmentsComparison = { text: "Cette semaine", trend: "neutral" as const };

  const notificationsData = stats?.unreadNotifications;
  const notificationsValue = notificationsData?.current_count ?? 0;
  const notificationsChange = notificationsData && notificationsData.previous_period_count !== undefined 
    ? calculatePercentageChange(notificationsData.current_count, notificationsData.previous_period_count)
    : null;
  const notificationsComparison = formatComparison(notificationsChange, notificationsChange === null ? "non disponible" : "vs hier");

  const consultationsData = stats?.consultations;
  const consultationsValue = consultationsData?.current_month_count ?? 0;
  const consultationsChange = consultationsData ? calculatePercentageChange(consultationsData.current_month_count, consultationsData.previous_month_count) : 0;
  const consultationsComparison = formatComparison(consultationsChange, "vs mois dernier");

  if (error && !loading && !stats) { // Show error only if loading is finished and stats are null
    return (
              <div className="bg-red-50 border border-red-200 text-red-600 p-4 rounded-lg shadow-sm">
        <p className="font-medium">Une erreur s'est produite</p>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 w-full">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 w-full animate-fadeIn">
      <StatCard
        title="Patients Actifs" // Title remains, data reflects total patients
        value={`${patientsData?.current_count ?? 0}`}
        comparisonText={patientsComparison.text}
        icon={<Users className="h-6 w-6" />}
        trend={patientsComparison.trend}
      />
      <StatCard
        title="Rendez-vous (7 prochains jours)" // More specific title
        value={`${appointmentsValue}`}
        comparisonText={appointmentsComparison.text} // Simple text, no real comparison yet
        icon={<Calendar className="h-6 w-6" />}
        trend={appointmentsComparison.trend}
      />
      <StatCard
        title="Notifications non lues" // Updated title
        value={`${notificationsValue}`}
        comparisonText={notificationsComparison.text}
        icon={<BellRing className="h-6 w-6" />} // Changed Icon
        trend={notificationsComparison.trend}
      />
      <StatCard
        title="Consultations (ce mois)" // Updated title
        value={`${consultationsValue}`}
        comparisonText={consultationsComparison.text}
        icon={<ConsultationsIcon className="h-6 w-6" />} // Changed Icon
        trend={consultationsComparison.trend}
      />
    </div>
  );
}

export default DashboardStats;
