import { useState, useEffect } from "react";
import { Helmet } from "react-helmet";
import Layout from "@/components/layout/Layout";
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";

import { 
  BarChart, 
  Bar, 
  PieChart, 
  Pie, 
  Cell,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  ResponsiveContainer,
  LineChart,
  Line,
} from "recharts";

// Theme removed - using single blue theme
import { supabase } from "@/integrations/supabase/client"; // Updated path
import { Skeleton } from "@/components/ui/skeleton"; // For loading state
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"; // For error state
import { AlertTriangle, DollarSign } from "lucide-react";

// Interfaces for fetched data
interface MonthlyCount {
  month: string; // e.g., "2024-01-01"
  count: number;
}

interface StatusCount {
  status: string | null; // Status can be null
  count: number;
}

// New interfaces for invoice statistics
interface MonthlyRevenue {
  month: string;
  revenue: number;
}

interface MonthlyAverageInvoice {
  month: string;
  average_amount: number;
}

interface InvoiceStatusCount {
  status: string;
  count: number;
}

interface OperationTypeCount {
  operation_type: string;
  count: number;
  total_revenue: number;
}

interface YearlyRevenueSummary {
  total_revenue: number;
  total_invoices: number;
  average_invoice: number;
  paid_invoices: number;
  paid_amount: number;
  unpaid_amount: number;
}

// Define a more distinct color palette for charts
const CHART_COLORS = [
  '#0088FE', // Blue
  '#00C49F', // Green
  '#FFBB28', // Yellow
  '#FF8042', // Orange
  '#AF19FF', // Purple
  '#FF19A3', // Pink
  '#19D0FF', // Cyan
  '#9CFF19', // Lime
];

// Helper function (consider moving to utils if used elsewhere)
function hslToHex(hslString: string): string {
  const match = hslString.match(/(\d+)\s+(\d+)%\s+(\d+)%/);
  if (!match) return '#888888'; // Default grey
  let h = parseInt(match[1],10); let s = parseInt(match[2],10)/100; let l = parseInt(match[3],10)/100;
  let c = (1 - Math.abs(2*l - 1)) * s, x = c * (1 - Math.abs((h/60)%2-1)), m = l - c/2;
  let r=0, g=0, b=0;
  if (0<=h&&h<60){r=c;g=x;b=0} else if (60<=h&&h<120){r=x;g=c;b=0} else if (120<=h&&h<180){r=0;g=c;b=x} else if (180<=h&&h<240){r=0;g=x;b=c} else if (240<=h&&h<300){r=x;g=0;b=c} else if (300<=h&&h<360){r=c;g=0;b=x}
  const rp=Math.round((r+m)*255),gp=Math.round((g+m)*255),bp=Math.round((b+m)*255);
  return `#${rp.toString(16).padStart(2,'0')}${gp.toString(16).padStart(2,'0')}${bp.toString(16).padStart(2,'0')}`;
}

// Format currency helper
const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount);
};

export default function Statistics() {

  const [primaryColorHex, setPrimaryColorHex] = useState('#888888');
  const [secondaryColorHex, setSecondaryColorHex] = useState('#aaaaaa');
  const [accentColorHex, setAccentColorHex] = useState('#cccccc');
  const [mutedForegroundHex, setMutedForegroundHex] = useState('#555555');

  // State for fetched data
  const [monthlyConsultations, setMonthlyConsultations] = useState<MonthlyCount[]>([]);

  const [monthlyNewPatients, setMonthlyNewPatients] = useState<MonthlyCount[]>([]);
  const [consultationStatusCounts, setConsultationStatusCounts] = useState<StatusCount[]>([]);
  const [monthlyJournals, setMonthlyJournals] = useState<MonthlyCount[]>([]);

  // New state for invoice data
  const [monthlyRevenue, setMonthlyRevenue] = useState<MonthlyRevenue[]>([]);
  const [monthlyAverageInvoice, setMonthlyAverageInvoice] = useState<MonthlyAverageInvoice[]>([]);
  const [invoiceStatusCounts, setInvoiceStatusCounts] = useState<InvoiceStatusCount[]>([]);
  const [operationTypeCounts, setOperationTypeCounts] = useState<OperationTypeCount[]>([]);
  const [yearlyRevenueSummary, setYearlyRevenueSummary] = useState<YearlyRevenueSummary | null>(null);

  // Loading and Error States
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Update hex colors based on theme
    if (typeof window !== 'undefined') {
      const rootStyle = getComputedStyle(document.documentElement);
      // Helper to safely get and convert HSL color
      const getHexColor = (varName: string, defaultHsl: string): string => {
        try {
          const hsl = rootStyle.getPropertyValue(varName).trim();
          return hslToHex(hsl || defaultHsl);
        } catch (e) {
          console.error(`Error parsing color ${varName}:`, e);
          return hslToHex(defaultHsl); // Fallback to default HSL converted
        }
      };

      setPrimaryColorHex(getHexColor('--primary', '174 80% 40%'));
      setSecondaryColorHex(getHexColor('--secondary', '174 84% 31%'));
      setAccentColorHex(getHexColor('--accent', '174 80% 40%')); // Consider a different accent if needed
      setMutedForegroundHex(getHexColor('--muted-foreground', '215 16% 47%'));
    }
  }, []); // Theme removed - static blue theme

  // Data Fetching Effect
  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      setError(null);
      const selectedYear = new Date().getFullYear();

      try {
        // --- Fetch Activity Data ---
        const { data: consultationsData, error: consultError } = await supabase.rpc('get_monthly_consultations', { query_year: selectedYear });
        if (consultError) throw new Error(`Failed to fetch consultations: ${consultError.message}`);
        setMonthlyConsultations(consultationsData || []);



        const { data: newPatientsData, error: patientError } = await supabase.rpc('get_monthly_new_patients', { query_year: selectedYear });
        if (patientError) throw new Error(`Failed to fetch new patients: ${patientError.message}`);
        setMonthlyNewPatients(newPatientsData || []);

        // --- Fetch Status Counts (not year-dependent for now) ---
        const { data: consultStatusData, error: consultStatusError } = await supabase.rpc('get_consultation_status_counts');
        if (consultStatusError) throw new Error(`Failed to fetch consultation statuses: ${consultStatusError.message}`);
        setConsultationStatusCounts(consultStatusData || []);

        const { data: journalsData, error: journalsError } = await supabase.rpc('get_monthly_journals', { query_year: selectedYear });
        if (journalsError) throw new Error(`Failed to fetch journals: ${journalsError.message}`);
        setMonthlyJournals(journalsData || []);

        // --- Fetch Invoice Data ---
        const { data: revenueData, error: revenueError } = await supabase.rpc('get_monthly_revenue', { query_year: selectedYear });
        if (revenueError) throw new Error(`Failed to fetch revenue: ${revenueError.message}`);
        setMonthlyRevenue(revenueData || []);

        const { data: avgInvoiceData, error: avgInvoiceError } = await supabase.rpc('get_monthly_average_invoice', { query_year: selectedYear });
        if (avgInvoiceError) throw new Error(`Failed to fetch average invoice: ${avgInvoiceError.message}`);
        setMonthlyAverageInvoice(avgInvoiceData || []);

        const { data: invoiceStatusData, error: invoiceStatusError } = await supabase.rpc('get_invoice_status_counts');
        if (invoiceStatusError) throw new Error(`Failed to fetch invoice statuses: ${invoiceStatusError.message}`);
        setInvoiceStatusCounts(invoiceStatusData || []);

        const { data: operationTypeData, error: operationTypeError } = await supabase.rpc('get_invoice_operation_type_counts');
        if (operationTypeError) throw new Error(`Failed to fetch operation types: ${operationTypeError.message}`);
        setOperationTypeCounts(operationTypeData || []);

        const { data: revenueSummaryData, error: revenueSummaryError } = await supabase.rpc('get_yearly_revenue_summary', { query_year: selectedYear });
        if (revenueSummaryError) throw new Error(`Failed to fetch revenue summary: ${revenueSummaryError.message}`);
        setYearlyRevenueSummary(revenueSummaryData?.[0] || null);

      } catch (err: any) {
        console.error("Statistics fetch error:", err);
        setError(err.message || "An unknown error occurred while fetching statistics.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []); // Fetch once on component mount

  // --- Data Transformation for Charts ---

  // Combine monthly data for the Bar Chart
  const combinedMonthlyData = Array.from({ length: 12 }, (_, i) => {
      const monthNum = i + 1;
      const monthStr = `${new Date().getFullYear()}-${monthNum.toString().padStart(2, '0')}-01`; // YYYY-MM-01 format
      const monthName = new Date(monthStr).toLocaleString('default', { month: 'short' });

      const consults = monthlyConsultations.find(d => d.month === monthStr)?.count || 0;
      const newPatients = monthlyNewPatients.find(d => d.month === monthStr)?.count || 0;
      const journals = monthlyJournals.find(d => d.month === monthStr)?.count || 0;

      return {
          name: monthName,
          consultations: consults,
          newPatients: newPatients,
          journals: journals
      };
  });

  // Combine monthly revenue data
  const combinedRevenueData = Array.from({ length: 12 }, (_, i) => {
      const monthNum = i + 1;
      const monthStr = `${new Date().getFullYear()}-${monthNum.toString().padStart(2, '0')}-01`; // YYYY-MM-01 format
      const monthName = new Date(monthStr).toLocaleString('default', { month: 'short' });

      const revenue = monthlyRevenue.find(d => d.month === monthStr)?.revenue || 0;
      const avgInvoice = monthlyAverageInvoice.find(d => d.month === monthStr)?.average_amount || 0;

      return {
          name: monthName,
          revenue: revenue,
          average: avgInvoice
      };
  });

  // Calculate totals for the year from monthly data
  const totalConsultations = monthlyConsultations.reduce((sum, item) => sum + item.count, 0);
  const totalNewPatients = monthlyNewPatients.reduce((sum, item) => sum + item.count, 0);
  const totalJournals = monthlyJournals.reduce((sum, item) => sum + item.count, 0);
  const totalRevenue = monthlyRevenue.reduce((sum, item) => sum + Number(item.revenue), 0);

  // --- Render Logic ---

  if (error) {
    return (
      <Layout>
        <Helmet><title>Error | Medical App</title></Helmet>
        <div className="container py-6">
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Error Fetching Statistics</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Helmet>
        <title>Statistiques | Medical App</title>
      </Helmet>

      <div className="w-full max-w-none space-y-6">
        {/* Header with title and year selector */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-4">
          <h1 className="page-title text-2xl sm:text-3xl font-bold tracking-tight">Statistiques</h1>
          

        </div>
        
        {/* Main Content */}
        <div className="w-full space-y-6">
            {/* Activity Section */}
            <div className="space-y-4">
                <h2 className="text-xl font-semibold">Activité</h2>

                {/* Activity Summary Cards */}
                <div className="grid gap-4 sm:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Consultations</CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Skeleton className="h-8 w-24 mb-1" />
                  ) : (
                    <div className="text-2xl font-bold">{totalConsultations}</div>
                  )}
                </CardContent>
              </Card>
              

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Nouveaux Patients</CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Skeleton className="h-8 w-24 mb-1" />
                  ) : (
                    <div className="text-2xl font-bold">{totalNewPatients}</div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Générer Journal</CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Skeleton className="h-8 w-24 mb-1" />
                  ) : (
                    <div className="text-2xl font-bold">
                      {totalJournals}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
            
            {/* Monthly Activity Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Activité Mensuelle</CardTitle>
                <CardDescription>
                  Consultations, nouveaux patients et journaux par mois
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[350px]">
                  {isLoading ? (
                    <Skeleton className="h-full w-full" />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={combinedMonthlyData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={mutedForegroundHex + '30'} />
                        <XAxis dataKey="name" stroke={mutedForegroundHex} />
                        <YAxis stroke={mutedForegroundHex} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'hsl(var(--background))',
                            borderColor: 'hsl(var(--border))',
                            color: 'hsl(var(--foreground))'
                          }}
                          formatter={(value, name) => [`${value}`, name]} 
                        />
                        <Legend />
                        <Bar dataKey="consultations" fill={CHART_COLORS[0 % CHART_COLORS.length]} name="Consultations" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="newPatients" fill={CHART_COLORS[1 % CHART_COLORS.length]} name="Nouveaux Patients" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="journals" fill={CHART_COLORS[2 % CHART_COLORS.length]} name="Journaux Générés" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </CardContent>
            </Card>
            </div>

            {/* Finance Section */}
            <div className="space-y-4">
                <h2 className="text-xl font-semibold">Facturation</h2>
            {/* Finance Summary Cards */}
            <div className="grid gap-4 sm:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Chiffre d'Affaires</CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Skeleton className="h-8 w-24 mb-1" />
                  ) : (
                    <div className="text-2xl font-bold">{formatCurrency(yearlyRevenueSummary?.total_revenue || 0)}</div>
                  )}
                </CardContent>
              </Card>
              
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Total Factures</CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Skeleton className="h-8 w-24 mb-1" />
                  ) : (
                    <div className="text-2xl font-bold">{yearlyRevenueSummary?.total_invoices || 0}</div>
                  )}
                </CardContent>
              </Card>
              
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Facture Moyenne</CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Skeleton className="h-8 w-24 mb-1" />
                  ) : (
                    <div className="text-2xl font-bold">{formatCurrency(yearlyRevenueSummary?.average_invoice || 0)}</div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Revenue Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Chiffre d'Affaires Mensuel</CardTitle>
                <CardDescription>Évolution des revenus</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[350px]">
                  {isLoading ? (
                    <Skeleton className="h-full w-full" />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={combinedRevenueData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={mutedForegroundHex + '30'} />
                        <XAxis dataKey="name" stroke={mutedForegroundHex} />
                        <YAxis stroke={mutedForegroundHex} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'hsl(var(--background))',
                            borderColor: 'hsl(var(--border))',
                            color: 'hsl(var(--foreground))'
                          }}
                          formatter={(value, name) => [formatCurrency(Number(value)), name === "revenue" ? "CA" : "Moyenne"]}
                        />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="revenue"
                          stroke={CHART_COLORS[0]}
                          name="Chiffre d'Affaires"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </CardContent>
            </Card>



            {/* Average Invoice Value Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Montant Moyen des Factures par Mois</CardTitle>
                <CardDescription>Évolution du montant moyen des factures</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[300px]">
                  {isLoading ? (
                    <Skeleton className="h-full w-full" />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={combinedRevenueData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={mutedForegroundHex + '30'} />
                        <XAxis dataKey="name" stroke={mutedForegroundHex} />
                        <YAxis stroke={mutedForegroundHex} />
                        <Tooltip 
                          contentStyle={{
                            backgroundColor: 'hsl(var(--background))',
                            borderColor: 'hsl(var(--border))',
                            color: 'hsl(var(--foreground))'
                          }}
                          formatter={(value, name) => [formatCurrency(Number(value)), "Montant moyen"]} 
                        />
                        <Line 
                          type="monotone" 
                          dataKey="average" 
                          stroke={CHART_COLORS[3]} 
                          name="Montant moyen" 
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </CardContent>
            </Card>
            </div>
        </div>
      </div>
    </Layout>
  );
}
