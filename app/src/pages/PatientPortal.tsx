import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from "@/integrations/supabase/client"; 
import supabaseService from "@/services/api/supabaseService";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, AlertCircle, FileText, CheckCircle2, Send } from "lucide-react";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { DocumentViewerModal } from "@/components/portal/DocumentViewerModal";
import { toast } from "sonner";

interface SimpleDocument {
  id: string;
  filename: string;
  document_type: string;
  status: string;
  signed_at?: string;
  access_token?: string;
}

// interface SimpleQuestionnaire {  // Hidden for now
//   id: string;
//   name: string;
//   description?: string;
//   fields: SimpleQuestionnaireField[];
//   submitted: boolean;
// }

// interface SimpleQuestionnaireField {  // Hidden for now
//   name: string;
//   label: string;
//   type: 'text' | 'textarea' | 'select' | 'radio' | 'checkbox';
//   required?: boolean;
//   options?: string[];
// }

interface Consultation {
  id: string;
  date: string;
  patients?: { id?: string; name?: string };
}

export default function PatientPortal() {
  const { token } = useParams<{ token: string }>();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [consultation, setConsultation] = useState<Consultation | null>(null);
  
  // Documents state
  const [documents, setDocuments] = useState<SimpleDocument[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewingDocument, setViewingDocument] = useState<SimpleDocument | null>(null);
  
  // Questionnaires state - Hidden for now
  // const [questionnaires, setQuestionnaires] = useState<SimpleQuestionnaire[]>([]);
  // const [questionnaireResponses, setQuestionnaireResponses] = useState<Record<string, Record<string, any>>>({});
  // const [isSubmitting, setIsSubmitting] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (token) {
      fetchData();
    }
  }, [token]);

  const fetchData = async () => {
    if (!token) {
      setError("Token d'accès manquant.");
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      
      // Get consultation details
      const consultationDetails = await supabaseService.getConsultationByPortalToken(token);
      if (!consultationDetails) {
        setError("Lien d'accès invalide ou expiré.");
        return;
      }
      
      setConsultation(consultationDetails);
      
      // Get documents
      try {
        const fetchedDocuments = await supabaseService.getDocumentsByPortalToken(token);
        const simpleDocuments = (fetchedDocuments || []).map(doc => ({
          id: doc.id,
          filename: doc.filename || 'Document',
          document_type: doc.document_type,
          status: doc.status || 'pending',
          signed_at: doc.signed_at,
          access_token: doc.access_token
        }));
        setDocuments(simpleDocuments);
             } catch (docError) {
        console.log("No documents found");
         setDocuments([]);
      }
      
      // Get questionnaires
      try {
          const portalQuestionnaires = await supabaseService.getQuestionnairesByPortalToken(token);
        // const simpleQuestionnaires: SimpleQuestionnaire[] = []; // This block is commented out
        
        // for (const template of portalQuestionnaires) { // This block is commented out
        //   const alreadySubmitted = await supabaseService.checkQuestionnaireResponseExistsForConsultation({ // This block is commented out
        //       templateId: template.id, // This block is commented out
        //     patientId: consultationDetails.patients?.id || '', // This block is commented out
        //     consultationId: consultationDetails.id // This block is commented out
        //   }); // This block is commented out
          
        //   // Convert complex schema to simple fields // This block is commented out
        //   const fields = parseSchemaToSimpleFields(template.schema); // This block is commented out
          
        //   simpleQuestionnaires.push({ // This block is commented out
        //     id: template.id, // This block is commented out
        //     name: template.name, // This block is commented out
        //     description: template.description, // This block is commented out
        //     fields, // This block is commented out
        //     submitted: alreadySubmitted // This block is commented out
        //   }); // This block is commented out
        // } // This block is commented out
        
        // setQuestionnaires(simpleQuestionnaires); // This block is commented out
      } catch (qError) {
        console.log("No questionnaires found");
        // setQuestionnaires([]); // This block is commented out
      }

    } catch (err) {
      console.error("Error fetching portal data:", err);
      setError("Erreur lors du chargement des données.");
    } finally {
      setIsLoading(false);
    }
  };

  // Convert complex JSON schema to simple fields
  // const parseSchemaToSimpleFields = (schema: any): SimpleQuestionnaireField[] => {  // Hidden for now
  //   if (!schema || !schema.properties) return [];
  //   
  //   const fields: SimpleQuestionnaireField[] = [];
  //   
  //   Object.entries(schema.properties).forEach(([key, property]: [string, any]) => {
  //     let type: SimpleQuestionnaireField['type'] = 'text';
  //     
  //     if (property.enum) {
  //       type = 'select';
  //     } else if (property.format === 'textarea') {
  //       type = 'textarea';
  //     } else if (property.type === 'boolean') {
  //       type = 'checkbox';
  //     }
  //     
  //     fields.push({
  //       name: key,
  //       label: property.title || key,
  //       type,
  //       required: schema.required?.includes(key) || false,
  //       options: property.enum || undefined
  //     });
  //   });
  //   
  //   return fields;
  // };

  // const handleQuestionnaireChange = (questionnaireId: string, fieldName: string, value: any) => {  // Hidden for now
  //   setQuestionnaireResponses(prev => ({
  //     ...prev,
  //     [questionnaireId]: {
  //       ...prev[questionnaireId],
  //       [fieldName]: value
  //     }
  //   }));
  // };

  // const handleQuestionnaireSubmit = async (questionnaireId: string) => {  // Hidden for now
  //   if (!consultation) return;
  //   
  //   setIsSubmitting(prev => ({ ...prev, [questionnaireId]: true }));
  //   
  //   try {
  //     const payload = {
  //       template_id: questionnaireId,
  //       patient_id: consultation.patients?.id || '',
  //       consultation_id: consultation.id,
  //       response_data: questionnaireResponses[questionnaireId] || {},
  //       is_active: true
  //     };

  //     await supabaseService.createQuestionnaireResponse(payload);
  //     
  //     // Mark as submitted
  //     setQuestionnaires(prev => 
  //       prev.map(q => q.id === questionnaireId ? { ...q, submitted: true } : q)
  //     );
  //     
  //     toast.success("Questionnaire soumis avec succès!");
  //   } catch (error) {
  //     console.error("Error submitting questionnaire:", error);
  //     toast.error("Erreur lors de la soumission du questionnaire");
  //   } finally {
  //     setIsSubmitting(prev => ({ ...prev, [questionnaireId]: false }));
  //   }
  // };

  const handleViewDocument = (doc: SimpleDocument) => {
    setViewingDocument(doc);
    setIsModalOpen(true);
  };

  const handleDocumentSigned = (signatureDataUrl: string) => {
    if (!viewingDocument) return;
    
    // Update document status
    setDocuments(prev => 
      prev.map(doc => 
        doc.id === viewingDocument.id 
          ? { ...doc, status: 'signed', signed_at: new Date().toISOString() } 
          : doc
      )
    );

    setIsModalOpen(false);
    toast.success("Document signé avec succès!");
  };

  // const renderQuestionnaireField = (questionnaireId: string, field: SimpleQuestionnaireField) => {  // Hidden for now
  //   const value = questionnaireResponses[questionnaireId]?.[field.name] || '';
  //   
  //   switch (field.type) {
  //     case 'text':
  //       return (
  //         <Input
  //           value={value}
  //           onChange={(e) => handleQuestionnaireChange(questionnaireId, field.name, e.target.value)}
  //           placeholder={field.label}
  //         />
  //       );
  //     
  //     case 'textarea':
  //       return (
  //         <Textarea
  //           value={value}
  //           onChange={(e) => handleQuestionnaireChange(questionnaireId, field.name, e.target.value)}
  //           placeholder={field.label}
  //           rows={3}
  //         />
  //       );
  //     
  //     case 'select':
  //       return (
  //         <Select
  //           value={value}
  //           onValueChange={(val) => handleQuestionnaireChange(questionnaireId, field.name, val)}
  //         >
  //           <SelectTrigger>
  //             <SelectValue placeholder="Sélectionnez une option" />
  //           </SelectTrigger>
  //           <SelectContent>
  //             {field.options?.map(option => (
  //               <SelectItem key={option} value={option}>{option}</SelectItem>
  //             ))}
  //           </SelectContent>
  //         </Select>
  //       );
  //     
  //     case 'radio':
  //       return (
  //         <RadioGroup
  //           value={value}
  //           onValueChange={(val) => handleQuestionnaireChange(questionnaireId, field.name, val)}
  //         >
  //           {field.options?.map(option => (
  //             <div key={option} className="flex items-center space-x-2">
  //               <RadioGroupItem value={option} id={`${field.name}-${option}`} />
  //               <Label htmlFor={`${field.name}-${option}`}>{option}</Label>
  //             </div>
  //           ))}
  //         </RadioGroup>
  //       );
  //     
  //     case 'checkbox':
  //       return (
  //         <Checkbox
  //           checked={value}
  //           onCheckedChange={(checked) => handleQuestionnaireChange(questionnaireId, field.name, checked)}
  //         />
  //       );
  //     
  //     default:
  //       return null;
  //   }
  // };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="container mx-auto p-4 max-w-4xl">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Erreur</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const formatDate = (dateString: string | null | undefined) => {
      if (!dateString) return 'N/A';
      try {
          return new Date(dateString).toLocaleString('fr-FR');
      } catch (e) {
          return dateString;
      }
  };

  const documentsNeedingSignature = documents.filter(doc => 
    doc.document_type.startsWith('consentement') && doc.status !== 'signed'
  );

  const signedDocuments = documents.filter(doc => doc.status === 'signed');
  const otherDocuments = documents.filter(doc => 
    !doc.document_type.startsWith('consentement') || doc.status === 'signed'
  );

  return (
    <div className="container mx-auto p-4 max-w-4xl min-h-screen">
      <h1 className="text-3xl font-bold mb-6">Portail Patient</h1>
      
      {consultation && (
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>Consultation du {formatDate(consultation.date)}</CardTitle>
            <CardDescription>
              Patient: {consultation.patients?.name || 'Inconnu'}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {/* Documents needing signature - Priority section */}
      {documentsNeedingSignature.length > 0 && (
        <Card className="mb-8 border-orange-200 bg-orange-50">
          <CardHeader>
            <CardTitle className="text-orange-800">📝 Documents à signer</CardTitle>
            <CardDescription>Ces documents nécessitent votre signature</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {documentsNeedingSignature.map(doc => (
              <div key={doc.id} className="flex justify-between items-center p-3 bg-white rounded border border-orange-200">
                <div className="flex items-center">
                  <FileText className="h-5 w-5 mr-3 text-orange-600" />
                  <span className="font-medium">{doc.filename}</span>
                </div>
                <Button onClick={() => handleViewDocument(doc)} className="bg-orange-600 hover:bg-orange-700">
                  Voir et signer
                </Button>
              </div>
            ))}
          </CardContent>
           </Card>
      )}
      
      {/* Questionnaires */}
      {/* {questionnaires.length > 0 && ( // This block is commented out
        <div className="mb-8"> // This block is commented out
          <h2 className="text-2xl font-semibold mb-4">Questionnaires</h2> // This block is commented out
          <div className="space-y-6"> // This block is commented out
            {questionnaires.map(questionnaire => ( // This block is commented out
              <Card key={questionnaire.id} className={questionnaire.submitted ? "bg-green-50 border-green-200" : ""}> // This block is commented out
                <CardHeader> // This block is commented out
                  <CardTitle className="flex items-center justify-between"> // This block is commented out
                    {questionnaire.name} // This block is commented out
                    {questionnaire.submitted && ( // This block is commented out
                      <div className="flex items-center text-green-600"> // This block is commented out
                        <CheckCircle2 className="h-5 w-5 mr-1" /> // This block is commented out
                        <span className="text-sm">Soumis</span> // This block is commented out
                             </div>
                    )} // This block is commented out
                  </CardTitle> // This block is commented out
                  {questionnaire.description && ( // This block is commented out
                    <CardDescription>{questionnaire.description}</CardDescription> // This block is commented out
                         )} // This block is commented out
                      </CardHeader> // This block is commented out
                
                {!questionnaire.submitted && ( // This block is commented out
                  <CardContent> // This block is commented out
                    <div className="space-y-4"> // This block is commented out
                      {questionnaire.fields.map(field => ( // This block is commented out
                        <div key={field.name}> // This block is commented out
                          <Label className="text-sm font-medium"> // This block is commented out
                            {field.label} // This block is commented out
                            {field.required && <span className="text-red-500 ml-1">*</span>} // This block is commented out
                          </Label> // This block is commented out
                          <div className="mt-1"> // This block is commented out
                            {renderQuestionnaireField(questionnaire.id, field)} // This block is commented out
                                            </div> // This block is commented out
                                </div> // This block is commented out
                      ))} // This block is commented out
                      
                                    <Button  // This block is commented out
                        onClick={() => handleQuestionnaireSubmit(questionnaire.id)} // This block is commented out
                        disabled={isSubmitting[questionnaire.id]} // This block is commented out
                        className="w-full" // This block is commented out
                      > // This block is commented out
                        {isSubmitting[questionnaire.id] ? ( // This block is commented out
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" /> // This block is commented out
                        ) : ( // This block is commented out
                          <Send className="h-4 w-4 mr-2" /> // This block is commented out
                        )} // This block is commented out
                        Soumettre // This block is commented out
                                    </Button> // This block is commented out
                         </div> // This block is commented out
                      </CardContent> // This block is commented out
                )} // This block is commented out
                   </Card> // This block is commented out
            ))} // This block is commented out
          </div> // This block is commented out
          </div> // This block is commented out
      )} */}

      {/* Other documents */}
      {otherDocuments.length > 0 && (
        <div className="mb-8">
          <h2 className="text-2xl font-semibold mb-4">Documents</h2>
          <div className="space-y-3">
            {otherDocuments.map(doc => (
              <div key={doc.id} className="flex justify-between items-center p-3 border rounded bg-white">
                <div className="flex items-center">
                  <FileText className="h-5 w-5 mr-3 text-gray-600" />
      <div>
                    <span className="font-medium">{doc.filename}</span>
                    {doc.status === 'signed' && doc.signed_at && (
                      <div className="text-sm text-green-600">
                        Signé le {formatDate(doc.signed_at)}
                  </div>
                    )}
                  </div>
                </div>
                <Button variant="outline" onClick={() => handleViewDocument(doc)}>
                  Voir
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty states */}
      {documents.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            Aucun document ou questionnaire disponible pour cette consultation.
          </CardContent>
        </Card>
      )}

      <DocumentViewerModal 
        document={viewingDocument as any}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSigned={handleDocumentSigned}
      />
    </div>
  );
} 