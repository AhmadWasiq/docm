-- =====================================================
-- VERIFICATION SCRIPT: Check if Statistics Functions Exist
-- Run this in Supabase SQL Editor to verify the migration worked
-- =====================================================

-- Check if all functions exist
SELECT
    'FUNCTION_EXISTS_CHECK' as check_type,
    routine_name as function_name,
    routine_type,
    security_type,
    CASE
        WHEN security_type = 'DEFINER' THEN '✅ SECURE'
        ELSE '⚠️  CHECK SECURITY'
    END as security_status
FROM information_schema.routines
WHERE routine_name IN (
    'get_monthly_consultations',
    'get_monthly_new_patients',
    'get_monthly_journals',
    'get_monthly_revenue',
    'get_monthly_average_invoice',
    'get_yearly_revenue_summary',
    'get_consultation_status_counts',
    'get_invoice_status_counts',
    'get_invoice_operation_type_counts'
)
ORDER BY routine_name;

-- Check if functions contain user filtering (auth.uid())
SELECT
    'USER_FILTERING_CHECK' as check_type,
    proname as function_name,
    CASE
        WHEN pg_get_functiondef(oid) LIKE '%auth.uid()%' THEN '✅ HAS_USER_FILTER'
        WHEN pg_get_functiondef(oid) LIKE '%auth.uid%' THEN '✅ HAS_USER_FILTER'
        ELSE '❌ MISSING_USER_FILTER'
    END as user_filter_status
FROM pg_proc
WHERE proname IN (
    'get_monthly_consultations',
    'get_monthly_new_patients',
    'get_monthly_journals',
    'get_monthly_revenue',
    'get_monthly_average_invoice',
    'get_yearly_revenue_summary',
    'get_consultation_status_counts',
    'get_invoice_status_counts',
    'get_invoice_operation_type_counts'
)
ORDER BY proname;

-- Show function signatures
SELECT
    'FUNCTION_SIGNATURES' as info_type,
    proname as function_name,
    pg_get_function_identity_arguments(oid) as parameters,
    obj_description(oid, 'pg_proc') as description
FROM pg_proc
WHERE proname IN (
    'get_monthly_consultations',
    'get_monthly_new_patients',
    'get_monthly_journals',
    'get_monthly_revenue',
    'get_monthly_average_invoice',
    'get_yearly_revenue_summary',
    'get_consultation_status_counts',
    'get_invoice_status_counts',
    'get_invoice_operation_type_counts'
)
ORDER BY proname;
