import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { Loader2, MailIcon, RefreshCcw, Send, MessageSquare, User, Calendar } from "lucide-react";
import gmailService, { EmailMessage } from '@/services/api/gmailService';
import { supabase } from '@/integrations/supabase/client';
import ComposeEmail from '@/components/communications/ComposeEmail';

interface PatientEmailsProps {
  patientEmail: string;
  patientName?: string;
}

const PatientEmails: React.FC<PatientEmailsProps> = ({ patientEmail, patientName }) => {
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isGoogleConnected, setIsGoogleConnected] = useState<boolean | null>(null);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<'new' | 'reply'>('new');
  const [replyToEmail, setReplyToEmail] = useState<EmailMessage | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    checkGoogleConnection();
  }, []);

  useEffect(() => {
    if (isGoogleConnected && patientEmail) {
      fetchEmails();
    }
  }, [isGoogleConnected, patientEmail]);

  const checkGoogleConnection = async () => {
    try {
      const { data, error } = await supabase.functions.invoke('check-google-connection');
      if (error) {
        console.error("Error checking Google connection:", error);
        setIsGoogleConnected(false);
        setError("Impossible de vérifier la connexion avec Google.");
      } else {
        setIsGoogleConnected(data.isConnected);
        if (!data.isConnected) {
          setError("Connexion avec Google non établie. Veuillez configurer la connexion dans les paramètres.");
        }
      }
    } catch (err) {
      console.error("Exception checking Google connection:", err);
      setIsGoogleConnected(false);
      setError("Erreur lors de la vérification de la connexion Google.");
    } finally {
      if (!patientEmail) {
        setError("Aucune adresse email disponible pour ce patient.");
      }
    }
  };

  const fetchEmails = async () => {
    if (!patientEmail || !isGoogleConnected) return;
    
    setLoading(true);
    setError(null);

    try {
      const query = `to:${patientEmail} OR from:${patientEmail}`;
      const fetchedEmails = await gmailService.getEmailsByQuery(query, 20); // Limit to 20 for simplicity
      
      if (fetchedEmails.length > 0) {
        fetchedEmails.sort((a, b) => {
          const dateA = a.date ? new Date(a.date).getTime() : 0;
          const dateB = b.date ? new Date(b.date).getTime() : 0;
          return dateB - dateA;
        });
        setEmails(fetchedEmails);
      } else {
        setEmails([]);
      }
    } catch (err: any) {
      console.error("Error fetching patient emails:", err);
      setError(`Impossible de charger les emails: ${err.message}`);
      
      if (err.message?.includes('auth') || err.message?.includes('token') || err.message?.includes('401')) {
        setIsGoogleConnected(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleNewEmail = () => {
    setComposeMode('new');
    setReplyToEmail(null);
    setIsComposeOpen(true);
  };

  const handleReply = (email: EmailMessage) => {
    setComposeMode('reply');
    setReplyToEmail(email);
    setIsComposeOpen(true);
  };

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      const now = new Date();
      const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
      
      if (diffDays === 0) return 'Aujourd\'hui';
      if (diffDays === 1) return 'Hier';
      if (diffDays < 7) return `${diffDays}j`;
      return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
    } catch (e) {
      return '';
    }
  };

  const isEmailFromPatient = (email: EmailMessage) => {
    return email.from.includes(patientEmail);
  };

  const prepareReply = () => {
    if (!replyToEmail) return { to: patientEmail, subject: '', body: '' };
    
    let replySubject = replyToEmail.subject || '';
    if (!replySubject.toLowerCase().startsWith('re:')) {
      replySubject = `Re: ${replySubject}`;
    }
    
    return {
      to: patientEmail,
      subject: replySubject,
      body: `\n\n--- Message original ---\n${replyToEmail.bodyText || ''}`
    };
  };

  if (!patientEmail) {
    return (
      <Card>
        <CardContent className="p-6 text-center text-muted-foreground">
          <MailIcon className="mx-auto h-12 w-12 mb-2 opacity-30" />
          <p>Aucune adresse email disponible pour ce patient.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header with actions */}
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-2">
          <h3 className="text-lg font-semibold">Historique des emails</h3>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            size="sm" 
            onClick={fetchEmails} 
            disabled={loading || !isGoogleConnected}
          >
            <RefreshCcw className="h-4 w-4" />
          </Button>
          <Button onClick={handleNewEmail} disabled={!isGoogleConnected}>
            <MessageSquare className="mr-2 h-4 w-4" />
            Nouvel Email
          </Button>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-red-600 mb-2">{error}</p>
            {!isGoogleConnected && (
              <p className="text-sm text-muted-foreground">
                Veuillez configurer la connexion Google dans la page Communications.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Loading state */}
      {loading && !error && (
        <Card>
          <CardContent className="p-6 text-center">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">Chargement des emails...</p>
          </CardContent>
        </Card>
      )}

      {/* Email list */}
      {!loading && !error && (
        <Card>
          <CardContent className="p-0">
            {emails.length === 0 ? (
              <div className="p-6 text-center text-muted-foreground">
                <MailIcon className="mx-auto h-8 w-8 mb-2 opacity-50" />
                <p>Aucun email trouvé pour ce patient.</p>
              </div>
            ) : (
              <div className="divide-y">
                {emails.map((email) => (
                  <div key={email.id} className="p-4 hover:bg-muted/50 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          {isEmailFromPatient(email) ? (
                            <User className="h-4 w-4 text-blue-600" />
                          ) : (
                            <Send className="h-4 w-4 text-green-600" />
                          )}
                          <span className="text-sm font-medium">
                            {isEmailFromPatient(email) ? 'Reçu de' : 'Envoyé à'} {patientName || patientEmail}
                          </span>
                          {email.isUnread && (
                            <span className="text-xs bg-blue-500 text-white px-1.5 py-0.5 rounded">
                              Nouveau
                            </span>
                          )}
                        </div>
                        
                        <h4 className="font-medium truncate text-sm mb-1">
                          {email.subject || '(Aucun objet)'}
                        </h4>
                        
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {email.snippet}
                        </p>
                      </div>
                      
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <div className="flex items-center text-xs text-muted-foreground gap-1">
                          <Calendar className="h-3 w-3" />
                          {formatDate(email.date)}
                        </div>
                        
                        {isEmailFromPatient(email) && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleReply(email)}
                            className="h-8 px-3 text-xs"
                          >
                            Répondre
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Compose email modal */}
      <ComposeEmail 
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        onSend={() => {
          setIsComposeOpen(false);
          fetchEmails();
        }}
        initialTo={composeMode === 'reply' && replyToEmail ? prepareReply().to : patientEmail}
        initialSubject={composeMode === 'reply' && replyToEmail ? prepareReply().subject : ''}
        initialBody={composeMode === 'reply' && replyToEmail ? prepareReply().body : ''}
      />
    </div>
  );
};

export default PatientEmails; 