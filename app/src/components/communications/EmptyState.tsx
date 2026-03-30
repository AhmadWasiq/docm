import React from "react";
import { Card, CardContent } from "@/components/ui/card";

interface EmptyStateProps {
  messageType?: "whatsapp" | "email";
}

const EmptyState: React.FC<EmptyStateProps> = ({ messageType = "whatsapp" }) => {
  return (
    <div className="flex items-center justify-center h-full">
      <div className="w-96 flex items-center justify-center">
        <div className="text-muted-foreground opacity-50">
          {/* Empty message */}
        </div>
      </div>
    </div>
  );
};

export default EmptyState;
