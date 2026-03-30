import { NextRequest, NextResponse } from 'next/server';
import puppeteer from 'puppeteer-core';
import chrome from '@sparticuz/chromium';

export async function POST(request: NextRequest) {
  try {
    // Parse request body
    const { html, options = {} } = await request.json();
    
    if (!html) {
      return NextResponse.json({ error: 'HTML content is required' }, { status: 400 });
    }

    // Configure browser
    const executablePath = await chrome.executablePath;
    
    // Launch browser
    const browser = await puppeteer.launch({
      args: chrome.args,
      executablePath: executablePath,
      headless: true,
    });

    // Create page and set content
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });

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

    // Generate PDF
    const pdfBuffer = await page.pdf(pdfOptions);
    
    // Close browser
    await browser.close();

    // Return PDF as response
    return new NextResponse(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="invoice.pdf"',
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