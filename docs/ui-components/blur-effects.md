# Dialog Blur Effect Implementation

## Overview

This document explains how the background blur effect for dialogs/modals is implemented in the application. When any dialog or modal window is opened, a blur effect is applied to the content behind it, helping to focus user attention on the dialog while providing visual context.

## Implementation

### BlurredDialog Component

The blur effect is implemented through a custom `BlurredDialog` component located at:

```
app/src/components/ui/blurred-dialog.tsx
```

This component wraps the standard Dialog component from Radix UI and adds an additional blurred backdrop overlay. The component handles opening and closing animations and maintains proper z-index stacking.

### How It Works

1. The `BlurredDialog` component applies a fixed-position backdrop with these properties:
   - `bg-background/80`: Semi-transparent background
   - `backdrop-blur-sm`: CSS blur effect
   - `z-40`: Z-index that ensures the backdrop appears above content but below dialog

2. When a dialog is opened, the backdrop is added to the DOM, creating the blur effect.

3. When the dialog is closed, the backdrop is removed.

### Usage

To use a blurred dialog in any component:

1. Import the `BlurredDialog` component:
   ```tsx
   import { BlurredDialog } from "@/components/ui/blurred-dialog";
   ```

2. Import the standard dialog sub-components:
   ```tsx
   import { DialogContent, DialogHeader, DialogTitle, ... } from "@/components/ui/dialog";
   ```

3. Use the component with an `open` state and `onOpenChange` handler:
   ```tsx
   const [isOpen, setIsOpen] = useState(false);
   
   return (
     <BlurredDialog open={isOpen} onOpenChange={setIsOpen}>
       <DialogContent>
         <DialogHeader>
           <DialogTitle>Dialog Title</DialogTitle>
         </DialogHeader>
         {/* Dialog content */}
       </DialogContent>
     </BlurredDialog>
   );
   ```

## Components Using Blur Effect

The blur effect has been implemented in the following components:

- `PatientSelectionDialog`: When selecting or creating a patient
- `ConsultationHeader`: For the online consultation dialog
- `DocumentViewerModal`: When viewing documents
- `ConsultationFlow`: For confirmation dialogs

## Maintenance

When creating new dialogs:

1. Always use `BlurredDialog` instead of the standard `Dialog` component
2. Import only the dialog sub-components you need (Content, Header, etc.)
3. Provide proper state management for the dialog's open state

## Customization

The blur intensity can be customized by modifying the `backdrop-blur-sm` class in the `BlurredDialog` component. Options include:
- `backdrop-blur-none`: No blur
- `backdrop-blur-sm`: Slight blur (current setting)
- `backdrop-blur-md`: Medium blur
- `backdrop-blur-lg`: Strong blur
- `backdrop-blur-xl`: Very strong blur 