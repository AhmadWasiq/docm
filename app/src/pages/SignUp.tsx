"use client";

import { useState, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input'; // Assuming an Input component exists
import { Label } from '@/components/ui/label'; // Assuming a Label component exists
import { Loader2 } from 'lucide-react';
import { toast } from "@/hooks/use-toast"; // Assuming useToast is available for notifications

export default function SignUp() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null); // For success messages like "Check your email"

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (password !== confirmPassword) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    if (password.length < 6) {
      setError("Le mot de passe doit contenir au moins 6 caractères.");
      return;
    }

    setLoading(true);
    try {
      const { data, error: signUpError } = await signUp({
        email,
        password,
        // Options can be added here, e.g., for email redirect URL
        options: {
          // emailRedirectTo: `${window.location.origin}/auth/callback` // Or your desired confirmation page
        }
      });

      if (signUpError) {
        setError(signUpError.message);
        toast({
          title: "Échec de l'inscription",
          description: signUpError.message,
          variant: "destructive",
        });
      } else if (data.user && data.user.identities && data.user.identities.length === 0) {
        // This case might indicate that email confirmation is required but the user object is returned without a session.
        // Supabase might have updated this behavior. Typically, if email confirmation is pending, data.session is null.
        setMessage("E-mail de confirmation envoyé. Veuillez consulter votre boîte de réception. Vous devrez peut-être confirmer votre e-mail avant de vous connecter.");
        toast({
          title: "Confirmation requise",
          description: "Veuillez consulter votre e-mail pour confirmer votre compte.",
        });
        // Optionally, redirect to login or a specific page telling them to check email
        // navigate('/login'); 
      } else if (data.session) {
        // User is signed up and logged in (e.g. if email confirmation is disabled or auto-confirmed)
        toast({
          title: "Inscription réussie !",
          description: "Vous êtes maintenant connecté.",
        });
        navigate('/dashboard');
      } else {
        // Default message if user exists but no session / needs confirmation
         setMessage("Inscription réussie. Veuillez consulter votre e-mail pour un lien de confirmation.");
         toast({
          title: "Confirmation requise",
          description: "Veuillez consulter votre e-mail pour confirmer votre compte.",
        });
      }
    } catch (err: any) {
      console.error("SignUp handleSubmit error:", err); // Log the actual error object
      let detailedMessage = "Une erreur inattendue s'est produite. Veuillez réessayer.";
      if (err && err.message) {
        detailedMessage = err.message;
      }
      setError(detailedMessage); // Display more specific error if available
      toast({
        title: "Erreur d\'inscription", // Changed title for clarity
        description: detailedMessage,
        variant: "destructive",
      });
    }
    setLoading(false);
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100 dark:bg-gray-900">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">Créer un compte</CardTitle>
          <CardDescription>Entrez vos informations pour vous inscrire.</CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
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
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirmer le mot de passe</Label>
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
          <CardFooter className="flex flex-col items-center space-y-2">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'S\'inscrire'}
            </Button>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Vous avez déjà un compte ? <Link to="/login" className="font-medium text-primary hover:underline">Se connecter</Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
} 