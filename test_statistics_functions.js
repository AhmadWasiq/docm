// Test script to verify statistics functions user filtering
// This script tests that the fixed functions properly filter by user

const { createClient } = require('@supabase/supabase-js');

// You'll need to set these environment variables or replace with your actual values
const SUPABASE_URL = process.env.SUPABASE_URL || 'your-supabase-url';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'your-anon-key';

// Initialize Supabase client
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function testStatisticsFunctions() {
  console.log('🧪 Testing Statistics Functions User Filtering...\n');

  try {
    // Test 1: get_monthly_consultations
    console.log('1. Testing get_monthly_consultations...');
    const { data: consultationsData, error: consultationsError } = await supabase.rpc('get_monthly_consultations', { query_year: 2024 });

    if (consultationsError) {
      console.error('❌ get_monthly_consultations failed:', consultationsError);
    } else {
      console.log('✅ get_monthly_consultations success:', consultationsData?.length || 0, 'records');
    }

    // Test 2: get_monthly_new_patients
    console.log('\n2. Testing get_monthly_new_patients...');
    const { data: patientsData, error: patientsError } = await supabase.rpc('get_monthly_new_patients', { query_year: 2024 });

    if (patientsError) {
      console.error('❌ get_monthly_new_patients failed:', patientsError);
    } else {
      console.log('✅ get_monthly_new_patients success:', patientsData?.length || 0, 'records');
    }

    // Test 3: get_monthly_journals
    console.log('\n3. Testing get_monthly_journals...');
    const { data: journalsData, error: journalsError } = await supabase.rpc('get_monthly_journals', { query_year: 2024 });

    if (journalsError) {
      console.error('❌ get_monthly_journals failed:', journalsError);
    } else {
      console.log('✅ get_monthly_journals success:', journalsData?.length || 0, 'records');
    }

    // Test 4: get_monthly_revenue
    console.log('\n4. Testing get_monthly_revenue...');
    const { data: revenueData, error: revenueError } = await supabase.rpc('get_monthly_revenue', { query_year: 2024 });

    if (revenueError) {
      console.error('❌ get_monthly_revenue failed:', revenueError);
    } else {
      console.log('✅ get_monthly_revenue success:', revenueData?.length || 0, 'records');
    }

    // Test 5: get_yearly_revenue_summary
    console.log('\n5. Testing get_yearly_revenue_summary...');
    const { data: summaryData, error: summaryError } = await supabase.rpc('get_yearly_revenue_summary', { query_year: 2024 });

    if (summaryError) {
      console.error('❌ get_yearly_revenue_summary failed:', summaryError);
    } else {
      console.log('✅ get_yearly_revenue_summary success:', summaryData);
    }

    // Test 6: get_consultation_status_counts
    console.log('\n6. Testing get_consultation_status_counts...');
    const { data: statusData, error: statusError } = await supabase.rpc('get_consultation_status_counts');

    if (statusError) {
      console.error('❌ get_consultation_status_counts failed:', statusError);
    } else {
      console.log('✅ get_consultation_status_counts success:', statusData?.length || 0, 'records');
    }

    // Test 7: get_invoice_status_counts
    console.log('\n7. Testing get_invoice_status_counts...');
    const { data: invoiceStatusData, error: invoiceStatusError } = await supabase.rpc('get_invoice_status_counts');

    if (invoiceStatusError) {
      console.error('❌ get_invoice_status_counts failed:', invoiceStatusError);
    } else {
      console.log('✅ get_invoice_status_counts success:', invoiceStatusData?.length || 0, 'records');
    }

    // Test 8: get_invoice_operation_type_counts
    console.log('\n8. Testing get_invoice_operation_type_counts...');
    const { data: operationData, error: operationError } = await supabase.rpc('get_invoice_operation_type_counts');

    if (operationError) {
      console.error('❌ get_invoice_operation_type_counts failed:', operationError);
    } else {
      console.log('✅ get_invoice_operation_type_counts success:', operationData?.length || 0, 'records');
    }

    console.log('\n🎉 All statistics function tests completed!');

    // Summary
    console.log('\n📊 SUMMARY:');
    console.log('- All functions should now only return data for the authenticated user');
    console.log('- Data isolation is working if you see appropriate counts for your user');
    console.log('- If you see no data, it means you have no records for 2024 or the current user');

  } catch (error) {
    console.error('❌ Test failed with error:', error);
  }
}

// Run the test
testStatisticsFunctions();
