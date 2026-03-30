# Supabase & Codebase Analysis Notes

## Supabase Tables (Project: erbapyfdekadbeblcrzp - Clinic)

*   `patients`: Stores patient information (name, email, DOB, etc.). Linked to `users` (auth), `consultations`, `documents`, `generated_documents`, `questionnaire_responses`, `patient_photos`.
*   `consultations`: Stores consultation details (date, transcription, notes, diagnosis, etc.). Linked to `patients`, `documents`, `generated_documents`, `questionnaire_responses`, `questionnaire_templates`, `users` (auth, created_by). Includes a `portal_access_token`.
*   `documents`: Stores document metadata (name, type, url). Linked to `patients`, `consultations`, `users` (auth). (Seems like general document uploads, distinct from generated ones).
*   `generated_documents`: Stores documents generated from templates (consent forms, etc.). Linked to `patients`, `consultations`, `users` (auth). Includes `template_data`, `signature_data`, `status`.
*   `clinic_settings`: Stores global clinic and default doctor settings. Linked to `users` (auth). Seems to enforce RLS (`rls_forced=true`).
*   `document_templates`: Stores templates for generating documents (e.g., consent forms). Linked to `users` (auth).
*   `questionnaire_templates`: Stores templates for questionnaires. Linked to `users` (auth, created_by), `consultations`, `questionnaire_responses`.
*   `questionnaire_responses`: Stores patient responses to questionnaires. Linked to `patients`, `consultations`, `questionnaire_templates`.
*   `agent_configurations`: Stores configurations for AI agents (?). Includes `system_prompt`, `schedule_interval`. Linked to `users` (auth).
*   `user_oauth_tokens`: Generic OAuth token storage? Linked to `users` (auth). Includes `refresh_token_secret_id`. (Potentially needs review for security/necessity if `google_oauth_tokens` is primary).
*   `google_oauth_tokens`: Stores encrypted Google OAuth tokens. Linked to `users` (auth). Used for Google API access (Calendar?).
*   `patient_photos`: Stores metadata for patient photos (filename, storage path, description). Linked to `patients`, `users` (auth).

## Potential Initial Observations/Questions

*   **RLS Status:** Most tables have RLS enabled (`rls_enabled=true`), but only `clinic_settings` has `rls_forced=true`. Need to verify RLS policies are correctly implemented and enforced for all tables handling sensitive data.
*   **`user_id` columns:** Many tables link back to the `auth.users` table via a `user_id` or `created_by` column. This seems appropriate for associating data with the logged-in doctor/staff. Need to check if this association is consistent and used correctly in RLS policies.
*   **Document Handling:** There are `documents` and `generated_documents`. Is the distinction clear and consistently applied in the frontend? Where are the actual files stored (URLs suggest potentially external storage or Supabase Storage)? If Supabase Storage, are permissions aligned with table RLS?
*   **OAuth Tokens:** Why both `user_oauth_tokens` and `google_oauth_tokens`? Is `user_oauth_tokens` deprecated or for other providers? Storing encrypted tokens (`google_oauth_tokens`) is good, but need to ensure encryption key management is secure. The presence of `refresh_token_secret_id` in `user_oauth_tokens` implies it might be using Supabase Vault - this should be confirmed.
*   **`agent_configurations`:** What agents are these for? How are they used? The `schedule_interval` suggests background tasks.
*   **Patient Portal:** `consultations` has a `portal_access_token`. `generated_documents` also has an `access_token`. How are these used for patient access? Are these secure enough (e.g., UUIDs might be guessable)? Are there expiry mechanisms?

## Supabase Migrations

*   `20250410112125_add_test_patient`: Initial data setup?
*   `20250416030022_create_generated_documents_table`: Added `generated_documents`.
*   `20250416230046_add_signature_data_to_generated_documents`: Added `signature_data` column.
*   `20250416230138_add_updated_at_to_generated_documents`: Added `updated_at` column.
*   `20250417002026_enable_moddatetime_extension`: Enables automatic `updated_at` timestamp updates.
*   `20250417002045_create_questionnaire_templates`: Added `questionnaire_templates`.
*   `20250417002102_create_questionnaire_responses`: Added `questionnaire_responses`.
*   `20250417004017_add_questionnaire_link_to_consultations`: Linked consultations to questionnaire templates.
*   `20250417005815_add_insert_policy_for_questionnaire_templates`: RLS policy.
*   `20250417010138_add_select_policy_for_questionnaire_templates`: RLS policy.
*   `20250417010144_add_update_policy_for_questionnaire_templates`: RLS policy.
*   `20250417010156_add_delete_policy_for_questionnaire_templates`: RLS policy.
*   `20250417010932_add_is_active_to_questionnaire_templates`: Added `is_active` flag.
*   `20250417023720_add_created_by_to_consultations`: Added `created_by` (user link).
*   `20250417145021_setup_email_agent_no_fk`: Relates to `agent_configurations`? "no_fk" suggests potential loose coupling.
*   `20250417145509_create_manage_cron_job_function`: Likely related to the `schedule_interval` in `agent_configurations`. Uses `pg_cron`?
*   `20250420202306_fix_rls_policies_for_multitenancy`: Explicitly addresses multi-tenancy (likely user-based separation).
*   `20250420202330_fix_rls_policies_for_related_tables`: Refined RLS for linked tables.
*   `20250420202340_fix_rls_policies_for_generated_documents`: Specific RLS for `generated_documents`.
*   `20250420202354_add_triggers_for_user_ownership`: Automatically sets `user_id` on insert/update?
*   `20250420202607_setup_storage_with_rls`: Configured Supabase Storage with RLS policies (answers earlier question about file storage).
*   `20250420202617_add_user_id_indexes`: Performance optimization for RLS lookups.
*   `20250420212050_add_schedule_interval_to_agent_configurations`: Added scheduling to agents.
*   `20250421121737_create_google_oauth_tokens_table`: Added `google_oauth_tokens`.
*   `20250422073453_add_unique_constraint_to_google_tokens_user_id`: Ensures one Google token set per user.
*   `20250425072253_create_patient_photos_table_safe`: Added `patient_photos` ("_safe" suffix might indicate careful implementation or fixing a previous attempt).
*   `20250425074428_add_patient_photos_rls_policies`: RLS for `patient_photos`.

## Migration Observations

*   **RLS Focus:** Several migrations are dedicated to setting up and fixing RLS policies, indicating a focus on security and multi-tenancy (likely separating data per `user_id`). The effectiveness of these policies needs verification against application logic.
*   **Storage Integration:** `setup_storage_with_rls` confirms Supabase Storage is used and secured. Need to check if file access logic in the app correctly respects these policies.
*   **Agent Setup:** Migrations suggest agent functionality involving scheduled tasks (`pg_cron`?) and potentially email (`setup_email_agent_no_fk`). The "no_fk" part is curious and warrants investigation – why no foreign key? Does it relate to `user_oauth_tokens` vs `google_oauth_tokens`?
*   **Triggers:** `add_triggers_for_user_ownership` likely simplifies ensuring data is associated with the correct user, reducing potential bugs in application code but adding database-level logic.
*   **Iterative Development:** The migrations show iterative additions (e.g., adding columns like `signature_data`, `updated_at`, `is_active`) and fixes (RLS adjustments), which is normal.

---

*Further analysis will involve examining migrations, edge functions, and codebase interactions.*

## Codebase Structure (Root)

*   `app/`: Likely Next.js application source code.
*   `supabase/`: Supabase CLI project structure (migrations, etc.).
*   `public/`: Static assets.
*   `mobile-app/`: Separate codebase for a mobile app (needs confirmation if in scope).
*   `package.json`: Node.js dependencies.
*   `vercel.json`: Vercel deployment configuration.
*   `.gitignore`: Git ignore rules.
*   `analysis_notes.md`: This file.
*   Other markdown files (`reminders.md`, `openai_Speech_to_text.md`, etc.): Documentation or notes.

## Codebase Observations

*   **Tech Stack:** Likely Next.js (due to `app/` directory) deployed on Vercel (`vercel.json`).
*   **Supabase CLI:** Presence of `supabase/` directory confirms use of the Supabase CLI for managing migrations, which aligns with the migration list retrieved earlier.
*   **Mobile App:** The `mobile-app/` directory suggests a parallel development effort. Is its interaction with Supabase also part of this analysis?
*   **Edge Function Error:** The previous attempt to list Edge Functions failed. We should retry or investigate if Edge Functions are expected to be used.

## Codebase Structure (`app/` directory)

*   Contains mixed signals: `vite.config.ts`, `index.html`, `src/` (suggesting Vite/React) but also `.next/` (suggesting Next.js).
*   Also contains nested directories like `folliculaire-ia-hub-main/` and `demo/`.
*   Uses `bun.lockb`, indicating Bun package manager.
*   **Conclusion:** The structure inside `app/` is potentially messy or represents multiple projects/experiments. The `src/` directory structure points towards Vite + React as the likely primary web application.

## Codebase Structure (`app/src/` directory)

*   `main.tsx`, `App.tsx`: Standard Vite/React entry point and root component.
*   `components/`, `pages/`, `hooks/`, `types/`: Typical React project structure.
*   `lib/`: Expected location for utilities, possibly Supabase client.
*   `services/`: Expected location for API calls and data fetching logic.
*   `integrations/`: Likely contains code for third-party services (e.g., Google Calendar via OAuth tokens identified earlier).
*   `workers/`: Suggests use of Web Workers for background tasks in the browser.
*   `config/`: Application configuration.

## Updated Codebase Observations

*   **Primary Framework:** The deployed web app is most likely built with Vite + React, located in `app/src/`.
*   **Build/Config Confusion:** The presence of `.next/` and potentially other configurations in `app/` needs clarification. Are these remnants, or part of a monorepo setup where only `app/src/` is deployed to Vercel?
*   **Next Steps:** Analyze `lib/`, `services/`, and potentially `integrations/` within `app/src/` to understand Supabase usage and integration points.

## Supabase Service Analysis (`app/src/services/api/supabaseService.ts`)

*   **Client Import:** Imports the Supabase client instance from `@/integrations/supabase/client.ts` (Need to review this file).
*   **Type Safety Issue:** Major concern - Uses `any` for nearly all database table types, disabling TypeScript's benefits. Comments indicate types *should* be generated (`Database["public"]["Tables"]...`). **Recommendation:** Generate and use proper Supabase types immediately (`supabase gen types typescript --project-id <your-project-id> > app/src/integrations/supabase/types.ts` or similar) and update `supabaseService.ts` and other files to use them.
*   **Functionality:** Provides a comprehensive set of CRUD functions for most database tables (`patients`, `consultations`, `documents`, `generated_documents`, `clinic_settings`, `document_templates`, `questionnaire_templates`, `questionnaire_responses`, `patient_photos`).
*   **Relationships:** Correctly fetches related data using Supabase `select()` syntax (e.g., `patients(*)`).
*   **File Storage:** Handles uploads (`uploadPatientPhoto`) and deletions (`deletePatientPhoto`) for `patient_photos` using Supabase Storage, including creating signed URLs (`getPatientPhotos`). Seems well-integrated with the database table.
*   **Manual Timestamps:** Manually sets `updated_at` in some update functions. This might conflict with or be redundant due to the `moddatetime` trigger enabled in migrations. **Recommendation:** Rely solely on the database trigger for `updated_at` unless there's a specific reason for manual updates.
*   **Error Handling:** Basic console logging and error throwing/returning null. Could be standardized.
*   **RLS:** Relies entirely on database-level RLS policies enforced by the client's authenticated session. Lack of strict types makes verifying code paths against RLS assumptions harder.
*   **Patient Portal Tokens:** Implements `getConsultationByPortalToken` and `getGeneratedDocumentByToken`, confirming the use of UUID tokens for unauthenticated patient access to specific resources. Security implications (token guessing, expiry) should be reviewed.

## Supabase Client Analysis (`app/src/integrations/supabase/client.ts`)

*   **Initialization:** Standard client creation using `createClient` with env vars from `@/lib/env`.
*   **Type Import:** Correctly attempts to import `Database` from `./types.ts` and pass it to `createClient`. Standard auth persistence is enabled.
*   **Problem:** The referenced `types.ts` file is currently only a placeholder, lacking the actual generated types.

## Supabase Types Analysis (`app/src/integrations/supabase/types.ts`)

*   **Status:** This file is a placeholder and does **not** contain the generated Supabase database types.
*   **Impact:** This is the root cause of the `any` types used in `supabaseService.ts`, eliminating TypeScript benefits for database operations.
*   **Highest Priority Recommendation:** Generate these types using the Supabase CLI (`supabase gen types typescript --project-id erbapyfdekadbeblcrzp > app/src/integrations/supabase/types.ts`) and refactor `supabaseService.ts` (and potentially other files) to use the specific table/row/insert types derived from the generated `Database` type. This will significantly improve code reliability and maintainability.

---

## Page-by-Page Analysis & Potential Gaps

**1. Patients & Patient Dossier (`Patients.tsx`, `PatientDossier.tsx`)**

*   **Features:** List/search/add patients. View patient details including demographics, consultations, generated documents, questionnaire responses, and photos. Upload/manage patient photos. Download/print documents/questionnaires.
*   **Supabase Usage:** Utilizes `patients`, `consultations`, `generated_documents`, `questionnaire_responses`, `patient_photos` tables, and Supabase Storage for photos.
*   **Findings & Potential Gaps:**
    *   **Good Coverage:** Core patient and photo features seem well-mapped to the existing schema.
    *   **Questionnaire Fetching:** Fetches *all* questionnaire responses in `PatientDossier.tsx` and filters client-side. Could be optimized to fetch only for the current patient if performance becomes an issue (`supabaseService.getQuestionnaireResponsesByPatient(patientId)` if implemented).
    *   **Missing General Documents UI:** `PatientDossier.tsx` displays `generated_documents` but lacks UI for viewing/managing general documents potentially stored in the `documents` table (e.g., uploaded lab results). Need to check if `Documents.tsx` handles this.
    *   **Client-Side PDF:** PDF generation is done client-side. Sufficient for current needs, but server-side generation could be an option for more complex requirements.

**2. Consultations (`Consultations.tsx`, `ConsultationDetail.tsx`)**

*   **Features:** Live recording/transcription, history view/search, detailed view of past consultations (transcription, diagnosis, notes, plan).
*   **Supabase Usage:** Utilizes `patients` and `consultations` tables. Assumes `useConsultationRecording` hook updates the `consultations` table with transcription, AI-generated fields (diagnosis, plan), notes, status.
*   **Findings & Potential Gaps:**
    *   **Good Coverage:** Core consultation data seems well-mapped to the `consultations` table.
    *   **Real-time Dependency:** Real-time transcription relies on external services; results stored in Supabase.
    *   **Inconsistent Service Usage:** `ConsultationDetail.tsx` uses the raw Supabase client directly, bypassing the `supabaseService` abstraction used elsewhere. **Recommendation:** Refactor `ConsultationDetail.tsx` to use `supabaseService`.
    *   **Missing Related Data View:** `ConsultationDetail.tsx` doesn't display documents or questionnaires specifically linked to *that* consultation, although the schema supports it.

**3. Appointments (`Appointments.tsx`)**

*   **Features:** Calendar/list view of appointments, stats, creating new appointments, availability settings. Relies heavily on Google Calendar integration.
*   **Supabase Usage:** Uses `supabase.functions.invoke('check-google-connection')` (likely checks `google_oauth_tokens` table). Relies on `google_oauth_tokens` for Google API access via `googleCalendarService`. Does **not** seem to use a dedicated Supabase table for appointments.
*   **Findings & Potential Gaps:**
    *   **Google Calendar Dependency:** The feature is entirely dependent on Google Calendar. Appointments are not stored natively in Supabase.
    *   **No Supabase Appointment Table:** Lack of an `appointments` table means no easy way to link appointments to `patients`/`consultations` within Supabase or use appointments data offline/independently of Google.
    *   **Availability Settings Storage:** It's unclear where "Availability Settings" are stored (Google Calendar? Missing Supabase table? User profile?).
    *   **Recommendation:** Evaluate creating an `appointments` table in Supabase to mirror Google Calendar events, enabling better integration with other app data (patients, consultations) and reducing hard dependency on Google.

**4. Communications (`Communications.tsx`)**

*   **Features:** Tabbed view for Gmail and WhatsApp.
    *   Gmail: Inbox view, compose view. Requires Google connection.
    *   WhatsApp: Conversation list/detail view. Uses **mock data** currently.
*   **Supabase Usage:**
    *   Gmail: Uses `supabase.functions.invoke('check-google-connection')`. Relies on `google_oauth_tokens` for Gmail API access.
    *   WhatsApp: No Supabase interaction identified; uses local mock data.
*   **Findings & Potential Gaps:**
    *   **WhatsApp Feature Incomplete:** WhatsApp functionality appears non-functional/placeholder. Lacks Supabase tables and API integration.
    *   **No Email Storage/Linking:** Emails are handled via Gmail API. No native storage or linking of email threads to Supabase records (patients, consultations).
    *   **Recommendation:** Clarify plan for WhatsApp feature (remove, implement with API, build Supabase backend?). Consider if linking important emails to Supabase records is needed.

**5. Settings (`Settings.tsx`)**

*   **Features:** UI for managing user profile (name, email, phone), notification preferences, security settings (2FA, session timeout), appearance (theme, language), and Google integration status.
*   **Supabase Usage:** Uses **mock data** stored in local component state. Save function is simulated. Google integration button likely interacts with OAuth flow and `google_oauth_tokens` table.
*   **Findings & Potential Gaps:**
    *   **No User Profile/Settings Table:** User-specific settings (profile, notifications, security, appearance) are not persisted. There is no `user_profiles` or similar table in Supabase.
    *   **Clinic Settings Missing:** No UI is present to manage the global `clinic_settings` table.
    *   **Missing Backend Logic:** Features like notification sending, 2FA enforcement, etc., lack backend implementation.
    *   **Recommendation:** Create a `user_profiles` table linked to `auth.users` to store these settings. Refactor page to use `supabaseService` for loading/saving. Create UI/logic for managing `clinic_settings`. Implement backend for functional settings (notifications, 2FA).

**6. Dashboard (`Dashboard.tsx`)**

*   **Features:** Displays overview components: `DashboardStats`, `RecentPatients`, `UpcomingConsultations`, `NotificationsList`.
*   **Supabase Usage:** Relies on child components for data fetching. Likely uses `patients`, `consultations` (or Google Calendar API via `google_oauth_tokens`).
*   **Findings & Potential Gaps:**
    *   **Notifications System:** `NotificationsList` component suggests a notification feature, but there's no `notifications` table in Supabase. Source/storage unclear.
    *   **Stats Calculation:** `DashboardStats` source unclear. Client-side aggregation might be inefficient.
    *   **Upcoming Appointments Source:** Likely Google Calendar, not Supabase.
    *   **Recommendation:** Investigate data sources for stats and notifications. Add a `notifications` table if needed. Consider database functions/views for performant stats.

**7. Hair Analysis (`HairAnalysis.tsx`)**

*   **Features:** Upload/capture hair/scalp image, send to AI (OpenRouter via Supabase Edge Function or direct key) for analysis, display formatted results, view previous (ephemeral) results.
*   **Supabase Usage:** Uses Supabase Auth to authenticate Edge Function calls. Does **not** appear to use database tables for storing analysis results or images.
*   **Findings & Potential Gaps:**
    *   **No Result Persistence:** Analysis results exist only in component state and are lost on refresh/navigation. No `hair_analyses` table.
    *   **No Image Persistence:** Uploaded image is sent to AI but not stored in Supabase Storage for later reference alongside the analysis.
    *   **Edge Function Dependency:** Relies on a Supabase Edge Function (`/functions/v1/openrouter`) which needs verification (previous listing failed).
    *   **Patient Context Missing:** The page doesn't seem linked to a specific patient context, so analyses cannot be associated with a patient record.
    *   **Recommendation:** Create a `hair_analyses` table (linked to `patients`). Upload images to Supabase Storage. Save image reference and analysis results to the table. Load previous analyses from the table based on patient context. Verify Edge Function.

**8. AI Agents (`AIAgents.tsx`)**

*   **Features:** Manages AI automations (currently only "Email Responder"). Allows enabling/disabling, configuring system prompt and schedule interval.
*   **Supabase Usage:** Reads/writes to `agent_configurations` table. Invokes Supabase Function `manage-agent-schedule` (likely interacting with `pg_cron`). Uses Supabase Auth. Uses raw `supabase` client, **not** `supabaseService`.
*   **Findings & Potential Gaps:**
    *   **Good Coverage for Config:** Manages the `agent_configurations` table well.
    *   **Inconsistent Service Usage:** Bypasses `supabaseService`. **Recommendation:** Refactor to use `supabaseService`.
    *   **Limited Agent Types:** Hardcoded logic primarily for `email-responder`. Scalability for new agent types could be improved.
    *   **Function Dependency:** Relies on `manage-agent-schedule` function and implied agent execution logic (triggered by `pg_cron`) working correctly.
*   **Recommendation:** Refactor to use `supabaseService`. Verify Supabase Function implementations. Consider scalability for new agent types.

**9. Statistics (`Statistics.tsx`)**

*   **Features:** Displays various charts and stats about clinic activity (consultations, revenue, etc.) and patient conversion.
*   **Supabase Usage:** Uses **mock data** defined in the file. **No Supabase interaction** visible.
*   **Findings & Potential Gaps:**
    *   **No Real Data:** Feature is non-functional, using hardcoded mock data.
    *   **Data Aggregation Logic Missing:** No Supabase functions/views defined or called to calculate the required statistics.
    *   **Patient Source Tracking Missing:** No field in the `patients` table to store the source/referral information shown in the chart.
*   **Recommendation:** Define and implement Supabase database functions/views for calculating statistics. Refactor page to call these via `supabaseService`. Add a `source` column to `patients` table if source tracking is needed.

**10. Patient Portal (`PatientPortal.tsx`)**

*   **Features:** Accessible via token. Displays consultation details, lists/views/signs related generated documents. Dynamically displays relevant, unsubmitted questionnaires for the patient based on the consultation's doctor. Renders forms using `react-jsonschema-form` and saves responses.
*   **Supabase Usage:** Uses `consultations` (via token), `generated_documents`, `questionnaire_templates`, `questionnaire_responses`. Uses `supabaseService` extensively.
*   **Findings & Potential Gaps:**
    *   **Good Integration:** Seems well-integrated with the relevant Supabase tables for questionnaires and generated documents.
    *   **Token Security:** Relies on UUID token uniqueness. Consider expiry or other security layers if needed.
    *   **Performance:** Loading logic involves multiple checks (get consultation, get templates, check responses for each template). Monitor performance.
*   **Recommendation:** Review token security model if requirements change. Monitor performance of the questionnaire loading logic.

**11. Login (`Login.tsx`)**

*   **Features:** Login page, currently supporting only Google OAuth. Redirects if already logged in.
*   **Supabase Usage:** Uses `supabase.auth.getSession()` and `supabase.auth.signInWithOAuth()`.
*   **Findings & Potential Gaps:**
    *   **Auth Integration:** Correctly uses Supabase Auth for Google login.
    *   **Error Handling:** Lacks user-facing error messages for login failures.
    *   **Limited Methods:** Only Google login is implemented.
*   **Recommendation:** Implement user-facing error handling. Add other auth methods if required.

**12. Auth Callback (`AuthCallback.tsx`)**

*   **Features:** Handles the redirect back from Google after user authorization (likely for API access, not initial login). Exchanges authorization code for tokens via `googleAuthService`. Shows status and redirects.
*   **Supabase Usage:** Indirectly populates `google_oauth_tokens` via `googleAuthService` call (which likely calls a Supabase Function).
*   **Findings & Potential Gaps:**
    *   **Purpose:** Seems tailored for post-login Google API connection, distinct from Supabase's implicit handling of `signInWithOAuth` callbacks.
    *   **Complexity:** Adds complexity compared to relying solely on Supabase's built-in handling.
*   **Recommendation:** Clarify the necessity of this separate callback versus Supabase's built-in handling. Ensure backend token exchange is secure.

**13. Google OAuth Callback (`GoogleOAuthCallback.tsx`)**

*   **Features:** Handles Google redirect, extracts code, checks Supabase session, calls Supabase Function (`google-oauth-callback`) to exchange code for tokens, shows status, redirects.
*   **Supabase Usage:** Uses `supabase.auth.getSession()`. Invokes `google-oauth-callback` function (which presumably stores tokens in `google_oauth_tokens`).
*   **Findings & Potential Gaps:**
    *   **Redundancy:** Functionally appears redundant with `AuthCallback.tsx`. Both handle Google redirects for API access token exchange.
    *   **Security:** Relies on the invoked Supabase Function being secure (validating redirect URI, using client secret, encrypting tokens).
    *   **Debugging Code:** Contains temporary debugging code.
*   **Recommendation:** **Remove the redundant callback handler** (consolidate with `AuthCallback.tsx` or determine which one is correct). Ensure backend function security. Remove debugging code.

**14. Patient Document Viewer (`PatientDocumentViewer.tsx`)**

*   **Features:** Accessible via token. Fetches generated document record, fetches corresponding HTML template from `/public/templates`, fills it with `template_data`, renders for viewing. Allows Download (PDF), Print, and simple electronic Signature (checkbox + button click).
*   **Supabase Usage:** Uses `supabaseService.getGeneratedDocumentByToken()` and `supabaseService.markGeneratedDocumentSigned()` (updates `status` and `signed_at` in `generated_documents`).
*   **Findings & Potential Gaps:**
    *   **Template Source Discrepancy:** Fetches templates from `/public`, while `Documents.tsx` edits templates stored in the `document_templates` table. These sources might diverge.
    *   **Simple Signature:** Signature is just a status update, not cryptographic or visual. `signature_data` column unused here.
*   **Recommendation:** Unify template source (prefer fetching from DB via `supabaseService`). Evaluate if the signature implementation meets legal requirements.

**15. PDF Form Test (`PdfFormTest.tsx`)**

*   **Features:** A developer testing page. Displays a form pre-filled with sample data corresponding to template placeholders. Allows editing data and triggering document generation using `htmlTemplateService`.
*   **Supabase Usage:** None directly visible. Used for testing client-side template filling/PDF generation logic.
*   **Findings & Potential Gaps:** N/A (Testing utility).
*   **Recommendation:** Keep for testing or remove if not needed.

**16. PDF Test (`PdfTest.tsx`)**

*   **Features:** Developer testing page for different document generation methods: HTML-based, Word template-based (`.docx`), and static PDF field filling.
*   **Supabase Usage:** None directly visible. Uses client-side services that fetch templates from `/public`.
*   **Findings & Potential Gaps:** N/A (Testing utility).
*   **Recommendation:** Keep for testing or remove if not needed.

**17. Index (`Index.tsx`)**

*   **Features:** Root page, redirects to `/dashboard`.
*   **Supabase Usage:** None.
*   **Findings & Potential Gaps:** N/A (Utility page).
*   **Recommendation:** N/A.

**18. Not Found (`NotFound.tsx`)**

*   **Features:** Standard 404 error page.
*   **Supabase Usage:** None.
*   **Findings & Potential Gaps:** N/A (Utility page).
*   **Recommendation:** N/A.

---

## Detailed Issues & Recommendations

**1. Missing Supabase Types (Highest Priority)**
   *   **Finding:** The type definition file (`app/src/integrations/supabase/types.ts`) is a placeholder and does not contain generated types from the database schema. The main data service (`app/src/services/api/supabaseService.ts`) uses `any` for almost all database interactions, negating TypeScript benefits.
   *   **Impact:** Significantly increased risk of runtime errors, reduced code maintainability, difficulty reasoning about data access and RLS.
   *   **Recommendation:** Generate Supabase types using the CLI (`supabase gen types typescript --project-id erbapyfdekadbeblcrzp > app/src/integrations/supabase/types.ts`) and refactor `supabaseService.ts` and related components/pages to use these specific types.

**2. Missing General Document Management Feature**
   *   **Finding:** The application has extensive features for *generated* documents (using `generated_documents` table and templates) but lacks any UI or backend logic to manage general, user-uploaded documents (e.g., lab results, previous records, scanned forms) which would logically use the existing `documents` table and Supabase Storage. This gap is visible across multiple pages (`PatientDossier.tsx`, `Documents.tsx`).
   *   **Impact:** Users cannot upload or view miscellaneous documents associated with patients.
   *   **Recommendation:** Prioritize clarifying requirements for general document management. If needed, implement UI components (e.g., in `Documents.tsx` or `PatientDossier.tsx`) for uploading files to Supabase Storage and creating/viewing records in the `documents` table, respecting RLS policies.

**3. Missing User Profile & Settings Persistence**
   *   **Finding:** The `Settings.tsx` page displays UI for user-specific settings (profile info, notification preferences, security settings, appearance) but uses mock data stored in local component state. The save function is simulated, and there is no corresponding `user_profiles` table in Supabase to persist these settings.
   *   **Impact:** User settings are lost on page refresh or navigation. Features controlled by these settings (e.g., notifications, 2FA) cannot function.
   *   **Recommendation:** Create a `user_profiles` table (linked one-to-one with `auth.users`). Refactor `Settings.tsx` to load/save settings to this table via `supabaseService`. Implement backend logic for features dependent on these settings (notifications, 2FA etc.).

**4. Missing Statistics Backend & Data Source**
   *   **Finding:** The `Statistics.tsx` page displays various charts and metrics but relies entirely on hardcoded mock data. There is no backend logic (Supabase Functions or Views) defined or called to calculate these stats from actual `consultations`, `patients`, or other relevant tables. The patient source tracking chart also lacks a corresponding field in the `patients` table.
   *   **Impact:** The statistics feature is non-functional and doesn't reflect real clinic activity.
   *   **Recommendation:** Define and implement Supabase database functions/views for calculating required statistics. Refactor `Statistics.tsx` to fetch real data via `supabaseService`. Add a `source` column to the `patients` table if source tracking is required and update the patient creation process.

**5. Missing Native Appointment Storage (Google Calendar Dependency)**
   *   **Finding:** The `Appointments.tsx` page manages appointments by directly interacting with the user's Google Calendar via the Google API (using stored OAuth tokens). There is no `appointments` table in Supabase to store appointment data natively.
   *   **Impact:** Feature entirely dependent on Google Calendar connection. Appointments cannot be linked directly to Supabase `patients` or `consultations` records. No offline/independent functionality.
   *   **Recommendation:** Evaluate creating an `appointments` table in Supabase to mirror (or store primary) appointment data, allowing better integration with `patients`/`consultations` and reducing hard dependency on Google.

**6. Incomplete WhatsApp Communications Feature**
   *   **Finding:** The "WhatsApp" tab in `Communications.tsx` uses mock data and shows no evidence of integration with Supabase or any WhatsApp Business API provider.
   *   **Impact:** The WhatsApp communication feature is non-functional.
   *   **Recommendation:** Decide on the future of this feature: remove it, or implement it fully using a WhatsApp API provider and potentially create `whatsapp_messages` / `whatsapp_conversations` tables in Supabase if native storage is desired.

**7. Missing Hair Analysis Persistence**
   *   **Finding:** The `HairAnalysis.tsx` page performs AI analysis on uploaded images but stores neither the analysis results nor the uploaded image persistently. Data exists only in component state. The page also lacks patient context.
   *   **Impact:** Analysis results are lost. No historical record of analyses or associated images is kept. Analyses cannot be linked to patients.
   *   **Recommendation:** Create a `hair_analyses` table (linked to `patients`). Modify the feature to upload images to Supabase Storage and save the image reference and analysis results to the new table. Load previous analyses based on patient context.

**8. Missing Notification System Backend**
   *   **Finding:** The `Dashboard.tsx` displays a `NotificationsList` component, and `Settings.tsx` has notification preference toggles, but there is no `notifications` table in the Supabase schema or apparent backend logic for generating/storing/sending notifications.
   *   **Impact:** Notification features are likely non-functional.
   *   **Recommendation:** Define notification requirements. If needed, create a `notifications` table. Implement backend logic (e.g., Supabase Functions triggered by events or schedules) to generate and potentially send notifications based on user preferences stored in the (to-be-created) `user_profiles` table.

**9. Inconsistent Supabase Client Usage**
   *   **Finding:** While many pages use the `supabaseService` abstraction layer, some pages (`ConsultationDetail.tsx`, `AIAgents.tsx`) interact with the database using the raw `supabase` client instance directly.
   *   **Impact:** Bypasses potential standardized logic, error handling, or type enforcement within the service layer. Makes refactoring harder.
   *   **Recommendation:** Refactor affected pages (`ConsultationDetail.tsx`, `AIAgents.tsx`) to consistently use `supabaseService` for database operations.

**10. Row-Level Security (RLS) Verification Needed**
    *   **Finding:** Migrations show significant effort in setting up RLS policies based on `user_id` for multi-tenancy and securing Storage. The `clinic_settings` table is marked `rls_forced=true`. Realtime subscriptions are used on `generated_documents`.
    *   **Impact:** Incorrect or incomplete RLS policies could lead to data leaks or users being unable to access their own data. Lack of strict types makes code verification harder. Realtime requires compatible policies.
    *   **Recommendation:** Thoroughly review and test all RLS policies for tables (especially those accessed by multiple user roles or via Realtime) and Storage buckets to ensure they correctly enforce data isolation based on the application's logic and user roles. Testing should cover various scenarios (different users, edge cases). Integrate proper types (Issue #1) to aid verification.

**11. Manual `updated_at` Timestamps**
    *   **Finding:** `supabaseService.ts` manually sets the `updated_at` field in some update functions, despite the `moddatetime` extension (which provides automatic updates via a trigger) being enabled in migrations.
    *   **Impact:** Potentially redundant or could conflict with the database trigger. Less idiomatic than relying on the trigger.
    *   **Recommendation:** Remove manual setting of `updated_at` in application code and rely solely on the `moddatetime` database trigger, unless there's a very specific reason for manual control.

**12. Unclear Purpose of `user_oauth_tokens` Table**
    *   **Finding:** Two tables exist for OAuth tokens: `google_oauth_tokens` (stores encrypted Google tokens, used for Calendar/Gmail) and `user_oauth_tokens` (generic, schema includes `refresh_token_secret_id`, possibly for Supabase Vault). The purpose and usage of `user_oauth_tokens` is unclear from the analyzed code.
    *   **Impact:** Potential redundancy or unused table. Security implications if storing sensitive tokens without clear necessity or proper management (e.g., encryption via Vault).
    *   **Recommendation:** Investigate if `user_oauth_tokens` is actively used or intended for other providers or features. If redundant or unused, consider removing it. If used, ensure tokens are stored securely (e.g., using Supabase Vault if the schema implies it) and document its purpose.

**13. Redundant Google OAuth Callback Handlers**
    *   **Finding:** Two components (`AuthCallback.tsx` and `GoogleOAuthCallback.tsx`) appear to handle the redirect from Google after user authorization to exchange the code for API access tokens. `GoogleOAuthCallback.tsx` contains debugging code.
    *   **Impact:** Unnecessary code duplication and potential confusion. Debugging code present in production builds.
    *   **Recommendation:** Identify the correct/intended callback handler, consolidate the logic, and remove the redundant component and any debugging code. Ensure the backend token exchange process is secure.

**14. Document Template Source Discrepancy**
    *   **Finding:** `Documents.tsx` allows editing document templates stored in the `document_templates` table, while `PatientDocumentViewer.tsx` fetches templates directly from the `/public` static assets directory.
    *   **Impact:** Templates edited via the UI will not be reflected when viewed by patients, leading to inconsistency.
    *   **Recommendation:** Unify the template source. Modify `PatientDocumentViewer.tsx` to fetch template content from the `document_templates` table via `supabaseService`, ensuring consistency with the editor.

**15. Simple E-Signature Implementation**
    *   **Finding:** The "signature" feature in `PatientDocumentViewer.tsx` updates the document status to `signed` in the database when a user checks a box. It doesn't capture a visual signature or use cryptographic methods. The `signature_data` column in `generated_documents` appears unused by this flow.
    *   **Impact:** May not meet legal requirements for e-signatures depending on jurisdiction and document type.
    *   **Recommendation:** Evaluate if the current implementation meets legal/business requirements. If a more robust e-signature is needed, consider integrating a dedicated library or service, or implement visual signature capture (e.g., using a canvas) stored in the `signature_data` column or Supabase Storage.

**16. Unclear Availability Settings Storage**
    *   **Finding:** The `Appointments.tsx` page has a button related to "Availability Settings", but it's unclear where these settings are configured or stored (Google Calendar settings? `user_profiles`? `clinic_settings`? Missing table?).
    *   **Impact:** Feature is incomplete or its data source is unknown.
    *   **Recommendation:** Determine where availability settings should be stored (likely `user_profiles` or `clinic_settings`) and implement the UI and persistence logic.

**17. AI Agent Implementation Details**
    *   **Finding:** The `AIAgents.tsx` page manages agent configuration in the `agent_configurations` table and triggers scheduling via a Supabase Function (`manage-agent-schedule`). The actual agent execution logic (e.g., reading emails, calling AI, sending replies for the email responder) is not visible in the frontend code and likely happens in a separate scheduled function/process. The `setup_email_agent_no_fk` migration name is also intriguing.
    *   **Impact:** Full functionality and potential issues depend on the unseen backend agent execution logic and the reason for "no_fk".
    *   **Recommendation:** Review the implementation of the Supabase Functions responsible for agent scheduling (`manage-agent-schedule`) and execution. Understand the `setup_email_agent_no_fk` migration reasoning. Ensure error handling and security within the agent functions.

**18. Potential Edge Function Issues**
    *   **Finding:** The initial attempt to list Edge Functions failed. Pages like `HairAnalysis.tsx` and `AIAgents.tsx` rely on specific Edge Functions (`/functions/v1/openrouter/...`, `manage-agent-schedule`, `google-oauth-callback`).
    *   **Impact:** Core functionality related to AI and Google OAuth might be broken if Edge Functions are not deployed or configured correctly.
    *   **Recommendation:** Verify the deployment status and logs for all required Edge Functions (`openrouter`, `manage-agent-schedule`, `google-oauth-callback`, `check-google-connection`). Retry listing the functions. Debug any deployment or runtime errors.

**19. Codebase Structure & Build Config**
    *   **Finding:** The `app/` directory contains configurations for both Vite (`vite.config.ts`, `index.html`, `src/`) and potentially Next.js (`.next/`). Bun is used (`bun.lockb`).
    *   **Impact:** Minor confusion about the primary framework and build process. Potential for leftover unused files/configurations.
    *   **Recommendation:** Clarify if Next.js files are remnants and can be removed. Ensure Vercel deployment (`vercel.json`) is correctly configured for the Vite build output from `app/src/`. Consider cleaning up the root `app/` directory if possible.

**20. Mobile App Scope**
    *   **Finding:** A `mobile-app/` directory exists at the root.
    *   **Impact:** Unknown if this is in scope, actively developed, or interacts with the same Supabase backend.
    *   **Recommendation:** Confirm if the mobile app is relevant to this project/analysis and if its Supabase integration needs review.

---

## Summary & Status

*   `[ ] Undone` **1. Missing Supabase Types (Highest Priority)**
*   `[ ] Undone` **2. Missing General Document Management Feature**
*   `[ ] Undone` **3. Missing User Profile & Settings Persistence**
*   `[ ] Undone` **4. Missing Statistics Backend & Data Source**
*   `[ ] Undone` **5. Missing Native Appointment Storage (Google Calendar Dependency)**
*   `[ ] Undone` **6. Incomplete WhatsApp Communications Feature**
*   `[ ] Undone` **7. Missing Hair Analysis Persistence**
*   `[ ] Undone` **8. Missing Notification System Backend**
*   `[ ] Undone` **9. Inconsistent Supabase Client Usage**
*   `[ ] Undone` **10. Row-Level Security (RLS) Verification Needed**
*   `[ ] Undone` **11. Manual `updated_at` Timestamps**
*   `[ ] Undone` **12. Unclear Purpose of `user_oauth_tokens` Table**
*   `[ ] Undone` **13. Redundant Google OAuth Callback Handlers**
*   `[ ] Undone` **14. Document Template Source Discrepancy**
*   `[ ] Undone` **15. Simple E-Signature Implementation**
*   `[ ] Undone` **16. Unclear Availability Settings Storage**
*   `[ ] Undone` **17. AI Agent Implementation Details**
*   `[ ] Undone` **18. Potential Edge Function Issues**
*   `[ ] Undone` **19. Codebase Structure & Build Config**
*   `[ ] Undone` **20. Mobile App Scope**

This concludes the initial analysis phase. The `analysis_notes.md`