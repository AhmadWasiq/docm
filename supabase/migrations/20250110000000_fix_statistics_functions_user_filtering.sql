-- =====================================================
-- Migration: Fix Statistics Functions User Filtering
-- Date: 2025-01-10
-- Description: Adds proper user filtering to all statistics functions to prevent data leakage between users
-- =====================================================
--
-- IMPORTANT SECURITY NOTES:
-- 1. All functions use SECURITY DEFINER to run with elevated privileges
-- 2. User filtering is done via auth.uid() to ensure proper data isolation
-- 3. This fixes critical data leakage where doctors could see other doctors' data
-- 4. Functions now only return data belonging to the authenticated user
--
-- IMPACT:
-- - Doctors will now only see their own consultations, patients, invoices, and documents
-- - Statistics will be accurate and personalized per user
-- - Compliance with data privacy regulations is maintained
-- =====================================================

-- =====================================================
-- 1. Fix get_monthly_consultations function
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_monthly_consultations(query_year integer)
RETURNS TABLE(month text, count bigint) AS $$
BEGIN
    RETURN QUERY
    SELECT
        TO_CHAR(c.created_at, 'YYYY-MM-01') as month,
        COUNT(c.id) as count
    FROM
        public.consultations c
    WHERE
        EXTRACT(YEAR FROM c.created_at) = query_year
        AND c.created_by = auth.uid()
    GROUP BY
        TO_CHAR(c.created_at, 'YYYY-MM-01')
    ORDER BY
        month;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 2. Fix get_monthly_new_patients function
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_monthly_new_patients(query_year integer)
RETURNS TABLE(month text, count bigint) AS $$
BEGIN
    RETURN QUERY
    SELECT
        TO_CHAR(p.created_at, 'YYYY-MM-01') as month,
        COUNT(p.id) as count
    FROM
        public.patients p
    WHERE
        EXTRACT(YEAR FROM p.created_at) = query_year
        AND p.user_id = auth.uid()
        AND p.deleted_at IS NULL
    GROUP BY
        TO_CHAR(p.created_at, 'YYYY-MM-01')
    ORDER BY
        month;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 3. Fix get_monthly_revenue function
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_monthly_revenue(query_year integer)
RETURNS TABLE(month text, revenue numeric) AS $$
BEGIN
    RETURN QUERY
    SELECT
        TO_CHAR(i.issue_date, 'YYYY-MM-01') as month,
        COALESCE(SUM(i.total_amount), 0) as revenue
    FROM
        public.invoices i
    WHERE
        EXTRACT(YEAR FROM i.issue_date) = query_year
        AND i.user_id = auth.uid()
    GROUP BY
        TO_CHAR(i.issue_date, 'YYYY-MM-01')
    ORDER BY
        month;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 4. Fix get_monthly_average_invoice function
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_monthly_average_invoice(query_year integer)
RETURNS TABLE(month text, average_amount numeric) AS $$
BEGIN
    RETURN QUERY
    SELECT
        TO_CHAR(i.issue_date, 'YYYY-MM-01') as month,
        ROUND(COALESCE(AVG(i.total_amount), 0), 2) as average_amount
    FROM
        public.invoices i
    WHERE
        EXTRACT(YEAR FROM i.issue_date) = query_year
        AND i.user_id = auth.uid()
    GROUP BY
        TO_CHAR(i.issue_date, 'YYYY-MM-01')
    ORDER BY
        month;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 5. Fix get_yearly_revenue_summary function
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_yearly_revenue_summary(query_year integer)
RETURNS TABLE(total_revenue numeric, total_invoices bigint, average_invoice numeric, paid_invoices bigint, paid_amount numeric, unpaid_amount numeric) AS $$
DECLARE
    total_rev numeric := 0;
    total_inv bigint := 0;
    avg_inv numeric := 0;
    paid_inv bigint := 0;
    paid_amt numeric := 0;
    unpaid_amt numeric := 0;
BEGIN
    -- Calculate totals for the year
    SELECT
        COALESCE(SUM(i.total_amount), 0),
        COUNT(i.id),
        ROUND(COALESCE(AVG(i.total_amount), 0), 2)
    INTO total_rev, total_inv, avg_inv
    FROM public.invoices i
    WHERE EXTRACT(YEAR FROM i.issue_date) = query_year
        AND i.user_id = auth.uid();

    -- Calculate paid vs unpaid
    SELECT
        COUNT(CASE WHEN i.status IN ('paid', 'partially_paid') THEN 1 END),
        COALESCE(SUM(CASE WHEN i.status IN ('paid', 'partially_paid') THEN i.total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN i.status NOT IN ('paid', 'partially_paid') THEN i.total_amount ELSE 0 END), 0)
    INTO paid_inv, paid_amt, unpaid_amt
    FROM public.invoices i
    WHERE EXTRACT(YEAR FROM i.issue_date) = query_year
        AND i.user_id = auth.uid();

    RETURN QUERY SELECT total_rev, total_inv, avg_inv, paid_inv, paid_amt, unpaid_amt;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 6. Fix get_consultation_status_counts function
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_consultation_status_counts()
RETURNS TABLE(status text, count bigint) AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.status::text,
        COUNT(c.id) AS count
    FROM
        public.consultations c
    WHERE
        c.created_by = auth.uid()
    GROUP BY
        c.status;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 7. Fix get_invoice_status_counts function
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_invoice_status_counts()
RETURNS TABLE(status text, count bigint) AS $$
BEGIN
    RETURN QUERY
    SELECT
        i.status::text,
        COUNT(i.id) AS count
    FROM
        public.invoices i
    WHERE
        i.user_id = auth.uid()
    GROUP BY
        i.status;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 8. Fix get_invoice_operation_type_counts function
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_invoice_operation_type_counts()
RETURNS TABLE(operation_type text, count bigint, total_revenue numeric) AS $$
BEGIN
    RETURN QUERY
    SELECT
        i.operation_type::text,
        COUNT(i.id) AS count,
        COALESCE(SUM(i.total_amount), 0) AS total_revenue
    FROM
        public.invoices i
    WHERE
        i.user_id = auth.uid()
        AND i.operation_type IS NOT NULL
    GROUP BY
        i.operation_type;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- VERIFICATION QUERIES (Run these after migration)
-- =====================================================
--
-- To verify the functions work correctly, you can run these queries:
--
-- 1. Test get_monthly_consultations:
--    SELECT * FROM get_monthly_consultations(2024);
--
-- 2. Test get_monthly_new_patients:
--    SELECT * FROM get_monthly_new_patients(2024);
--
-- 3. Test get_monthly_journals:
--    SELECT * FROM get_monthly_journals(2024);
--
-- 4. Test revenue functions:
--    SELECT * FROM get_monthly_revenue(2024);
--    SELECT * FROM get_yearly_revenue_summary(2024);
--
-- 5. Test status counts:
--    SELECT * FROM get_consultation_status_counts();
--    SELECT * FROM get_invoice_status_counts();
--    SELECT * FROM get_invoice_operation_type_counts();
--
-- All functions should now only return data for the authenticated user!
