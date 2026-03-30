-- =====================================================
-- SQL Test Script for Statistics Functions
-- Run these queries in Supabase SQL Editor or psql
-- =====================================================

-- 1. Test get_monthly_consultations
SELECT 'get_monthly_consultations' as function_name, * FROM get_monthly_consultations(2024);

-- 2. Test get_monthly_new_patients
SELECT 'get_monthly_new_patients' as function_name, * FROM get_monthly_new_patients(2024);

-- 3. Test get_monthly_journals
SELECT 'get_monthly_journals' as function_name, * FROM get_monthly_journals(2024);

-- 4. Test get_monthly_revenue
SELECT 'get_monthly_revenue' as function_name, * FROM get_monthly_revenue(2024);

-- 5. Test get_yearly_revenue_summary
SELECT 'get_yearly_revenue_summary' as function_name, * FROM get_yearly_revenue_summary(2024);

-- 6. Test get_consultation_status_counts
SELECT 'get_consultation_status_counts' as function_name, * FROM get_consultation_status_counts();

-- 7. Test get_invoice_status_counts
SELECT 'get_invoice_status_counts' as function_name, * FROM get_invoice_status_counts();

-- 8. Test get_invoice_operation_type_counts
SELECT 'get_invoice_operation_type_counts' as function_name, * FROM get_invoice_operation_type_counts();

-- =====================================================
-- Verification Queries
-- =====================================================

-- Check if functions exist and are properly defined
SELECT
    routine_name,
    routine_type,
    security_type
FROM information_schema.routines
WHERE routine_name LIKE 'get_monthly_%'
   OR routine_name LIKE 'get_%_status_counts'
   OR routine_name LIKE 'get_yearly_revenue_summary'
   OR routine_name LIKE 'get_invoice_operation_type_counts'
ORDER BY routine_name;

-- Check function definitions contain auth.uid()
SELECT
    routine_name,
    pg_get_functiondef(oid) as function_definition
FROM pg_proc
WHERE proname LIKE 'get_monthly_%'
   OR proname LIKE 'get_%_status_counts'
   OR proname LIKE 'get_yearly_revenue_summary'
   OR proname LIKE 'get_invoice_operation_type_counts'
ORDER BY proname;
