import { NextRequest, NextResponse } from 'next/server';
import puppeteer from 'puppeteer-core';
import chrome from '@sparticuz/chromium';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export async function POST(request: NextRequest) {
  try {
    console.log("HTML to PDF API endpoint called");
    
    // Parse request body
    const { html, filename, options = {}, uploadToStorage = false } = await request.json();
    
    if (!html) {
      return NextResponse.json({ error: 'HTML content is required' }, { status: 400 });
    }

    console.log("HTML content received, initializing puppeteer...");
    
    // Configure browser
    const executablePath = await chrome.executablePath;
    
    // Launch browser
    const browser = await puppeteer.launch({
      args: chrome.args,
      executablePath: executablePath,
      headless: true,
    });

    console.log("Browser launched successfully");

    // Create page and set content
    const page = await browser.newPage();
    console.log("Setting HTML content to page...");
    await page.setContent(html, { waitUntil: 'networkidle0' });

    // Configure PDF options with defaults
    const pdfOptions = {
      format: 'A4' as const,
      printBackground: true,
      margin: {
        top: '20mm',
        right: '20mm',
        bottom: '20mm',
        left: '20mm',
      },
      ...options
    };

    console.log("Generating PDF...");
    const pdfBuffer = await page.pdf(pdfOptions);
    
    // Close browser
    await browser.close();
    console.log("Browser closed successfully");

    // If upload to storage is requested and we have Supabase config
    if (uploadToStorage && SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
      try {
        console.log("Uploading to Supabase storage...");
        const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
        
        // Generate filename if not provided
        const outputFilename = filename || 'generated.pdf';
        const filePath = `pdf-exports/${outputFilename}`;

        // Upload PDF to Supabase Storage
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('documents')
          .upload(filePath, pdfBuffer, {
            contentType: 'application/pdf',
            upsert: false
          });

        if (uploadError) {
          console.error("Upload to storage failed:", uploadError);
          throw uploadError;
        }

        console.log("PDF uploaded successfully to storage");

        // Get public URL
        const { data: urlData } = supabase.storage
          .from('documents')
          .getPublicUrl(filePath);

        return NextResponse.json({
          success: true,
          message: 'PDF generated and uploaded successfully',
          storage_path: filePath,
          public_url: urlData.publicUrl,
          filename: outputFilename
        });

      } catch (storageError) {
        console.error("Storage operation failed:", storageError);
        // Return PDF directly if storage fails
        return new NextResponse(pdfBuffer, {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${filename || 'generated.pdf'}"`,
          },
        });
      }
    }

    // Return PDF as response
    return new NextResponse(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename || 'generated.pdf'}"`,
      },
    });
  } catch (error) {
    console.error('Error generating PDF:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate PDF' },
      { status: 500 }
    );
  }
} 