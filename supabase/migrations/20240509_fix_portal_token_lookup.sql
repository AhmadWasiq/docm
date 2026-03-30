-- Update the RPC to check both the old and new token systems
CREATE OR REPLACE FUNCTION public.get_consultation_details_for_portal(p_portal_token UUID)
RETURNS TABLE (
    consultation_id UUID, 
    consultation_date TIMESTAMPTZ,
    doctor_id UUID,
    patient_id UUID,
    patient_name TEXT,
    portal_token_out UUID
) AS $$
DECLARE
    v_consultation_id UUID;
    v_patient_id UUID;
BEGIN
    IF p_portal_token IS NULL THEN
        RAISE EXCEPTION 'Portal token cannot be null';
    END IF;

    -- First try to find in the consultations table (old method)
    SELECT c.id, c.patient_id
    INTO v_consultation_id, v_patient_id
    FROM public.consultations c
    WHERE c.portal_access_token = p_portal_token;

    -- If not found in consultations table, check portal_documents table (new method)
    IF v_consultation_id IS NULL THEN
        -- Get first document linked to this token to find consultation_id
        SELECT gd.consultation_id, gd.patient_id
        INTO v_consultation_id, v_patient_id
        FROM public.portal_documents pd
        JOIN public.generated_documents gd ON pd.document_id = gd.id
        WHERE pd.portal_token = p_portal_token
        LIMIT 1;
    END IF;

    -- If found in either system, return the consultation details
    IF v_consultation_id IS NOT NULL AND v_patient_id IS NOT NULL THEN
        RETURN QUERY
        SELECT 
            c.id AS consultation_id,
            c.date AS consultation_date,
            c.created_by AS doctor_id,
            p.id AS patient_id,
            p.name AS patient_name,
            p_portal_token AS portal_token_out
        FROM public.consultations c
        JOIN public.patients p ON c.patient_id = p.id
        WHERE c.id = v_consultation_id;
    END IF;

    -- Return empty result if not found
    RETURN;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER; 