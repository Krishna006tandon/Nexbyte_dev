const { buildCenteredBrandCrestInvoiceHtml } = require('./invoiceTemplate');

/**
 * Render the Centered Brand Crest invoice HTML into a PDF Buffer using Puppeteer
 * (or chrome-aws-lambda in serverless environments). Returns null on failure so
 * email delivery never aborts if a headless browser binary is unavailable.
 */
async function generateInvoicePdfBuffer({ bill, client, projectName, items }) {
  let browser = null;
  try {
    const html = buildCenteredBrandCrestInvoiceHtml({ bill, client, projectName, items });
    const puppeteer = require('puppeteer');

    let launchOptions = {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    };

    if (process.env.AWS_LAMBDA_FUNCTION_VERSION || process.env.VERCEL) {
      try {
        const chromium = require('chrome-aws-lambda');
        const executablePath = await chromium.executablePath;
        if (executablePath) {
          launchOptions = {
            args: chromium.args,
            defaultViewport: chromium.defaultViewport,
            executablePath,
            headless: chromium.headless,
          };
        }
      } catch (chromiumErr) {
        console.warn('chrome-aws-lambda fallback unavailable:', chromiumErr.message);
      }
    }

    browser = await puppeteer.launch(launchOptions);
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    const pdfUint8 = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '8mm', right: '8mm', bottom: '8mm', left: '8mm' },
    });
    return Buffer.from(pdfUint8);
  } catch (err) {
    console.error('Failed to generate invoice PDF buffer:', err.message);
    return null;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

module.exports = {
  generateInvoicePdfBuffer,
};
