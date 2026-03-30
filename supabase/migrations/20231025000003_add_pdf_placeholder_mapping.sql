-- Add placeholder_mapping column to document_templates table
ALTER TABLE document_templates
ADD COLUMN IF NOT EXISTS placeholder_mapping JSONB;

-- Update the RLS policies to allow access to the placeholder_mapping column
CREATE POLICY "Users can update their own document templates placeholder_mapping"
ON document_templates
FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

COMMENT ON COLUMN document_templates.placeholder_mapping IS 'JSON mapping of placeholders for PDF templates, including position coordinates and metadata'; 