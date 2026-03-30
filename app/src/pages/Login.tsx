"use client";

import { useEffect, useState, FormEvent } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { Chrome } from 'lucide-react';
import { Loader2 } from 'lucide-react';
import { toast } from "@/hooks/use-toast";

export default function Login() {
  const { signInWithPassword, session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const from = location.state?.from?.pathname || '/dashboard';

  useEffect(() => {
    if (session) {
      console.log('User already logged in, redirecting.');
      navigate(from, { replace: true });
    }
  }, [session, navigate, from]);

  const handleEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { error: signInError } = await signInWithPassword({ email, password });
      if (signInError) {
        setError(signInError.message);
        toast({
          title: "Échec de la connexion",
          description: signInError.message === 'Invalid login credentials' ? 'Identifiants de connexion invalides.' : signInError.message,
          variant: "destructive",
        });
      } else {
        toast({ title: "Connexion réussie !" });
        navigate(from, { replace: true });
      }
    } catch (err: any) {
      setError("Une erreur inattendue s'est produite.");
      toast({
        title: "Erreur",
        description: "Une erreur inattendue s'est produite.",
        variant: "destructive",
      });
    }
    setLoading(false);
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    const { error: googleError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        // redirectTo should match your Supabase config and where AuthCallback handles it
        // redirectTo: `${window.location.origin}/auth/callback` 
      },
    });
    if (googleError) {
      setError(googleError.message);
      toast({
        title: "Erreur de connexion Google",
        description: googleError.message,
        variant: "destructive",
      });
      setLoading(false);
    }
  };

  if (session || authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100 dark:bg-gray-900">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="ml-2">Veuillez patienter...</p>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100 dark:bg-gray-900">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">Connexion</CardTitle>
          <CardDescription>Connectez-vous à votre compte pour continuer</CardDescription>
        </CardHeader>
        <form onSubmit={handleEmailLogin}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input 
                id="email" 
                type="email" 
                placeholder="vous@exemple.com" 
                required 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <Input 
                id="password" 
                type="password" 
                placeholder="••••••••" 
                required 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
              />
            </div>
            {error && <p className="mt-2 text-sm text-center text-red-600">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && !email.includes('@') ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Se connecter'}
            </Button>
            <div className="mt-2 text-sm text-center">
              <Link to="/forgot-password" className="font-medium text-primary hover:underline">
                Mot de passe oublié ?
              </Link>
            </div>
          </CardContent>
        </form>
        <CardFooter className="flex flex-col items-center space-y-3 pt-0">
           <div className="relative w-full my-2">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">Ou continuer avec</span>
              </div>
            </div>
          <Button 
            variant="outline" 
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-2"
            disabled={loading}
            size="lg"
          >
            {loading && email.includes('@') ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Chrome className="h-5 w-5" /> }
            Se connecter avec Google
          </Button>
          <p className="mt-4 text-sm text-center text-gray-600 dark:text-gray-400">
            Pas encore de compte ? <Link to="/signup" className="font-medium text-primary hover:underline">S'inscrire</Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
} 