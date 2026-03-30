'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/integrations/supabase/client'; // Adjust path if needed
import { useToast } from "@/hooks/use-toast"; // Adjust path if needed
import { Loader2 } from 'lucide-react'; // Optional: for loading indicator

function GoogleCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [message, setMessage] = useState('Traitement de la connexion Google...');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Ensure this runs only once
    if (!searchParams) return;

    const code = searchParams.get('code');
    const errorParam = searchParams.get('error');
    const state = searchParams.get('state'); // Optional: check state if you used one

    // Check if already processed (simple flag)
    if (sessionStorage.getItem('google_callback_processed')) {
        console.log("Google Callback: Already processed, redirecting...");
        setMessage("Redirection...");
        router.push('/settings');
        return;
    }

    if (errorParam) {
      console.error('Google OAuth Error (from query params):', errorParam);
      setError(`Erreur de Google: ${errorParam}`);
      setMessage('Échec de la connexion Google.');
      setIsLoading(false);
      sessionStorage.setItem('google_callback_processed', 'true'); // Mark as processed
      setTimeout(() => router.push('/settings'), 5000);
      return;
    }

    if (!code) {
      console.error('Google Callback: No authorization code found.');
      setError('Code d\'autorisation manquant.');
      setMessage('Échec de la connexion Google.');
      setIsLoading(false);
      sessionStorage.setItem('google_callback_processed', 'true'); // Mark as processed
      setTimeout(() => router.push('/settings'), 5000);
      return;
    }

    const processCode = async () => {
      try {
        // Mark as processed immediately
        sessionStorage.setItem('google_callback_processed', 'true'); 

        // The redirect URI used here MUST exactly match the one sent in the initial auth request
        // AND the one registered in your Google Cloud Console credentials
        const redirectUri = window.location.origin + '/google-callback';

        console.log('Google Callback: Invoking google-oauth-callback function with code...');
        const { data, error: functionError } = await supabase.functions.invoke(
          'google-oauth-callback', // The function that exchanges code and stores tokens
          {
            body: {
              code: code,
              redirect_uri: redirectUri, 
            },
          }
        );

        if (functionError) {
           let detail = functionError.message;
           try {
                const contextError = JSON.parse(functionError.context?.responseText || '{}');
                detail = contextError.error || detail;
           } catch (e) {/* ignore */}
           throw new Error(detail);
        }

        if (data && data.success) {
            console.log('Google Callback: Tokens stored successfully by function.');
            setMessage('Connexion Google réussie! Redirection vers les paramètres...');
            toast({
                title: "Google Connecté",
                description: "Votre compte Google a été connecté avec succès.",
            });
             // Redirect back to settings page after success
            setTimeout(() => router.push('/settings'), 2000);
        } else {
             throw new Error(data?.error || 'Échec du stockage des jetons Google.');
        }

      } catch (err: any) {
        console.error('Google Callback: Error invoking callback function:', err);
        setError(`Erreur: ${err.message || 'Impossible de finaliser la connexion Google.'}`);
        setMessage('Échec de la connexion Google.');
         toast({
            title: "Échec de la connexion",
            description: err.message || 'Impossible de finaliser la connexion Google.',
            variant: "destructive",
         });
        // Redirect back to settings after showing error
        setTimeout(() => router.push('/settings'), 5000);
      } finally {
          setIsLoading(false);
      }
    };

    // Check if already processed before calling
    if (!sessionStorage.getItem('google_callback_processed')) {
        processCode();
    } else {
        // If somehow marked processed but didn't redirect, force redirect
        setMessage("Redirection...");
        router.push('/settings');
    }

    // Cleanup session storage flag on component unmount
    return () => {
        sessionStorage.removeItem('google_callback_processed');
    }

  }, [searchParams, router, toast]); // Add dependencies

  return (
    <div style={{ padding: '40px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '80vh' }}>
      <h1>Connexion Google</h1>
      {isLoading && <Loader2 className="mr-2 h-10 w-10 animate-spin my-4" />}
      <p className={`text-lg ${error ? 'text-red-600' : 'text-gray-700'}`}>{message}</p>
              {error && <p className="text-red-600 mt-2">{error}</p>}
      {/* You could add a manual redirect button if needed */}
    </div>
  );
}

// Use Suspense to wait for searchParams
export default function GoogleCallbackPage() {
    return (
        <Suspense fallback={<div style={{ padding: '40px', textAlign: 'center' }}>Chargement...</div>}>
            <GoogleCallbackContent />
        </Suspense>
    );
} 