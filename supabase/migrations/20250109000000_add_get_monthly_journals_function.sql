-- Create function to get monthly journal counts
CREATE OR REPLACE FUNCTION get_monthly_journals(query_year integer)
RETURNS TABLE(month text, count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT
        TO_CHAR(gd.created_at, 'YYYY-MM-01') as month,
        COUNT(*) as count
    FROM generated_documents gd
    WHERE gd.document_type = 'journal_de_greffe_de_cheveux'
        AND EXTRACT(YEAR FROM gd.created_at) = query_year
        AND gd.user_id = auth.uid()
    GROUP BY TO_CHAR(gd.created_at, 'YYYY-MM-01')
    ORDER BY month;
END;
$$;
