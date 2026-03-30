import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Mail, RefreshCcw, AlertCircle, Send, Paperclip, Download, File, Loader2, Inbox, Star, Archive, Trash2, FileText, Plus, ArrowLeft, Search, X, Eye } from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import gmailService, { EmailMessage } from '@/services/api/gmailService';
import { supabase } from '@/integrations/supabase/client';
import GoogleAuthButton from '@/components/GoogleAuthButton';
import ComposeEmail from './ComposeEmail';
import AttachmentPreviewModal from './AttachmentPreviewModal';
import './emailStyles.css';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import DOMPurify from 'dompurify';
import { useLocation } from 'react-router-dom';

interface GmailInboxProps {}

type MailboxSection = 'inbox' | 'sent' | 'drafts' | 'important' | 'trash' | 'spam' | string;

const GmailInbox: React.FC<GmailInboxProps> = () => {
  const location = useLocation();
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedEmail, setSelectedEmail] = useState<EmailMessage | null>(null);
  const [showCompose, setShowCompose] = useState(false);
  const [replyTo, setReplyTo] = useState<{ email: string; subject: string; body: string } | null>(null);
  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [currentSection, setCurrentSection] = useState<MailboxSection>(() => 
    localStorage.getItem('gmail-section') as MailboxSection || 'inbox'
  );
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [gmailLabels, setGmailLabels] = useState<any[]>([]);
  const { toast } = useToast();
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<number>(30000); // 30 seconds default
  const [pageSize, setPageSize] = useState<number>(20);
  const [hasMoreEmails, setHasMoreEmails] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [isInitialLoad, setIsInitialLoad] = useState<boolean>(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [iframeHeight, setIframeHeight] = useState(500);
  const [iframeError, setIframeError] = useState<string | null>(null);
  const observerTarget = useRef<HTMLDivElement>(null);
  
  // Add transition states for smooth email switching
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [previousEmail, setPreviousEmail] = useState<EmailMessage | null>(null);
  
  // Search debounce timer
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Attachment preview modal state
  const [previewAttachment, setPreviewAttachment] = useState<{
    messageId: string;
    attachmentId: string;
    filename: string;
    mimeType: string;
    size: number;
  } | null>(null);

  // Extract search query from URL if present
  const searchParams = new URLSearchParams(location.search);
  const urlSearchQuery = searchParams.get('search') || '';

  // Enhanced email skeleton component for loading states
  const EmailSkeleton = () => (
    <div className="space-y-3">
      <div className="flex justify-between items-start gap-3">
        <div className="h-3.5 bg-muted/70 rounded animate-pulse w-1/3"></div>
        <div className="h-3 bg-muted/50 rounded animate-pulse w-12 flex-shrink-0"></div>
      </div>
      <div className="h-3.5 bg-muted/70 rounded animate-pulse w-3/4"></div>
      <div className="h-3 bg-muted/50 rounded animate-pulse w-4/5"></div>
    </div>
  );

  // Decode HTML entities for proper character display
  const decodeEntities = (text: string): string => {
    const textarea = document.createElement('textarea');
    textarea.innerHTML = text;
    return textarea.value;
  };

  // Sanitize email HTML
  const sanitizedHtml = useMemo(() => {
    if (!selectedEmail?.bodyHtml) return '';
    
    // Configure DOMPurify with balanced settings for better email display
    return DOMPurify.sanitize(selectedEmail.bodyHtml, {
      USE_PROFILES: { html: true },
      ADD_TAGS: ['style'], // Allow style tags for embedded CSS
      ADD_ATTR: [
        'target', 'class', 'id', 'src', 'href', 'rel',
        'style', 'color', 'background', 'bgcolor', 'background-color', // Essential style attributes
        'width', 'height', 'cellpadding', 'cellspacing', 'border', // Table attributes
        'align', 'valign', 'size', 'face', 'colspan', 'rowspan' // Common email attributes
      ],
      FORBID_TAGS: ['script', 'base', 'link[rel="stylesheet"]', 'meta', 'object', 'embed'],
      FORBID_ATTR: [
        'onload', 'onerror', 'onclick', 'onmouseover', 'onmouseout', 'onmousedown', 'onmouseup',
        'onkeydown', 'onkeyup', 'onkeypress', 'onfocus', 'onblur', 'onchange', 'onsubmit'
      ], // Block all event handlers for security
      ALLOW_UNKNOWN_PROTOCOLS: false, // More secure
      FORCE_BODY: true,
      RETURN_DOM: false,
      RETURN_DOM_FRAGMENT: false,
      KEEP_CONTENT: true,
      ALLOW_ARIA_ATTR: true,
    });
  }, [selectedEmail?.bodyHtml]);


  // Load email content into iframe after rendering
  useEffect(() => {
    if (iframeRef.current && sanitizedHtml) {
      setIframeLoading(true);
      setIframeError(null);
      const iframe = iframeRef.current;
      const iframeDocument = iframe.contentDocument || iframe.contentWindow?.document;
      
      if (iframeDocument) {
        try {
          // Create HTML structure with email-friendly styles
          iframeDocument.open();
          iframeDocument.write(`
            <!DOCTYPE html>
            <html>
              <head>
                <meta charset="utf-8">
                <meta name="viewport" content="width=device-width, initial-scale=1">
                <base target="_blank"> <!-- Force all links to open in new tab -->
                <style>
                  /* Gmail-compatible email rendering */
                  html, body {
                    margin: 0;
                    padding: 0;
                    font-family: arial, sans-serif;
                    font-size: 13px;
                    color: #222;
                    line-height: 1.4;
                    word-wrap: break-word;
                    overflow-wrap: break-word;
                    width: 100%;
                    max-width: 100%;
                    overflow-x: auto;
                    background-color: #fff !important;
                    -webkit-text-size-adjust: 100%;
                    -ms-text-size-adjust: 100%;
                  }
                  
                  /* Main content container with minimal interference */
                  .email-content {
                    display: block;
                    font-family: inherit;
                    color: #222 !important;
                    line-height: inherit;
                    word-wrap: break-word;
                    overflow-wrap: break-word;
                    width: 100%;
                    max-width: 100%;
                    overflow-x: auto;
                    padding: 1.5rem;
                    font-size: inherit;
                    background-color: #fff !important;
                  }
                  
                  /* Responsive adjustments */
                  @media (max-width: 640px) {
                    .email-content {
                      padding: 1rem;
                    }
                  }
                  
                  /* Preserve email typography while providing sensible defaults */
                  .email-content h1,
                  .email-content h2,
                  .email-content h3,
                  .email-content h4,
                  .email-content h5,
                  .email-content h6 {
                    margin-top: 1.2em;
                    margin-bottom: 0.6em;
                    font-weight: bold;
                    line-height: 1.2;
                  }
                  
                  .email-content h1 { font-size: 2em; }
                  .email-content h2 { font-size: 1.75em; }
                  .email-content h3 { font-size: 1.5em; }
                  .email-content h4 { font-size: 1.25em; }
                  .email-content h5 { font-size: 1em; }
                  .email-content h6 { font-size: 0.875em; }
                  
                  .email-content p {
                    margin: 0 0 1em 0;
                  }
                  
                  .email-content a {
                    color: #1a73e8;
                    text-decoration: underline;
                  }
                  
                  .email-content a:hover {
                    color: #1557b0;
                  }
                  
                  /* Preserve email formatting elements */
                  .email-content strong, 
                  .email-content b {
                    font-weight: bold;
                  }
                  
                  .email-content em,
                  .email-content i {
                    font-style: italic;
                  }
                  
                  .email-content u {
                    text-decoration: underline;
                  }
                  
                  .email-content s,
                  .email-content strike {
                    text-decoration: line-through;
                  }
                  
                  /* Code elements */
                  .email-content code,
                  .email-content pre {
                    font-family: monospace;
                    background-color: #f8f9fa;
                    border-radius: 3px;
                  }
                  
                  .email-content code {
                    padding: 0.2em 0.4em;
                    font-size: 0.9em;
                  }
                  
                  .email-content pre {
                    padding: 1rem;
                    overflow-x: auto;
                    font-size: 0.9em;
                    line-height: 1.5;
                    margin-bottom: 1rem;
                  }
                  
                  /* Images - responsive but preserve aspect ratio */
                  .email-content img {
                    max-width: 100%;
                    height: auto;
                    margin: 0.5rem 0;
                  }
                  
                  /* Tables - preserve email table layouts */
                  .email-content table {
                    border-collapse: separate;
                    mso-table-lspace: 0pt;
                    mso-table-rspace: 0pt;
                    max-width: 100%;
                    margin-bottom: 1rem;
                  }
                  
                  .email-content td, 
                  .email-content th {
                    padding: 0.5rem;
                    vertical-align: top;
                    font-family: inherit;
                    font-size: inherit;
                  }
                  
                  .email-content th {
                    font-weight: bold;
                  }
                  
                  /* Lists */
                  .email-content ul,
                  .email-content ol {
                    padding-left: 2em;
                    margin-bottom: 1rem;
                  }
                  
                  .email-content li {
                    margin-bottom: 0.25rem;
                  }
                  
                  /* Blockquotes - Gmail style */
                  .email-content blockquote {
                    margin: 0 0 0 0.8ex;
                    border-left: 1px solid #ccc;
                    padding-left: 1ex;
                    color: #500050;
                  }
                  
                  /* Horizontal rule */
                  .email-content hr {
                    border: 0;
                    height: 1px;
                    background-color: #ccc;
                    margin: 1rem 0;
                  }
                  
                  /* Minimal responsive fixes without breaking layouts */
                  .email-content {
                    max-width: 100%;
                    box-sizing: border-box;
                  }
                  
                  .email-content * {
                    box-sizing: border-box;
                  }
                  
                  /* Only override extremely wide elements */
                  .email-content [style*="width:"][style*="px"] {
                    max-width: 100% !important;
                  }
                  
                  /* Preserve button styling */
                  .email-content .button,
                  .email-content [class*="btn"],
                  .email-content [class*="button"] {
                    display: inline-block;
                    text-decoration: none;
                    cursor: pointer;
                  }
                  
                  /* Dark mode support - but preserve email content */
                  @media (prefers-color-scheme: dark) {
                    /* Only apply dark mode to the outer container, not email content */
                    body {
                      background-color: #1a1a1a;
                    }
                    
                    /* Keep email content always light for better readability */
                    .email-content {
                      background-color: #fff !important;
                      color: #222 !important;
                    }
                    
                    /* Only darken elements that are clearly UI, not email content */
                    .email-content a {
                      color: #1a73e8 !important; /* Keep Gmail blue links */
                    }
                    
                    .email-content a:hover {
                      color: #1557b0 !important;
                    }
                  }
                </style>
              </head>
              <body>
                <div class="email-content">
                  ${sanitizedHtml}
                </div>
              </body>
            </html>
          `);
          iframeDocument.close();
          
          // Adjust iframe height based on content
          const checkHeight = () => {
            if (iframeDocument.body) {
              try {
                const scrollHeight = Math.max(500, iframeDocument.body.scrollHeight + 40); // Add padding, minimum 500px
                setIframeHeight(scrollHeight);
                iframe.style.height = `${scrollHeight}px`;
                setIframeLoading(false);
              } catch (err) {
                console.error("Error adjusting iframe height:", err);
                setIframeLoading(false);
                // Don't set error since we can still display the content
              }
            }
          };
          
          // Initial check
          setTimeout(checkHeight, 200); // Slightly longer timeout for better rendering
          
          // Check again after images might have loaded
          setTimeout(checkHeight, 1000);
          
          // Final check after all assets loaded
          window.addEventListener('load', checkHeight);
          
          // Observe changes
          const resizeObserver = new ResizeObserver(checkHeight);
          
          try {
            resizeObserver.observe(iframeDocument.body);
            
            return () => {
              resizeObserver.disconnect();
              window.removeEventListener('load', checkHeight);
            };
          } catch (err) {
            console.error("Error observing iframe body:", err);
            setIframeLoading(false);
            // Still allow the content to display
          }
        } catch (err) {
          console.error("Error setting up iframe content:", err);
          setIframeError("Une erreur s'est produite lors de l'affichage de cet email. Essayez de l'afficher en texte simple.");
          setIframeLoading(false);
        }
      }
    }
  }, [sanitizedHtml]);

  useEffect(() => {
    // Check connection status using the backend function
    const checkConnection = async () => {
      setAuthLoading(true);
      try {
        const { data, error } = await supabase.functions.invoke('check-google-connection');
        if (error) {
          console.error("Error checking Google connection in GmailInbox:", error);
          setIsConnected(false);
        } else {
          setIsConnected(data.isConnected);
          if (data.isConnected) {
            // Fetch Gmail labels when connected
            try {
              const labels = await gmailService.getLabels();
              setGmailLabels(labels);
            } catch (labelError) {
              console.error("Error fetching Gmail labels:", labelError);
            }
          }
        }
      } catch (err) {
        console.error("Exception checking Google connection in GmailInbox:", err);
        setIsConnected(false);
      }
      setAuthLoading(false);
    };
    
    checkConnection();
  }, []);
  
  // Separate useEffect to handle section changes
  useEffect(() => {
    if (isConnected === true) {
      console.log(`GmailInbox: Section changed to: ${currentSection}, fetching emails...`);
      fetchEmailsForSection(currentSection);
    }
  }, [isConnected, currentSection]);

  // Add auto-refresh functionality
  useEffect(() => {
    // Initial fetch
    if (isConnected === true) {
      console.log('Auto-refresh: Initial fetch');
      fetchEmailsForSection(currentSection);
      fetchUnreadCount();
    }

    // Set up auto-refresh interval
    const intervalId = setInterval(() => {
      if (isConnected === true) {
        console.log('Auto-refresh: Refreshing emails');
        fetchEmailsForSection(currentSection);
        fetchUnreadCount();
      }
    }, autoRefreshInterval);

    // Clean up on unmount
    return () => clearInterval(intervalId);
  }, [isConnected, autoRefreshInterval]);

  // Add a useEffect to handle URL search parameter changes
  useEffect(() => {
    if (urlSearchQuery && isConnected) {
      handleSearch(urlSearchQuery);
    }
  }, [urlSearchQuery, isConnected]);

  // Connect to header search on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).setEmailSearchCallback) {
      (window as any).setEmailSearchCallback((query: string) => {
        setSearchQuery(query); // Keep local search query in sync
        handleSearch(query);
      });
    }
    return () => {
      if (typeof window !== 'undefined' && (window as any).setEmailSearchCallback) {
        (window as any).setEmailSearchCallback(null);
      }
    };
  }, []);

  const fetchUnreadCount = async () => {
    try {
      const unreadEmails = await gmailService.getUnreadEmails(20);
      setUnreadCount(unreadEmails.length);
    } catch (error: any) {
      console.error("Error fetching unread count:", error);
      
      // Handle authentication errors for unread count (don't show toast for this secondary functionality)
      if (error.message?.startsWith('GMAIL_AUTH_REQUIRED:') || 
          error.message?.startsWith('GMAIL_AUTH_EXPIRED:') || 
          error.message?.startsWith('GMAIL_AUTH_REVOKED:') ||
          error.message?.includes('auth') || error.message?.includes('token') || error.message?.includes('401')) {
        console.warn('Setting isConnected to false due to auth error in fetchUnreadCount');
        setIsConnected(false);
      }
      // Don't set the error state as this is secondary functionality
    }
  };

  const fetchEmailsForSection = async (section: MailboxSection) => {
    if (isConnected === false) {
      console.warn("Attempted to fetch emails while explicitly not connected.");
      setError("Connexion Google requise pour afficher les emails.");
      setLoading(false);
      return;
    }
    
    if (isConnected === null) {
      console.log("Still checking connection, skipping email fetch for now.");
      return;
    }

    console.log(`GmailInbox: Starting fetch for section: ${section}`);
    setLoading(true);
    setError(null);
    
    try {
      let fetchedEmails: EmailMessage[] = [];
      
      console.log(`GmailInbox: Fetching emails for section: ${section} (${pageSize} emails)`);
      
      // Fetch emails based on the current section
      switch (section) {
        case 'inbox':
          console.log(`GmailInbox: Making API call for inbox emails...`);
          fetchedEmails = await gmailService.getInboxEmails(pageSize);
          break;
        case 'sent':
          console.log(`GmailInbox: Making API call for sent emails...`);
          fetchedEmails = await gmailService.getSentEmails(pageSize);
          break;
        case 'drafts':
          console.log(`GmailInbox: Making API call for draft emails...`);
          fetchedEmails = await gmailService.getDraftEmails(pageSize);
          break;
        case 'important':
          console.log(`GmailInbox: Making API call for important emails...`);
          fetchedEmails = await gmailService.getImportantEmails(pageSize);
          break;
        case 'trash':
          console.log(`GmailInbox: Making API call for trash emails...`);
          fetchedEmails = await gmailService.getEmailsByQuery('in:trash', pageSize);
          break;
        case 'spam':
          console.log(`GmailInbox: Making API call for spam emails...`);
          fetchedEmails = await gmailService.getEmailsByQuery('in:spam', pageSize);
          break;
        default:
          // Handle custom labels
          const label = gmailLabels.find(l => l.id === section || l.name === section);
          if (label) {
            console.log(`GmailInbox: Making API call for label ${label.name}...`);
            fetchedEmails = await gmailService.getEmailsByQuery(`label:${label.name}`, pageSize);
          } else {
            console.log(`GmailInbox: No matching section, defaulting to inbox...`);
            fetchedEmails = await gmailService.getInboxEmails(pageSize);
          }
      }
      
      console.log(`GmailInbox: Fetched ${fetchedEmails.length} emails for section: ${section}`);
      
      // Debug log email IDs to see if they're different between sections
      if (fetchedEmails.length > 0) {
        console.log(`GmailInbox: First email ID in ${section}: ${fetchedEmails[0].id}`);
        console.log(`GmailInbox: First email subject in ${section}: ${fetchedEmails[0].subject}`);
      } else {
        console.log(`GmailInbox: No emails found for section: ${section}`);
      }
      
      // Sort emails by date, newest first
      fetchedEmails.sort((a, b) => {
        const dateA = a.date ? new Date(a.date).getTime() : 0;
        const dateB = b.date ? new Date(b.date).getTime() : 0;
        return dateB - dateA;
      });
      
      setEmails(fetchedEmails);
      
      // Explicitly nullify selectedEmail when no emails are found
      if (fetchedEmails.length === 0) {
        setSelectedEmail(null);
      }
      // If we have emails and none selected, select the first (newest) one
      else if (!selectedEmail) {
        setSelectedEmail(fetchedEmails[0]);
      }
      
    } catch (error: any) {
      console.error(`GmailInbox: Error fetching emails for section ${section}:`, error);
      
      // Handle specific authentication errors with better user messaging
      if (error.message?.startsWith('GMAIL_AUTH_REQUIRED:')) {
        const message = error.message.replace('GMAIL_AUTH_REQUIRED: ', '');
        setError(`Authentification Google requise: ${message}`);
        setIsConnected(false);
        toast({
          title: "Authentification Google requise",
          description: message,
          variant: "destructive",
        });
      } else if (error.message?.startsWith('GMAIL_AUTH_EXPIRED:')) {
        const message = error.message.replace('GMAIL_AUTH_EXPIRED: ', '');
        setError(`Authentification Google expirée: ${message}`);
        setIsConnected(false);
        toast({
          title: "Authentification Google expirée",
          description: message,
          variant: "destructive",
        });
      } else if (error.message?.startsWith('GMAIL_AUTH_REVOKED:')) {
        const message = error.message.replace('GMAIL_AUTH_REVOKED: ', '');
        setError(`Accès Google révoqué: ${message}`);
        setIsConnected(false);
        toast({
          title: "Accès Google révoqué",
          description: message,
          variant: "destructive",
        });
      } else if (error.message?.includes('auth') || error.message?.includes('token') || error.message?.includes('401')) {
        // Generic authentication error handling
        console.warn('Setting isConnected to false due to auth error');
        setIsConnected(false);
        setError("Problème d'authentification Google. Veuillez vous reconnecter.");
        toast({
          title: "Erreur d'authentification",
          description: "Votre connexion Google a expiré. Veuillez vous reconnecter.",
          variant: "destructive",
        });
      } else {
        // Generic error handling
        setError(`Impossible de charger les emails: ${error.message}`);
        toast({
          title: "Erreur de chargement",
          description: `Impossible de charger les emails: ${error.message}`,
          variant: "destructive",
        });
      }
      
      setEmails([]);
      setSelectedEmail(null); // Ensure no selected email when error occurs
    } finally {
      setLoading(false);
      console.log(`GmailInbox: Finished fetch for section: ${section}`);
    }
  };

  const handleSearch = async (query: string = '') => {
    if (!query.trim()) {
      // Clear search and return to current section
      setSearchQuery('');
      fetchEmailsForSection(currentSection);
      return;
    }
    
    console.log(`GmailInbox: Searching emails with query: "${query}"`);
    setLoading(true);
    setError(null);
    
    try {
      // Enhanced Gmail search with better query handling
      let searchQuery = query.trim();
      
      // Support Gmail-style search operators if not already present
      if (!searchQuery.includes(':') && !searchQuery.startsWith('"')) {
        // If it's just text, search in subject, from, and body
        searchQuery = `(subject:${searchQuery} OR from:${searchQuery} OR ${searchQuery})`;
      }
      
      console.log(`GmailInbox: Enhanced search query: "${searchQuery}"`);
      const fetchedEmails = await gmailService.getEmailsByQuery(searchQuery, 30); // Increased limit for search
      
      console.log(`GmailInbox: Found ${fetchedEmails.length} emails for search: "${query}"`);
      setEmails(fetchedEmails);
      
      // Reset pagination for search results
      setHasMoreEmails(false);
      setNextPageToken(null);
      
    } catch (error: any) {
      console.error('Error searching emails:', error);
      setError(`Impossible de rechercher les emails: ${error.message}`);
      setEmails([]);
      
      // Handle authentication errors
      if (error.message?.includes('auth') || error.message?.includes('token') || error.message?.includes('401')) {
        console.warn('Setting isConnected to false due to auth error in search');
        setIsConnected(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSectionChange = (section: MailboxSection) => {
    if (section === currentSection) {
      console.log(`GmailInbox: Refreshing current section: ${section}`);
      fetchEmailsForSection(section);
      return;
    }
    
    console.log(`GmailInbox: Changing section from ${currentSection} to ${section}`);
    
    // Immediate UI feedback - update section first
    setCurrentSection(section);
    localStorage.setItem('gmail-section', section);
    
    // Start smooth transition
    setIsTransitioning(true);
    setLoading(true);
    
    // Reset state immediately for responsive feel
    setPageSize(20);
    setHasMoreEmails(true);
    setNextPageToken(null);
    setSearchQuery('');
    setSelectedEmail(null);
    setEmails([]); // Clear existing emails immediately
    
    // Fetch new emails without delay
    fetchEmailsForSection(section).finally(() => {
      // Complete transition after fetch completes
      setTimeout(() => {
        setIsTransitioning(false);
      }, 200);
    });
  };

  const formatEmailAddress = (emailAddress: string) => {
    const match = emailAddress.match(/([^<]+)<([^>]+)>/);
    if (match) {
      return match[1].trim(); // Return the name part
    }
    return emailAddress; // Return the full email if no name part
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    if (date.getTime() >= today.getTime()) {
      // Today: show time only
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } else if (date.getTime() >= yesterday.getTime()) {
      // Yesterday
      return "Hier";
    } else if (date.getFullYear() === now.getFullYear()) {
      // Same year: show day and month
      return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
    } else {
      // Different year: show day, month and year
      return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handlePreviewAttachment = (messageId: string, attachmentId: string, filename: string, mimeType: string, size: number) => {
    setPreviewAttachment({
      messageId,
      attachmentId,
      filename,
      mimeType,
      size
    });
  };

  const downloadAttachment = async (messageId: string, attachmentId: string, filename: string) => {
    try {
      setLoading(true); // Maybe a different loading state for attachments?
      console.log(`Attempting to download attachment: msgId=${messageId}, attId=${attachmentId}`);
      
      // Call the service method instead of direct fetch
      const attachmentData = await gmailService.getAttachment(messageId, attachmentId);

      if (attachmentData && attachmentData.data) {
        // Google API returns base64url, need to convert to base64
        const base64Data = attachmentData.data.replace(/-/g, '+').replace(/_/g, '/');
        
        // Create a blob from the base64 data
        const byteCharacters = atob(base64Data);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        // Determine mime type (you might have it from the email detail already)
        // For simplicity, using generic octet-stream or trying to find it
        const mimeType = emails.find(e => e.id === messageId)
                                ?.attachments?.find(a => a.attachmentId === attachmentId)?.mimeType || 'application/octet-stream';
        const blob = new Blob([byteArray], { type: mimeType });

        // Create a link and trigger download
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href); // Clean up
        
         toast({ title: "Téléchargement", description: `"${filename}" téléchargé.` });

      } else {
        throw new Error("Attachment data not found in response.");
      }

    } catch (err: any) {
      console.error("Error downloading attachment:", err);
      const errorMessage = err.message || "Impossible de télécharger la pièce jointe.";
      setError(errorMessage); // Set component error state
      toast({
        title: "Erreur Téléchargement",
        description: errorMessage,
        variant: "destructive",
      });
        // Optional: Check if error indicates auth failure
       if (errorMessage.includes('token') || errorMessage.includes('Unauthorized') || errorMessage.includes('401')) {
           console.warn("Setting isConnected to false due to attachment download error.");
           setIsConnected(false); 
       }
    } finally {
      setLoading(false); // Reset loading state
    }
  };

  const handleReplyClick = () => {
    if (!selectedEmail || !selectedEmail.from) return;
    
    // Extract email address from "Name <email@example.com>" format
    let email = selectedEmail.from;
    const match = selectedEmail.from.match(/<([^>]+)>/);
    if (match) {
      email = match[1];
    }
    
    // Structured reply format with visual separation for original message
    const originalMessageDate = selectedEmail.date ? formatDate(selectedEmail.date) : 'Unknown date';
    const originalSender = formatEmailAddress(selectedEmail.from || '');
    const originalSubject = selectedEmail.subject || '';
    const originalContent = decodeEntities(selectedEmail.bodyText || selectedEmail.snippet || '');
    
    // Set up reply with Re: subject and a special delimiter for the original message
    // that will be processed into HTML by ComposeEmail component
    setReplyTo({
      email,
      subject: selectedEmail.subject ? `Re: ${selectedEmail.subject.replace(/^Re: /i, '')}` : '',
      body: `

---ORIGINAL_MESSAGE_START---
From: ${originalSender}
Date: ${originalMessageDate}
Subject: ${originalSubject}

${originalContent}
---ORIGINAL_MESSAGE_END---`
    });
    
    setShowCompose(true);
  };

  const handleCloseCompose = () => {
    setShowCompose(false);
    setReplyTo(null);
  };

  const handleSendSuccess = () => {
    toast({
      title: "Email envoyé",
      description: "Votre email a été envoyé avec succès."
    });
    
    // Refresh the inbox after sending
    fetchEmailsForSection(currentSection);
  };

  // Section name mapping for UI display
  const getSectionName = (section: MailboxSection): string => {
    switch (section) {
      case 'inbox': return 'Boîte de réception';
      case 'sent': return 'Envoyés';
      case 'drafts': return 'Brouillons';
      case 'important': return 'Importants';
      case 'trash': return 'Corbeille';
      case 'spam': return 'Indésirables';
      default: 
        // Check if it's a custom label
        const label = gmailLabels.find(l => l.id === section || l.name === section);
        return label ? label.name : 'Boîte de réception';
    }
  };
  
  // Get icon for each section
  const getSectionIcon = (section: MailboxSection) => {
    switch (section) {
      case 'inbox': return <Inbox className="h-4 w-4" />;
      case 'sent': return <Send className="h-4 w-4" />;
      case 'drafts': return <FileText className="h-4 w-4" />;
      case 'important': return <Star className="h-4 w-4" />;
      case 'trash': return <Trash2 className="h-4 w-4" />;
      case 'spam': return <AlertCircle className="h-4 w-4" />;
      default: return <Mail className="h-4 w-4" />; // Generic icon for custom labels
    }
  };

  // Function to handle "Compose New Email" button click
  const handleComposeNewEmail = () => {
    setReplyTo(null);
    setShowCompose(true);
  };

  // Function to load more emails incrementally with proper pagination
  const loadMoreEmails = async () => {
    if (loadingMore || !hasMoreEmails || loading) return;
    
    console.log(`GmailInbox: Loading more emails for section: ${currentSection} with pageToken: ${nextPageToken || 'none'}`);
    setLoadingMore(true);
    
    try {
      let result: { emails: EmailMessage[], nextPageToken?: string };
      
      // Use the new paginated methods for proper cursor-based pagination
      switch (currentSection) {
        case 'inbox':
          result = await gmailService.getInboxEmailsPaginated(20, nextPageToken || undefined);
          break;
        case 'sent':
          result = await gmailService.getSentEmailsPaginated(20, nextPageToken || undefined);
          break;
        case 'drafts':
          result = await gmailService.getEmailsByQueryPaginated('in:drafts', 20, nextPageToken || undefined);
          break;
        case 'important':
          result = await gmailService.getEmailsByQueryPaginated('is:important', 20, nextPageToken || undefined);
          break;
        case 'trash':
          result = await gmailService.getEmailsByQueryPaginated('in:trash', 20, nextPageToken || undefined);
          break;
        case 'spam':
          result = await gmailService.getEmailsByQueryPaginated('in:spam', 20, nextPageToken || undefined);
          break;
        default:
          // Handle custom labels for pagination
          const label = gmailLabels.find(l => l.id === currentSection || l.name === currentSection);
          if (label) {
            result = await gmailService.getEmailsByQueryPaginated(`label:${label.name}`, 20, nextPageToken || undefined);
          } else {
            result = await gmailService.getInboxEmailsPaginated(20, nextPageToken || undefined);
          }
      }
      
      const { emails: newEmails, nextPageToken: newNextPageToken } = result;
      
      // Sort new emails by date, newest first
      newEmails.sort((a, b) => {
        const dateA = a.date ? new Date(a.date).getTime() : 0;
        const dateB = b.date ? new Date(b.date).getTime() : 0;
        return dateB - dateA;
      });
      
      // Update pagination state
      setNextPageToken(newNextPageToken || null);
      setHasMoreEmails(!!newNextPageToken);
      
      // Append new emails to existing ones (don't replace!)
      if (newEmails.length > 0) {
        setEmails(prevEmails => [...prevEmails, ...newEmails]);
        console.log(`GmailInbox: Added ${newEmails.length} new emails. Total: ${emails.length + newEmails.length}. NextPageToken: ${newNextPageToken || 'none'}`);
      } else {
        setHasMoreEmails(false);
        console.log(`GmailInbox: No more emails to load for section: ${currentSection}`);
      }
      
    } catch (error: any) {
      console.error(`Error loading more emails:`, error);
      
      // Handle specific authentication errors
      if (error.message?.startsWith('GMAIL_AUTH_REQUIRED:') || 
          error.message?.startsWith('GMAIL_AUTH_EXPIRED:') || 
          error.message?.startsWith('GMAIL_AUTH_REVOKED:') ||
          error.message?.includes('auth') || error.message?.includes('token') || error.message?.includes('401')) {
        console.warn('Setting isConnected to false due to auth error in loadMoreEmails');
        setIsConnected(false);
        toast({
          title: "Authentification requise",
          description: "Votre connexion Google a expiré. Veuillez vous reconnecter pour charger plus d'emails.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Erreur",
          description: "Impossible de charger plus d'emails",
          variant: "destructive",
        });
      }
    } finally {
      setLoadingMore(false);
    }
  };

  // Infinite scroll implementation using Intersection Observer with mobile optimization
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry.isIntersecting && !loadingMore && hasMoreEmails && !loading) {
          console.log('GmailInbox: Intersection observed, loading more emails...');
          loadMoreEmails();
        }
      },
      {
        threshold: 0.1,
        rootMargin: '300px', // Increased for better mobile experience - start loading earlier
      }
    );

    if (observerTarget.current) {
      observer.observe(observerTarget.current);
    }

    return () => {
      if (observerTarget.current) {
        observer.unobserve(observerTarget.current);
      }
    };
  }, [loadingMore, hasMoreEmails, loading, emails.length, nextPageToken]);

  // Reset pagination when changing sections
  useEffect(() => {
    setPageSize(20);
    setHasMoreEmails(true);
    setNextPageToken(null);
    setIsInitialLoad(true);
  }, [currentSection]);

  // Cleanup search timeout on unmount
  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  // Update the selectedEmail handler with smooth transitions
  const handleSelectEmail = (email: EmailMessage) => {
    // If there's already a selected email, trigger transition
    if (selectedEmail && selectedEmail.id !== email.id) {
      setIsTransitioning(true);
      setPreviousEmail(selectedEmail);
      
      // Start transition animation
      setTimeout(() => {
        setSelectedEmail(email);
        setIframeLoading(true);
        setIframeHeight(500);
        setIframeError(null);
        
        // End transition after content loads
        setTimeout(() => {
          setIsTransitioning(false);
          setPreviousEmail(null);
        }, 200);
      }, 150);
    } else {
      // First email selection or same email - no transition needed
      setSelectedEmail(email);
      setIframeLoading(true);
      setIframeHeight(500);
      setIframeError(null);
    }
      };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin mr-2" />
        <p>Vérification de la connexion Gmail...</p>
      </div>
    );
  }

  if (isConnected === false) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6">
        <AlertCircle className="h-12 w-12 text-destructive mb-4" />
        <h2 className="text-xl font-semibold mb-2">Connexion Gmail requise</h2>
        <p className="text-muted-foreground text-center mb-6">
          Pour accéder à vos emails, vous devez vous connecter à votre compte Gmail.
        </p>
        <GoogleAuthButton />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Main Tab Navigation with Refresh/New Message */}
      <div className="border-b">
        <div className="px-4 py-3 flex items-center justify-between">
          <div className="group relative">
            <Tabs 
              value={currentSection} 
              onValueChange={(value) => handleSectionChange(value as MailboxSection)}
              className="w-full"
            >
              {/* Only active section is visible by default, with dynamic name */}
              <TabsList className="h-10">
                <TabsTrigger 
                  value={currentSection} 
                  className="flex items-center gap-1 relative after:content-[''] after:w-2 after:h-2 after:border-r after:border-b after:border-foreground/50 after:absolute after:right-1 after:top-[45%] after:rotate-45 after:opacity-70"
                >
                  {getSectionIcon(currentSection)}
                  <span className="mr-3">{getSectionName(currentSection)}</span>
                  {currentSection === 'inbox' && unreadCount > 0 && (
                    <Badge variant="destructive" className="ml-1 mr-3">
                      {unreadCount}
                    </Badge>
                  )}
                </TabsTrigger>
                
                {/* Other sections appear on hover to the right */}
                <div 
                  className="absolute z-10 left-full -mt-1 ml-1 bg-background border rounded-md shadow-md flex opacity-0 group-hover:opacity-100 transition-all duration-200 invisible group-hover:visible origin-left scale-95 group-hover:scale-100"
                >
                  {currentSection !== 'sent' && (
                    <TabsTrigger 
                      value="sent" 
                      className="flex items-center gap-1 px-3 py-2 border-r hover:bg-muted data-[state=active]:bg-muted/60 data-[state=active]:font-medium"
                    >
                      <Send className="h-4 w-4" />
                      <span>Envoyés</span>
                    </TabsTrigger>
                  )}
                  
                  {currentSection !== 'drafts' && (
                    <TabsTrigger 
                      value="drafts" 
                      className="flex items-center gap-1 px-3 py-2 border-r hover:bg-muted data-[state=active]:bg-muted/60 data-[state=active]:font-medium"
                    >
                      <FileText className="h-4 w-4" />
                      <span>Brouillons</span>
                    </TabsTrigger>
                  )}
                  
                  {currentSection !== 'inbox' && (
                    <TabsTrigger 
                      value="inbox" 
                      className="flex items-center gap-1 px-3 py-2 border-r hover:bg-muted data-[state=active]:bg-muted/60 data-[state=active]:font-medium"
                    >
                      <Inbox className="h-4 w-4" />
                      <span>Boîte de réception</span>
                      {unreadCount > 0 && (
                        <Badge variant="destructive" className="ml-1">
                          {unreadCount}
                        </Badge>
                      )}
                    </TabsTrigger>
                  )}
                  
                  {currentSection !== 'important' && (
                    <TabsTrigger 
                      value="important" 
                      className="flex items-center gap-1 px-3 py-2 border-r hover:bg-muted data-[state=active]:bg-muted/60 data-[state=active]:font-medium"
                    >
                      <Star className="h-4 w-4" />
                      <span>Importants</span>
                    </TabsTrigger>
                  )}
                  
                  {currentSection !== 'trash' && (
                    <TabsTrigger 
                      value="trash" 
                      className="flex items-center gap-1 px-3 py-2 border-r hover:bg-muted data-[state=active]:bg-muted/60 data-[state=active]:font-medium"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Corbeille</span>
                    </TabsTrigger>
                  )}
                  
                  {currentSection !== 'spam' && (
                    <TabsTrigger 
                      value="spam" 
                      className="flex items-center gap-1 px-3 py-2 hover:bg-muted data-[state=active]:bg-muted/60 data-[state=active]:font-medium"
                    >
                      <AlertCircle className="h-4 w-4" />
                      <span>Indésirables</span>
                    </TabsTrigger>
                  )}
                </div>
              </TabsList>
            </Tabs>
          </div>
          
          {/* Right side with refresh and compose buttons */}
          <div className="flex items-center gap-3 ml-4">
            <Button 
              variant="ghost" 
              size="icon" 
              onClick={() => fetchEmailsForSection(currentSection)} 
              disabled={loading} 
              title="Actualiser"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCcw className="h-4 w-4" />
              )}
            </Button>
            
            <Button 
              onClick={handleComposeNewEmail}
              className="gap-2"
              size="sm"
            >
              <Plus className="h-4 w-4" />
              Nouveau message
            </Button>
          </div>
        </div>
      </div>

      <div className="flex flex-1 h-full">
        {/* Email list - Flows with main page scroll (no more isolated container) */}
        <div className={`${selectedEmail ? 'hidden md:flex' : 'flex'} w-full md:w-2/5 lg:w-1/3 flex-shrink-0 border-r flex-col transition-all duration-300 ease-in-out ${
          isTransitioning ? 'opacity-70 scale-[0.99]' : 'opacity-100 scale-100'
        }`}>
          <div className="flex-1 overflow-y-auto">
            <div className="pb-4">
              {error && (
                <div className="p-4 text-destructive text-sm">
                  <AlertCircle className="h-4 w-4 inline mr-2" />
                  {error}
                </div>
              )}

              {/* Search results indicator */}
              {searchQuery && (
                <div className="p-4 bg-muted/30 border-b text-sm flex items-center gap-2">
                  <Search className="h-4 w-4 text-muted-foreground" />
                  <span>Résultats de recherche pour : <strong>"{searchQuery}"</strong></span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto text-xs"
                    onClick={() => {
                      setSearchQuery('');
                      fetchEmailsForSection(currentSection);
                    }}
                  >
                    Effacer la recherche
                  </Button>
                </div>
              )}
              
              {loading && emails.length === 0 ? (
                <div className="space-y-1 p-2">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div key={index} className="p-4 rounded-lg bg-accent/10">
                      <EmailSkeleton />
                    </div>
                  ))}
                </div>
              ) : emails.length === 0 && !loading && !error ? (
                <div className="p-12 text-muted-foreground text-center animate-fade-in">
                  <div className="flex justify-center mb-4 opacity-50 transform scale-110">
                    {getSectionIcon(currentSection)}
                  </div>
                  <h3 className="text-base font-medium mb-2">Aucun email trouvé</h3>
                  <p className="text-sm">
                    {currentSection === 'inbox' ? 'Votre boîte de réception est vide.' : 
                     `Aucun email dans ${getSectionName(currentSection).toLowerCase()}.`}
                  </p>
                  <p className="text-xs mt-2 opacity-75">
                    Les nouveaux emails apparaîtront automatiquement ici.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-1 p-2">
                    {emails.map((email) => (
                      <div 
                        key={email.id}
                        className={`group relative p-4 rounded-lg cursor-pointer transition-all duration-200 ease-in-out hover:bg-muted/50 border border-transparent ${
                          selectedEmail?.id === email.id 
                            ? 'bg-muted/80 border-muted-foreground/20 shadow-sm' 
                            : 'bg-background hover:bg-muted/30'
                        }`}
                        onClick={() => handleSelectEmail(email)}
                      >
                        {/* Email content */}
                        <div>
                          <div className="flex justify-between items-start gap-3 mb-2">
                            <div className="truncate text-sm font-medium text-foreground/90">
                              {formatEmailAddress(email.from || '')}
                            </div>
                            <div className="text-xs text-muted-foreground whitespace-nowrap flex-shrink-0">
                              {email.date ? formatDate(email.date) : ''}
                            </div>
                          </div>
                          
                          <div className="text-sm truncate mb-1 text-foreground/80">
                            {email.subject || '(Aucun objet)'}
                          </div>
                          
                          <div className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                            {email.snippet || 'Aucun aperçu disponible'}
                          </div>
                        </div>
                        
                        {/* Selection indicator */}
                        {selectedEmail?.id === email.id && (
                          <div className="absolute right-3 top-1/2 -translate-y-1/2 w-2 h-2 bg-foreground/50 rounded-full"></div>
                        )}
                      </div>
                    ))}
                  </div>
                  
                  {/* Intersection Observer trigger element */}
                  {hasMoreEmails && (
                    <div 
                      ref={observerTarget}
                      className="h-4 flex items-center justify-center"
                    >
                      {loadingMore && (
                        <div className="space-y-1 px-2">
                          {Array.from({ length: 2 }).map((_, index) => (
                            <div key={`loading-${index}`} className="p-4 rounded-lg bg-accent/10">
                              <EmailSkeleton />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  
                  {/* End of list indicator */}
                  {!hasMoreEmails && emails.length > 0 && (
                    <div className="p-4 text-center text-sm text-muted-foreground border-t">
                      <div className="flex items-center justify-center space-x-2">
                        <div className="h-px bg-border flex-1"></div>
                        <span>Tous les emails ont été chargés</span>
                        <div className="h-px bg-border flex-1"></div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Email content - Flows naturally with main page scroll */}
        <div className={`${selectedEmail ? 'flex' : 'hidden md:flex'} flex-1 flex-col bg-muted/10 relative ${
          isTransitioning ? 'backdrop-blur-sm' : ''
        }`}>
          {selectedEmail ? (
            <div className={`flex flex-col min-h-screen sticky top-0 transition-all duration-300 ease-in-out ${
              isTransitioning ? 'opacity-50 scale-[0.98]' : 'opacity-100 scale-100'
            }`}>
              {/* Back button for mobile */}
              <div className="md:hidden p-4 border-b bg-card flex items-center gap-3 flex-shrink-0">
                <Button 
                  variant="ghost" 
                  size="sm"
                  onClick={() => setSelectedEmail(null)}
                  className="p-2"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                <span className="font-medium">Retour à la liste</span>
              </div>
              
              {/* Email header */}
              <div className={`p-6 border-b bg-card flex-shrink-0 transition-all duration-300 ease-in-out ${
                isTransitioning ? 'opacity-50 translate-y-1' : 'opacity-100 translate-y-0'
              }`}>
                <h1 className="text-xl font-semibold mb-4">{selectedEmail.subject}</h1>
                <div className="flex justify-between items-center">
                  <div>
                    <div className="font-medium">{formatEmailAddress(selectedEmail.from || '')}</div>
                    <div className="text-sm text-muted-foreground">
                      {selectedEmail.date ? formatDate(selectedEmail.date) : ''}
                    </div>
                  </div>
                  <Button 
                    variant="outline" 
                    className="gap-2" 
                    onClick={handleReplyClick}
                  >
                    <Send className="h-4 w-4" />
                    Répondre
                  </Button>
                </div>
              </div>
              
              {/* Email content - Flows naturally with main page scroll (no separate scroller) */}
              <div className="flex-1 p-6 bg-background">
                {/* Email Body */}
                {selectedEmail?.bodyHtml ? (
                  <div className={`max-w-3xl mx-auto email-iframe-container transition-all duration-300 ease-in-out ${
                    isTransitioning ? 'opacity-0 translate-y-2' : 'opacity-100 translate-y-0'
                  }`}>
                    {iframeLoading && (
                      <div className="email-iframe-loading py-8 flex items-center justify-center">
                        <div className="flex flex-col items-center space-y-3">
                          <Loader2 className="h-8 w-8 animate-spin text-primary" />
                          <p className="text-sm text-muted-foreground animate-pulse">Chargement du contenu...</p>
                        </div>
                      </div>
                    )}
                    
                    {iframeError ? (
                      <div className="email-display-error">
                        <div className="flex items-center mb-2">
                          <AlertCircle className="h-5 w-5 text-destructive mr-2" />
                          <p className="font-medium text-destructive">{iframeError}</p>
                        </div>
                        <div className="mt-2">
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => {
                              if (selectedEmail) {
                                // Set bodyHtml to null to force plain text display
                                setSelectedEmail({
                                  ...selectedEmail,
                                  bodyHtml: null
                                });
                              }
                            }}
                          >
                            Afficher en texte simple
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <iframe
                        ref={iframeRef}
                        className={`w-full border-0 transition-all duration-300 ease-in-out ${
                          iframeLoading || isTransitioning ? 'opacity-0' : 'opacity-100'
                        }`}
                        style={{ 
                          height: `${iframeHeight}px`, 
                          visibility: iframeLoading ? 'hidden' : 'visible',
                          backgroundColor: '#ffffff',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0'
                        }}
                        title="Email Content"
                        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                      />
                    )}
                  </div>
                ) : selectedEmail?.bodyText ? (
                  <div className={`max-w-3xl mx-auto email-content bg-background border border-border rounded-lg transition-all duration-300 ease-in-out ${
                    isTransitioning ? 'opacity-0 translate-y-2' : 'opacity-100 translate-y-0'
                  }`}>
                    <pre className="whitespace-pre-wrap">{decodeEntities(selectedEmail.bodyText)}</pre>
                  </div>
                ) : (
                  <div className={`max-w-3xl mx-auto email-content bg-background border border-border rounded-lg transition-all duration-300 ease-in-out ${
                    isTransitioning ? 'opacity-0 translate-y-2' : 'opacity-100 translate-y-0'
                  }`}>
                    <pre className="whitespace-pre-wrap">{decodeEntities(selectedEmail.snippet)}</pre>
                    <div className="mt-4 text-sm text-muted-foreground">
                      Note: Cet aperçu ne montre que le début du message.
                    </div>
                  </div>
                )}
                
                {/* Attachments Section */}
                {selectedEmail.attachments && selectedEmail.attachments.length > 0 && (
                  <div className="max-w-3xl mx-auto mt-8 border-t pt-4">
                    <h3 className="text-lg font-medium mb-4">Pièces jointes ({selectedEmail.attachments.length})</h3>
                    <div className="flex flex-wrap gap-3">
                      {selectedEmail.attachments.map((attachment) => {
                        const isPDF = attachment.mimeType === 'application/pdf' || attachment.filename.toLowerCase().endsWith('.pdf');
                        
                        return (
                          <div 
                            key={attachment.id} 
                            className="flex items-center border rounded p-3 gap-3 max-w-full hover:bg-muted/50 transition-colors"
                          >
                            <div className="flex-shrink-0">
                              {isPDF ? (
                                <FileText className="h-8 w-8 text-red-600" />
                              ) : (
                                <File className="h-8 w-8 text-primary" />
                              )}
                            </div>
                            <div className="flex-1 overflow-hidden">
                              <div className="truncate font-medium text-sm">{attachment.filename}</div>
                              <div className="text-xs text-muted-foreground">
                                {attachment.mimeType} • {formatFileSize(attachment.size)}
                              </div>
                            </div>
                            <div className="flex gap-1 flex-shrink-0">
                              {isPDF && (
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  className="h-8 w-8"
                                  onClick={() => handlePreviewAttachment(
                                    selectedEmail.id, 
                                    attachment.id, 
                                    attachment.filename,
                                    attachment.mimeType,
                                    attachment.size
                                  )}
                                  title="Aperçu"
                                >
                                  <Eye className="h-4 w-4" />
                                </Button>
                              )}
                              <Button 
                                variant="ghost" 
                                size="icon" 
                                className="h-8 w-8"
                                onClick={() => downloadAttachment(selectedEmail.id, attachment.id, attachment.filename)}
                                title="Télécharger"
                              >
                                <Download className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center p-12 h-full animate-fade-in">
              <div className="text-muted-foreground mb-6 flex justify-center opacity-40 transform scale-125">
                {getSectionIcon(currentSection)}
              </div>
              <h3 className="text-xl font-medium mb-3 text-center">{getSectionName(currentSection)}</h3>
              <p className="text-muted-foreground text-sm text-center max-w-md">
                {emails.length > 0 
                  ? "Sélectionnez un email dans la liste de gauche pour afficher son contenu complet ici."
                  : `Aucun email disponible dans ${getSectionName(currentSection).toLowerCase()}. Connectez-vous à Gmail pour synchroniser vos emails.`}
              </p>
              {emails.length > 0 && (
                <div className="mt-4 text-xs text-muted-foreground/60">
                  💡 Astuce : Utilisez la barre de recherche pour filtrer rapidement vos emails
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ComposeEmail 
        isOpen={showCompose}
        onClose={handleCloseCompose} 
        onSend={handleSendSuccess} 
        initialTo={replyTo?.email || ''}
        initialSubject={replyTo?.subject || ''}
        initialBody={replyTo?.body || ''}
      />

      {/* Attachment Preview Modal */}
      {previewAttachment && (
        <AttachmentPreviewModal
          isOpen={!!previewAttachment}
          onClose={() => setPreviewAttachment(null)}
          messageId={previewAttachment.messageId}
          attachmentId={previewAttachment.attachmentId}
          filename={previewAttachment.filename}
          mimeType={previewAttachment.mimeType}
          size={previewAttachment.size}
        />
      )}
    </div>
  );
};

export default GmailInbox; 