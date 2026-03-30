import gmailService, { EmailMessage, EmailData } from '../api/gmailService';
import openAIService from '../api/openAIService'; // Assuming default export
import googleAuthService from '../api/googleAuthService';

// Interface for the configuration needed by this agent
interface EmailResponderConfig {
  systemPrompt: string;
  // Add any filter configurations here later (e.g., filterKeywords?: string[])
}

class EmailResponderService {

  /**
   * Checks for unread emails, generates AI replies, sends them, and marks originals as read.
   */
  async checkAndRespondToEmails(config: EmailResponderConfig): Promise<void> {
    console.log("Checking for emails to auto-respond...");

    // 1. Check Authentication
    if (!googleAuthService.isAuthorized()) {
      console.error("Email Responder: Not authorized with Google. Skipping check.");
      // Optionally, trigger a notification or re-auth prompt
      return;
    }

    try {
      // 2. Fetch Unread Emails
      const unreadEmails = await gmailService.getUnreadEmails(5); // Limit to 5 per check to avoid rate limits
      console.log(`Found ${unreadEmails.length} unread emails.`);

      if (unreadEmails.length === 0) {
        console.log("No unread emails to process.");
        return;
      }

      for (const email of unreadEmails) {
        // Basic check to avoid replying to automated messages or oneself (can be expanded)
        if (email.from?.includes('noreply') || email.from?.includes(import.meta.env.VITE_GMAIL_USER)) {
            console.log(`Skipping email from ${email.from} (likely automated or self).`);
            // Mark as read to avoid re-processing
            await gmailService.markAsRead(email.id);
            continue;
        }
          
        console.log(`Processing email: ${email.subject} from ${email.from}`);

        // 3. Generate AI Response
        const emailContent = `
        Subject: ${email.subject || ''}
        From: ${email.from || ''}
        Date: ${email.date || ''}
        Body:
        ${email.bodyText || email.snippet} 
        `; // Use text body or snippet for the prompt

        const prompt = `
        ${config.systemPrompt}

        --- Start of Incoming Email ---
        ${emailContent}
        --- End of Incoming Email ---

        Based on the system prompt and the email above, generate a suitable reply.
        Keep the reply concise and only output the reply body, do not include greetings like "Subject: Re: ..." or "Dear...".
        `;

        let aiReplyBody = '';
        try {
          aiReplyBody = await openAIService.generateText(prompt); 
          console.log(`AI Generated Reply Body for ${email.id}:`, aiReplyBody);
        } catch (aiError) {
          console.error(`Failed to generate AI response for email ${email.id}:`, aiError);
          continue; // Skip this email if AI fails
        }

        if (!aiReplyBody || aiReplyBody.trim() === '') {
            console.warn(`AI generated empty reply for ${email.id}. Skipping.`);
            continue;
        }

        // 4. Send Reply
        const replyData: EmailData = {
          to: email.from || '', // Reply to the original sender
          subject: `Re: ${email.subject || ''}`,
          body: aiReplyBody,
          html: this.convertReplyToHtml(aiReplyBody, email.bodyHtml), // Simple HTML version
        };

        try {
          console.log(`Sending reply to ${replyData.to} for thread ${email.threadId}`);
          await gmailService.sendReply(email.threadId, email, replyData);
          console.log(`Reply sent successfully for email ${email.id}.`);
          
          // 5. Mark Original as Read (only after successful reply)
          await gmailService.markAsRead(email.id);

        } catch (sendError) {
          console.error(`Failed to send reply for email ${email.id}:`, sendError);
          // Don't mark as read if sending failed, maybe retry later
        }
        
        // Add a small delay to avoid hitting API rate limits too quickly
        await new Promise(resolve => setTimeout(resolve, 1000)); 
      }

    } catch (error) {
      console.error("Error during email auto-response check:", error);
      // Handle specific errors like auth failures if needed
    }
  }

  /**
   * Basic conversion of plain text reply to HTML, potentially quoting original.
   */
  private convertReplyToHtml(replyText: string, originalHtml?: string): string {
      const replyHtml = replyText
          .split('\n')
          .map(line => `<p>${line}</p>`) // Basic paragraph conversion
          .join('');
          
      // Optionally, add quoted original message (very basic example)
      let fullHtml = replyHtml;
      // if (originalHtml) {
      //     fullHtml += `<br><br><hr><blockquote>${originalHtml}</blockquote>`;
      // }
      return fullHtml;
  }
}

export const emailResponderService = new EmailResponderService(); 