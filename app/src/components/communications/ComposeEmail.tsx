import React, { useState, useRef, useEffect } from 'react';
import { X, Paperclip, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { BlurredDialog } from '@/components/ui/blurred-dialog';
import { DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import gmailService from '@/services/api/gmailService';
import './emailStyles.css';

interface ComposeEmailProps {
  isOpen: boolean;
  onClose: () => void;
  onSend?: () => void;
  initialTo?: string;
  initialSubject?: string;
  initialBody?: string;
}

interface AttachmentFile {
  id: string;
  file: File;
}

const ComposeEmail: React.FC<ComposeEmailProps> = ({
  isOpen,
  onClose,
  onSend,
  initialTo = '',
  initialSubject = '',
  initialBody = '',
}) => {
  const [to, setTo] = useState(initialTo);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState('');
  const [originalMessageHtml, setOriginalMessageHtml] = useState('');
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { toast } = useToast();

  // Reset form when props change (for switching between new message and reply)
  useEffect(() => {
    setTo(initialTo);
    setSubject(initialSubject);
    setAttachments([]);
    setOriginalMessageHtml('');
    
    // Clear body if no initial body (new message)
    if (!initialBody) {
      setBody('');
    }
  }, [initialTo, initialSubject, initialBody]);

  // Process the initial body to extract the original message if present
  useEffect(() => {
    if (initialBody) {
      const originalMessageRegex = /---ORIGINAL_MESSAGE_START---([\s\S]*?)---ORIGINAL_MESSAGE_END---/;
      const match = initialBody.match(originalMessageRegex);
      
      if (match && match[1]) {
        // Extract the original message content
        const originalContent = match[1].trim();
        
        // Format the original message as HTML
        const formattedHtml = `
          <div class="original-message-section">
            <div class="original-message-header">----- Message original -----</div>
            ${originalContent.split('\n').map(line => {
              if (line.startsWith('From:')) {
                return `<div class="original-message-metadata"><strong>De:</strong> ${line.substring(6)}</div>`;
              }
              if (line.startsWith('Date:')) {
                return `<div class="original-message-metadata"><strong>Date:</strong> ${line.substring(6)}</div>`;
              }
              if (line.startsWith('Subject:')) {
                return `<div class="original-message-metadata"><strong>Objet:</strong> ${line.substring(9)}</div>`;
              }
              return line;
            }).join('\n')}
            <div class="original-message-content">
              ${originalContent.split('\n').slice(4).join('\n')}
            </div>
          </div>
        `;
        
        // Set the HTML version for display
        setOriginalMessageHtml(formattedHtml);
        
        // Set the new message text without the original message markers
        setBody(initialBody.replace(originalMessageRegex, '').trim());
      } else {
        // No original message delimiters found, set the body as is
        setBody(initialBody);
      }
    }
  }, [initialBody]);

  const handleAddAttachment = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const newAttachments: AttachmentFile[] = [];
      
      Array.from(files).forEach(file => {
        newAttachments.push({
          id: Math.random().toString(36).substring(2, 15),
          file
        });
      });
      
      setAttachments(prev => [...prev, ...newAttachments]);
      
      // Clear input value to allow selecting the same file again
      e.target.value = '';
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments(prev => prev.filter(attachment => attachment.id !== id));
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleSend = async () => {
    if (!to) {
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "Veuillez spécifier au moins un destinataire.",
      });
      return;
    }

    try {
      setSending(true);
      
      // Create a properly formatted email with the original message
      // The backend expects the original message to be in a specific format
      let fullBody = body;
      
      if (originalMessageHtml) {
        fullBody += "\n\n----- Message original -----\n";
        // Extract text content from HTML for the email
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = originalMessageHtml;
        fullBody += tempDiv.textContent || tempDiv.innerText || '';
      }
      
      // Convert attachments to the format expected by gmailService
      const emailAttachments = attachments.map(item => ({
        filename: item.file.name,
        content: item.file,
        mimeType: item.file.type || 'application/octet-stream'
      }));
      
      await gmailService.sendEmail({
        to,
        subject,
        body: fullBody
        // Attachments handling should be added when the API supports it
      });
      
      toast({
        title: "Email envoyé",
        description: "Votre email a été envoyé avec succès.",
      });
      
      if (onSend) {
        onSend();
      }
      
      onClose();
    } catch (error) {
      console.error('Error sending email:', error);
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "Impossible d'envoyer l'email. Veuillez réessayer.",
      });
    } finally {
      setSending(false);
    }
  };



  return (
    <BlurredDialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[90%] max-w-2xl max-h-[75vh] flex flex-col p-0">
        <DialogHeader className="p-4 pb-0">
          <DialogTitle className="text-lg font-semibold">Nouveau message</DialogTitle>
        </DialogHeader>
        
        <div className="flex-1 overflow-hidden px-4">
          <ScrollArea className="h-full">
            <div className="space-y-3 pb-4">
              <div>
                <Label htmlFor="to">À</Label>
                <Input 
                  id="to" 
                  value={to} 
                  onChange={(e) => setTo(e.target.value)} 
                  placeholder="adresse@email.com"
                />
              </div>
            
              <div>
                <Label htmlFor="subject">Objet</Label>
                <Input 
                  id="subject" 
                  value={subject} 
                  onChange={(e) => setSubject(e.target.value)} 
                  placeholder="Objet de l'email"
                />
              </div>
              
              <div>
                <Label htmlFor="body">Message</Label>
                <Textarea 
                  ref={textareaRef}
                  id="body" 
                  value={body}
                  onChange={(e) => {
                    setBody(e.target.value);
                  }}
                  className="min-h-[180px]"
                  placeholder="Contenu de votre message..."
                />
              </div>
              
              {/* Original message display with proper styling */}
              {originalMessageHtml && (
                <div 
                  className="email-content rounded-md border p-3 bg-muted/20" 
                  dangerouslySetInnerHTML={{ __html: originalMessageHtml }} 
                />
              )}
              
              {/* Attachments */}
              {attachments.length > 0 && (
                <div className="border rounded-md p-3 space-y-2">
                  <Label>Pièces jointes</Label>
                  {attachments.map(attachment => (
                    <div key={attachment.id} className="flex items-center justify-between p-2 bg-muted rounded-md">
                      <div className="flex items-center space-x-2 truncate">
                        <Paperclip className="h-4 w-4 flex-shrink-0" />
                        <span className="text-sm truncate">{attachment.file.name}</span>
                        <span className="text-xs text-muted-foreground">
                          ({formatFileSize(attachment.file.size)})
                        </span>
                      </div>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        onClick={() => removeAttachment(attachment.id)}
                        className="h-6 w-6"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              
              <input 
                type="file" 
                ref={fileInputRef} 
                style={{ display: 'none' }} 
                onChange={handleFileChange}
                multiple
              />
            </div>
          </ScrollArea>
        </div>
        
        <DialogFooter className="p-4 pt-0">
          <Button
            variant="outline"
            className="gap-2"
            onClick={handleAddAttachment}
          >
            <Paperclip className="h-4 w-4" />
            Ajouter une pièce jointe
          </Button>
          
          <Button 
            onClick={handleSend} 
            disabled={sending} 
            className="gap-2"
          >
            {sending ? (
              <div className="animate-spin h-4 w-4 border-2 border-current border-t-transparent rounded-full"></div>
            ) : (
              <Send className="h-4 w-4" />
            )}
            Envoyer
          </Button>
        </DialogFooter>
      </DialogContent>
      
      <style>
        {`
          .original-message-textarea {
            background-image: linear-gradient(to bottom, transparent, transparent 70%, rgba(200, 200, 200, 0.1) 70%);
            background-size: 100% 30px;
          }
        `}
      </style>
    </BlurredDialog>
  );
};

export default ComposeEmail; 