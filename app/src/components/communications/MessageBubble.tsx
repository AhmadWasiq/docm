
import React from "react";
import { FileText, Image, Paperclip as AttachmentIcon } from "lucide-react";
import { Message, Attachment } from "@/types/communications";

interface MessageBubbleProps {
  message: Message;
}

const MessageBubble: React.FC<MessageBubbleProps> = ({ message }) => {
  // Function to render attachments
  const renderAttachments = (attachments?: Attachment[]) => {
    if (!attachments || attachments.length === 0) return null;

    return (
      <div className="mt-2 space-y-2">
        {attachments.map((attachment, index) => (
          <div
            key={index}
            className="flex items-center p-2 rounded-md bg-gray-100 text-sm"
          >
            <div className="mr-2">
              {attachment.type.includes("pdf") ? (
                                  <FileText className="h-4 w-4 text-red-600" />
              ) : attachment.type.includes("image") ? (
                <Image className="h-4 w-4 text-blue-500" />
              ) : (
                <AttachmentIcon className="h-4 w-4 text-gray-500" />
              )}
            </div>
            <div className="flex-1 truncate">{attachment.name}</div>
            <div className="text-xs text-gray-500 ml-2">{attachment.size}</div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      className={`flex ${message.sender === "me" ? "justify-end" : "justify-start"}`}
    >
      <div
        className={`max-w-[80%] rounded-lg p-3 ${
          message.isEmail
            ? "bg-white border shadow-sm"
            : message.sender === "me"
            ? "bg-blue-500 text-white"
            : "bg-white border"
        }`}
      >
        {message.isEmail && message.subject && (
          <div className="mb-2 font-medium">{message.subject}</div>
        )}

        <p
          className={`whitespace-pre-line ${
            message.isEmail && message.sender === "me" ? "text-gray-800" : ""
          }`}
        >
          {message.text}
        </p>

        {message.attachments && renderAttachments(message.attachments)}

        <div
          className={`text-xs mt-1 flex justify-end ${
            message.isEmail
              ? "text-gray-500"
              : message.sender === "me"
              ? "text-blue-100"
              : "text-gray-500"
          }`}
        >
          {message.time}
          {message.sender === "me" && message.status && (
            <span className="ml-1">
              {message.status === "sent" && "✓"}
              {message.status === "delivered" && "✓✓"}
              {message.status === "read" && "✓✓"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default MessageBubble;
