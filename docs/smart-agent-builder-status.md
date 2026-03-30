# Smart Agent Builder Status & Next Steps

This document outlines the current implementation status of the Smart Agent Builder feature and the planned next steps.

## Implemented Features

*   **UI:**
    *   Page for creating/editing smart procedures (`app/src/pages/SmartAgentBuilder.tsx`).
    *   Displays procedure name, a (currently disabled) trigger selector, and a list of steps.
    *   Uses `shadcn/ui` components for layout and inputs.
    *   Component for configuring individual steps (`app/src/components/SmartAgentBuilder/StepConfiguration.tsx`).
    *   Allows adding/removing steps (cannot remove the last step).
*   **Step Types & Configuration:**
    *   Supports three step actions: `sendEmail`, `generateDocument`, `wait`.
    *   Dynamically shows relevant fields based on the selected action:
        *   `sendEmail`: Select email template, option to include portal link.
        *   `generateDocument`: Select document template, option to make available in portal.
        *   `wait`: Input for delay value and unit (hours, days, weeks).
*   **State Management:**
    *   Manages procedure name, trigger, and steps array in React state (`useState`).
    *   Uses `immer` for immutable state updates when adding, removing, or modifying steps.
*   **Data Fetching & Saving:**
    *   Fetches the current user's ID.
    *   Fetches available email and document templates from Supabase (`supabaseService.getEmailTemplatesForUser`, `supabaseService.getDocumentTemplatesForUser`).
    *   Fetches existing procedure data if editing (`supabaseService.getSmartProcedure`).
    *   Saves new procedures (`supabaseService.createSmartProcedure`) or updates existing ones (`supabaseService.updateSmartProcedure`).
    *   Includes basic validation (procedure name required, template required for email/doc steps).
    *   Redirects to the procedures list page after saving.
    *   Uses `useToast` for user feedback (success/error messages).
*   **Backend Integration (`supabaseService.ts`):**
    *   Defines types for `SmartProcedureRow`, `SmartProcedureInsert`, `SmartProcedureUpdate` that match the frontend `Step` structure (using a `steps` JSONB column likely).
    *   Provides functions (`createSmartProcedure`, `getSmartProcedures`, `getSmartProcedure`, `updateSmartProcedure`, `deleteSmartProcedure`) to interact with the `smart_procedures` table in Supabase.
    *   Includes RLS (Row Level Security) considerations (comments mention RLS policy filters by user).
    *   Handles errors and provides user feedback via toasts within the service functions.

## Next Steps / Potential Improvements

1.  **Backend Schema Verification:** Double-check the `smart_procedures` table schema in Supabase, particularly the `steps` column (should ideally be `jsonb`), to ensure it correctly stores the array of step objects defined in the frontend `Step` type. Verify RLS policies are correctly set up.
2.  **Trigger Mechanism:** The trigger selection is currently disabled (`consultationCompleted` is hardcoded). Implement the actual logic:
    *   Define available triggers (e.g., `consultationCompleted`, `patientCreated`, potentially manual triggers).
    *   Update the UI to allow selecting triggers.
    *   Implement the backend mechanism (e.g., Supabase Edge Function, database trigger) that listens for these events and initiates the corresponding smart procedure execution.
3.  **Procedure Execution Logic:** Create the core engine (likely a Supabase Edge Function) that takes a `procedureId` and a `patientId` (and potentially `consultationId`) and executes the steps sequentially:
    *   Handles the `wait` action (pausing execution).
    *   Calls `supabaseService` (or uses the Supabase client directly) to send emails, generate documents (potentially involving another service/function), etc.
    *   Manages state/logging for running procedures.
4.  **UI/UX Enhancements:**
    *   **Step Reordering:** Implement drag-and-drop functionality for the steps list. Libraries like `react-beautiful-dnd` or `@dnd-kit/core` could be used.
    *   **Visual Polish:** Improve visual distinction between step types, add icons, refine layout.
    *   **Error Handling:** More granular error handling and display for specific validation issues.
    *   **Loading States:** Ensure loading indicators cover all async operations comprehensively.
5.  **Testing:** Implement frontend and backend tests to ensure the builder and execution engine work correctly.
6.  **Enable/Disable Procedures:** Although `is_enabled` exists in the data structure, ensure there's UI (likely on a listing page) to toggle procedures on/off and that the execution engine respects this flag. 