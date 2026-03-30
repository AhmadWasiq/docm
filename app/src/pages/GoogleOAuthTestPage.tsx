import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from "@/hooks/use-toast";
import Layout from '@/components/layout/Layout'; 
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

// Attempt to get Client ID from environment variables, fallback if necessary
// Ensure VITE_GOOGLE_CLIENT_ID is set in your .env file for the frontend
const FRONTEND_GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID; // Must be set in .env

export default function GoogleOAuthTestPage() {
  const [code, setCode] = useState<string | null>(null);
  const [testStatus, setTestStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [testResultMessage, setTestResultMessage] = useState<string | null>(null);
  const [errorFromUrl, setErrorFromUrl] = useState<string | null>(null);
  const [backendErrorType, setBackendErrorType] = useState<string | null>(null);

  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();

  // This is the redirect URI for THIS test page
  const TEST_PAGE_REDIRECT_URI = typeof window !== 'undefined' 
      ? `${window.location.origin}${window.location.pathname}` 
      : ''; // Handle server-side rendering if necessary

  // 1. Effect to extract code/error from URL on load
  useEffect(() => {
    console.log("--- GoogleOAuthTestPage mounted ---");
    const params = new URLSearchParams(location.search);
    const extractedCode = params.get('code');
    const extractedError = params.get('error');

    if (extractedCode) {
      console.log("Extracted Code:", extractedCode);
      setCode(extractedCode);
      setTestStatus('idle'); // Reset test status if new code arrives
      setTestResultMessage(null);
      // Optional: Clear the code from URL visually, but keep it in state
      // navigate(location.pathname, { replace: true }); 
    } else {
        setCode(null); // Ensure code is null if not in params
    }

    if (extractedError) {
       console.error("Error from Google redirect:", extractedError);
       setErrorFromUrl(extractedError);
       toast({ title: "Erreur Google", description: extractedError, variant: "destructive" });
    } else {
        setErrorFromUrl(null);
    }
  }, [location.search, navigate, toast]);

  // 2. Handler to initiate Google Login, redirecting back here
  const handleStartGoogleLogin = () => {
    console.log("Initiating Google Login for Test Page...");
    setTestStatus('idle');
    setTestResultMessage('Redirecting to Google...');
    setErrorFromUrl(null); // Clear previous errors
    setCode(null); // Clear previous code

    // Use appropriate scopes needed by your app (ensure backend expects them if relevant)
    const scopes = [
        'https://www.googleapis.com/auth/userinfo.email',
        'https://www.googleapis.com/auth/userinfo.profile',
        'https://www.googleapis.com/auth/calendar', // Example: Add scopes needed
        // Add other necessary scopes like Gmail if needed by subsequent functions
    ].join(' ');

    const oauthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    oauthUrl.searchParams.set('client_id', FRONTEND_GOOGLE_CLIENT_ID); // Use frontend Client ID
    oauthUrl.searchParams.set('redirect_uri', TEST_PAGE_REDIRECT_URI); // Redirect back to this test page
    oauthUrl.searchParams.set('response_type', 'code');
    oauthUrl.searchParams.set('scope', scopes);
    oauthUrl.searchParams.set('access_type', 'offline'); // Important for getting refresh_token
    oauthUrl.searchParams.set('prompt', 'consent'); // Force consent screen for testing refresh tokens

    window.location.href = oauthUrl.toString();
  };

  // 3. Handler to call the test Edge Function
  const handleTestBackendFunction = async () => {
    if (!code) {
      toast({ title: "Erreur", description: "Aucun code d'autorisation disponible.", variant: "destructive" });
      return;
    }

    console.log("--- Testing Backend Function (google-oauth-test, using env vars) ---");
    setTestStatus('loading');
    setTestResultMessage('Calling test function...');
    setBackendErrorType(null); // Reset error type

    try {
      const { data: testData, error: testError } = await supabase.functions.invoke(
        'google-oauth-test', // The updated function
        {
          body: {
            code: code,
            redirect_uri: TEST_PAGE_REDIRECT_URI // MUST match the URI used in handleStartGoogleLogin
          }
        }
      );

      console.log("--- Test Backend Response ---");
      console.log("Data:", testData);
      console.log("Error:", testError);
      console.log("-----------------------------");

      if (testError) {
        console.error("Backend function invocation error:", testError);
        // Try to get more details from the context if available
        let detailedMessage = testError.message;
        let errorType = 'invocation_error';
        try {
            const contextError = JSON.parse(testError.context?.responseText || '{}');
            detailedMessage = contextError.message || detailedMessage;
            errorType = contextError.error_type || errorType;
        } catch (e) { /* Ignore parsing error */ }
        
        setTestStatus('error');
        setBackendErrorType(errorType);
        setTestResultMessage(`Erreur d'invocation de la fonction: ${detailedMessage}`);
        toast({ title: "Erreur Backend", description: detailedMessage, variant: "destructive" });
        return; // Exit after handling invocation error
      }

      // Check for success: false or specific error types in the data returned
      if (!testData?.success) {
        console.error("Backend function reported failure:", testData);
        const errorType = testData?.error_type || 'unknown_backend_error';
        const message = testData?.message || 'La fonction backend a retourné une erreur inconnue.';
        
        setTestStatus('error');
        setBackendErrorType(errorType);
        setTestResultMessage(`Erreur retournée par le backend: ${message}`); // Show the specific message
        toast({ title: "Échec du Test Backend", description: message, variant: "destructive" });
      } else {
        // Success case
        console.log("Test Backend Success:", testData);
        setTestStatus('success');
        // Displaying the raw JSON response on success can be useful for debugging
        setTestResultMessage(`Test Réussi! Réponse Google via backend: ${JSON.stringify(testData.googleResponse, null, 2)}`);
        toast({ title: "Succès", description: "La fonction de test backend a réussi l'échange de token." });
      }

    } catch (err) {
      // Catch unexpected errors during the invoke call itself (e.g., network issues)
      console.error("Unexpected error during backend function test:", err);
      setTestStatus('error');
      setBackendErrorType('unexpected_error');
      const message = err instanceof Error ? err.message : String(err);
      setTestResultMessage(`Erreur inattendue: ${message}`);
      toast({ title: "Erreur Inattendue", description: message, variant: "destructive" });
    }
  };

  return (
    <Layout>
      <div className="container mx-auto p-4 md:p-8">
        <h1 className="text-3xl font-bold mb-6">Page de Test OAuth Google (Diagnostic)</h1>

        <div className="space-y-6">
          <div className="p-6 border rounded-lg shadow-sm bg-card text-card-foreground">
            <h2 className="text-xl font-semibold mb-3">Étape 1: Obtenir le Code d'Autorisation</h2>
            <p className="text-muted-foreground mb-4">
              Cliquez sur ce bouton pour vous connecter avec Google. Vous serez redirigé vers Google, puis de retour ici avec un code d'autorisation dans l'URL.
            </p>
            <Button onClick={handleStartGoogleLogin}>
              1. Démarrer la Connexion Google pour le Test
            </Button>
            {errorFromUrl && (
                 <Alert variant="destructive" className="mt-4">
                   <AlertTitle>Erreur de Google (Redirection)</AlertTitle>
                   <AlertDescription>{errorFromUrl}</AlertDescription>
                 </Alert>
            )}
          </div>

          {code && (
            <div className="p-6 border rounded-lg shadow-sm bg-card text-card-foreground">
              <h2 className="text-xl font-semibold mb-3">Étape 2: Tester la Fonction Backend (via Secrets)</h2>
              <p className="text-muted-foreground mb-2">
                Code d'autorisation extrait de l'URL:
              </p>
              <pre className="text-sm bg-muted p-2 rounded overflow-x-auto mb-4"><code>{code}</code></pre>
              <p className="text-muted-foreground mb-4">
                Cliquez pour envoyer ce code (et le redirect_uri de cette page: <code>{TEST_PAGE_REDIRECT_URI}</code>) à la fonction Supabase <code>google-oauth-test</code>.
                Cette fonction utilise maintenant les secrets <code>GOOGLE_CLIENT_ID</code> et <code>GOOGLE_CLIENT_SECRET</code> de Supabase.
              </p>
              <Button 
                onClick={handleTestBackendFunction} 
                disabled={!code || testStatus === 'loading'} // Disable if no code or loading
              >
                {testStatus === 'loading' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                2. Tester la Fonction Backend (via Secrets Supabase)
              </Button>
            </div>
          )}

          {(testStatus === 'success' || testStatus === 'error') && testResultMessage && (
             <div className={`p-6 border rounded-lg shadow-sm ${testStatus === 'success' ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                 <h2 className={`text-xl font-semibold mb-3 ${testStatus === 'success' ? 'text-green-800' : 'text-red-800'}`}>
                   Résultat du Test Backend
                 </h2>
                 <p className={`text-sm ${testStatus === 'success' ? 'text-green-700' : 'text-red-600'} whitespace-pre-wrap break-words`}>
                   {testResultMessage}
                 </p>
                 {testStatus === 'error' && backendErrorType === 'redirect_uri_mismatch' && (
                    <details className="mt-4 text-xs text-muted-foreground">
                        <summary>Détails de l'erreur Google (si disponible)</summary>
                        <pre className="mt-2 p-2 bg-muted rounded overflow-x-auto"><code>{
                           // Attempt to safely access the nested google_error object
                           (() => {
                               try {
                                   // Find the message in the result message string first
                                   const dataStartIndex = testResultMessage.indexOf('{');
                                   if (dataStartIndex !== -1) {
                                       const potentialJson = testResultMessage.substring(dataStartIndex);
                                       const parsedData = JSON.parse(potentialJson);
                                       return JSON.stringify(parsedData.google_error || 'Pas de détails Google spécifiques disponibles dans la réponse analysée.', null, 2);
                                   } else {
                                       // Fallback if parsing the message string fails
                                       return 'Impossible d\'extraire les détails JSON de l\'erreur du message.';
                                   }
                               } catch (e) {
                                   return 'Erreur lors de l\'analyse des détails de l\'erreur Google.';
                               }
                           })()
                        }</code></pre>
                    </details>
                 )}
            </div>
          )}
            
          <div className="mt-6">
              <Link to="/dashboard" className="text-sm text-primary hover:underline">
                  Retour au tableau de bord
              </Link>
          </div>
        </div>
      </div>
    </Layout>
  );
} 