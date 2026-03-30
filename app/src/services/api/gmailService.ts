import { supabase } from "@/integrations/supabase/client";
import smartEmailService from "@/services/smartEmailService";

// Define interfaces locally or import from shared types
export interface EmailAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  attachmentId: string; // This is the ID used to fetch the attachment content
  data?: string; // Base64 encoded data, might be added after fetching
}

export interface EmailMessage {
  id: string;
  threadId: string;
  snippet: string;
  subject: string;
  from: string;
  to: string;
  cc?: string;
  date: string; // Keep as string, parse if needed
  bodyHtml?: string;
  bodyText?: string;
  attachments: EmailAttachment[];
  isUnread?: boolean;
  messageIdHeader?: string;
  referencesHeader?: string;
  labelIds?: string[]; // Add this to store Gmail labels
}

// Helper function to handle Supabase function invocation for Gmail
async function invokeGmailFunction(action: string, payload?: any) {
  // Get current user session
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  
  if (sessionError || !session?.user?.id) {
    console.error('Error fetching user session or user ID missing:', sessionError);
    throw new Error('User not authenticated or session expired.');
  }

  const userId = session.user.id;
  
  // Construct the body with userId included in the payload
  const body = { 
    action, 
    payload: { 
      ...payload, // Spread existing payload
      userId: userId // Add the userId
    } 
  };

  console.log(`Invoking gmail-proxy with action: ${action} for user: ${userId}`); // Add logging

  const { data, error } = await supabase.functions.invoke('gmail-proxy', {
    body: body // NEW
  });

  if (error) {
    console.error(`Error invoking gmail-proxy for action ${action}:`, error);
    let errorMessage = error.message || 'Failed to call Gmail proxy function.';
    
    try {
      const errorDetails = JSON.parse(error.context?.responseText || '{}');
      errorMessage = errorDetails.error || errorMessage;
      
      // Handle specific authentication/authorization errors
      if (errorMessage.includes('Google account not connected') || 
          errorMessage.includes('token not found') ||
          errorMessage.includes('Please reconnect your Google account') ||
          errorMessage.includes('access has been revoked')) {
        throw new Error('GMAIL_AUTH_REQUIRED: Your Google account connection has expired or been revoked. Please reconnect using the Google authentication button in Settings.');
      }
      
      if (errorMessage.includes('refresh token') && errorMessage.includes('available')) {
        throw new Error('GMAIL_AUTH_EXPIRED: Your Google authentication session has expired. This can happen after long periods of inactivity or if you changed your Google password. Please reconnect your Google account.');
      }
      
      if (errorMessage.includes('No refresh token available')) {
        throw new Error('GMAIL_REFRESH_TOKEN_MISSING: Your Google account connection is incomplete. This usually happens when reconnecting without proper permissions. Please disconnect and reconnect your Google account with full Gmail access.');
      }
      
    } catch (parseError) {
      // If JSON parsing fails, check if the original error indicates auth issues
      if (error.context?.status === 401) {
        throw new Error('GMAIL_AUTH_REQUIRED: Your Google account authentication has expired. Please reconnect your Google account.');
      }
    }
    
    throw new Error(errorMessage);
  }

  if (data && data.error) {
    console.error(`Google API Error via proxy for action ${action}:`, data.error, data.details);
    
    // Handle Google API specific errors
    if (data.error.includes && (
        data.error.includes('invalid_grant') || 
        data.error.includes('invalid_token') ||
        data.error.includes('unauthorized') ||
        data.error.includes('access has been revoked'))) {
      throw new Error('GMAIL_AUTH_REVOKED: Your Google account access has been revoked. Please reconnect your Google account.');
    }
    
    throw new Error(data.error);
  }

  return data;
}

/**
 * Service for interacting with the Gmail API via Supabase Edge Function
 */
class GmailService {

  constructor() {
    // No constructor logic needed now
  }

  /**
   * Fetches email messages (e.g., unread, specific query) with pagination support
   */
  public async listMessages(query: string = '', maxResults: number = 25, pageToken?: string): Promise<{ messages: { id: string, threadId: string }[], resultSizeEstimate?: number, nextPageToken?: string }> {
    // The proxy currently returns the raw list response which includes message IDs
    console.log(`GmailService.listMessages: Requesting with query "${query}", maxResults=${maxResults}, pageToken=${pageToken || 'none'}`);
    const response = await invokeGmailFunction('listMessages', { query, maxResults, pageToken });
    console.log(`GmailService.listMessages: Got response with ${response.messages?.length || 0} messages, nextPageToken=${response.nextPageToken || 'none'}`);
    return response;
  }

  /**
   * Fetches the full details of a specific email message
   */
  public async getMessage(messageId: string, format: 'full' | 'metadata' | 'minimal' = 'full'): Promise<any> { // Return type might need refinement based on actual Google API structure
    return invokeGmailFunction('getMessage', { messageId, format });
  }

  /**
   * Properly decodes base64-encoded UTF-8 email content
   */
  private decodeBase64UTF8(base64: string): string {
    try {
      // Gmail uses base64url encoding (- instead of +, _ instead of /)
      const base64Standard = base64.replace(/-/g, '+').replace(/_/g, '/');
      
      // Add padding if needed
      const padding = base64Standard.length % 4;
      const paddedBase64 = padding > 0 ? base64Standard + '='.repeat(4 - padding) : base64Standard;
      
      // Decode base64 to binary string
      const binaryString = atob(paddedBase64);
      
      // Convert binary string to UTF-8
      const utf8String = new TextDecoder('utf-8').decode(
        new Uint8Array([...binaryString].map(char => char.charCodeAt(0)))
      );
      
      return utf8String;
    } catch (error) {
      console.warn('Error decoding UTF-8 email content:', error);
      // Fallback to simple atob if UTF-8 decoding fails
      return atob(base64.replace(/-/g, '+').replace(/_/g, '/'));
    }
  }

  /**
   * Converts HTML to plain text for email
   */
  private htmlToPlainText(html: string): string {
    return html
      // Replace paragraph tags with double line breaks
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<p[^>]*>/gi, '')
      // Replace div tags with line breaks
      .replace(/<\/div>/gi, '\n')
      .replace(/<div[^>]*>/gi, '')
      // Replace br tags with line breaks
      .replace(/<br[^>]*>/gi, '\n')
      // Replace list items with bullet points
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<\/li>/gi, '\n')
      // Remove other HTML tags
      .replace(/<[^>]*>/g, '')
      // Clean up multiple consecutive line breaks
      .replace(/\n{3,}/g, '\n\n')
      // Decode HTML entities
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
  }

  /**
   * Sends an email with smart placeholder population support.
   * @param emailData Object containing to, subject, body, and optional smart population data.
   * The Edge Function expects the raw email string.
   */
  public async sendEmail(emailData: { 
    to: string, 
    subject: string, 
    body: string, 
    cc?: string, 
    bcc?: string,
    consultationId?: string,
    patientId?: string,
    additionalContext?: Record<string, any>,
    legacyPlaceholders?: Record<string, string>
  }): Promise<any> {
    try {
      // Process email template with smart population if needed
      const processedTemplate = await smartEmailService.processEmailTemplate(
        { subject: emailData.subject, body: emailData.body },
        emailData.legacyPlaceholders || {},
        emailData.consultationId,
        emailData.patientId,
        emailData.additionalContext
      );

      // Construct the raw email string (RFC 822 format)
      const boundary = `----=${Date.now().toString(16)}`;
      const headers = [
        `From: me`, // Gmail API uses 'me' for the authenticated user
        `To: ${emailData.to}`,
        emailData.cc ? `Cc: ${emailData.cc}` : null,
        emailData.bcc ? `Bcc: ${emailData.bcc}` : null,
        `Subject: =?utf-8?B?${btoa(unescape(encodeURIComponent(processedTemplate.subject)))}?=`, // Base64 encode subject for UTF-8
        `MIME-Version: 1.0`,
        `Content-Type: multipart/alternative; boundary="${boundary}"`
      ].filter(Boolean).join("\r\n");

      // Convert HTML to proper plain text
      const plainTextBody = this.htmlToPlainText(processedTemplate.body);
      const bodyPlain = `--${boundary}\r\nContent-Type: text/plain; charset="UTF-8"\r\n\r\n${plainTextBody}\r\n`;
      const bodyHtml = `--${boundary}\r\nContent-Type: text/html; charset="UTF-8"\r\n\r\n${processedTemplate.body}\r\n`; 
      const endBoundary = `--${boundary}--`;

      const rawEmail = btoa(unescape(encodeURIComponent(`${headers}\r\n\r\n${bodyPlain}${bodyHtml}${endBoundary}`))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

      return invokeGmailFunction('sendMessage', { raw: rawEmail });
    } catch (error) {
      console.error('Error in smart email sending:', error);
      
      // Fallback to original email without smart population
      const boundary = `----=${Date.now().toString(16)}`;
      const headers = [
        `From: me`,
        `To: ${emailData.to}`,
        emailData.cc ? `Cc: ${emailData.cc}` : null,
        emailData.bcc ? `Bcc: ${emailData.bcc}` : null,
        `Subject: =?utf-8?B?${btoa(unescape(encodeURIComponent(emailData.subject)))}?=`,
        `MIME-Version: 1.0`,
        `Content-Type: multipart/alternative; boundary="${boundary}"`
      ].filter(Boolean).join("\r\n");

      const plainTextBody = this.htmlToPlainText(emailData.body);
      const bodyPlain = `--${boundary}\r\nContent-Type: text/plain; charset="UTF-8"\r\n\r\n${plainTextBody}\r\n`;
      const bodyHtml = `--${boundary}\r\nContent-Type: text/html; charset="UTF-8"\r\n\r\n${emailData.body}\r\n`; 
      const endBoundary = `--${boundary}--`;

      const rawEmail = btoa(unescape(encodeURIComponent(`${headers}\r\n\r\n${bodyPlain}${bodyHtml}${endBoundary}`))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

      return invokeGmailFunction('sendMessage', { raw: rawEmail });
    }
  }
  
   /**
   * Fetches details for multiple email messages efficiently.
   * Uses the getMessage proxy action iteratively.
   */
  public async getMessagesDetails(messageIds: string[]): Promise<EmailMessage[]> {
    const emailPromises = messageIds.map(id => 
      invokeGmailFunction('getMessage', { messageId: id, format: 'full' })
        .then(detail => this.transformGoogleEmail(detail)) // Transform raw Google response
        .catch(error => {
          console.error(`Failed to fetch details for message ${id}:`, error);
          return null; // Return null for failed fetches
        })
    );
    
    const results = await Promise.all(emailPromises);
    return results.filter((email): email is EmailMessage => email !== null); // Filter out nulls and assert type
  }

  // Helper to transform raw Google API email object to our EmailMessage interface
  private transformGoogleEmail(googleEmail: any): EmailMessage {
    const headers = googleEmail.payload?.headers || [];
          const subject = headers.find((h: any) => h.name.toLowerCase() === 'subject')?.value || '';
          const from = headers.find((h: any) => h.name.toLowerCase() === 'from')?.value || '';
          const to = headers.find((h: any) => h.name.toLowerCase() === 'to')?.value || '';
          const cc = headers.find((h: any) => h.name.toLowerCase() === 'cc')?.value || '';
          const date = headers.find((h: any) => h.name.toLowerCase() === 'date')?.value || '';
          const messageIdHeader = headers.find((h: any) => h.name.toLowerCase() === 'message-id')?.value || '';
          const referencesHeader = headers.find((h: any) => h.name.toLowerCase() === 'references')?.value || '';

          let bodyHtml = '';
          let bodyText = '';
          const attachments: EmailAttachment[] = [];

    const findParts = (part: any) => {
              if (part.mimeType === 'text/html' && part.body?.data) {
                bodyHtml = this.decodeBase64UTF8(part.body.data);
      }
      if (part.mimeType === 'text/plain' && part.body?.data) {
                bodyText = this.decodeBase64UTF8(part.body.data);
      }
      if (part.filename && part.body?.attachmentId) {
                attachments.push({
           id: part.body.attachmentId, // Use attachmentId as the main ID here
                  filename: part.filename,
                  mimeType: part.mimeType,
           size: part.body.size,
           attachmentId: part.body.attachmentId
                });
              }
              if (part.parts) {
        part.parts.forEach(findParts);
      }
    };

    if (googleEmail.payload) {
      findParts(googleEmail.payload);
    }
    // Fallback if only one part and it's text/plain
    if (!bodyHtml && !bodyText && googleEmail.payload?.mimeType === 'text/plain' && googleEmail.payload.body?.data) {
       bodyText = this.decodeBase64UTF8(googleEmail.payload.body.data);
    }
     // Fallback if only one part and it's text/html
    if (!bodyHtml && !bodyText && googleEmail.payload?.mimeType === 'text/html' && googleEmail.payload.body?.data) {
       bodyHtml = this.decodeBase64UTF8(googleEmail.payload.body.data);
          }

          return {
      id: googleEmail.id,
      threadId: googleEmail.threadId,
      snippet: googleEmail.snippet,
            subject,
            from,
            to,
            cc,
            date,
            bodyHtml,
            bodyText,
            attachments,
      isUnread: googleEmail.labelIds?.includes('UNREAD'),
            messageIdHeader,
            referencesHeader,
            labelIds: googleEmail.labelIds, // Add this to pass through the labels
          };
  }

  /**
   * Fetches unread emails with full details by listing IDs then getting details.
   */
  public async getUnreadEmails(maxResults: number = 10): Promise<EmailMessage[]> {
      console.log(`GmailService.getUnreadEmails: Fetching up to ${maxResults} unread emails`);
      const listResponse = await this.listMessages('is:unread', maxResults);
      if (!listResponse.messages || listResponse.messages.length === 0) {
        console.log(`GmailService.getUnreadEmails: No unread messages found`);
        return [];
      }
      const messageIds = listResponse.messages.map(msg => msg.id);
      console.log(`GmailService.getUnreadEmails: Found ${messageIds.length} unread message IDs, fetching details`);
      return this.getMessagesDetails(messageIds);
  }

  /**
   * Fetches inbox emails with pagination support
   */
  public async getInboxEmailsPaginated(maxResults: number = 20, pageToken?: string): Promise<{ emails: EmailMessage[], nextPageToken?: string }> {
    console.log(`GmailService.getInboxEmailsPaginated: Fetching up to ${maxResults} inbox emails with pageToken=${pageToken || 'none'}`);
    const listResponse = await this.listMessages('in:inbox', maxResults, pageToken);
    if (!listResponse.messages || listResponse.messages.length === 0) {
      console.log(`GmailService.getInboxEmailsPaginated: No inbox messages found`);
      return { emails: [], nextPageToken: undefined };
    }
    const messageIds = listResponse.messages.map(msg => msg.id);
    console.log(`GmailService.getInboxEmailsPaginated: Found ${messageIds.length} inbox message IDs, fetching details`);
    const emails = await this.getMessagesDetails(messageIds);
    return { emails, nextPageToken: listResponse.nextPageToken };
  }

  /**
   * Fetches sent emails with pagination support
   */
  public async getSentEmailsPaginated(maxResults: number = 20, pageToken?: string): Promise<{ emails: EmailMessage[], nextPageToken?: string }> {
    console.log(`GmailService.getSentEmailsPaginated: Fetching up to ${maxResults} sent emails with pageToken=${pageToken || 'none'}`);
    const listResponse = await this.listMessages('in:sent', maxResults, pageToken);
    if (!listResponse.messages || listResponse.messages.length === 0) {
      console.log(`GmailService.getSentEmailsPaginated: No sent messages found`);
      return { emails: [], nextPageToken: undefined };
    }
    const messageIds = listResponse.messages.map(msg => msg.id);
    console.log(`GmailService.getSentEmailsPaginated: Found ${messageIds.length} sent message IDs, fetching details`);
    const emails = await this.getMessagesDetails(messageIds);
    return { emails, nextPageToken: listResponse.nextPageToken };
  }

  /**
   * Fetches draft emails with full details.
   */
  public async getDraftEmails(maxResults: number = 10): Promise<EmailMessage[]> {
    console.log(`GmailService.getDraftEmails: Fetching up to ${maxResults} draft emails`);
    const listResponse = await this.listMessages('in:drafts', maxResults);
    if (!listResponse.messages || listResponse.messages.length === 0) {
      console.log(`GmailService.getDraftEmails: No draft messages found`);
      return [];
    }
    const messageIds = listResponse.messages.map(msg => msg.id);
    console.log(`GmailService.getDraftEmails: Found ${messageIds.length} draft message IDs, fetching details`);
    return this.getMessagesDetails(messageIds);
  }

  /**
   * Fetches important emails with full details.
   */
  public async getImportantEmails(maxResults: number = 15): Promise<EmailMessage[]> {
    console.log(`GmailService.getImportantEmails: Fetching up to ${maxResults} important emails`);
    const listResponse = await this.listMessages('is:important', maxResults);
    if (!listResponse.messages || listResponse.messages.length === 0) {
      console.log(`GmailService.getImportantEmails: No important messages found`);
      return [];
    }
    const messageIds = listResponse.messages.map(msg => msg.id);
    console.log(`GmailService.getImportantEmails: Found ${messageIds.length} important message IDs, fetching details`);
    return this.getMessagesDetails(messageIds);
  }

  /**
   * Fetches emails by query with pagination support
   */
  public async getEmailsByQueryPaginated(query: string, maxResults: number = 20, pageToken?: string): Promise<{ emails: EmailMessage[], nextPageToken?: string }> {
    console.log(`GmailService.getEmailsByQueryPaginated: Fetching up to ${maxResults} emails with query "${query}" and pageToken=${pageToken || 'none'}`);
    const listResponse = await this.listMessages(query, maxResults, pageToken);
    if (!listResponse.messages || listResponse.messages.length === 0) {
      console.log(`GmailService.getEmailsByQueryPaginated: No messages found for query "${query}"`);
      return { emails: [], nextPageToken: undefined };
    }
    const messageIds = listResponse.messages.map(msg => msg.id);
    console.log(`GmailService.getEmailsByQueryPaginated: Found ${messageIds.length} message IDs for query "${query}", fetching details`);
    const emails = await this.getMessagesDetails(messageIds);
    return { emails, nextPageToken: listResponse.nextPageToken };
  }

  /**
   * Fetches inbox emails (read and unread) with full details (backward compatibility)
   */
  public async getInboxEmails(maxResults: number = 20): Promise<EmailMessage[]> {
    console.log(`GmailService.getInboxEmails: Fetching up to ${maxResults} inbox emails`);
    const result = await this.getInboxEmailsPaginated(maxResults);
    return result.emails;
  }

  /**
   * Fetches sent emails with full details (backward compatibility)
   */
  public async getSentEmails(maxResults: number = 20): Promise<EmailMessage[]> {
    console.log(`GmailService.getSentEmails: Fetching up to ${maxResults} sent emails`);
    const result = await this.getSentEmailsPaginated(maxResults);
    return result.emails;
  }

  /**
   * Fetches draft emails with full details (backward compatibility)
   */
  public async getDraftEmails(maxResults: number = 20): Promise<EmailMessage[]> {
    console.log(`GmailService.getDraftEmails: Fetching up to ${maxResults} draft emails`);
    const result = await this.getEmailsByQueryPaginated('in:drafts', maxResults);
    return result.emails;
  }

  /**
   * Fetches important emails with full details (backward compatibility)
   */
  public async getImportantEmails(maxResults: number = 20): Promise<EmailMessage[]> {
    console.log(`GmailService.getImportantEmails: Fetching up to ${maxResults} important emails`);
    const result = await this.getEmailsByQueryPaginated('is:important', maxResults);
    return result.emails;
  }

  /**
   * Fetches emails by custom query with full details (backward compatibility)
   */
  public async getEmailsByQuery(query: string, maxResults: number = 20): Promise<EmailMessage[]> {
    console.log(`GmailService.getEmailsByQuery: Fetching up to ${maxResults} emails with query "${query}"`);
    const result = await this.getEmailsByQueryPaginated(query, maxResults);
    return result.emails;
  }

  /**
   * Fetches an attachment's data.
   */
  public async getAttachment(messageId: string, attachmentId: string): Promise<any> { // Returns raw Google response { size, data (base64url) } 
    return invokeGmailFunction('getAttachment', { messageId, attachmentId });
  }

  /**
   * Marks a message as read by removing the UNREAD label
   */
  public async markAsRead(messageId: string): Promise<void> {
    // Returns the modified message resource, but we don't need it here.
    await invokeGmailFunction('markAsRead', { messageId });
  }

  /**
   * Fetches Gmail labels for the authenticated user
   */
  public async getLabels(): Promise<any[]> {
    console.log('GmailService.getLabels: Fetching Gmail labels');
    const response = await invokeGmailFunction('getLabels', {});
    return response.labels || [];
  }
}

export default new GmailService();
