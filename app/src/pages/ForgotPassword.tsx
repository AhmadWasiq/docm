"use client";

import { useState, FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import { toast } from "@/hooks/use-toast";

export default function ForgotPassword() {
  const { sendPasswordResetEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const { error: resetError } = await sendPasswordResetEmail(email, {
        // redirectTo: `${window.location.origin}/reset-password` // Optional: Your page to handle password update
      });

      if (resetError) {
        setError(resetError.message);
        toast({
          title: "Échec de l'envoi de l'e-mail",
          description: resetError.message === "User not found" ? "Aucun utilisateur trouvé avec cet e-mail." : resetError.message,
          variant: "destructive",
        });
      } else {
        setMessage("Si un compte existe pour cet e-mail, un lien de réinitialisation du mot de passe a été envoyé.");
        toast({
          title: "E-mail envoyé",
          description: "Veuillez consulter votre boîte de réception pour réinitialiser votre mot de passe.",
        });
        setEmail(''); // Clear the input field
      }
    } catch (err: any) {
      console.error("ForgotPassword handleSubmit error:", err);
      let detailedMessage = "Une erreur inattendue s'est produite. Veuillez réessayer.";
      if (err && err.message) {
        detailedMessage = err.message;
      }
      setError(detailedMessage);
      toast({
        title: "Erreur d\'envoi",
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
          <CardTitle className="text-2xl font-bold">Mot de passe oublié ?</CardTitle>
          <CardDescription>
            Entrez votre adresse e-mail et nous vous enverrons un lien pour réinitialiser votre mot de passe.
          </CardDescription>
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
            {error && <p className="text-sm text-red-600">{error}</p>}
            {message && <p className="text-sm text-green-600 dark:text-green-400">{message}</p>}
          </CardContent>
          <CardFooter className="flex flex-col items-center space-y-4">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Envoyer le lien de réinitialisation'}
            </Button>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Retour à la <Link to="/login" className="font-medium text-primary hover:underline">connexion</Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
} 