# Patient Portal Link Changes

## Overview

This document outlines important changes to how the patient portal links work in the application. The changes ensure that each patient portal link is unique and only contains the specific documents that were selected at the time of link generation.

## Previous Behavior

Before these changes, all patient portal links for a consultation used the same `portal_access_token` stored in the `consultations` table. This meant that:

1. All links for a consultation showed the same set of documents
2. New documents added to a consultation would appear in previously sent links
3. There was no way to send different subsets of documents to a patient

## New Behavior

With the new implementation:

1. Each portal link is unique and contains only specific documents
2. Different portal links can be generated for the same consultation with different document sets
3. Documents are explicitly linked to a portal token through the new `portal_documents` table

## Implementation Details

### Database Changes

A new `portal_documents` table has been created to track which documents are associated with each portal token:

```sql
CREATE TABLE IF NOT EXISTS public.portal_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portal_token UUID NOT NULL,
  document_id UUID NOT NULL REFERENCES public.generated_documents(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  
  -- Each document can only be linked once to a specific portal token
  CONSTRAINT unq_portal_document UNIQUE (portal_token, document_id)
);
```

### New Functions

1. **Create Portal Link with Documents**: 
   - Function: `create_portal_link_with_documents(p_patient_id, p_consultation_id, p_document_ids)`
   - Creates a new portal token and associates it with specific document IDs

2. **Get Documents by Portal Token**:
   - Function: `get_documents_by_portal_token(token)`
   - Returns only the documents linked to a specific portal token

### Application Changes

1. The `PatientPortal.tsx` component now fetches documents associated with the specific portal token, not all documents for a consultation.

2. The document generation process in `useConsultationRecording.tsx` now:
   - Creates document records
   - Creates a new portal token specifically for those documents
   - Sends the unique portal link to the patient

3. Smart Procedures (in `execute-smart-procedure.ts` and `trigger-post-transcription-review.ts`) have been updated to:
   - Generate document records
   - Create a new portal token specifically for those documents
   - Use the new token in portal links sent to patients

## How to Use

No changes are required for end users. The functionality works transparently:

1. When documents are generated and sent to patients, a unique portal link is created
2. Each portal link only shows the documents that were specifically selected at the time
3. Multiple portal links can be sent to patients with different document sets

## Technical Notes

- The `consultations` table still has a `portal_access_token` column, but it's primarily used for backward compatibility
- All document access is controlled through the `portal_documents` table
- Each document still has its own `access_token` for direct document viewing 