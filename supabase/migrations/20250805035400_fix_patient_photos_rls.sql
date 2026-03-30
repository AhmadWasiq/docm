-- =====================================================
-- Migration: Fix Patient Photos RLS Policies
-- Date: 2025-08-05
-- Description: Add missing RLS policies for patient_photos table to fix 406 errors
-- =====================================================

-- Enable RLS on patient_photos table if not already enabled
ALTER TABLE public.patient_photos ENABLE ROW LEVEL SECURITY;

-- Drop any existing policies for patient_photos
DROP POLICY IF EXISTS "Users can manage photos for their own patients" ON public.patient_photos;
DROP POLICY IF EXISTS "patient_photos_comprehensive_policy" ON public.patient_photos;

-- Create comprehensive policy for patient_photos
-- Users can manage photos for patients they own
CREATE POLICY "patient_photos_comprehensive_policy" ON public.patient_photos
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.patients p 
            WHERE p.id = patient_photos.patient_id 
            AND p.user_id = (SELECT auth.uid())
        )
    );

-- Add comment for documentation
COMMENT ON POLICY "patient_photos_comprehensive_policy" ON public.patient_photos IS 
    'Allows users to manage photos for their own patients only. Optimized auth function calls.';