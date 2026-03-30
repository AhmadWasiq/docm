import * as React from "react";
import { Dialog as DialogPrimitive } from "@radix-ui/react-dialog";
import { Dialog, CenteredDialogContent, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";

interface BlurredDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

/**
 * BlurredDialog enhances the standard Dialog component by applying a more pronounced
 * backdrop blur effect when the dialog is open, helping to focus user attention
 * on the dialog content. This version is designed to work with both regular DialogContent
 * and CenteredDialogContent with improved cross-browser support.
 */
const BlurredDialog: React.FC<BlurredDialogProps> = ({ 
  open, 
  onOpenChange, 
  children 
}) => {
  if (!open) return null;
  
  return (
    <>
      {/* Enhanced blurred backdrop overlay with cross-browser support */}
      <div 
        className="fixed inset-0 z-40 transition-all duration-200"
        style={{
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)', // Safari support
        }}
        onClick={() => onOpenChange(false)}
      />
      
      <Dialog open={open} onOpenChange={onOpenChange}>
        <div className="relative z-50">
          {children}
        </div>
      </Dialog>
    </>
  );
};

export { BlurredDialog }; 