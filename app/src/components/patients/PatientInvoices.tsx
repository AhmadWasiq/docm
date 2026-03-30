import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { BlurredDialog } from "@/components/ui/blurred-dialog";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, Download, FileText, Mail, Plus, Settings, Trash, Printer, X, Edit } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { useToast } from "@/hooks/use-toast";
import supabaseService, { Invoice, InvoiceItem, InvoiceSettings, InvoiceInsert } from "@/services/api/supabaseService";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { v4 as uuidv4 } from "uuid";
import { Skeleton } from "@/components/ui/skeleton";
import { ENV } from "@/lib/env";



// Define types only for local usage
interface InvoiceItemForm extends Partial<InvoiceItem> {
  id: string;
  description?: string;
  quantity?: number;
  unit_price?: number;
  tax_rate?: number;
  total?: number;
}

// Define a reusable InputField component
interface InputFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  textarea?: boolean;
  placeholder?: string;
}

const InputField = ({ label, value, onChange, type = "text", textarea = false, placeholder }: InputFieldProps) => {
  return (
    <div className="space-y-2">
      <Label htmlFor={label.replace(/\s+/g, '')}>{label}</Label>
      {textarea ? (
        <Textarea 
          id={label.replace(/\s+/g, '')} 
          value={value} 
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      ) : (
        <Input 
          id={label.replace(/\s+/g, '')} 
          type={type} 
          value={value} 
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      )}
    </div>
  );
};

interface PatientInvoicesProps {
  patientId: string;
  patientName: string;
  patientAddress: string | null;
  patientEmail: string | null;
}

export default function PatientInvoices({ patientId, patientName, patientAddress, patientEmail }: PatientInvoicesProps) {
  const { toast } = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isNewInvoiceDialogOpen, setIsNewInvoiceDialogOpen] = useState(false);
  const [isSettingsDialogOpen, setIsSettingsDialogOpen] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  const [statusChangeInvoiceId, setStatusChangeInvoiceId] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [invoiceToEdit, setInvoiceToEdit] = useState<Invoice | null>(null);
  const [isUpdatingInvoice, setIsUpdatingInvoice] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [invoiceToDelete, setInvoiceToDelete] = useState<Invoice | null>(null);
  
  // Form states for new invoice - use InvoiceItemForm type
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItemForm[]>([
    { id: "1", description: "", quantity: 1, unit_price: 0, tax_rate: 20, total: 0 }
  ]);
  const [issueDate, setIssueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [dueDate, setDueDate] = useState(format(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd'));
  const [deliveryDate, setDeliveryDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [paymentTerms, setPaymentTerms] = useState<string>("Paiement immédiat");
  const [notes, setNotes] = useState<string>("");
  const [taxRate, setTaxRate] = useState<number>(20);
  const [operationType, setOperationType] = useState<string>("");
  const [availableOperationTypes, setAvailableOperationTypes] = useState<string[]>([]);
  
  // Settings states
  type ExtendedInvoiceSettings = Partial<InvoiceSettings> & { payment_terms_options?: string[] | string };
  const [invoiceSettings, setInvoiceSettings] = useState<ExtendedInvoiceSettings>({
    payment_terms: "Paiement immédiat",
    tax_rate: 20,
    custom_fields: [],
    notes: "",
    clinic_name: "",
    doctor_name: "",
    clinic_address: "",
    clinic_phone: "",
    clinic_email: "",
    clinic_website: "",
    operation_types: [],
    footer_text: "Merci pour votre confiance"
  });
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [newOperationType, setNewOperationType] = useState<string>("");
  const [newPaymentTerm, setNewPaymentTerm] = useState<string>("");
  
  // Calculate totals
  const calculateTotals = (items: InvoiceItemForm[]) => {
    return items.reduce(
      (acc: { subtotal: number, taxAmount: number, total: number }, item) => {
        const itemTotal = (item.quantity || 0) * (item.unit_price || 0);
        // Calculate net price by removing the tax
        const netPrice = itemTotal / (1 + (item.tax_rate || 0) / 100);
        const itemTaxAmount = itemTotal - netPrice;
        
        return {
          subtotal: acc.subtotal + netPrice,
          taxAmount: acc.taxAmount + itemTaxAmount,
          total: acc.total + itemTotal
        };
      },
      { subtotal: 0, taxAmount: 0, total: 0 }
    );
  };

  // Update item totals when quantity or price changes
  const updateItemTotal = (index: number, field: 'quantity' | 'unit_price' | 'tax_rate', value: number) => {
    const updatedItems = [...invoiceItems];
    updatedItems[index] = { ...updatedItems[index], [field]: value };
    
    // Calculate item total from price with VAT included
    const quantity = updatedItems[index].quantity || 0;
    const unitPrice = updatedItems[index].unit_price || 0;
    // Total is simply quantity times unit price (VAT included)
    updatedItems[index].total = quantity * unitPrice;
    
    setInvoiceItems(updatedItems);
  };

  // Add new item to invoice
  const addInvoiceItem = () => {
    setInvoiceItems([
      ...invoiceItems,
      { 
        id: (invoiceItems.length + 1).toString(), 
        description: "", 
        quantity: 1, 
        unit_price: 0, 
        tax_rate: taxRate, 
        total: 0 
      }
    ]);
  };

  // Remove item from invoice
  const removeInvoiceItem = (index: number) => {
    const updatedItems = [...invoiceItems];
    updatedItems.splice(index, 1);
    setInvoiceItems(updatedItems);
  };

  // Fetch invoices for the patient
  useEffect(() => {
    const fetchInvoices = async () => {
      try {
        setIsLoading(true);
        // Get invoices from API
        const invoicesData = await supabaseService.getInvoicesByPatient(patientId);
        
        // Use type casting to ensure TypeScript is happy
        setInvoices(invoicesData as Invoice[]);
      } catch (error) {
        console.error("Error fetching invoices:", error);
        toast({
          title: "Erreur",
          description: "Impossible de charger les factures du patient.",
          variant: "destructive"
        });
      } finally {
        setIsLoading(false);
      }
    };

    const fetchInvoiceSettings = async () => {
      try {
        const settings = await supabaseService.getInvoiceSettings();
        if (settings) {
          setInvoiceSettings(settings);
          setPaymentTerms(settings.payment_terms || "Paiement immédiat");
          setTaxRate(settings.tax_rate || 20);
          setNotes(settings.notes || "");
          
          // Handle operation types properly - ensure it's an array
          let typesArray: string[] = [];
          if (settings.operation_types) {
            if (Array.isArray(settings.operation_types)) {
              typesArray = settings.operation_types.map(t => String(t));
            } else if (typeof settings.operation_types === 'string') {
              try {
                // Try to parse if it's a JSON string
                const parsed = JSON.parse(settings.operation_types);
                typesArray = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
              } catch {
                // If not valid JSON, treat as a single item
                typesArray = [String(settings.operation_types)];
              }
            }
          }
          
          setAvailableOperationTypes(typesArray);
          
          // Set default operation type if available
          if (typesArray.length > 0) {
            setOperationType(String(typesArray[0]));
          } else {
            // Set a default operation type
            setOperationType("default");
          }
          
          // Extract payment_terms_options from custom_fields
          let paymentTermsArray: string[] = [];
          
          // Check if custom_fields exists and contains payment_terms_options
          if (settings.custom_fields) {
            // Handle different types of custom_fields
            let customFieldsObj: Record<string, any> = {};
            
            if (typeof settings.custom_fields === 'string') {
              try {
                customFieldsObj = JSON.parse(settings.custom_fields);
              } catch (e) {
                console.error("Error parsing custom_fields:", e);
                customFieldsObj = {};
              }
            } else if (typeof settings.custom_fields === 'object' && settings.custom_fields !== null) {
              customFieldsObj = settings.custom_fields as Record<string, any>;
            }
            
            // Now extract payment_terms_options if it exists
            if (customFieldsObj.payment_terms_options) {
              const options = customFieldsObj.payment_terms_options;
              if (Array.isArray(options)) {
                paymentTermsArray = options.map(t => String(t));
              }
            }
          }
          
          // If no payment terms options, create default ones
          if (paymentTermsArray.length === 0) {
            paymentTermsArray = ["Paiement immédiat", "Paiement à 30 jours", "Paiement à 60 jours"];
          }
          
          // Store the payment terms options in state
          setInvoiceSettings(prev => ({
            ...prev,
            payment_terms_options: paymentTermsArray
          }));
        }
      } catch (error) {
        console.error("Error fetching invoice settings:", error);
      }
    };

    // Check for default invoice email template and create if not exists
    const checkDefaultEmailTemplate = async () => {
      try {
        // Try to get the template by name
        const template = await supabaseService.getEmailTemplateByName("Facture");
        
        if (!template) {
          console.log("Creating default invoice email template...");
          
          // Create a default template for invoices
          await supabaseService.createEmailTemplate({
            name: "Facture",
            subject: "Facture {{invoiceNumber}} - {{patientName}}",
            body: `
            <html>
              <body>
                <p>Bonjour {{patientName}},</p>
                <p>Nous espérons que vous allez bien.</p>
                <p>Veuillez trouver ci-joint votre facture n° {{invoiceNumber}} datée du {{invoiceDate}} pour un montant total de {{invoiceAmount}}.</p>
                <p>Pour toute question concernant cette facture ou votre traitement, n'hésitez pas à nous contacter.</p>
                <p>Nous vous remercions de votre confiance.</p>
                <p>Cordialement,</p>
                <p>Votre praticien</p>
              </body>
            </html>
            `
          });
          
          console.log("Default invoice email template created successfully.");
        }
      } catch (error) {
        console.error("Error checking/creating default email template:", error);
      }
    };

    fetchInvoices();
    fetchInvoiceSettings();
    checkDefaultEmailTemplate();
  }, [patientId]);

  // Create a new invoice
  const handleCreateInvoice = async () => {
    try {
      const { subtotal, taxAmount, total } = calculateTotals(invoiceItems);
      
      // Get current user ID
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("User not authenticated");
      
      // Ensure all items have required fields
      const completeItems = invoiceItems.map(item => ({
        id: item.id || uuidv4(), // Generate ID if missing
        description: item.description || '',
        quantity: item.quantity || 0,
        unit_price: item.unit_price || 0, // This is the price including VAT
        tax_rate: item.tax_rate || 0,
        total: (item.quantity || 0) * (item.unit_price || 0) // Total with VAT
      }));
      
      const newInvoice: InvoiceInsert = {
        patient_id: patientId,
        issue_date: issueDate,
        due_date: dueDate,
        delivery_date: deliveryDate,
        subtotal: subtotal, // Net amount (HT)
        tax_rate: taxRate,
        tax_amount: taxAmount,
        total_amount: total, // Total with VAT (TTC)
        payment_terms: paymentTerms,
        notes: notes,
        items: completeItems,
        user_id: user.id,
        operation_type: operationType,
        invoice_number: await supabaseService.generateInvoiceNumber()
      };
      
      // Create the invoice and get the newly created invoice data
      const createdInvoice = await supabaseService.createInvoice(newInvoice);
      
      toast({
        title: "Succès",
        description: "La facture a été créée avec succès.",
      });
      
      // Reset form and close dialog
      setInvoiceItems([
        { id: "1", description: "", quantity: 1, unit_price: 0, tax_rate: taxRate }
      ]);
      setIssueDate(new Date().toISOString().split('T')[0]);
      setDueDate(new Date().toISOString().split('T')[0]);
      setDeliveryDate("");
      setIsNewInvoiceDialogOpen(false);
      
      // Update invoices list to include the new invoice immediately
      setInvoices(prevInvoices => [...prevInvoices, createdInvoice]);
      
      // Store the new invoice as the selected invoice before opening the view
      setSelectedInvoice(createdInvoice);
      
      // Refresh invoices list from database (in the background)
      supabaseService.getInvoicesByPatient(patientId).then(updatedInvoices => {
        setInvoices(updatedInvoices as Invoice[]);
      });
      
      // Automatically view the newly created invoice after a short delay
      setTimeout(() => {
        handleViewInvoice(createdInvoice);
      }, 500);
      
    } catch (error) {
      console.error("Error creating invoice:", error);
      toast({
        title: "Erreur",
        description: "Impossible de créer la facture.",
        variant: "destructive"
      });
    }
  };

  // Update an existing invoice
  const handleUpdateInvoice = async () => {
    if (!invoiceToEdit) return;
    
    try {
      setIsUpdatingInvoice(true);
      const { subtotal, taxAmount, total } = calculateTotals(invoiceItems);
      
      // Ensure all items have required fields
      const completeItems = invoiceItems.map(item => ({
        id: item.id || uuidv4(), // Generate ID if missing
        description: item.description || '',
        quantity: item.quantity || 0,
        unit_price: item.unit_price || 0, // This is the price including VAT
        tax_rate: item.tax_rate || 0,
        total: (item.quantity || 0) * (item.unit_price || 0) // Total with VAT
      }));
      
      const updatedInvoice: Partial<InvoiceInsert> = {
        issue_date: issueDate,
        due_date: dueDate,
        delivery_date: deliveryDate,
        subtotal: subtotal, // Net amount (HT)
        tax_rate: taxRate,
        tax_amount: taxAmount,
        total_amount: total, // Total with VAT (TTC)
        payment_terms: paymentTerms,
        notes: notes,
        items: completeItems,
        operation_type: operationType,
      };
      
      // Update the invoice
      await supabaseService.updateInvoice(invoiceToEdit.id, updatedInvoice);
      
      toast({
        title: "Succès",
        description: "La facture a été mise à jour avec succès.",
      });
      
      // Reset form and close dialog
      resetInvoiceForm();
      setIsNewInvoiceDialogOpen(false);
      setIsEditMode(false);
      setInvoiceToEdit(null);
      
      // Refresh invoices list
      const updatedInvoices = await supabaseService.getInvoicesByPatient(patientId);
      setInvoices(updatedInvoices as Invoice[]);
      
    } catch (error) {
      console.error("Error updating invoice:", error);
      toast({
        title: "Erreur",
        description: "Impossible de mettre à jour la facture.",
        variant: "destructive"
      });
    } finally {
      setIsUpdatingInvoice(false);
    }
  };
  
  // Reset invoice form to defaults
  const resetInvoiceForm = () => {
    setInvoiceItems([
      { id: "1", description: "", quantity: 1, unit_price: 0, tax_rate: taxRate }
    ]);
    setIssueDate(new Date().toISOString().split('T')[0]);
    setDueDate(new Date().toISOString().split('T')[0]);
    setDeliveryDate("");
    setNotes("");
    setOperationType("");
  };
  
  // Load invoice data for editing
  const handleEditInvoice = (invoice: Invoice) => {
    try {
      setInvoiceToEdit(invoice);
      setIsEditMode(true);
      
      // Convert string dates to expected format
      setIssueDate(invoice.issue_date ? format(new Date(invoice.issue_date), 'yyyy-MM-dd') : '');
      setDueDate(invoice.due_date ? format(new Date(invoice.due_date), 'yyyy-MM-dd') : '');
      setDeliveryDate(invoice.delivery_date ? format(new Date(invoice.delivery_date), 'yyyy-MM-dd') : '');
      
      // Set other invoice fields
      setPaymentTerms(invoice.payment_terms || '');
      setNotes(invoice.notes || '');
      setTaxRate(invoice.tax_rate || 20);
      setOperationType(invoice.operation_type || '');
      
      // Parse invoice items
      let items = [];
      if (invoice.items) {
        if (typeof invoice.items === 'string') {
          try {
            items = JSON.parse(invoice.items);
          } catch (e) {
            console.error('Error parsing invoice items:', e);
            items = [];
          }
        } else if (Array.isArray(invoice.items)) {
          items = invoice.items;
        }
      }
      
      // Format items for the form
      if (items.length > 0) {
        const formattedItems = items.map((item: any) => ({
          id: item.id || uuidv4(),
          description: item.description || '',
          quantity: item.quantity || 0,
          unit_price: item.unit_price || 0,
          tax_rate: item.tax_rate || taxRate,
          total: (item.quantity || 0) * (item.unit_price || 0)
        }));
        setInvoiceItems(formattedItems);
      } else {
        // If no items, add a default empty one
        setInvoiceItems([
          { id: "1", description: "", quantity: 1, unit_price: 0, tax_rate: taxRate, total: 0 }
        ]);
      }
      
      // Open the dialog
      setIsNewInvoiceDialogOpen(true);
      
    } catch (error) {
      console.error("Error loading invoice for edit:", error);
      toast({
        title: "Erreur",
        description: "Impossible de charger la facture pour modification.",
        variant: "destructive"
      });
    }
  };

  // Save invoice settings
  const handleSaveSettings = async () => {
    try {
      // Process operation_types to ensure it's in the correct format
      let updatedOperationTypes: string[] = [];
      
      if (invoiceSettings.operation_types) {
        if (Array.isArray(invoiceSettings.operation_types)) {
          updatedOperationTypes = [...invoiceSettings.operation_types.map(t => String(t))];
        } else if (typeof invoiceSettings.operation_types === 'string') {
          try {
            const parsed = JSON.parse(invoiceSettings.operation_types as string);
            updatedOperationTypes = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
          } catch {
            updatedOperationTypes = [String(invoiceSettings.operation_types)];
          }
        }
      }
      
      if (newOperationType && !updatedOperationTypes.includes(newOperationType)) {
        updatedOperationTypes.push(newOperationType);
        setNewOperationType("");
      }
      
      // Process payment_terms_options to ensure it's in the correct format
      let updatedPaymentTerms: string[] = [];
      
      if (invoiceSettings.payment_terms_options) {
        if (Array.isArray(invoiceSettings.payment_terms_options)) {
          updatedPaymentTerms = [...invoiceSettings.payment_terms_options.map(t => String(t))];
        } else if (typeof invoiceSettings.payment_terms_options === 'string') {
          try {
            const parsed = JSON.parse(invoiceSettings.payment_terms_options as string);
            updatedPaymentTerms = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
          } catch {
            updatedPaymentTerms = [String(invoiceSettings.payment_terms_options)];
          }
        }
      }
      
      if (newPaymentTerm && !updatedPaymentTerms.includes(newPaymentTerm)) {
        updatedPaymentTerms.push(newPaymentTerm);
        setNewPaymentTerm("");
      }
      
      // Create or update custom_fields to include payment_terms_options
      let customFieldsObj: Record<string, any> = {};
      
      if (invoiceSettings.custom_fields) {
        if (typeof invoiceSettings.custom_fields === 'string') {
          try {
            customFieldsObj = JSON.parse(invoiceSettings.custom_fields);
          } catch (e) {
            console.error("Error parsing custom_fields:", e);
            customFieldsObj = {};
          }
        } else if (typeof invoiceSettings.custom_fields === 'object' && invoiceSettings.custom_fields !== null) {
          customFieldsObj = { ...invoiceSettings.custom_fields as Record<string, any> };
        }
      }
      
      customFieldsObj.payment_terms_options = updatedPaymentTerms;
      
      // Prepare the settings object from the current state
      const settingsUpdatePayload: Partial<InvoiceSettings> = {
        clinic_name: invoiceSettings.clinic_name,
        doctor_name: invoiceSettings.doctor_name,
        clinic_address: invoiceSettings.clinic_address,
        clinic_phone: invoiceSettings.clinic_phone,
        clinic_email: invoiceSettings.clinic_email,
        clinic_website: invoiceSettings.clinic_website,
        payment_terms: invoiceSettings.payment_terms,
        tax_rate: invoiceSettings.tax_rate,
        custom_fields: customFieldsObj,
        notes: invoiceSettings.notes,
        footer_text: invoiceSettings.footer_text,
        siret_number: invoiceSettings.siret_number,
        rpps_number: invoiceSettings.rpps_number,
        vat_number: invoiceSettings.vat_number,
        bank_account: invoiceSettings.bank_account,
        // Ensure array is properly converted to JSON for the database
        operation_types: updatedOperationTypes.length > 0 ? updatedOperationTypes : []
        // payment_terms_options is now stored in custom_fields
      };

      let newLogoUploaded = false;
      // If a new logo was uploaded, process it first
      if (logoFile) {
        try {
          // Upload the logo and get the public URL
          // uploadInvoiceLogo also saves the logo_path to the database.
          const logoUrl = await supabaseService.uploadInvoiceLogo(logoFile);
          
          setLogoPreview(logoUrl);
          setLogoFile(null);
          newLogoUploaded = true;
        } catch (logoError) {
          console.error("Error uploading logo:", logoError);
          toast({
            title: "Avertissement",
            description: "Impossible de télécharger le logo, mais les autres paramètres seront enregistrés.",
            variant: "destructive"
          });
        }
      }

      // If no new logo was uploaded, and there's an existing logo_path in state,
      // ensure it's part of the payload to be saved
      if (!newLogoUploaded && invoiceSettings.hasOwnProperty('logo_path')) {
        settingsUpdatePayload.logo_path = invoiceSettings.logo_path;
      }
      
      await supabaseService.saveInvoiceSettings(settingsUpdatePayload);
      
      toast({
        title: "Succès",
        description: "Les paramètres de facturation ont été enregistrés.",
      });
      
      setIsSettingsDialogOpen(false);
      setAvailableOperationTypes(updatedOperationTypes);
    } catch (error) {
      console.error("Error saving invoice settings:", error);
      toast({
        title: "Erreur",
        description: "Impossible d'enregistrer les paramètres de facturation.",
        variant: "destructive"
      });
    }
  };

  // Handle logo upload
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setLogoFile(file);
      
      // Preview the logo
      const reader = new FileReader();
      reader.onload = (event) => {
        setLogoPreview(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  // Remove an operation type
  const handleRemoveOperationType = (typeToRemove: string) => {
    let currentTypes: string[] = [];
    
    if (invoiceSettings.operation_types) {
      if (Array.isArray(invoiceSettings.operation_types)) {
        currentTypes = [...invoiceSettings.operation_types.map(t => String(t))];
      } else if (typeof invoiceSettings.operation_types === 'string') {
        try {
          const parsed = JSON.parse(invoiceSettings.operation_types as string);
          currentTypes = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
        } catch {
          currentTypes = [String(invoiceSettings.operation_types)];
        }
      }
    }
    
    const updatedTypes = currentTypes.filter(type => type !== typeToRemove);
    
    setInvoiceSettings({
      ...invoiceSettings,
      operation_types: updatedTypes
    });
  };

  // Remove a payment term
  const handleRemovePaymentTerm = (termToRemove: string) => {
    let currentTerms: string[] = [];
    
    if (invoiceSettings.payment_terms_options) {
      if (Array.isArray(invoiceSettings.payment_terms_options)) {
        currentTerms = [...invoiceSettings.payment_terms_options.map(t => String(t))];
      } else if (typeof invoiceSettings.payment_terms_options === 'string') {
        try {
          const parsed = JSON.parse(invoiceSettings.payment_terms_options as string);
          currentTerms = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
        } catch {
          currentTerms = [String(invoiceSettings.payment_terms_options)];
        }
      }
    }
    
    const updatedTerms = currentTerms.filter(term => term !== termToRemove);
    
    setInvoiceSettings({
      ...invoiceSettings,
      payment_terms_options: updatedTerms
    });
  };

  // Generate a print-ready view and print
  const handlePrint = async (invoice: Invoice) => {
    try {
      setIsGeneratingPdf(true);
      setSelectedInvoice(invoice);
      
      // Get the HTML content
      const htmlContent = await supabaseService.generateInvoicePdf(invoice.id);
      
      // Get current theme CSS variables to apply to the print window
      const root = document.documentElement;
      const computedStyle = getComputedStyle(root);
      
      // Build a string of CSS variables from the current theme
      let themeVars = '';
      [
        '--background', '--foreground', '--card', '--card-foreground', '--popover', '--popover-foreground',
        '--primary', '--primary-foreground', '--secondary', '--secondary-foreground', '--muted', '--muted-foreground',
        '--accent', '--accent-foreground', '--destructive', '--destructive-foreground', '--border', '--input', '--ring',
        '--sidebar-background', '--sidebar-foreground'
      ].forEach(varName => {
        const value = computedStyle.getPropertyValue(varName).trim();
        if (value) {
          themeVars += `${varName}: ${value};\n`;
        }
      });
      
      // Create a new window for printing
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        throw new Error("Impossible d'ouvrir la fenêtre d'impression. Veuillez vérifier vos paramètres de bloqueur de fenêtres pop-up.");
      }
      
      // Add base styles to ensure proper CSS rendering
      const printContent = `
        <!DOCTYPE html>
        <html lang="fr">
        <head>
          <meta charset="UTF-8">
          <title>Facture ${invoice.invoice_number || ''}</title>
          <style>
            @page {
              size: A4;
              margin: 0;
            }
            :root {
              ${themeVars}
              --radius: 0.5rem;
            }
            body {
              margin: 0;
              padding: 0;
              font-family: 'Helvetica', 'Arial', sans-serif;
              background-color: white;
            }
            .page {
              width: 210mm;
              min-height: 297mm;
              padding: 20mm;
              margin: 0 auto;
              background: white;
            }
            .print-actions {
              position: fixed;
              top: 20px;
              right: 20px;
              display: flex;
              gap: 10px;
              z-index: 1000;
            }
            .print-actions button {
              height: 38px;
              padding: 0 16px;
              font-size: 14px;
              font-weight: 500;
              border-radius: var(--radius);
              transition: all 0.2s ease;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              line-height: 1;
              box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
              cursor: pointer;
            }
            .print-actions button:hover {
              background-color: hsl(var(--accent));
              color: hsl(var(--accent-foreground));
              box-shadow: 0 3px 6px rgba(0, 0, 0, 0.1);
            }
            @media print {
              body { 
                margin: 0; 
                padding: 0; 
              }
              .page { 
                margin: 0; 
                padding: 20mm; 
                box-shadow: none; 
              }
              .print-actions { 
                display: none; 
              }
            }
          </style>
          <script>
            // Apply theme based on parent window
            function applyTheme() {
              try {
                // Check if 'dark' class exists on parent's HTML element
                if (window.opener && window.opener.document.documentElement.classList.contains('dark')) {
                  document.documentElement.classList.add('dark-theme');
                }
                
                // Copy CSS variables from parent window
                if (window.opener) {
                  const parentRoot = window.opener.document.documentElement;
                  const parentStyle = window.getComputedStyle(parentRoot);
                  const thisRoot = document.documentElement;
                  
                  [
                    '--background', '--foreground', '--card', '--card-foreground', '--popover', '--popover-foreground',
                    '--primary', '--primary-foreground', '--secondary', '--secondary-foreground', '--muted', '--muted-foreground',
                    '--accent', '--accent-foreground', '--destructive', '--destructive-foreground', '--border', '--input', '--ring',
                    '--sidebar-background', '--sidebar-foreground'
                  ].forEach(varName => {
                    const value = parentStyle.getPropertyValue(varName).trim();
                    if (value) {
                      thisRoot.style.setProperty(varName, value);
                    }
                  });
                }
              } catch (e) {
                console.error('Error while applying theme:', e);
              }
            }
            
            // Apply theme when the window loads
            window.addEventListener('DOMContentLoaded', applyTheme);
          </script>
        </head>
        <body>
          <div class="print-actions">
            <button onclick="window.print()" style="background-color: hsl(var(--primary)); color: hsl(var(--primary-foreground)); border: 1px solid transparent;">Imprimer</button>
            <button onclick="window.close()" style="background-color: transparent; color: hsl(var(--foreground)); border: 1px solid hsl(var(--border));">Fermer</button>
          </div>
          ${htmlContent}
        </body>
        </html>
      `;
      
      // Write the content to the new window
      printWindow.document.open();
      printWindow.document.write(printContent);
      printWindow.document.close();
      
      // Print automatically after the content is fully loaded
      printWindow.onload = () => {
        if (printWindow) {
          printWindow.focus();
          
          // Auto-print for new invoices
          if (!invoice.storage_path) {
            setTimeout(() => printWindow.print(), 500);
          }
          
          setIsGeneratingPdf(false);
          setSelectedInvoice(null);
          
          toast({
            title: "Succès",
            description: "Document préparé avec succès."
          });
        }
      };
      
      // Fallback if onload doesn't fire
      setTimeout(() => {
        setIsGeneratingPdf(false);
        setSelectedInvoice(null);
      }, 2000);
    } catch (error) {
      console.error("Error printing invoice:", error);
      setIsGeneratingPdf(false);
      setSelectedInvoice(null);
      toast({
        title: "Erreur",
        description: typeof error === 'string' ? error : "Impossible d'imprimer la facture.",
        variant: "destructive"
      });
    }
  };

  // Use the print function for PDF generation too
  const handleGeneratePdf = handlePrint;

  // View invoice HTML
  const handleViewInvoice = async (invoice: Invoice) => {
    try {
      setIsLoading(true);
      setSelectedInvoice(invoice); // Store the currently viewed invoice
      
      // Get invoice HTML content
      const htmlContent = await supabaseService.generateInvoicePdf(invoice.id);
      
      // Get current theme CSS variables to apply to the new window
      const root = document.documentElement;
      const computedStyle = getComputedStyle(root);
      
      // Build a string of CSS variables from the current theme
      let themeVars = '';
      [
        '--background', '--foreground', '--card', '--card-foreground', '--popover', '--popover-foreground',
        '--primary', '--primary-foreground', '--secondary', '--secondary-foreground', '--muted', '--muted-foreground',
        '--accent', '--accent-foreground', '--destructive', '--destructive-foreground', '--border', '--input', '--ring',
        '--sidebar-background', '--sidebar-foreground'
      ].forEach(varName => {
        const value = computedStyle.getPropertyValue(varName).trim();
        if (value) {
          themeVars += `${varName}: ${value};\n`;
        }
      });
      
      // Add base styles to ensure proper CSS rendering
      const viewContent = `
        <!DOCTYPE html>
        <html lang="fr">
        <head>
          <meta charset="UTF-8">
          <title>Facture ${invoice.invoice_number || ''}</title>
          <style>
            @page {
              size: A4;
              margin: 0;
            }
            :root {
              ${themeVars}
              --radius: 0.5rem;
            }
            
            .dark-theme {
              --background: #020817;
              --foreground: #f8fafc;
              --primary: #38bdf8;
              --primary-foreground: #020817;
              --secondary: #0f172a;
              --secondary-foreground: #f8fafc;
              --destructive: #dc2626;
              --destructive-foreground: #f8fafc;
              --accent: #1e293b;
              --accent-foreground: #f8fafc;
              --border: #1e293b;
              --input: #1e293b;
              --ring: #38bdf8;
            }
            
            body {
              margin: 0;
              padding: 0;
              font-family: 'Helvetica', 'Arial', sans-serif;
              background-color: white;
            }
            .page {
              width: 210mm;
              min-height: 297mm;
              padding: 20mm;
              margin: 0 auto;
              background: white;
            }
            .view-actions {
              position: fixed;
              top: 20px;
              right: 20px;
              display: flex;
              gap: 10px;
              z-index: 1000;
            }
            .view-actions button {
              height: 38px;
              padding: 0 16px;
              font-size: 14px;
              font-weight: 500;
              border-radius: var(--radius);
              transition: all 0.2s ease;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              line-height: 1;
              box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
              cursor: pointer;
            }
            .view-actions button:active {
              transform: translateY(1px);
            }
            .view-actions button:focus {
              outline: 2px solid var(--ring);
              outline-offset: 2px;
            }
            .view-actions button:disabled {
              opacity: 0.5;
              cursor: not-allowed;
            }
            .view-actions button.default {
              background-color: hsl(var(--primary));
              color: hsl(var(--primary-foreground));
              border: 1px solid transparent;
            }
            .view-actions button.default:hover {
              background-color: hsl(var(--primary) / 0.9);
              box-shadow: 0 3px 6px rgba(0, 0, 0, 0.1);
            }
            .view-actions button.outline {
              background-color: transparent;
              color: hsl(var(--foreground));
              border: 1px solid hsl(var(--border));
            }
            .view-actions button.outline:hover {
              background-color: hsl(var(--accent));
              color: hsl(var(--accent-foreground));
              box-shadow: 0 3px 6px rgba(0, 0, 0, 0.1);
            }
            .spinner {
              display: inline-block;
              width: 16px;
              height: 16px;
              border: 2px solid rgba(255,255,255,0.3);
              border-radius: 50%;
              border-top-color: hsl(var(--primary-foreground));
              animation: spin 1s linear infinite;
              margin-right: 8px;
              vertical-align: middle;
            }
            @keyframes spin {
              to { transform: rotate(360deg); }
            }
            @media print {
              body { 
                margin: 0; 
                padding: 0; 
              }
              .page { 
                margin: 0; 
                padding: 20mm; 
                box-shadow: none; 
              }
              .view-actions { 
                display: none; 
              }
            }
          </style>
          <script>
            // Store invoice ID as a global variable
            const INVOICE_ID = "${invoice.id}";
            // Also store it in localStorage as a backup method
            localStorage.setItem('currentInvoiceId', "${invoice.id}");
            
            // Apply theme based on parent window
            function applyTheme() {
              try {
                // Check if 'dark' class exists on parent's HTML element
                if (window.opener && window.opener.document.documentElement.classList.contains('dark')) {
                  document.documentElement.classList.add('dark-theme');
                }
                
                // Copy CSS variables from parent window
                if (window.opener) {
                  const parentRoot = window.opener.document.documentElement;
                  const parentStyle = window.getComputedStyle(parentRoot);
                  const thisRoot = document.documentElement;
                  
                  [
                    '--background', '--foreground', '--card', '--card-foreground', '--popover', '--popover-foreground',
                    '--primary', '--primary-foreground', '--secondary', '--secondary-foreground', '--muted', '--muted-foreground',
                    '--accent', '--accent-foreground', '--destructive', '--destructive-foreground', '--border', '--input', '--ring',
                    '--sidebar-background', '--sidebar-foreground'
                  ].forEach(varName => {
                    const value = parentStyle.getPropertyValue(varName).trim();
                    if (value) {
                      thisRoot.style.setProperty(varName, value);
                    }
                  });
                }
              } catch (e) {
                console.error('Error while applying theme:', e);
              }
            }
            
            // Function to send email with the invoice
            async function sendInvoiceEmail() {
              try {
                const emailButton = document.getElementById('emailButton');
                
                // Disable button and show loading state - Fixed email button
                emailButton.disabled = true;
                emailButton.innerHTML = '<span class="spinner"></span>Envoi en cours...';
                
                // Get invoice ID from global variable or localStorage as fallback
                const invoiceIdToSend = INVOICE_ID || localStorage.getItem('currentInvoiceId');
                console.log("Sending email for invoice ID:", invoiceIdToSend);
                
                // Send message to parent window to handle email sending
                window.opener.postMessage({ 
                  type: 'sendInvoiceEmail', 
                  invoiceId: invoiceIdToSend
                }, '*');
                
                // Listen for response from parent window
                window.addEventListener('message', function(event) {
                  if (event.data.type === 'emailSendResult') {
                    if (event.data.success) {
                      emailButton.innerHTML = 'Envoyé avec succès';
                      setTimeout(() => {
                        emailButton.innerHTML = 'Envoyé par Email';
                        emailButton.disabled = false;
                      }, 3000);
                    } else {
                      emailButton.innerHTML = 'Échec de l\\'envoi';
                      setTimeout(() => {
                        emailButton.innerHTML = 'Envoyé par Email';
                        emailButton.disabled = false;
                      }, 3000);
                    }
                  }
                });
              } catch (error) {
                console.error('Error sending email:', error);
                emailButton.innerHTML = 'Échec de l\\'envoi';
                setTimeout(() => {
                  emailButton.innerHTML = 'Envoyé par Email';
                  emailButton.disabled = false;
                }, 3000);
              }
            }
            
            // Apply theme when the window loads
            window.addEventListener('DOMContentLoaded', applyTheme);
          </script>
        </head>
        <body>
          <div class="view-actions">
            <button class="default" id="emailButton" onclick="sendInvoiceEmail()">Envoyé par Email</button>
            <button class="default" onclick="window.print()">Imprimer</button>
            <button class="outline" onclick="window.close()">Fermer</button>
          </div>
          ${htmlContent}
        </body>
        </html>
      `;
      
      // Open new window with invoice HTML content
      const newWindow = window.open("", "_blank");
      if (!newWindow) {
        throw new Error("Impossible d'ouvrir une nouvelle fenêtre.");
      }
      
      newWindow.document.write(viewContent);
      newWindow.document.close();
      
      // Add event listener for message from the invoice view window
      const messageHandler = async (event) => {
        // Check if the message is for sending an invoice email
        if (event.data && event.data.type === 'sendInvoiceEmail') {
          try {
            const invoiceId = event.data.invoiceId;
            console.log("Received invoiceId from view:", invoiceId);
            console.log("Available invoices:", invoices.map(inv => inv.id));
            console.log("Selected invoice:", selectedInvoice?.id);
            
            // First try to find the invoice in our list
            let invoiceToSend = invoices.find(inv => inv.id === invoiceId);
            
            // If not found in list, check if it matches the selectedInvoice
            if (!invoiceToSend && selectedInvoice && selectedInvoice.id === invoiceId) {
              console.log("Using selectedInvoice instead of searching in invoices array");
              invoiceToSend = selectedInvoice;
            }
            
            // If still not found, try to fetch it directly from the database
            if (!invoiceToSend) {
              console.log(`Invoice not found in local state, fetching from database: ${invoiceId}`);
              try {
                // Use the appropriate function based on the supabaseService API
                // First attempt to get it from the invoices for the current patient
                const refreshedInvoices = await supabaseService.getInvoicesByPatient(patientId);
                const fetchedInvoice = refreshedInvoices.find(inv => inv.id === invoiceId);
                
                if (fetchedInvoice) {
                  console.log("Successfully fetched invoice from refreshed invoices list");
                  invoiceToSend = fetchedInvoice;
                  
                  // Update our local state with all refreshed invoices
                  setInvoices(refreshedInvoices);
                }
              } catch (fetchError) {
                console.error("Error fetching invoice:", fetchError);
              }
            }
            
            if (!invoiceToSend) {
              console.error(`Invoice not found with ID: ${invoiceId}`);
              throw new Error("Invoice not found");
            }
            
            // Send the email using our existing function
            await handleSendEmail(invoiceToSend);
            
            // Send success message back to the invoice view window
            if (event.source && 'postMessage' in event.source) {
              (event.source as Window).postMessage({
                type: 'emailSendResult',
                success: true
              }, '*');
            }
          } catch (error) {
            console.error("Error sending email from view:", error);
            // Send error message back to the invoice view window
            if (event.source && 'postMessage' in event.source) {
              (event.source as Window).postMessage({
                type: 'emailSendResult',
                success: false
              }, '*');
            }
          }
        }
      };
      
      // Remove any existing message listeners to avoid duplicates
      window.removeEventListener('message', messageHandler);
      // Add the event listener
      window.addEventListener('message', messageHandler);
    } catch (error) {
      console.error("Error viewing invoice:", error);
      toast({
        title: "Erreur",
        description: "Impossible d'afficher la facture.",
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Send invoice by email
  const handleSendEmail = async (invoice: Invoice) => {
    try {
      if (!patientEmail) {
        toast({
          title: "Erreur",
          description: "Le patient n'a pas d'adresse e-mail.",
          variant: "destructive"
        });
        return;
      }
      
      setIsSendingEmail(true);
      setSelectedInvoice(invoice);
      
      // 1. Get the default invoice email template
      const emailTemplate = await supabaseService.getEmailTemplateByName("Facture");
      
      if (!emailTemplate) {
        throw new Error("Le modèle d'email pour les factures n'a pas été trouvé.");
      }
      
      // 2. Generate the PDF for attachment
      const htmlContent = await supabaseService.generateInvoicePdf(invoice.id);
      console.log("HTML content generated for email attachment, sending to API...");
      
      // Convert HTML to PDF blob
      const apiUrl = '/api/generate-pdf';
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          html: htmlContent,
          options: {
            format: 'A4',
            printBackground: true,
            margin: {
              top: '10mm',
              right: '10mm',
              bottom: '10mm',
              left: '10mm'
            }
          }
        }),
      });
      
      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`Erreur de génération du PDF: ${errorText}`);
      }
      
      // 3. Get PDF blob from response
      const pdfBlob = await response.blob();
      
      // 4. Convert PDF to base64
      const base64Pdf = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.readAsDataURL(pdfBlob);
        reader.onloadend = () => {
          const base64data = reader.result as string;
          // Remove the data:application/pdf;base64, prefix
          resolve(base64data.split(',')[1]);
        };
      });
      
      // 5. Replace template variables
      let emailBody = emailTemplate.body;
      let emailSubject = emailTemplate.subject;
      
      // Replace variables in the template - support both {{}} and {} formats for compatibility
      const replacements = {
        patientName: patientName,
        invoiceNumber: invoice.invoice_number || "",
        invoiceDate: new Date(invoice.issue_date).toLocaleDateString('fr-FR'),
        invoiceAmount: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(invoice.total_amount)
      };
      
      // Apply replacements to both subject and body - handle both {{key}} and {key} formats
      Object.entries(replacements).forEach(([key, value]) => {
        // Replace {{key}} format (double braces)
        const doubleBracePattern = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
        emailBody = emailBody.replace(doubleBracePattern, value);
        emailSubject = emailSubject.replace(doubleBracePattern, value);
        
        // Replace {key} format (single braces)
        const singleBracePattern = new RegExp(`\\{${key}\\}`, 'g');
        emailBody = emailBody.replace(singleBracePattern, value);
        emailSubject = emailSubject.replace(singleBracePattern, value);
      });
      
      // 6. Send email with attachment
      await supabaseService.sendInvoiceByEmail(
        invoice.id, 
        patientEmail, 
        {
          subject: emailSubject,
          body: emailBody,
          attachments: [{
            filename: `Facture_${invoice.invoice_number || invoice.id}.pdf`,
            content: base64Pdf,
            encoding: 'base64',
            mimeType: 'application/pdf'
          }]
        }
      );
      
      toast({
        title: "Succès",
        description: "La facture a été envoyée par e-mail avec succès.",
      });
    } catch (error) {
      console.error("Error sending invoice email:", error);
      toast({
        title: "Erreur",
        description: typeof error === 'string' ? error : (error.message || "Impossible d'envoyer la facture par e-mail."),
        variant: "destructive"
      });
    } finally {
      setIsSendingEmail(false);
      setSelectedInvoice(null);
    }
  };

  // Delete invoice
  const handleDeleteInvoice = async (invoice: Invoice) => {
    setInvoiceToDelete(invoice);
    setIsDeleteDialogOpen(true);
  };

  const confirmDeleteInvoice = async () => {
    try {
      if (!invoiceToDelete) return;
      
      setIsDeleting(true);
      
      // First, remove from UI immediately to prevent visual lag
      setInvoices(prevInvoices => 
        prevInvoices.filter(invoice => invoice.id !== invoiceToDelete.id)
      );
      
      // Then delete from database
      await supabaseService.deleteInvoice(invoiceToDelete.id);
      
      toast({
        title: "Succès",
        description: "La facture a été supprimée avec succès.",
      });
      
      // Fetch fresh data with a slight delay to ensure DB operations complete
      setTimeout(async () => {
        try {
          console.log("Fetching fresh invoice list after deletion");
          const updatedInvoices = await supabaseService.getInvoicesByPatient(patientId);
          console.log("Updated invoices received:", updatedInvoices.length);
          
          // Replace the entire state with fresh data
          setInvoices(updatedInvoices);
        } catch (error) {
          console.error("Error refreshing invoice list:", error);
        }
      }, 500);
    } catch (error) {
      console.error("Error deleting invoice:", error);
      toast({
        title: "Erreur",
        description: "Impossible de supprimer la facture.",
        variant: "destructive"
      });
    } finally {
      setIsDeleting(false);
      setInvoiceToDelete(null);
      setIsDeleteDialogOpen(false);
    }
  };

  // Handle invoice status change
  const handleStatusChange = async (invoiceId: string, newStatus: 'pending' | 'paid' | 'cancelled' | 'overdue') => {
    try {
      setIsChangingStatus(true);
      setStatusChangeInvoiceId(invoiceId);
      
      // Update status in the database
      await supabaseService.updateInvoiceStatus(invoiceId, newStatus);
      
      // Update the local state to reflect the change immediately
      setInvoices(prevInvoices => 
        prevInvoices.map(inv => 
          inv.id === invoiceId ? { ...inv, status: newStatus } : inv
        )
      );
      
      // Show success message
      toast({
        title: "Succès",
        description: newStatus === 'paid' 
          ? "La facture a été marquée comme payée."
          : `Le statut de la facture a été changé en "${getStatusLabel(newStatus)}".`,
      });
      
    } catch (error) {
      console.error("Error updating invoice status:", error);
      toast({
        title: "Erreur",
        description: "Impossible de mettre à jour le statut de la facture.",
        variant: "destructive"
      });
    } finally {
      setIsChangingStatus(false);
      setStatusChangeInvoiceId(null);
    }
  };
  
  // Get status text in French based on status code
  const getStatusLabel = (status: string): string => {
    switch (status) {
      case 'paid': return 'Payée';
      case 'pending': return 'En attente';
      case 'cancelled': return 'Annulée';
      case 'overdue': return 'En retard';
      default: return status;
    }
  };

  // Status badge colors
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return <Badge variant="secondary" className="bg-green-500 hover:bg-green-600">Payée</Badge>;
      case 'pending':
        return <Badge variant="outline">En attente</Badge>;
      case 'cancelled':
        return <Badge variant="secondary">Annulée</Badge>;
      case 'overdue':
        return <Badge variant="destructive">En retard</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  // Format currency
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR'
    }).format(amount);
  };

  // Handle downloading PDF
  const handleDownloadPdf = async (invoice: Invoice) => {
    try {
      setIsDownloadingPdf(true);
      setSelectedInvoice(invoice);
      
      // Get the HTML content
      const htmlContent = await supabaseService.generateInvoicePdf(invoice.id);
      console.log("HTML content generated successfully, sending to API...");
      
      // Get current theme CSS variables to apply to the PDF
      const root = document.documentElement;
      const computedStyle = getComputedStyle(root);
      
      // Build CSS styles with the current theme variables
      let themeStyles = `
      <style>
        :root {
      `;
      
      [
        '--background', '--foreground', '--card', '--card-foreground', '--popover', '--popover-foreground',
        '--primary', '--primary-foreground', '--secondary', '--secondary-foreground', '--muted', '--muted-foreground',
        '--accent', '--accent-foreground', '--destructive', '--destructive-foreground', '--border', '--input', '--ring',
        '--sidebar-background', '--sidebar-foreground'
      ].forEach(varName => {
        const value = computedStyle.getPropertyValue(varName).trim();
        if (value) {
          themeStyles += `${varName}: ${value};\n`;
        }
      });
      
      themeStyles += `
          --radius: 0.5rem;
        }
        
        /* Style rules for buttons and other themed elements */
        .invoice-action-button {
          background-color: hsl(var(--primary));
          color: hsl(var(--primary-foreground));
          border: 1px solid transparent;
        }
        .invoice-action-button-outline {
          background-color: transparent;
          color: hsl(var(--foreground));
          border: 1px solid hsl(var(--border));
        }
      </style>
      `;
      
      // Inject theme styles into the HTML content
      const themedHtmlContent = htmlContent.replace('</head>', `${themeStyles}</head>`);
      
      // Call the Vercel API endpoint - use the full URL in production
      // This ensures we're not relying on relative paths that might be misconfigured
      let apiUrl = '/api/generate-pdf';
      
      // For absolute URL (if needed):
      // const baseUrl = window.location.origin;
      // const apiUrl = `${baseUrl}/api/generate-pdf`;
      
      console.log("Calling API endpoint:", apiUrl);
      
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          html: themedHtmlContent,
          options: {
            format: 'A4',
            printBackground: true,
            margin: {
              top: '10mm',      // Reduced from 20mm
              right: '10mm',    // Reduced from 20mm
              bottom: '10mm',   // Reduced from 20mm
              left: '10mm'      // Reduced from 20mm
            }
          }
        }),
      });
      
      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        console.error(`API Error (${response.status}):`, errorText);
        throw new Error(`API error: ${response.status} - ${errorText}`);
      }
      
      console.log("API response received successfully");
      
      // Get blob from response
      const pdfBlob = await response.blob();
      console.log("PDF blob received, size:", pdfBlob.size);
      
      // Create a download link
      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Facture_${invoice.invoice_number || invoice.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      
      // Clean up
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      setIsDownloadingPdf(false);
      setSelectedInvoice(null);
      
      toast({
        title: "Succès",
        description: "Facture téléchargée avec succès.",
      });
    } catch (error) {
      console.error("Error downloading invoice:", error);
      setIsDownloadingPdf(false);
      setSelectedInvoice(null);
      toast({
        title: "Erreur",
        description: typeof error === 'string' ? error : error.message || "Impossible de télécharger la facture.",
        variant: "destructive"
      });
    }
  };

  // New invoice dialog with operation type field
  const renderNewInvoiceDialog = () => (
    <BlurredDialog open={isNewInvoiceDialogOpen} onOpenChange={setIsNewInvoiceDialogOpen}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{isEditMode ? 'Modifier Facture' : 'Nouvelle Facture'}</DialogTitle>
          <DialogDescription>
            {isEditMode 
              ? `Modifier la facture ${invoiceToEdit?.invoice_number || ''} pour ${patientName}`
              : `Créez une nouvelle facture pour ${patientName}`
            }
          </DialogDescription>
        </DialogHeader>
        
        <div className="grid grid-cols-3 gap-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="issueDate">Date d'émission</Label>
            <Input
              id="issueDate"
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dueDate">Date d'échéance</Label>
            <Input
              id="dueDate"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="deliveryDate">Date de prestation</Label>
            <Input
              id="deliveryDate"
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="paymentTerms">Conditions de paiement</Label>
            <Select value={paymentTerms} onValueChange={setPaymentTerms}>
              <SelectTrigger>
                <SelectValue placeholder="Sélectionnez une condition de paiement" />
              </SelectTrigger>
              <SelectContent>
                {(() => {
                  let terms: string[] = [];
                  if (invoiceSettings.payment_terms_options) {
                    if (Array.isArray(invoiceSettings.payment_terms_options)) {
                      terms = invoiceSettings.payment_terms_options.map(t => String(t));
                    } else if (typeof invoiceSettings.payment_terms_options === 'string') {
                      try {
                        const parsed = JSON.parse(invoiceSettings.payment_terms_options as string);
                        terms = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
                      } catch {
                        terms = [String(invoiceSettings.payment_terms_options)];
                      }
                    }
                  }
                  
                  return terms.length > 0 ? (
                    terms.map((term) => (
                      <SelectItem key={term} value={term}>{term}</SelectItem>
                    ))
                  ) : (
                    <SelectItem value="Paiement immédiat">Paiement immédiat</SelectItem>
                  );
                })()}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="taxRate">Taux de TVA (%)</Label>
            <Input
              id="taxRate"
              type="number"
              min="0"
              value={taxRate}
              onChange={(e) => setTaxRate(parseFloat(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="operationType">Type d'acte</Label>
            <Select value={operationType} onValueChange={setOperationType}>
              <SelectTrigger>
                <SelectValue placeholder="Sélectionnez un type d'acte" />
              </SelectTrigger>
              <SelectContent>
                {availableOperationTypes && availableOperationTypes.length > 0 ? (
                  availableOperationTypes.map((type) => (
                    <SelectItem key={type} value={type || "no-value"}>{type || "Sans type"}</SelectItem>
                  ))
                ) : (
                  <SelectItem value="default">Type par défaut</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between items-center">
            <Label htmlFor="items">Articles</Label>
            <Button 
              type="button" 
              variant="ghost" 
              size="sm" 
              onClick={addInvoiceItem}
            >
              <Plus className="h-4 w-4 mr-1" /> Ajouter
            </Button>
          </div>
          
          <div className="border rounded-md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40%]">Description</TableHead>
                  <TableHead>Quantité</TableHead>
                  <TableHead>Prix unitaire</TableHead>
                  <TableHead>TVA (%)</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoiceItems.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Input
                        value={item.description || ''}
                        onChange={(e) => {
                          const updatedItems = [...invoiceItems];
                          updatedItems[index] = { ...updatedItems[index], description: e.target.value };
                          setInvoiceItems(updatedItems);
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min="1"
                        value={item.quantity || 1}
                        onChange={(e) => updateItemTotal(index, 'quantity', parseInt(e.target.value))}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unit_price || 0}
                        onChange={(e) => updateItemTotal(index, 'unit_price', parseFloat(e.target.value))}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min="0"
                        value={item.tax_rate || taxRate}
                        onChange={(e) => updateItemTotal(index, 'tax_rate', parseFloat(e.target.value))}
                      />
                    </TableCell>
                    <TableCell>
                      {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format((item.quantity || 0) * (item.unit_price || 0))}
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeInvoiceItem(index)}
                        disabled={invoiceItems.length === 1}
                      >
                        <Trash className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="notes">Notes</Label>
          <Textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes additionnelles à afficher sur la facture"
          />
        </div>

        <div className="flex justify-end space-x-2 mt-4">
          <div className="flex-1 text-right">
            <div className="text-sm text-muted-foreground">Net à payer (HT)</div>
            <div className="font-medium">
              {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(calculateTotals(invoiceItems).subtotal)}
            </div>
            <div className="text-sm text-muted-foreground mt-2">TVA</div>
            <div className="font-medium">
              {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(calculateTotals(invoiceItems).taxAmount)}
            </div>
            <div className="text-sm text-muted-foreground mt-2">Total TTC</div>
            <div className="text-lg font-bold">
              {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(calculateTotals(invoiceItems).total)}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => {
            setIsNewInvoiceDialogOpen(false);
            if (isEditMode) {
              setIsEditMode(false);
              setInvoiceToEdit(null);
              resetInvoiceForm();
            }
          }}>Annuler</Button>
          <Button 
            onClick={isEditMode ? handleUpdateInvoice : handleCreateInvoice}
            disabled={isUpdatingInvoice}
          >
            {isUpdatingInvoice && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {isEditMode ? 'Enregistrer' : 'Créer Facture'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </BlurredDialog>
  );

  // Settings dialog with logo upload and operation types
  const renderSettingsDialog = () => (
    <BlurredDialog open={isSettingsDialogOpen} onOpenChange={setIsSettingsDialogOpen}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Paramètres de Facturation</DialogTitle>
          <DialogDescription>
            Configurez les informations qui apparaîtront sur vos factures
          </DialogDescription>
        </DialogHeader>
        
        <Tabs defaultValue="info">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="info">Information Clinique</TabsTrigger>
            <TabsTrigger value="params">Paramètres Facture</TabsTrigger>
            <TabsTrigger value="operations">Paramètres des Actes & Paiements</TabsTrigger>
          </TabsList>
          
          <TabsContent value="info" className="space-y-4 py-4">
            <div className="space-y-4">
              <div>
                <Label>Logo</Label>
                <div className="mt-2 flex items-center gap-4">
                  {logoPreview ? (
                    <div className="h-20 w-auto border rounded overflow-hidden">
                      <img 
                        src={logoPreview} 
                        alt="Logo Preview" 
                        className="h-full w-auto object-contain"
                      />
                    </div>
                  ) : invoiceSettings.logo_path ? (
                    <div className="h-20 w-auto border rounded overflow-hidden">
                      <img 
                        src={supabase.storage.from('invoice-assets').getPublicUrl(invoiceSettings.logo_path).data.publicUrl} 
                        alt="Logo" 
                        className="h-full w-auto object-contain"
                      />
                    </div>
                  ) : null}
                  <div>
                    <input
                      type="file"
                      id="logo"
                      className="hidden"
                      accept="image/*"
                      onChange={handleLogoUpload}
                    />
                    <Button variant="outline" asChild>
                      <label htmlFor="logo">Choisir un fichier</label>
                    </Button>
                  </div>
                </div>
              </div>
              
              <InputField
                label="Nom de la Clinique"
                value={invoiceSettings.clinic_name || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, clinic_name: value})}
              />
              
              <InputField
                label="Nom du Médecin"
                value={invoiceSettings.doctor_name || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, doctor_name: value})}
              />
              
              <InputField
                label="Adresse"
                value={invoiceSettings.clinic_address || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, clinic_address: value})}
                textarea
              />
              
              <InputField
                label="Téléphone"
                value={invoiceSettings.clinic_phone || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, clinic_phone: value})}
              />
              
              <InputField
                label="Email"
                value={invoiceSettings.clinic_email || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, clinic_email: value})}
              />
              
              <InputField
                label="Site Web"
                value={invoiceSettings.clinic_website || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, clinic_website: value})}
              />
            </div>
          </TabsContent>
          
          <TabsContent value="params" className="space-y-4 py-4">
            <div className="space-y-4">
              <InputField
                label="Taux de TVA par Défaut (%)"
                value={invoiceSettings.tax_rate?.toString() || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, tax_rate: parseFloat(value) || 0})}
                type="number"
              />

              <InputField
                label="Numéro SIRET"
                value={invoiceSettings.siret_number || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, siret_number: value})}
              />
              
              <InputField
                label="Numéro RPPS"
                value={invoiceSettings.rpps_number || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, rpps_number: value})}
              />
              
              <InputField
                label="Numéro de TVA"
                value={invoiceSettings.vat_number || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, vat_number: value})}
              />
              
              <InputField
                label="Compte Bancaire"
                value={invoiceSettings.bank_account || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, bank_account: value})}
                textarea
              />
              
              <InputField
                label="Notes par Défaut"
                value={invoiceSettings.notes || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, notes: value})}
                textarea
              />
              
              <InputField
                label="Texte de Pied de Page"
                value={invoiceSettings.footer_text || ""}
                onChange={(value) => setInvoiceSettings({...invoiceSettings, footer_text: value})}
                textarea
              />
            </div>
          </TabsContent>
          
          <TabsContent value="operations" className="space-y-4 py-4">
            <div>
              <Label htmlFor="operationTypes">Types d'actes</Label>
              <div className="flex flex-wrap gap-2 mb-4">
                {(() => {
                  let types: string[] = [];
                  if (invoiceSettings.operation_types) {
                    if (Array.isArray(invoiceSettings.operation_types)) {
                      types = invoiceSettings.operation_types.map(t => String(t));
                    } else if (typeof invoiceSettings.operation_types === 'string') {
                      try {
                        const parsed = JSON.parse(invoiceSettings.operation_types as string);
                        types = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
                      } catch {
                        types = [String(invoiceSettings.operation_types)];
                      }
                    }
                  }
                  
                  return types.map((type, index) => (
                    <Badge key={index} variant="secondary" className="px-3 py-1">
                      {type}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-4 w-4 p-0 ml-2"
                        onClick={() => handleRemoveOperationType(type)}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </Badge>
                  ));
                })()}
              </div>
              
              <div className="flex gap-2">
                <Input
                  value={newOperationType}
                  onChange={(e) => setNewOperationType(e.target.value)}
                  placeholder="Nouveau type d'acte"
                  className="flex-grow"
                />
                <Button
                  type="button"
                  onClick={() => {
                    if (newOperationType) {
                      let currentTypes: string[] = [];
                      
                      if (invoiceSettings.operation_types) {
                        if (Array.isArray(invoiceSettings.operation_types)) {
                          currentTypes = [...invoiceSettings.operation_types.map(t => String(t))];
                        } else if (typeof invoiceSettings.operation_types === 'string') {
                          try {
                            const parsed = JSON.parse(invoiceSettings.operation_types as string);
                            currentTypes = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
                          } catch {
                            currentTypes = [String(invoiceSettings.operation_types)];
                          }
                        }
                      }
                      
                      const updatedTypes = [...currentTypes, newOperationType];
                      
                      setInvoiceSettings({
                        ...invoiceSettings,
                        operation_types: updatedTypes
                      });
                      setNewOperationType("");
                    }
                  }}
                >
                  Ajouter
                </Button>
              </div>
              <p className="text-sm text-muted-foreground mt-2">
                Les types d'actes peuvent être par exemple : "Consultation", "Chirurgie", "Soin esthétique"...
              </p>
            </div>

            {/* Move payment terms configuration here */}
            <div className="mt-8">
              <Label>Conditions de Paiement</Label>
              <div className="mt-2">
                <div className="flex flex-wrap gap-2 mb-4">
                  {(() => {
                    let terms: string[] = [];
                    if (invoiceSettings.payment_terms_options) {
                      if (Array.isArray(invoiceSettings.payment_terms_options)) {
                        terms = invoiceSettings.payment_terms_options.map(t => String(t));
                      } else if (typeof invoiceSettings.payment_terms_options === 'string') {
                        try {
                          const parsed = JSON.parse(invoiceSettings.payment_terms_options as string);
                          terms = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
                        } catch {
                          terms = [String(invoiceSettings.payment_terms_options)];
                        }
                      }
                    }
                    
                    return terms.map((term, index) => (
                      <Badge key={index} variant="secondary" className="px-3 py-1">
                        {term}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-4 w-4 p-0 ml-2"
                          onClick={() => handleRemovePaymentTerm(term)}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </Badge>
                    ));
                  })()}
                </div>
                
                <div className="flex gap-2">
                  <Input
                    value={newPaymentTerm}
                    onChange={(e) => setNewPaymentTerm(e.target.value)}
                    placeholder="Nouvelle condition de paiement"
                    className="flex-grow"
                  />
                  <Button
                    type="button"
                    onClick={() => {
                      if (newPaymentTerm) {
                        let currentTerms: string[] = [];
                        
                        if (invoiceSettings.payment_terms_options) {
                          if (Array.isArray(invoiceSettings.payment_terms_options)) {
                            currentTerms = [...invoiceSettings.payment_terms_options.map(t => String(t))];
                          } else if (typeof invoiceSettings.payment_terms_options === 'string') {
                            try {
                              const parsed = JSON.parse(invoiceSettings.payment_terms_options as string);
                              currentTerms = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
                            } catch {
                              currentTerms = [String(invoiceSettings.payment_terms_options)];
                            }
                          }
                        }
                        
                        const updatedTerms = [...currentTerms, newPaymentTerm];
                        
                        setInvoiceSettings({
                          ...invoiceSettings,
                          payment_terms_options: updatedTerms
                        });
                        setNewPaymentTerm("");
                      }
                    }}
                  >
                    Ajouter
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground mt-2">
                  Conditions de paiement disponibles pour vos factures.
                </p>
              </div>
              
              <div className="mt-4">
                <Label htmlFor="defaultPaymentTerm">Condition par défaut</Label>
                <Select 
                  value={invoiceSettings.payment_terms || ""} 
                  onValueChange={(value) => setInvoiceSettings({...invoiceSettings, payment_terms: value})}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionnez une condition par défaut" />
                  </SelectTrigger>
                  <SelectContent>
                    {(() => {
                      let terms: string[] = [];
                      if (invoiceSettings.payment_terms_options) {
                        if (Array.isArray(invoiceSettings.payment_terms_options)) {
                          terms = invoiceSettings.payment_terms_options.map(t => String(t));
                        } else if (typeof invoiceSettings.payment_terms_options === 'string') {
                          try {
                            const parsed = JSON.parse(invoiceSettings.payment_terms_options as string);
                            terms = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
                          } catch {
                            terms = [String(invoiceSettings.payment_terms_options)];
                          }
                        }
                      }
                      
                      return terms.length > 0 ? (
                        terms.map((term) => (
                          <SelectItem key={term} value={term}>{term}</SelectItem>
                        ))
                      ) : (
                        <SelectItem value="Paiement immédiat">Paiement immédiat</SelectItem>
                      );
                    })()}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </TabsContent>
        </Tabs>
        
        <DialogFooter>
          <Button variant="outline" onClick={() => setIsSettingsDialogOpen(false)}>
            Annuler
          </Button>
          <Button onClick={handleSaveSettings}>
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </BlurredDialog>
  );

  const renderInvoicesTable = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold">Factures ({invoices.length})</h2>
        <div className="flex gap-2">
          <Button onClick={() => setIsNewInvoiceDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            Nouvelle Facture
          </Button>
          <Button onClick={() => setIsSettingsDialogOpen(true)}>
            <Settings className="h-4 w-4 mr-2" />
            Configuration
          </Button>
        </div>
      </div>
      {invoices.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>N° Facture</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Opération</TableHead>
              <TableHead>Montant</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoices.map((invoice) => (
              <TableRow key={invoice.id}>
                <TableCell className="font-medium">{invoice.invoice_number || '-'}</TableCell>
                <TableCell>{format(new Date(invoice.issue_date), 'd MMMM yyyy', { locale: fr })}</TableCell>
                <TableCell>{invoice.operation_type || '-'}</TableCell>
                <TableCell>{formatCurrency(invoice.total_amount)}</TableCell>
                <TableCell>
                  <Select
                    value={invoice.status || 'pending'}
                    onValueChange={(value) => handleStatusChange(
                      invoice.id, 
                      value as 'pending' | 'paid' | 'cancelled' | 'overdue'
                    )}
                    disabled={isChangingStatus && statusChangeInvoiceId === invoice.id}
                  >
                    <SelectTrigger className="border-none p-0 -ml-1 hover:bg-transparent focus:ring-0 w-auto flex justify-start">
                      <div className="flex items-center gap-1">
                        <span className="flex-shrink-0">
                          {getStatusBadge(invoice.status || 'pending')}
                        </span>
                        <span className="flex items-center mr-1">
                          {isChangingStatus && statusChangeInvoiceId === invoice.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Edit className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                        </span>
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">En attente</SelectItem>
                      <SelectItem value="paid">Payée</SelectItem>
                      <SelectItem value="cancelled">Annulée</SelectItem>
                      <SelectItem value="overdue">En retard</SelectItem>
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end space-x-1">
                    <Button variant="outline" size="sm" onClick={() => handleViewInvoice(invoice)}>
                      <FileText className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handlePrint(invoice)}>
                      <Printer className="h-4 w-4" />
                    </Button>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => handleSendEmail(invoice)} 
                      disabled={isSendingEmail}
                    >
                      {isSendingEmail && selectedInvoice?.id === invoice.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Mail className="h-4 w-4" />
                      )}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleDownloadPdf(invoice)} disabled={isDownloadingPdf}>
                      {isDownloadingPdf && selectedInvoice?.id === invoice.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleEditInvoice(invoice)}>
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleDeleteInvoice(invoice)}>
                      <Trash className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <div className="rounded-md border border-dashed p-8 text-center">
          <p className="text-sm text-gray-500">Aucune facture trouvée pour ce patient.</p>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {isLoading ? (
        <div className="grid gap-4">
          {[1, 2, 3].map((i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-6 w-2/3" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-4 w-full mb-2" />
                <Skeleton className="h-4 w-3/4 mb-2" />
                <Skeleton className="h-4 w-1/2" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : renderInvoicesTable()}

      {renderNewInvoiceDialog()}
      {renderSettingsDialog()}

      {/* Delete confirmation dialog */}
      <BlurredDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmer la suppression</DialogTitle>
            <DialogDescription>
              Êtes-vous sûr de vouloir supprimer cette facture {invoiceToDelete?.invoice_number && `(${invoiceToDelete.invoice_number})`} ?
              Cette action est irréversible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>Annuler</Button>
            <Button variant="destructive" onClick={confirmDeleteInvoice}>Supprimer</Button>
          </DialogFooter>
        </DialogContent>
      </BlurredDialog>
    </div>
  );
} 
