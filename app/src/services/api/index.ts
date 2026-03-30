import ApiClient from "./apiClient";
import googleCalendarService from "./googleCalendarService";
import gmailService from "./gmailService";
import OpenAIServiceClass from "./openAIService";
import openRouterService from "./openRouterService";
import whatsappService from "./whatsappService";
import documentService from "./documentService";
import supabaseService from "./supabaseService";
import RealtimeTranscriptionServiceClass from "./realtimeTranscriptionService";

// Create singleton instances
const openAIService = new OpenAIServiceClass();
const realtimeTranscriptionService = new RealtimeTranscriptionServiceClass();

// Export services
export {
  ApiClient,
  googleCalendarService,
  gmailService,
  openAIService,
  openRouterService,
  whatsappService,
  documentService,
  supabaseService,
  realtimeTranscriptionService
};

// Export a default object with all service instances
const apiServices = {
  googleCalendar: googleCalendarService,
  gmail: gmailService,
  openAI: openAIService,
  openRouter: openRouterService,
  whatsapp: whatsappService,
  document: documentService,
  supabase: supabaseService,
  realtimeTranscription: realtimeTranscriptionService
};

export default apiServices;
