"use client";

import { useState, FormEvent, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import { toast } from "@/hooks/use-toast";
import { supabase } from '@/integrations/supabase/client'; // Direct import for updateUser

export default function ResetPassword() {
  const { session, user } = useAuth(); // Check if user is in a recovery session
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    // This page should ideally be accessed when onAuthStateChange detects a 'PASSWORD_RECOVERY' event.
    // Or if the URL contains recovery tokens. For simplicity here, we rely on the user being in a session.
    // If Supabase redirects directly to this page with tokens in URL hash, 
    // onAuthStateChange in AuthContext should have already processed it and set a session.
    if (!session) {
      toast({
        title: "Session invalide",
        description: "Aucune session de récupération de mot de passe active. Redirection vers la connexion.",
        variant: "destructive",
      });
      navigate('/login');
    }
  }, [session, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (newPassword !== confirmPassword) {
      setError("Les nouveaux mots de passe ne correspondent pas.");
      return;
    }
    if (newPassword.length < 6) {
      setError("Le nouveau mot de passe doit contenir au moins 6 caractères.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });

      if (updateError) {
        setError(updateError.message);
        toast({
          title: "Échec de la mise à jour",
          description: updateError.message,
          variant: "destructive",
        });
      } else {
        setMessage("Mot de passe mis à jour avec succès. Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.");
        toast({
          title: "Mot de passe mis à jour !",
          description: "Redirection vers la page de connexion...",
        });
        // Optionally sign the user out completely if updateUser doesn't invalidate recovery session
        // await supabase.auth.signOut(); 
        setTimeout(() => {
          navigate('/login');
        }, 3000); 
      }
    } catch (err: any) {
      setError("Une erreur inattendue s'est produite. Veuillez réessayer.");
      toast({
        title: "Erreur",
        description: "Une erreur inattendue s'est produite.",
        variant: "destructive",
      });
    }
    setLoading(false);
  };

  // Render nothing or a loader if no session, as useEffect will redirect
  if (!session) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100 dark:bg-gray-900">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">Réinitialiser le mot de passe</CardTitle>
          <CardDescription>Entrez votre nouveau mot de passe ci-dessous.</CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">Nouveau mot de passe</Label>
              <Input 
                id="new-password" 
                type="password" 
                placeholder="••••••••" 
                required 
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirmer le nouveau mot de passe</Label>
              <Input 
                id="confirm-password" 
                type="password" 
                placeholder="••••••••" 
                required 
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={loading}
              />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            {message && <p className="text-sm text-green-600 dark:text-green-400">{message}</p>}
          </CardContent>
          <CardFooter>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Mettre à jour le mot de passe'}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
} 