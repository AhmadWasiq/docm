import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { LogOut, Loader2 } from "lucide-react";
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';

interface GoogleAuthButtonProps {
  onSuccess?: () => void;
  variant?: "default" | "outline" | "secondary" | "ghost" | "link" | "destructive";
  size?: "default" | "sm" | "lg";
  className?: string;
}

const GoogleAuthButton: React.FC<GoogleAuthButtonProps> = ({
  onSuccess,
  variant = "default",
  size = "default",
  className = "",
}) => {
  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const checkConnection = async () => {
      setIsLoading(true);
      try {
        const { data, error } = await supabase.functions.invoke('check-google-connection');
        if (error) {
          console.error("Error checking Google token connection:", error);
          setIsConnected(false);
        } else {
          console.log("check-google-connection response:", data);
          setIsConnected(data.isConnected);
        }
      } catch (err) {
        console.error("Exception checking Google token connection:", err);
        setIsConnected(false);
      }
      setIsLoading(false);
    };

    checkConnection();
  }, []);

  const handleConnect = () => {
    setIsLoading(true);
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    const redirectUri = window.location.origin + "/google-callback";
    const scopes = [
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/gmail.compose',
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/calendar',
      'https://www.googleapis.com/auth/calendar.events',
      'openid', 
      'email',  
      'profile' 
    ].join(' ');

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.append('client_id', clientId);
    authUrl.searchParams.append('redirect_uri', redirectUri);
    authUrl.searchParams.append('response_type', 'code');
    authUrl.searchParams.append('scope', scopes);
    authUrl.searchParams.append('access_type', 'offline'); 
    authUrl.searchParams.append('prompt', 'consent'); 

    console.log("Redirecting to Google OAuth URL:", authUrl.toString());
    window.location.href = authUrl.toString();
  };

  const handleDisconnect = async () => {
    setIsLoading(true);
    console.log("Attempting to disconnect Google by deleting tokens...");
    try {
      const { error } = await supabase.functions.invoke('delete-google-tokens');
      if (error) {
        if (error.context?.status === 401) {
          toast({
            title: "Session expirée",
            description: "Votre session a peut-être expiré. Veuillez rafraîchir et réessayer.",
            variant: "destructive",
          });
        } else {
          throw error;
        }
      }
      
      toast({
        title: "Google déconnecté",
        description: "Les jetons d'accès pour Google ont été supprimés.",
      });
      setIsConnected(false);

    } catch (error: any) {
      console.error('Error disconnecting Google tokens:', error);
      toast({
        title: "Erreur de déconnexion",
        description: error.message || "Impossible de supprimer les jetons Google.",
        variant: "destructive",
      });
    }
    setIsLoading(false);
  };

  const handleAuth = () => {
    if (isConnected) {
      handleDisconnect();
    } else {
      handleConnect();
    }
  };

  if (isLoading || isConnected === null) {
    return (
      <Button variant={variant} size={size} className={className} disabled>
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Chargement...
      </Button>
    );
  }

  return (
    <Button
      onClick={handleAuth}
      variant={variant}
      size={size}
              className={`${className} ${isConnected ? 'bg-red-600 hover:bg-red-700 text-white' : ''}`}
      disabled={isLoading}
    >
      {isLoading ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Traitement...
        </>
      ) : isConnected ? (
        <>
          <LogOut className="mr-2 h-4 w-4" />
          Se déconnecter de Google (Tokens)
        </>
      ) : (
        <>
          <svg 
            className="mr-2 h-4 w-4" 
            viewBox="0 0 24 24" 
            xmlns="http://www.w3.org/2000/svg"
          >
            <path 
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" 
              fill="#4285F4" 
            />
            <path 
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" 
              fill="#34A853" 
            />
            <path 
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" 
              fill="#FBBC05" 
            />
            <path 
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" 
              fill="#EA4335" 
            />
          </svg>
          Se connecter à Google (Gmail/Agenda)
        </>
      )}
    </Button>
  );
};

export default GoogleAuthButton; 