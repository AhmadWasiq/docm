// CORS headers for all functions
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*', // For production, restrict this to your actual domain e.g., 'https://www.automedic.dev'
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
}; 