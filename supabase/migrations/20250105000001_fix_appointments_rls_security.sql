-- =====================================================
-- Migration: Fix Appointments RLS Security
-- Date: 2025-01-05  
-- Description: Add RLS policies to appointments table to ensure doctors only see their own appointments
-- =====================================================

-- Enable RLS on appointments table if not already enabled
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

-- Drop any existing policies for appointments (in case there are any)
DROP POLICY IF EXISTS "Users can view own appointments" ON public.appointments;
DROP POLICY IF EXISTS "Users can insert own appointments" ON public.appointments;
DROP POLICY IF EXISTS "Users can update own appointments" ON public.appointments;
DROP POLICY IF EXISTS "Users can delete own appointments" ON public.appointments;
DROP POLICY IF EXISTS "appointments_comprehensive_policy" ON public.appointments;

-- Create comprehensive policy for appointments
-- Users can only access appointments they created (their own patients)
CREATE POLICY "appointments_comprehensive_policy" ON public.appointments
    FOR ALL USING (user_id = (SELECT auth.uid()));

-- Add comment for documentation
COMMENT ON POLICY "appointments_comprehensive_policy" ON public.appointments IS 
    'Ensures doctors can only access their own appointments. Critical security policy.';

-- Add index for better performance on user_id queries
CREATE INDEX IF NOT EXISTS idx_appointments_user_id ON public.appointments(user_id);
CREATE INDEX IF NOT EXISTS idx_appointments_user_datetime ON public.appointments(user_id, appointment_datetime);

-- Verify RLS is enabled
DO $$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE relname = 'appointments') THEN
        RAISE EXCEPTION 'RLS is not enabled on appointments table! This is a security issue.';
    END IF;
    
    RAISE NOTICE 'RLS successfully enabled on appointments table. Doctors can now only see their own appointments.';
END $$;