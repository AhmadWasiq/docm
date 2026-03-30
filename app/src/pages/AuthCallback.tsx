import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import googleAuthService from '@/services/api/googleAuthService';

/**
 * OAuth callback handler for Gmail authentication
 * This component extracts the authorization code from the URL and 
 * sends it to the parent window that opened the authentication popup
 */
export default function AuthCallback() {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handleAuth = async () => {
      try {
        // Get the authorization code from URL parameters
        const urlParams = new URLSearchParams(location.search);
        const code = urlParams.get('code');
        
        if (!code) {
          throw new Error('No authorization code found in the URL');
        }

        // Get tokens using the unified service
        await googleAuthService.getTokensFromCode(code);
        setStatus('success');
        
        // Redirect back to dashboard after a short delay
        setTimeout(() => {
          navigate('/dashboard');
        }, 2000);
        
      } catch (error) {
        console.error('Authentication error:', error);
        setStatus('error');
        setErrorMessage(error instanceof Error ? error.message : 'Une erreur inconnue est survenue');
      }
    };

    handleAuth();
  }, [location, navigate]);

  return (
    <div className="h-screen flex flex-col items-center justify-center p-4">
      {status === 'loading' && (
        <div className="text-center">
          <Loader2 className="h-12 w-12 animate-spin mx-auto mb-4 text-primary" />
          <h1 className="text-2xl font-bold mb-2">Authentification en cours...</h1>
          <p className="text-muted-foreground">Nous vous connectons à Google.</p>
        </div>
      )}

      {status === 'success' && (
        <div className="text-center">
          <div className="h-12 w-12 rounded-full bg-green-500 mx-auto mb-4 flex items-center justify-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              className="h-6 w-6 text-white"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold mb-2">Authentification réussie</h1>
          <p className="text-muted-foreground">Vous êtes maintenant connecté à Google (Gmail et Calendar)</p>
          <p className="text-muted-foreground mt-2">Vous allez être redirigé...</p>
        </div>
      )}

      {status === 'error' && (
        <Alert variant="destructive" className="max-w-md">
          <AlertTitle>Erreur d'authentification</AlertTitle>
          <AlertDescription>
            <p>{errorMessage}</p>
            <button
              className="mt-4 px-4 py-2 bg-primary text-primary-foreground rounded hover:bg-primary/90"
              onClick={() => navigate('/')}
            >
              Retour à l'accueil
            </button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
} 