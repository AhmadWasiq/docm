import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";
import { 
  Phone, 
  Settings, 
  BarChart3, 
  Clock, 
  Users, 
  MessageSquare,
  AlertCircle,
  CheckCircle,
  Activity
} from "lucide-react";

interface CallConfiguration {
  id: string;
  clinic_name: string;
  original_phone_number: string;
  twilio_phone_number: string;
  greeting_message: string;
  status: string;
  created_at: string;
}

interface CallSession {
  id: string;
  twilio_call_sid: string;
  patient_phone_number: string;
  call_duration: number;
  call_status: string;
  transferred_to_human: boolean;
  started_at: string;
}

const CallManagement = () => {
  const [configuration, setConfiguration] = useState<CallConfiguration | null>(null);
  const [recentCalls, setRecentCalls] = useState<CallSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalCalls: 0,
    activeTime: 0,
    transferRate: 0,
    averageDuration: 0
  });
  const { toast } = useToast();

  useEffect(() => {
    loadConfiguration();
    loadRecentCalls();
    loadStats();
  }, []);

  const loadConfiguration = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: config, error } = await supabase
        .from('ai_call_configurations')
        .select('*')
        .eq('doctor_id', user.id)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      setConfiguration(config);
    } catch (error) {
      console.error('Error loading configuration:', error);
      toast({
        title: "Erreur",
        description: "Impossible de charger la configuration",
        variant: "destructive"
      });
    }
  };

  const loadRecentCalls = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: calls, error } = await supabase
        .from('ai_call_sessions')
        .select(`
          *,
          ai_call_configurations!inner(doctor_id)
        `)
        .eq('ai_call_configurations.doctor_id', user.id)
        .order('started_at', { ascending: false })
        .limit(10);

      if (error) throw error;

      setRecentCalls(calls || []);
    } catch (error) {
      console.error('Error loading recent calls:', error);
    }
  };

  const loadStats = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Get basic stats
      const { data: callStats, error } = await supabase
        .from('ai_call_sessions')
        .select(`
          call_duration,
          transferred_to_human,
          ai_call_configurations!inner(doctor_id)
        `)
        .eq('ai_call_configurations.doctor_id', user.id)
        .eq('call_status', 'completed');

      if (error) throw error;

      const totalCalls = callStats?.length || 0;
      const transferredCalls = callStats?.filter(call => call.transferred_to_human).length || 0;
      const totalDuration = callStats?.reduce((sum, call) => sum + (call.call_duration || 0), 0) || 0;

      setStats({
        totalCalls,
        activeTime: Math.round(totalDuration / 60), // Convert to minutes
        transferRate: totalCalls > 0 ? Math.round((transferredCalls / totalCalls) * 100) : 0,
        averageDuration: totalCalls > 0 ? Math.round(totalDuration / totalCalls) : 0
      });
    } catch (error) {
      console.error('Error loading stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatDuration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const formatPhoneNumber = (phone: string) => {
    if (!phone) return '-';
    return phone.replace(/(\+33)(\d)(\d{2})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4 $5 $6');
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      'active': { variant: 'default' as const, text: 'Actif', icon: CheckCircle },
      'inactive': { variant: 'secondary' as const, text: 'Inactif', icon: AlertCircle },
      'setup': { variant: 'outline' as const, text: 'Configuration', icon: Settings }
    };

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.inactive;
    const Icon = config.icon;

    return (
      <Badge variant={config.variant} className="flex items-center gap-1">
        <Icon className="h-3 w-3" />
        {config.text}
      </Badge>
    );
  };

  const getCallStatusBadge = (status: string) => {
    const statusConfig = {
      'completed': { variant: 'default' as const, text: 'Terminé' },
      'transferred': { variant: 'secondary' as const, text: 'Transféré' },
      'failed': { variant: 'destructive' as const, text: 'Échec' },
      'in_progress': { variant: 'outline' as const, text: 'En cours' },
      'abandoned': { variant: 'secondary' as const, text: 'Abandonné' }
    };

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.failed;

    return (
      <Badge variant={config.variant}>
        {config.text}
      </Badge>
    );
  };

  if (loading) {
    return (
      <div className="container mx-auto py-8">
        <div className="flex items-center justify-center">
          <Activity className="h-8 w-8 animate-spin" />
        </div>
      </div>
    );
  }

  if (!configuration) {
    return (
      <div className="container mx-auto py-8 max-w-3xl">
        <Card>
          <CardHeader className="text-center">
            <CardTitle className="flex items-center justify-center gap-2">
              <Phone className="h-6 w-6" />
              Assistant IA non configuré
            </CardTitle>
            <CardDescription>
              Vous devez d'abord configurer votre assistant IA pour accéder à cette page
            </CardDescription>
          </CardHeader>
          <CardContent className="text-center">
            <div className="space-y-2">
              <Button disabled variant="outline">
                Configuration Désactivée
              </Button>
              <p className="text-sm text-muted-foreground">
                La configuration de l'assistant IA n'est pas disponible pour le moment.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 max-w-6xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Gestion Assistant IA</h1>
        <p className="text-muted-foreground mt-2">
          Surveillez et gérez votre système d'appels automatisé
        </p>
      </div>

      {/* Configuration Overview */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Configuration Actuelle
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Nom du Cabinet</p>
              <p className="font-medium">{configuration.clinic_name}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Numéro Original</p>
              <p className="font-medium">{formatPhoneNumber(configuration.original_phone_number)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Numéro IA</p>
              <p className="font-medium">{formatPhoneNumber(configuration.twilio_phone_number)}</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Statut</p>
              {getStatusBadge(configuration.status)}
            </div>
            <Button variant="outline" size="sm">
              Modifier Configuration
            </Button>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="dashboard" className="space-y-6">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="dashboard">Tableau de Bord</TabsTrigger>
          <TabsTrigger value="calls">Appels Récents</TabsTrigger>
          <TabsTrigger value="settings">Paramètres IA</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Appels Total</CardTitle>
                <Phone className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.totalCalls}</div>
                <p className="text-xs text-muted-foreground">
                  Depuis le début
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Temps Actif</CardTitle>
                <Clock className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.activeTime}m</div>
                <p className="text-xs text-muted-foreground">
                  Minutes d'appels
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Taux de Transfert</CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.transferRate}%</div>
                <p className="text-xs text-muted-foreground">
                  Appels transférés
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Durée Moyenne</CardTitle>
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.averageDuration}s</div>
                <p className="text-xs text-muted-foreground">
                  Par appel
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="calls">
          <Card>
            <CardHeader>
              <CardTitle>Appels Récents</CardTitle>
              <CardDescription>
                Les 10 derniers appels traités par votre assistant IA
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recentCalls.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  Aucun appel enregistré pour le moment
                </div>
              ) : (
                <div className="space-y-4">
                  {recentCalls.map((call) => (
                    <div key={call.id} className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center gap-4">
                        <div className="bg-blue-100 p-2 rounded-full">
                          <Phone className="h-4 w-4 text-blue-600" />
                        </div>
                        <div>
                          <p className="font-medium">{formatPhoneNumber(call.patient_phone_number)}</p>
                          <p className="text-sm text-muted-foreground">
                            {new Date(call.started_at).toLocaleString('fr-FR')}
                          </p>
                        </div>
                      </div>
                      <div className="text-right space-y-1">
                        {getCallStatusBadge(call.call_status)}
                        <p className="text-sm text-muted-foreground">
                          {formatDuration(call.call_duration || 0)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                Paramètres de l'Assistant IA
              </CardTitle>
              <CardDescription>
                Personnalisez le comportement de votre assistant
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="p-4 border rounded-lg">
                  <h4 className="font-medium mb-2">Message d'Accueil</h4>
                  <p className="text-sm text-muted-foreground bg-gray-50 p-3 rounded">
                    {configuration.greeting_message}
                  </p>
                </div>
                
                <div className="flex justify-between items-center">
                  <div>
                    <p className="font-medium">FAQ Automatiques</p>
                    <p className="text-sm text-muted-foreground">
                      Gérer les questions fréquemment posées
                    </p>
                  </div>
                  <Button variant="outline">
                    Gérer FAQ
                  </Button>
                </div>

                <div className="flex justify-between items-center">
                  <div>
                    <p className="font-medium">Mots-clés de Transfert</p>
                    <p className="text-sm text-muted-foreground">
                      Configurer quand transférer vers un humain
                    </p>
                  </div>
                  <Button variant="outline">
                    Configurer
                  </Button>
                </div>

                <div className="flex justify-between items-center">
                  <div>
                    <p className="font-medium">Horaires de Disponibilité</p>
                    <p className="text-sm text-muted-foreground">
                      Définir les heures d'ouverture
                    </p>
                  </div>
                  <Button variant="outline">
                    Modifier
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default CallManagement;
