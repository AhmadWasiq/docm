import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Routes, Route, Navigate } from "react-router-dom";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import Patients from "./pages/Patients";
import Communications from "./pages/Communications";
import Documents from "./pages/Documents";
import Templates from "./pages/Templates";
import Settings from "./pages/Settings";
import Appointments from "./pages/Appointments";
import Consultations from "./pages/Consultations";
import Statistics from "./pages/Statistics";

import NotFound from "./pages/NotFound";
import AuthCallback from "./pages/AuthCallback";
import GoogleOAuthCallback from "./pages/GoogleOAuthCallback";
import PatientDocumentViewer from "./pages/PatientDocumentViewer";
import Login from "./pages/Login";
import SignUp from "./pages/SignUp";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import PatientPortal from "./pages/PatientPortal";
import PatientDossier from "./pages/PatientDossier";
import GoogleOAuthTestPage from "./pages/GoogleOAuthTestPage";
import ConsultationDetail from "./pages/ConsultationDetail";
import DocumentViewer from "@/pages/DocumentViewer";
import TicketDemo from "./pages/TicketDemo";
import GlowRingDemo from "./pages/GlowRingDemo";

import CallManagement from "./pages/CallManagement";
// Demo pages removed

// Configure React Query to prevent background refetching that might cause blinking
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Disable automatic background refetching
      refetchOnWindowFocus: false,
      refetchOnMount: false,
      refetchOnReconnect: false,
      refetchInterval: false,
      refetchIntervalInBackground: false,
      // Increase stale time to prevent unnecessary refetches
      staleTime: 10 * 60 * 1000, // 10 minutes
      // Increase cache time
      gcTime: 30 * 60 * 1000, // 30 minutes
    },
  },
});

const App = () => (
    <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/google-callback" element={<GoogleOAuthCallback />} />
            <Route path="/google-oauth-test-page" element={<GoogleOAuthTestPage />} />
            <Route path="/ticket-demo" element={<TicketDemo />} />
            <Route path="/glow-ring" element={<GlowRingDemo />} />
            <Route path="/patient-docs/:token" element={<PatientDocumentViewer />} />
            <Route path="/patient-portal/:token" element={<PatientPortal />} />
            <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/patients" element={<ProtectedRoute><Patients /></ProtectedRoute>} />
            <Route path="/communications" element={<ProtectedRoute><Communications /></ProtectedRoute>} />
            <Route path="/documents" element={<ProtectedRoute><Documents /></ProtectedRoute>} />
            <Route path="/templates" element={<ProtectedRoute><Templates /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
            <Route path="/appointments" element={<ProtectedRoute><Appointments /></ProtectedRoute>} />
            <Route path="/consultations" element={<ProtectedRoute><Consultations /></ProtectedRoute>} />
            <Route path="/consultations/:patientId" element={<ProtectedRoute><Consultations /></ProtectedRoute>} />

            <Route path="/call-management" element={<ProtectedRoute><CallManagement /></ProtectedRoute>} />
            <Route path="/statistics" element={<ProtectedRoute><Statistics /></ProtectedRoute>} />
            {/* demo routes removed */}

            <Route path="/patients/:patientId" element={<ProtectedRoute><PatientDossier /></ProtectedRoute>} />
            <Route path="/consultation/:consultationId" element={<ProtectedRoute><ConsultationDetail /></ProtectedRoute>} />
            <Route path="/consultation-detail/:consultationId" element={<ProtectedRoute><ConsultationDetail /></ProtectedRoute>} />
            <Route path="/document/:accessToken" element={<DocumentViewer />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </TooltipProvider>
    </QueryClientProvider>
);

export default App;
