import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from "@/hooks/use-toast";
import Layout from '@/components/layout/Layout'; // Assuming you have a Layout
import { Loader2 } from 'lucide-react';

export default function GoogleOAuthCallback() {
  console.log("*** GoogleOAuthCallback function body executed ***");
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing');
  const [message, setMessage] = useState<string>('Traitement de la connexion Google...');
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    let code: string | null = null;
    let currentRedirectUri: string | null = null;

    const processCallback = async () => {
      console.log("--- GoogleOAuthCallback component mounted ---");
      const params = new URLSearchParams(location.search);
      code = params.get('code'); // Assign code to the outer variable
      const error = params.get('error');
      console.log("Extracted code:", code);
      console.log("Extracted error:", error);
      
      // --- TEMPORARY CODE FOR DEBUGGING ---
      if (code) {
        console.log("Authorization Code for Testing:", code);
        alert("Pause to copy code from console. Click OK to continue.");
      }
      // --- END TEMPORARY CODE ---
      
      // Construct the exact redirect URI that was used to initiate the flow
      // Ensure this matches the one sent to Google and configured in Google Cloud Console
      currentRedirectUri = `${window.location.origin}/google-callback`; // MODIFIED: Align with actual callback URL

      if (error) {
        console.error('Google OAuth Error:', error);
        setMessage(`Erreur de Google: ${error}`);
        setStatus('error');
        toast({ title: "Erreur d'authentification Google", description: error, variant: "destructive" });
        return;
      }

      if (!code) {
        console.log("No authorization code found, setting error status.");
        setMessage('Code d\'autorisation Google manquant.');
        setStatus('error');
        toast({ title: "Erreur de Callback", description: "Code d'autorisation manquant.", variant: "destructive" });
        return;
      }

      console.log("Authorization code found, proceeding...");

      // Ensure user is logged into Supabase
      console.log("Checking Supabase session...");
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      console.log("Supabase session check complete. Session:", session, "Error:", sessionError);
      
      if (sessionError || !session) {
        console.error("Supabase session error or no session found.", sessionError);
        setMessage('Session utilisateur Supabase introuvable. Veuillez vous reconnecter.');
        setStatus('error');
        toast({ title: "Erreur de Session", description: "Utilisateur non connecté à Supabase.", variant: "destructive" });
        // Redirect to login? 
        // navigate('/login');
        return;
      }

      console.log("Supabase session OK. Proceeding to invoke backend function.");

      try {
        console.log(`Calling google-oauth-callback function with code: ${code.substring(0, 10)}... and redirect_uri: ${currentRedirectUri}`);
        // Call the backend Edge Function to exchange the code
        console.log("Attempting to invoke backend function...");
        const { data: functionData, error: functionError } = await supabase.functions.invoke(
          'google-oauth-callback', 
          {
            body: { 
              code: code,
              redirect_uri: currentRedirectUri // Send the redirect URI for validation
            }
          }
        );
        console.log("Backend function invoke completed. Data:", functionData, "Error:", functionError);

        if (functionError) {
           // Try to get more specific error from function context
           let detail = functionError.message;
           try {
             const contextError = JSON.parse(functionError.context?.responseText || '{}');
             detail = contextError.error || detail;
           } catch (e) { /* ignore */ }
           console.error("Backend function returned an error:", detail, functionError);
           throw new Error(detail);
        }

        if (!functionData?.success) {
            console.error("Backend function data indicates failure:", functionData);
            throw new Error(functionData?.error || 'La fonction de callback a échoué.');
        }

        // Success!
        console.log("Backend function reported success:", functionData);
        setMessage(functionData.message || 'Connexion Google réussie!');
        setStatus('success');
        toast({ title: "Succès", description: "Votre compte Google a été connecté avec succès." });

        // Redirect back to a sensible default, like the dashboard
        // TODO: Potentially use 'state' parameter from OAuth to redirect back to original page
        console.log("Redirecting to dashboard...");
        setTimeout(() => navigate('/dashboard'), 2000);

      } catch (err) {
        console.error('Error processing Google OAuth callback (within try block):', err);
        setMessage(`Erreur lors de la connexion: ${err instanceof Error ? err.message : String(err)}`);
        setStatus('error');
        toast({ title: "Erreur de Traitement", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
      }
    };

    processCallback();

    // Expose variables for the test function if needed, though it's better
    // to re-extract them within the test handler for clarity.
  }, [location, navigate, toast]);

  return (
    <Layout>
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-200px)]">
        {status === 'processing' && <Loader2 className="h-12 w-12 animate-spin text-primary mb-4" />}
        <h1 className="text-2xl font-semibold mb-2">Connexion Google</h1>
        <p className={`text-center ${status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
          {message}
        </p>
        {(status === 'error' || status === 'success') && (
          <button 
            onClick={() => navigate('/dashboard')} 
            className="mt-4 px-4 py-2 bg-primary text-primary-foreground rounded hover:bg-primary/90"
          >
            Retour au tableau de bord
          </button>
        )}
      </div>
    </Layout>
  );
} 