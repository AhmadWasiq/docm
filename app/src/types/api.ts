
/**
 * Common API types
 */

// API Response types
export interface ApiResponse<T> {
  data: T;
  status: number;
  message?: string;
}

export interface ErrorResponse {
  error: string;
  status: number;
  details?: any;
}

// Google Calendar API types
export interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  start: {
    dateTime: string;
    timeZone?: string;
  };
  end: {
    dateTime: string;
    timeZone?: string;
  };
  attendees?: Array<{
    email: string;
    name?: string;
    responseStatus?: 'needsAction' | 'declined' | 'tentative' | 'accepted';
  }>;
}

// Gmail API types
export interface Email {
  id: string;
  threadId: string;
  subject: string;
  body: string;
  from: string;
  to: string[];
  cc?: string[];
  date: string;
  attachments?: Attachment[];
}

export interface Attachment {
  id: string;
  name: string;
  contentType: string;
  size: number;
  url?: string;
}

// OpenAI API types
export interface TranscriptionResult {
  text: string;
  confidence?: number;
}

export interface GeneratedText {
  text: string;
  finishReason: string;
}

// WhatsApp API types
export interface WhatsAppMessageStatus {
  id: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: string;
}

// Document types
export interface Document {
  id: string;
  name: string;
  url: string;
  type: string;
  size: number;
  createdAt: string;
  updatedAt: string;
}
