import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/components/ui/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { 
  Phone, 
  Bot, 
  CheckCircle, 
  AlertCircle, 
  Loader2,
  ArrowRight,
  ArrowLeft,
  Copy,
  ExternalLink
} from "lucide-react";

const AICallSetup = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    clinicName: "",
    originalPhoneNumber: "",
    greetingMessage: "Bonjour, je suis l'assistant IA du cabinet. Comment puis-je vous aider?",
    aiInstructions: "You are a helpful medical receptionist assistant. Be polite, professional, and helpful with patients calling the clinic."
  });
  const [twilioNumber, setTwilioNumber] = useState("");
  const [setupComplete, setSetupComplete] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();

  // Check if user already has a configuration
  useEffect(() => {
    checkExistingConfiguration();
  }, []);

  const checkExistingConfiguration = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: config } = await supabase
        .from('ai_call_configurations')
        .select('*')
        .eq('doctor_id', user.id)
        .single();

      if (config) {
        setFormData({
          clinicName: config.clinic_name,
          originalPhoneNumber: config.original_phone_number,
          greetingMessage: config.greeting_message,
          aiInstructions: config.ai_instructions
        });
        setTwilioNumber(config.twilio_phone_number);
        
        if (config.status === 'active') {
          setSetupComplete(true);
          setCurrentStep(4);
        } else {
          setCurrentStep(3); // Go to forwarding setup
        }
      }
    } catch (error) {
      console.error('Error checking existing configuration:', error);
    }
  };

  const handleNext = () => {
    if (validateCurrentStep()) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handleBack = () => {
    setCurrentStep(currentStep - 1);
  };

  const validateCurrentStep = () => {
    switch (currentStep) {
      case 1:
        if (!formData.clinicName || !formData.originalPhoneNumber) {
          toast({
            title: "Champs requis",
            description: "Veuillez remplir tous les champs obligatoires.",
            variant: "destructive"
          });
          return false;
        }
        break;
      case 2:
        if (!formData.greetingMessage) {
          toast({
            title: "Message d'accueil requis",
            description: "Veuillez définir un message d'accueil.",
            variant: "destructive"
          });
          return false;
        }
        break;
    }
    return true;
  };

  const provisionTwilioNumber = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("User not authenticated");

      const response = await supabase.functions.invoke('twilio-management', {
        body: {
          action: 'provision_number',
          doctorId: user.id,
          clinicName: formData.clinicName,
          originalPhone: formData.originalPhoneNumber
        }
      });

      if (response.error) {
        throw new Error(response.error.message);
      }

      setTwilioNumber(response.data.twilioNumber);
      toast({
        title: "Numéro Twilio provisionné",
        description: `Votre numéro IA: ${response.data.twilioNumber}`,
      });

    } catch (error) {
      console.error('Error provisioning number:', error);
      toast({
        title: "Erreur",
        description: error.message || "Erreur lors de la provision du numéro",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const activateAISystem = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("User not authenticated");

      const { error } = await supabase
        .from('ai_call_configurations')
        .update({
          status: 'active',
          greeting_message: formData.greetingMessage,
          ai_instructions: formData.aiInstructions
        })
        .eq('doctor_id', user.id);

      if (error) throw error;

      setSetupComplete(true);
      toast({
        title: "Assistant IA activé!",
        description: "Votre système d'appels IA est maintenant opérationnel.",
      });

    } catch (error) {
      console.error('Error activating AI system:', error);
      toast({
        title: "Erreur",
        description: "Erreur lors de l'activation du système IA",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: "Copié!",
      description: "Code copié dans le presse-papiers",
    });
  };

  const renderStep1 = () => (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Phone className="h-5 w-5" />
          Informations du Cabinet
        </CardTitle>
        <CardDescription>
          Configurez les informations de base de votre cabinet médical
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label htmlFor="clinicName">Nom du Cabinet *</Label>
          <Input
            id="clinicName"
            value={formData.clinicName}
            onChange={(e) => setFormData({...formData, clinicName: e.target.value})}
            placeholder="Cabinet du Dr. Martin"
          />
        </div>
        <div>
          <Label htmlFor="originalPhone">Numéro de Téléphone Actuel *</Label>
          <Input
            id="originalPhone"
            value={formData.originalPhoneNumber}
            onChange={(e) => setFormData({...formData, originalPhoneNumber: e.target.value})}
            placeholder="+33 1 23 45 67 89"
          />
          <p className="text-sm text-muted-foreground mt-1">
            Le numéro que vos patients utilisent actuellement pour vous appeler
          </p>
        </div>
      </CardContent>
    </Card>
  );

  const renderStep2 = () => (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="h-5 w-5" />
          Configuration de l'IA
        </CardTitle>
        <CardDescription>
          Personnalisez les messages et comportements de votre assistant IA
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label htmlFor="greeting">Message d'Accueil</Label>
          <Textarea
            id="greeting"
            value={formData.greetingMessage}
            onChange={(e) => setFormData({...formData, greetingMessage: e.target.value})}
            placeholder="Bonjour, je suis l'assistant IA du cabinet..."
            rows={3}
          />
        </div>
        <div>
          <Label htmlFor="instructions">Instructions pour l'IA (Avancé)</Label>
          <Textarea
            id="instructions"
            value={formData.aiInstructions}
            onChange={(e) => setFormData({...formData, aiInstructions: e.target.value})}
            placeholder="You are a helpful medical receptionist..."
            rows={4}
          />
          <p className="text-sm text-muted-foreground mt-1">
            Instructions détaillées pour guider le comportement de l'IA
          </p>
        </div>
        <div className="flex justify-end">
          <Button onClick={provisionTwilioNumber} disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Provision en cours...
              </>
            ) : (
              "Créer Numéro IA"
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  const renderStep3 = () => (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ExternalLink className="h-5 w-5" />
          Configuration du Renvoi d'Appel
        </CardTitle>
        <CardDescription>
          Configurez le renvoi de votre numéro vers l'assistant IA
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="bg-blue-50 p-4 rounded-lg border">
          <div className="flex items-center gap-2 mb-2">
            <AlertCircle className="h-5 w-5 text-blue-600" />
            <span className="font-medium text-blue-800">Votre Numéro IA</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="text-lg p-2">
              {twilioNumber}
            </Badge>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => copyToClipboard(twilioNumber)}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <Separator />

        <div>
          <h4 className="font-medium mb-3">Instructions de Configuration:</h4>
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-sm font-medium">
                1
              </div>
              <div>
                <p className="font-medium">Contactez votre opérateur téléphonique</p>
                <p className="text-sm text-muted-foreground">
                  Appelez le service client de votre opérateur (Orange, SFR, Bouygues, Free)
                </p>
              </div>
            </div>
            
            <div className="flex items-start gap-3">
              <div className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-sm font-medium">
                2
              </div>
              <div>
                <p className="font-medium">Demandez un renvoi d'appel inconditionnel</p>
                <p className="text-sm text-muted-foreground">
                  De votre numéro: <code className="bg-gray-100 px-1 rounded">{formData.originalPhoneNumber}</code>
                </p>
                <p className="text-sm text-muted-foreground">
                  Vers le numéro IA: <code className="bg-gray-100 px-1 rounded">{twilioNumber}</code>
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-sm font-medium">
                3
              </div>
              <div>
                <p className="font-medium">Ou utilisez le code USSD (si disponible)</p>
                <div className="flex items-center gap-2 mt-1">
                  <code className="bg-gray-100 px-2 py-1 rounded">
                    **21*{twilioNumber.replace(/\s/g, '')}#
                  </code>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => copyToClipboard(`**21*${twilioNumber.replace(/\s/g, '')}#`)}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Composez ce code sur votre téléphone pour activer le renvoi
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200">
          <div className="flex items-center gap-2 text-yellow-800">
            <AlertCircle className="h-4 w-4" />
            <span className="text-sm font-medium">Important</span>
          </div>
          <p className="text-sm text-yellow-700 mt-1">
            Une fois le renvoi configuré, testez en appelant votre numéro habituel. 
            Vous devriez entendre l'assistant IA répondre.
          </p>
        </div>

        <div className="flex justify-center">
          <Button onClick={activateAISystem} disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Activation...
              </>
            ) : (
              "J'ai configuré le renvoi - Activer l'IA"
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  const renderStep4 = () => (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle className="h-5 w-5 text-green-600" />
          Assistant IA Activé!
        </CardTitle>
        <CardDescription>
          Votre système d'appels IA est maintenant opérationnel
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="bg-green-50 p-4 rounded-lg border border-green-200">
          <h4 className="font-medium text-green-800 mb-2">Configuration Terminée</h4>
          <div className="space-y-2 text-sm text-green-700">
            <p>✅ Numéro IA provisionné: {twilioNumber}</p>
            <p>✅ Renvoi d'appel configuré</p>
            <p>✅ Assistant IA activé</p>
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="font-medium">Prochaines étapes:</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>• Testez le système en appelant votre numéro</li>
            <li>• Consultez les logs d'appels dans le tableau de bord</li>
            <li>• Personnalisez les FAQ et réponses automatiques</li>
            <li>• Configurez les mots-clés de transfert vers un humain</li>
          </ul>
        </div>

        <div className="flex gap-3">
          <Button onClick={() => navigate('/call-management')}>
            Gérer l'Assistant IA
          </Button>
          <Button variant="outline" onClick={() => navigate('/dashboard')}>
            Retour au Tableau de Bord
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="container mx-auto py-8 max-w-3xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Configuration Assistant IA</h1>
        <p className="text-muted-foreground mt-2">
          Configurez votre assistant IA pour gérer automatiquement vos appels patients
        </p>
      </div>

      {/* Progress Steps */}
      <div className="flex items-center justify-center mb-8">
        {[1, 2, 3, 4].map((step) => (
          <div key={step} className="flex items-center">
            <div className={`
              rounded-full w-8 h-8 flex items-center justify-center text-sm font-medium
              ${currentStep >= step 
                ? 'bg-primary text-primary-foreground' 
                : 'bg-gray-200 text-gray-600'
              }
            `}>
              {step}
            </div>
            {step < 4 && (
              <div className={`
                w-16 h-0.5 mx-2
                ${currentStep > step ? 'bg-primary' : 'bg-gray-200'}
              `} />
            )}
          </div>
        ))}
      </div>

      {/* Step Content */}
      <div className="mb-8">
        {currentStep === 1 && renderStep1()}
        {currentStep === 2 && renderStep2()}
        {currentStep === 3 && renderStep3()}
        {currentStep === 4 && renderStep4()}
      </div>

      {/* Navigation */}
      {!setupComplete && (
        <div className="flex justify-between">
          <Button 
            variant="outline" 
            onClick={handleBack}
            disabled={currentStep === 1}
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Précédent
          </Button>
          
          {currentStep < 3 && (
            <Button onClick={handleNext}>
              Suivant
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

export default AICallSetup;
