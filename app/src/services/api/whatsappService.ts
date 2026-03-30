
import ApiClient from "./apiClient";

/**
 * Types for WhatsApp API requests
 */
interface WhatsAppMessage {
  to: string;
  type: "text" | "template" | "document" | "image";
  text?: {
    body: string;
  };
  template?: {
    name: string;
    language: {
      code: string;
    };
    components?: Array<any>;
  };
  document?: {
    link: string;
    caption?: string;
  };
  image?: {
    link: string;
    caption?: string;
  };
}

/**
 * Service for interacting with the WhatsApp Business API
 */
class WhatsAppService {
  private apiClient: ApiClient;

  constructor() {
    // For WhatsApp Business API, you'd typically use Meta's Graph API
    this.apiClient = new ApiClient("https://graph.facebook.com/v17.0");
  }

  /**
   * Sends a text message via WhatsApp
   */
  async sendTextMessage(phoneNumber: string, message: string) {
    const whatsappMessage: WhatsAppMessage = {
      to: phoneNumber,
      type: "text",
      text: {
        body: message,
      },
    };

    // The endpoint would typically include your WhatsApp Business account ID
    return this.apiClient.post<any>("/YOUR_PHONE_NUMBER_ID/messages", whatsappMessage);
  }

  /**
   * Sends a template message (for appointment reminders, etc.)
   */
  async sendTemplateMessage(phoneNumber: string, templateName: string, language: string = "fr") {
    const whatsappMessage: WhatsAppMessage = {
      to: phoneNumber,
      type: "template",
      template: {
        name: templateName,
        language: {
          code: language,
        },
      },
    };

    return this.apiClient.post<any>("/YOUR_PHONE_NUMBER_ID/messages", whatsappMessage);
  }

  /**
   * Sends a document via WhatsApp
   */
  async sendDocument(phoneNumber: string, documentUrl: string, caption?: string) {
    const whatsappMessage: WhatsAppMessage = {
      to: phoneNumber,
      type: "document",
      document: {
        link: documentUrl,
        caption,
      },
    };

    return this.apiClient.post<any>("/YOUR_PHONE_NUMBER_ID/messages", whatsappMessage);
  }
}

export default new WhatsAppService();
