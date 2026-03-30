import { supabase } from '../integrations/supabase/client';

async function testSupabaseConnection() {
  try {
    // Test 1: Fetch the test patient
    const { data: patient, error: patientError } = await supabase
      .from('patients')
      .select('*')
      .eq('email', 'test@example.com')
      .single();

    if (patientError) {
      console.error('Error fetching patient:', patientError);
      return false;
    }

    console.log('Successfully fetched patient:', patient);

    // Test 2: Create a new consultation for the test patient
    const { data: consultation, error: consultationError } = await supabase
      .from('consultations')
      .insert([
        {
          patient_id: patient.id,
          notes: 'Test consultation note',
          status: 'scheduled'
        }
      ])
      .select()
      .single();

    if (consultationError) {
      console.error('Error creating consultation:', consultationError);
      return false;
    }

    console.log('Successfully created consultation:', consultation);

    return true;
  } catch (error) {
    console.error('Unexpected error:', error);
    return false;
  }
}

// Cleanup function to remove test data
async function cleanupTestData() {
  try {
    console.log("Starting cleanup...");
    
    // Find the test patient
    const { data: patient, error: patientError } = await supabase
      .from('patients')
      .select('id')
      .eq('email', 'test@example.com')
      .single();
    
    if (patientError) {
      console.error('Error finding test patient:', patientError);
      return false;
    }
    
    // Delete all consultations associated with this patient
    const { error: deleteConsultationsError } = await supabase
      .from('consultations')
      .delete()
      .eq('patient_id', patient.id);
    
    if (deleteConsultationsError) {
      console.error('Error deleting test consultations:', deleteConsultationsError);
      return false;
    }
    
    // Delete the test patient
    const { error: deletePatientError } = await supabase
      .from('patients')
      .delete()
      .eq('id', patient.id);
    
    if (deletePatientError) {
      console.error('Error deleting test patient:', deletePatientError);
      return false;
    }
    
    console.log("Cleanup completed successfully!");
    return true;
  } catch (error) {
    console.error('Error during cleanup:', error);
    return false;
  }
}

// Choose which operation to run based on command line argument
const args = process.argv.slice(2);
if (args[0] === 'cleanup') {
  cleanupTestData().then((success) => {
    console.log('Cleanup completed:', success ? 'SUCCESS' : 'FAILED');
    process.exit(success ? 0 : 1);
  });
} else {
  // Run the test
  testSupabaseConnection().then((success) => {
    console.log('Test completed:', success ? 'SUCCESS' : 'FAILED');
  });
} 