# Smart Agent Builder Integration Plan

## 1. Goal

Replace the existing complex `WorkflowStudio` with the simpler, step-based `SmartAgentBuilder` UI. Integrate this new builder fully into the application, making it functional for automating sequences triggered by events like consultation completion, while removing deprecated components and logic.

## 2. Items to Remove/Deprecate

*   **Frontend Pages:**
    *   `app/src/pages/WorkflowStudio.tsx`: Replaced by `SmartAgentBuilder.tsx`.
    *   `app/src/pages/WorkflowList.tsx`: To be removed or repurposed as `SmartProcedureList.tsx`.
*   **Backend Functions (Potentially):**
    *   `supabase/functions/trigger-workflow-manually`: Verify purpose; likely removable if tied only to `WorkflowStudio`.
*   **Database Tables (Potentially):**
    *   Any table storing old `WorkflowStudio` definitions (e.g., `workflows`). Verify and drop if unused.
*   **Code:**
    *   Associated components, types, and API service calls related solely to the old `WorkflowStudio`.

## 3. Items to Modify/Refactor

*   **`app/src/pages/AIAgents.tsx`:**
    *   Review existing agents. Keep agents triggered by different events (e.g., cron-based email responder).
    *   Remove agents whose functionality is now covered by the `SmartAgentBuilder` (e.g., simple post-consultation flows).
    *   Update UI text to clarify the distinction between these agents and the new Smart Procedures.
*   **`app/src/components/layout/Layout.tsx` (or Nav/Sidebar):**
    *   Remove links to `/workflows` / `/workflow-studio`.
    *   Add/Update link to the new list page (e.g., `/smart-procedures`).
*   **`app/services/api/supabaseService.ts`:**
    *   Add CRUD functions for `smart_procedures` (create, get list, get single, update, delete).
    *   Ensure functions for `getEmailTemplate`, `getDocumentTemplate`, `getQuestionnaireTemplate`, `sendEmail`, `generateDocument`, `assignQuestionnaire`, `getPatientPortalToken` (or link generation) are robust and callable by the execution engine.
*   **Triggering Mechanism (Backend - e.g., `handle-consultation-update` or DB Trigger):**
    *   Modify to fetch relevant *enabled* `smart_procedures` based on `user_id` and `trigger_type`.
    *   Invoke the new `execute-smart-procedure` function, passing context (`patientId`, `consultationId`, etc.).

## 4. Items to Create

*   **Database Table (`smart_procedures`):**
    *   `id` (uuid, pk)
    *   `user_id` (uuid, fk to `auth.users`, indexed)
    *   `name` (text, not null)
    *   `trigger_type` (text, indexed, e.g., 'consultationTranscribed')
    *   `steps` (jsonb, not null - Array of Step objects)
    *   `is_enabled` (boolean, default true, indexed)
    *   `created_at` (timestamptz, default now())
    *   `updated_at` (timestamptz, default now())
    *   *Enable Row Level Security (RLS)*
*   **Smart Procedure Execution Engine (Backend - `supabase/functions/execute-smart-procedure`):**
    *   Edge Function accepting `procedure_id` and `context`.
    *   Fetches procedure `steps`.
    *   Iterates steps sequentially.
    *   Handles `Wait` action (consider timeouts for long waits - potentially needs a queue or scheduled functions).
    *   Calls `supabaseService` for other actions.
    *   Handles placeholder replacement (including `[patientPortalLink]`).
    *   Manages context and error handling/logging.
*   **Frontend List Page (`SmartProcedureList.tsx`):**
    *   Fetches and displays list of procedures for the user.
    *   Provides UI for Create (link), Edit (link), Delete, Enable/Disable.

## 5. Integration Steps Summary

1.  **DB:** Create `smart_procedures` table + RLS. Drop old tables.
2.  **Backend Engine:** Create `execute-smart-procedure` function.
3.  **Backend Trigger:** Modify trigger mechanism (`handle-consultation-update` or DB trigger) to call the engine.
4.  **API Service:** Implement `supabaseService.ts` functions for `smart_procedures` CRUD.
5.  **Frontend Builder:** Finalize `SmartAgentBuilder.tsx` (data fetching for edit, save logic, populate real template lists).
6.  **Frontend List:** Create `SmartProcedureList.tsx`.
7.  **Frontend Layout:** Update navigation.
8.  **Cleanup:** Remove `WorkflowStudio.tsx` and related unused code.
9.  **Testing:** End-to-end testing of create -> trigger -> execute -> verify actions.

## 6. Key Considerations

*   **Execution Engine Robustness:** Handling errors within a sequence, managing state, potential timeouts for long waits in edge functions.
*   **Placeholder Replacement:** Define a clear system for available placeholders (`[patientName]`, `[patientPortalLink]`, etc.) and implement replacement reliably.
*   **Security:** Ensure RLS is correctly implemented for the `smart_procedures` table and backend functions verify user context.
*   **UI Feedback:** Provide clear feedback to the user when procedures are saved, enabled/disabled, or deleted.
*   **Scalability:** Consider potential load on the execution engine if many procedures trigger simultaneously. 