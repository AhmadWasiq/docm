/**
 * This script is used by Vercel to inject environment variables at build time.
 * It will be executed during the build step to create a runtime config.
 * 
 * In vercel.json, add this to your build command:
 * "buildCommand": "cd app && node src/lib/vercel-env.js && npm install && npm run build",
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Get current file's directory (ES Module compatible approach)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Get all environment variables that should be exposed to the frontend
const publicEnvVars = Object.keys(process.env)
  .filter(key => key.startsWith('NEXT_PUBLIC_') || key.startsWith('VITE_'))
  .reduce((obj, key) => {
    // Remove the NEXT_PUBLIC_ or VITE_ prefix for consistency
    const normalizedKey = key.replace(/^(NEXT_PUBLIC_|VITE_)/, '');
    obj[key] = process.env[key];
    
    // Also add the normalized version for convenience
    obj[`VITE_${normalizedKey}`] = process.env[key];
    obj[`NEXT_PUBLIC_${normalizedKey}`] = process.env[key];
    
    return obj;
  }, {});

// Create a script that will inject these variables into window.__ENV_CONFIG__
const envScript = `
window.__ENV_CONFIG__ = window.__ENV_CONFIG__ || {};
// Injected by Vercel build process at ${new Date().toISOString()}
${Object.entries(publicEnvVars)
  .map(([key, value]) => `window.__ENV_CONFIG__["${key}"] = "${value?.replace(/"/g, '\\"') || ''}";`)
  .join('\n')}
`;

// Path to the output file
const outputPath = path.join(__dirname, '../../public/env-config.js');

// Ensure directory exists
if (!fs.existsSync(path.dirname(outputPath))) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
}

// Write to a file that will be included in the index.html
fs.writeFileSync(outputPath, envScript);

console.log(`Environment variables written to ${outputPath}`);

// Also log which variables are being exposed (without values for security)
console.log(`Exposed environment variables: ${Object.keys(publicEnvVars).join(', ')}`); 