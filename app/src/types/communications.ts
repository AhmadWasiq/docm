// Types for communications
export type MessageType = "whatsapp" | "email";

export interface Attachment {
  name: string;
  type: string;
  size: string;
}

// Interface for conversations
export interface Conversation {
  id: string;
  patientName: string;
  patientAvatar?: string;
  lastMessage: string;
  time: string;
  unreadCount: number;
  type: MessageType;
  isOnline?: boolean;
  subject?: string; // For emails
  messages: Message[];
}

// Interface for messages
export interface Message {
  id: string;
  conversationId: string;
  sender: "me" | "patient";
  text: string;
  time: string;
  status?: "sent" | "delivered" | "read";
  attachments?: Attachment[];
  subject?: string; // For emails
  isEmail?: boolean;
  content: string;
  timestamp: number;
  isSent: boolean;
}

export interface Email {
  id: string;
  from: string;
  subject: string;
  body: string;
  date: Date;
  isRead: boolean;
}

export type CommunicationType = 'whatsapp' | 'email';
