// Next.js API route support: https://nextjs.org/docs/api-routes/introduction
import puppeteer from 'puppeteer-core';
import chrome from '@sparticuz/chromium';

export default async function handler(req, res) {
  console.log("API endpoint called: /api/generate-pdf");
  
  // Only allow POST requests
  if (req.method !== 'POST') {
    console.log(`Method ${req.method} not allowed`);
    return res.status(405).json({ error: 'Only POST requests are allowed' });
  }
  
  try {
    const { html, options = {} } = req.body;
    
    if (!html) {
      console.error("Missing HTML content in request");
      return res.status(400).json({ error: 'HTML content is required' });
    }

    console.log("HTML content received, initializing puppeteer...");
    
    // Configure browser
    try {
      // Debug log to understand what chrome.executablePath is
      console.log("Chrome executable path type:", typeof chrome.executablePath);
      
      // Get Chrome path - different handling based on environment
      let executablePath;
      try {
        if (typeof chrome.executablePath === 'function') {
          console.log("Calling chrome.executablePath as a function");
          executablePath = await chrome.executablePath();
        } else if (typeof chrome.executablePath === 'string') {
          console.log("Using chrome.executablePath as a string");
          executablePath = chrome.executablePath;
        } else if (typeof chrome.executablePath === 'object' && chrome.executablePath !== null) {
          console.log("chrome.executablePath is an object, attempting to resolve it");
          if (chrome.executablePath.then) {
            console.log("chrome.executablePath is a promise, awaiting it");
            executablePath = await chrome.executablePath;
          } else {
            console.log("chrome.executablePath is an object but not a promise");
            executablePath = '/opt/homebrew/bin/chromium'; // Fallback path
          }
        } else {
          console.log("chrome.executablePath is undefined or null, using fallback");
          executablePath = '/opt/homebrew/bin/chromium'; // Fallback path
        }
      } catch (pathError) {
        console.error("Error resolving chrome path:", pathError);
        executablePath = '/opt/homebrew/bin/chromium'; // Fallback path
      }
      
      console.log("Final Chrome path:", executablePath);
      
      // Get Chrome args
      let browserArgs = [];
      try {
        if (Array.isArray(chrome.args)) {
          console.log("Using chrome.args array");
          browserArgs = chrome.args;
        } else if (typeof chrome.args === 'function') {
          console.log("Calling chrome.args as a function");
          browserArgs = await chrome.args();
        } else {
          console.log("chrome.args is not an array, using default args");
          browserArgs = [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu'
          ];
        }
      } catch (argsError) {
        console.error("Error resolving chrome args:", argsError);
        browserArgs = [
          '--no-sandbox',
          '--disable-setuid-sandbox'
        ];
      }
      
      console.log("Final browser args:", browserArgs);
      
      // Try to launch with our best guess at the correct configuration
      console.log("Launching browser...");
      const browser = await puppeteer.launch({
        args: browserArgs,
        executablePath,
        headless: true,
      });
      console.log("Browser launched successfully");

      // Create page and set content
      console.log("Creating browser page...");
      const page = await browser.newPage();
      console.log("Setting HTML content to page...");
      await page.setContent(html, { waitUntil: 'networkidle0' });
      console.log("HTML content set successfully");

      // Configure PDF options with defaults
      const pdfOptions = {
        format: 'A4',
        printBackground: true,
        margin: {
          top: '20mm',
          right: '20mm',
          bottom: '20mm',
          left: '20mm',
        },
        ...options
      };
      console.log("Using PDF options:", pdfOptions);

      // Generate PDF
      console.log("Generating PDF...");
      const pdfBuffer = await page.pdf(pdfOptions);
      console.log("PDF generated successfully, size:", pdfBuffer.length);
      
      // Close browser
      console.log("Closing browser...");
      await browser.close();
      console.log("Browser closed successfully");

      // Return PDF directly as response
      console.log("Returning PDF response");
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="invoice.pdf"');
      return res.send(pdfBuffer);
    } catch (browserError) {
      console.error("Browser/PDF generation error:", browserError);
      return res.status(500).json({ error: `PDF generation failed: ${browserError.message}` });
    }
  } catch (error) {
    console.error("Unhandled error in PDF generation API:", error);
    return res.status(500).json({ error: error.message || 'Failed to generate PDF' });
  }
} 