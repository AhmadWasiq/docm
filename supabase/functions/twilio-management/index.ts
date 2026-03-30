import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    let body;
    try {
      body = await req.json();
    } catch (jsonError) {
      console.error('JSON parsing error:', jsonError);
      return new Response(
        JSON.stringify({ error: 'Invalid JSON in request body' }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 400 
        }
      );
    }
    
    const { action, doctorId, phoneNumber, clinicName, originalPhone } = body;
    
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    switch (action) {
      case 'provision_number':
        return await provisionTwilioNumber(doctorId, clinicName, originalPhone, supabase)
      
      case 'list_available_numbers':
        return await listAvailableNumbers()
      
      case 'release_number':
        return await releaseNumber(phoneNumber, supabase)
      
      default:
        return new Response(
          JSON.stringify({ error: 'Invalid action' }),
          { 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 400 
          }
        )
    }
  } catch (error) {
    console.error('Error in Twilio management:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    )
  }
})

// Provision a new Twilio number for a doctor
async function provisionTwilioNumber(doctorId: string, clinicName: string, originalPhone: string, supabase: any) {
  try {
    const twilioSid = Deno.env.get('TWILIO_ACCOUNT_SID')
    const twilioToken = Deno.env.get('TWILIO_AUTH_TOKEN')
    const baseUrl = Deno.env.get('SUPABASE_URL')?.replace('/rest/v1', '')

    if (!twilioSid || !twilioToken || !baseUrl) {
      throw new Error('Missing Twilio credentials or Supabase URL')
    }

    // First, get an available number from a pool or search for one
    const availableNumber = await findAvailableNumber()
    
    if (!availableNumber) {
      throw new Error('No available phone numbers found')
    }

    // Configure the webhook URL for this number
    const webhookUrl = `${baseUrl}/functions/v1/ai-call-handler/incoming-call`
    
    // Purchase and configure the number
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/IncomingPhoneNumbers.json`, {
      method: 'POST',
      headers: {
        'Authorization': 'Basic ' + btoa(`${twilioSid}:${twilioToken}`),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        'PhoneNumber': availableNumber,
        'VoiceUrl': webhookUrl,
        'VoiceMethod': 'POST',
        'FriendlyName': `AI Assistant - ${clinicName}`
      })
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`Failed to purchase number: ${error}`)
    }

    const twilioNumber = await response.json()

    // Save configuration to database
    const { data: config, error } = await supabase
      .from('ai_call_configurations')
      .insert({
        doctor_id: doctorId,
        clinic_name: clinicName,
        original_phone_number: originalPhone,
        twilio_phone_number: availableNumber,
        status: 'setup'
      })
      .select()
      .single()

    if (error) {
      // If database insert fails, try to release the Twilio number
      await releaseNumberFromTwilio(availableNumber)
      throw new Error(`Database error: ${error.message}`)
    }

    // Add default FAQs for the new clinic
    await addDefaultFAQs(config.id, supabase)

    return new Response(
      JSON.stringify({
        success: true,
        configuration: config,
        twilioNumber: availableNumber,
        message: `Successfully provisioned ${availableNumber} for ${clinicName}`
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    )

  } catch (error) {
    console.error('Error provisioning number:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    )
  }
}

// Find an available phone number
async function findAvailableNumber(): Promise<string | null> {
  try {
    const twilioSid = Deno.env.get('TWILIO_ACCOUNT_SID')
    const twilioToken = Deno.env.get('TWILIO_AUTH_TOKEN')

    console.log('Searching for available US numbers...')

    // Search for available numbers in US (since FR is not available)
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/AvailablePhoneNumbers/US/Local.json?Limit=5`,
      {
        headers: {
          'Authorization': 'Basic ' + btoa(`${twilioSid}:${twilioToken}`)
        }
      }
    )

    console.log('US number search response status:', response.status)

    if (!response.ok) {
      const errorText = await response.text()
      console.error('Failed to search for US numbers:', errorText)
      throw new Error(`Failed to search for available numbers: ${response.status} ${errorText}`)
    }

    const data = await response.json()
    console.log('Available US numbers found:', data.available_phone_numbers?.length || 0)
    
    if (data.available_phone_numbers && data.available_phone_numbers.length > 0) {
      const selectedNumber = data.available_phone_numbers[0].phone_number
      console.log('Selected US number:', selectedNumber)
      return selectedNumber
    }

    console.log('No US numbers available, trying existing numbers...')
    return null
  } catch (error) {
    console.error('Error finding available number:', error)
    return null
  }
}

// List available numbers for selection
async function listAvailableNumbers() {
  try {
    const twilioSid = Deno.env.get('TWILIO_ACCOUNT_SID')
    const twilioToken = Deno.env.get('TWILIO_AUTH_TOKEN')

    console.log('Listing available US numbers...')

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/AvailablePhoneNumbers/US/Local.json?Limit=10`,
      {
        headers: {
          'Authorization': 'Basic ' + btoa(`${twilioSid}:${twilioToken}`)
        }
      }
    )

    if (!response.ok) {
      const errorText = await response.text()
      console.error('Failed to list US numbers:', errorText)
      throw new Error(`Failed to fetch available numbers: ${response.status} ${errorText}`)
    }

    const data = await response.json()
    console.log('Listed US numbers count:', data.available_phone_numbers?.length || 0)

    return new Response(
      JSON.stringify({
        success: true,
        numbers: data.available_phone_numbers || [],
        country: 'US'
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    )

  } catch (error) {
    console.error('Error listing numbers:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    )
  }
}

// Release a Twilio number
async function releaseNumber(phoneNumber: string, supabase: any) {
  try {
    // First, remove from database
    const { error } = await supabase
      .from('ai_call_configurations')
      .delete()
      .eq('twilio_phone_number', phoneNumber)

    if (error) {
      console.error('Database deletion error:', error)
    }

    // Then release from Twilio
    await releaseNumberFromTwilio(phoneNumber)

    return new Response(
      JSON.stringify({
        success: true,
        message: `Successfully released ${phoneNumber}`
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    )

  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    )
  }
}

// Helper function to release number from Twilio
async function releaseNumberFromTwilio(phoneNumber: string) {
  try {
    const twilioSid = Deno.env.get('TWILIO_ACCOUNT_SID')
    const twilioToken = Deno.env.get('TWILIO_AUTH_TOKEN')

    // First, find the Twilio SID for this phone number
    const listResponse = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(phoneNumber)}`,
      {
        headers: {
          'Authorization': 'Basic ' + btoa(`${twilioSid}:${twilioToken}`)
        }
      }
    )

    if (listResponse.ok) {
      const data = await listResponse.json()
      if (data.incoming_phone_numbers && data.incoming_phone_numbers.length > 0) {
        const numberSid = data.incoming_phone_numbers[0].sid

        // Delete the number
        await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/IncomingPhoneNumbers/${numberSid}.json`,
          {
            method: 'DELETE',
            headers: {
              'Authorization': 'Basic ' + btoa(`${twilioSid}:${twilioToken}`)
            }
          }
        )
      }
    }
  } catch (error) {
    console.error('Error releasing number from Twilio:', error)
  }
}

// Add default FAQs for a new clinic
async function addDefaultFAQs(configurationId: string, supabase: any) {
  const defaultFAQs = [
    {
      configuration_id: configurationId,
      question: "Quelles sont vos heures d'ouverture?",
      answer: "Nous sommes ouverts du lundi au vendredi de 9h à 17h. Fermé le week-end.",
      category: "hours",
      keywords: ["heures", "ouverture", "horaires", "ouvrir", "fermer"]
    },
    {
      configuration_id: configurationId,
      question: "Comment prendre rendez-vous?",
      answer: "Pour prendre rendez-vous, vous pouvez appeler pendant nos heures d'ouverture ou demander à parler avec notre secrétaire.",
      category: "appointments",
      keywords: ["rendez-vous", "appointment", "consultation", "réserver"]
    },
    {
      configuration_id: configurationId,
      question: "Où êtes-vous situés?",
      answer: "Notre cabinet est situé au centre-ville. Pour l'adresse exacte, veuillez demander à parler avec notre secrétaire.",
      category: "general",
      keywords: ["adresse", "localisation", "où", "situé", "cabinet"]
    },
    {
      configuration_id: configurationId,
      question: "Acceptez-vous les urgences?",
      answer: "Pour toute urgence médicale, veuillez appeler le 15 (SAMU) ou vous rendre aux urgences de l'hôpital le plus proche.",
      category: "emergency",
      keywords: ["urgence", "emergency", "urgent", "samu", "hôpital"]
    }
  ]

  try {
    const { error } = await supabase
      .from('ai_call_faqs')
      .insert(defaultFAQs)

    if (error) {
      console.error('Error adding default FAQs:', error)
    }
  } catch (error) {
    console.error('Error adding default FAQs:', error)
  }
}
