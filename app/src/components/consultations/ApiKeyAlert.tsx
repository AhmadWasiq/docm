import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Info } from "lucide-react";

// Completely revised component that no longer checks for API key
const ApiKeyAlert = () => {
  return (
    <Alert variant="info" className="mb-6">
      <Info className="h-4 w-4" />
      <AlertTitle>Transcription via Supabase Edge Functions</AlertTitle>
      <AlertDescription>
        La fonctionnalité de transcription utilise désormais les Supabase Edge Functions pour traiter vos enregistrements audio de manière sécurisée.
        <div className="mt-2">
          <strong>Comment ça fonctionne:</strong>
          <ul className="list-disc list-inside pl-2 mt-1">
            <li>Enregistrez votre consultation en utilisant le bouton microphone</li>
            <li>Les enregistrements sont traités sur le serveur via une Edge Function sécurisée</li>
            <li>La clé API est gérée sur le serveur et n'est pas exposée au navigateur</li>
            <li>Vous pouvez commencer à utiliser la transcription immédiatement</li>
          </ul>
        </div>
        <div className="mt-2 p-2 bg-slate-100 dark:bg-slate-800 rounded">
          <strong>Note:</strong> L'application utilise le modèle <code>gpt-4o-mini-transcribe</code> pour la transcription audio, qui offre une excellente qualité de transcription.
        </div>
      </AlertDescription>
    </Alert>
  );
};

export default ApiKeyAlert;
