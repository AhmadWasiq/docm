# DOCM - Practice Management for Hair Transplant Surgeons

A modern web application that helps hair transplant clinics manage consultations, patients, documents, and communications in one place.

## Features

- **AI-assisted consultations** - Voice recording, transcription, and document generation
- **Patient records** - Complete patient files with history, documents, and communications
- **Smart documents** - Customizable templates, editing, export, and auto-fill from consultations
- **Appointments & calendar** - Calendar view with Google Calendar integration
- **Communications** - Gmail integration with email templates and attachments

## Tech Stack

- **Frontend**: React + TypeScript + Vite + Tailwind CSS + shadcn/ui
- **Backend**: Supabase (Postgres, Auth, Edge Functions, Storage)
- **AI**: OpenAI (transcription, report generation), OpenRouter (LLaMA 4)
- **Integrations**: Google OAuth (Gmail, Calendar), Twilio (SMS/voice)

## Setup

### Prerequisites

- Node.js 18+
- A Supabase project
- Google Cloud project with OAuth2 credentials (Gmail + Calendar APIs enabled)
- OpenAI API key
- (Optional) OpenRouter API key, Twilio account

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/your-username/docm_mvp.git
   cd docm_mvp
   ```

2. Install dependencies:
   ```bash
   cd app
   npm install
   ```

3. Create your environment file:
   ```bash
   cp ../.env.example .env
   ```
   Fill in all required values. See `.env.example` for the full list of variables.

4. Set Supabase Edge Function secrets:
   ```bash
   supabase secrets set GOOGLE_CLIENT_ID=your-client-id
   supabase secrets set GOOGLE_CLIENT_SECRET=your-client-secret
   supabase secrets set OPENAI_API_KEY=your-openai-key
   supabase secrets set TOKEN_ENCRYPTION_KEY=your-base64-aes-key
   ```

5. Start the dev server:
   ```bash
   npm run dev
   ```

## Known Limitations

- **`dangerouslySetInnerHTML`**: Used in several components for rendering HTML email content and AI-generated documents. Input sanitization should be added before production use. Affected files:
  - `app/src/pages/PatientDocumentViewer.tsx`
  - `app/src/components/portal/DocumentViewerModal.tsx`
  - `app/src/components/documents/SmartDocumentWizard.tsx`
  - `app/src/components/communications/ComposeEmail.tsx`

- **CORS `*` in Edge Functions**: All Supabase Edge Functions use `Access-Control-Allow-Origin: '*'`. This should be restricted to the production domain before deployment.

- **Token encryption in `get-google-token`**: Currently uses Base64 encoding (atob/btoa) as a placeholder, not real encryption. Other edge functions use proper AES-GCM.

## License

MIT - see [LICENSE](LICENSE) for details.
