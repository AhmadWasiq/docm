import { FieldTemplateProps } from "@rjsf/utils";
import { Label } from "@/components/ui/label";
import React from 'react'; // Import React if rendering JSX fragments

// Very Simplified Field Template: Renders Label + Widget
export function ShadcnFieldTemplate(props: FieldTemplateProps) {
  const { id, label, children, hidden, required, displayLabel } = props;

  if (hidden) {
    return <div className="hidden">{children as React.ReactNode}</div>;
  }

  return (
    <div className="mb-4 space-y-1">
      {/* Only render the label if specified */}      
      {displayLabel && label && (
        <Label htmlFor={id}>
          {label}{required ? <span className="text-destructive ml-1">*</span> : null}
        </Label>
      )}
      {/* Render the actual input widget passed as children, cast to ReactNode */}
      {children as React.ReactNode}
      {/* We are intentionally *not* rendering description, errors, help here
         to avoid type issues and rely on RJSF defaults for their placement */}
    </div>
  );
} 