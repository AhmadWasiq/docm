CREATE OR REPLACE FUNCTION public.get_consultation_status_counts()
RETURNS TABLE(status text, count bigint) AS $$
BEGIN
  RETURN QUERY
  SELECT
      c.status::text, -- Explicitly cast enum to text
      COUNT(c.id) AS count
  FROM
      public.consultations c
  GROUP BY
      c.status;
END;
$$ LANGUAGE plpgsql; 