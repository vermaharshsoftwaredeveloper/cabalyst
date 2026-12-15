import fs from 'fs';
import path from 'path';
import axios from 'axios';
import pdfmake from 'pdfmake';
import prisma from '../../../config/db.js';
import { toRound2 } from '../../../utils/currency.js';
import { convertNumberToWords } from '../utils/numberToWords.helper.js';

// Initialize fonts on the pdfmake default instance
pdfmake.setFonts({
    Helvetica: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
    }
});

// Suppress console warnings by allowing policies
pdfmake.setUrlAccessPolicy(() => true);
pdfmake.setLocalAccessPolicy(() => true);

const getBrandAssets = () => {
    const assets = { logoDataUrl: null, watermarkDataUrl: null };
    try {
        const logoPath = path.join(process.cwd(), 'static', 'logos', 'cabalyst-wordmark.png');
        if (fs.existsSync(logoPath)) {
            assets.logoDataUrl = `data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}`;
        }
    } catch (e) {
        console.error('Failed to load Cabalyst logo for PDF:', e.message);
    }

    try {
        const watermarkPath = path.join(process.cwd(), 'static', 'logos', 'cabalyst-watermark.png');
        if (fs.existsSync(watermarkPath)) {
            assets.watermarkDataUrl = `data:image/png;base64,${fs.readFileSync(watermarkPath).toString('base64')}`;
        }
    } catch (e) {
        console.error('Failed to load Cabalyst watermark for PDF:', e.message);
    }

    return assets;
};

/**
 * Generates a professional B2B Tax Invoice PDF for SaaS subscription
 * @param {object} invoice Relational invoice object from Prisma
 * @returns {Promise<Buffer>} Resolves to PDF Buffer
 */
export const generateSaaSInvoicePdf = async (invoice) => {
    const adminSettings = await prisma.adminSetting.findFirst();
    const companyName = (adminSettings?.companyName || 'CABALYST TECHNOLOGIES').toUpperCase();
    const companyAddress = adminSettings?.companyAddress
        ? `${adminSettings.companyAddress}${adminSettings.companyPincode ? ` - ${adminSettings.companyPincode}` : ''}`
        : 'Sector 48, Gurgaon, Haryana, India - 122002';
    const supportEmail = adminSettings?.adminSupportEmail || 'support@cabalyst.com';
    const supportPhone = adminSettings?.adminSupportNumber || '';
    const gstNo = adminSettings?.gstNo || '';

    const billingDateStr = invoice.billingDate ? new Date(invoice.billingDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
    }) : 'N/A';

    const paidAtStr = invoice.paidAt ? new Date(invoice.paidAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }) : 'N/A';

    const merchant = invoice.merchant || {};
    const plan = invoice.plan || {};

    const baseAmount = toRound2(invoice.amount || 0);
    // Deduct GST (18%) from base amount (assuming the plan price is inclusive of GST)
    const gstRate = 0.18;
    const basePrice = toRound2(baseAmount / (1 + gstRate));
    const gstAmount = toRound2(baseAmount - basePrice);

    const amountInWords = convertNumberToWords(baseAmount);
    const { logoDataUrl, watermarkDataUrl } = getBrandAssets();

    // Dynamically fetch companyPic from adminSettings if available
    let headerLogo = logoDataUrl;
    if (adminSettings?.companyPic) {
        try {
            const resp = await axios.get(adminSettings.companyPic, { responseType: 'arraybuffer', timeout: 3500 });
            const contentType = resp.headers['content-type'] || 'image/png';
            headerLogo = `data:${contentType};base64,${Buffer.from(resp.data).toString('base64')}`;
        } catch (e) {
            console.warn('Failed to fetch remote companyPic for invoice PDF, falling back to local logo:', e.message);
            headerLogo = logoDataUrl;
        }
    }

    const contentList = [];

    // 1. Branding Header with Cabalyst Logo
    const headerLeftStack = [];
    if (headerLogo) {
        headerLeftStack.push({
            image: headerLogo,
            width: 140,
            margin: [0, 0, 0, 8]
        });
    }

    const contactParts = [];
    if (supportEmail) contactParts.push(`Email: ${supportEmail}`);
    if (supportPhone) contactParts.push(`Phone: ${supportPhone}`);
    if (gstNo) contactParts.push(`GSTIN: ${gstNo}`);

    headerLeftStack.push({
        text: [
            { text: `${companyName}\n`, bold: true, fontSize: 13, color: '#4F46E5' },
            { text: 'SaaS Platform Operations Center\n', fontSize: 9, color: '#555555' },
            { text: `${companyAddress}\n`, fontSize: 9, color: '#555555' },
            { text: contactParts.join(' | '), fontSize: 9, color: '#555555' }
        ]
    });

    contentList.push({
        columns: [
            { stack: headerLeftStack },
            {
                text: [
                    { text: 'TAX INVOICE\n', bold: true, fontSize: 18, color: '#111827', alignment: 'right' },
                    { text: `Invoice No: `, bold: true, fontSize: 9, alignment: 'right' },
                    { text: `${invoice.invoiceNumber}\n`, fontSize: 9, alignment: 'right' },
                    { text: `Date: `, bold: true, fontSize: 9, alignment: 'right' },
                    { text: `${billingDateStr}`, fontSize: 9, alignment: 'right' }
                ]
            }
        ]
    });

    // Divider Line
    contentList.push({
        canvas: [{ type: 'line', x1: 0, y1: 10, x2: 515, y2: 10, lineWidth: 1, strokeColor: '#E5E7EB' }],
        margin: [0, 0, 0, 15]
    });

    // 2. Client and Billing Grid
    contentList.push({
        margin: [0, 0, 0, 20],
        columns: [
            {
                text: [
                    { text: 'BILLED TO:\n', bold: true, fontSize: 10, color: '#4F46E5' },
                    { text: `${merchant.legalName || merchant.name || 'N/A'}\n`, bold: true, fontSize: 11, color: '#111827' },
                    { text: `Merchant Code: ${merchant.code || 'N/A'}\n`, fontSize: 9, color: '#4B5563' },
                    { text: `Address: ${merchant.address || 'N/A'}\n`, fontSize: 9, color: '#4B5563' }
                ]
            },
            {
                text: [
                    { text: 'BILLING CONTACT:\n', bold: true, fontSize: 10, color: '#4F46E5', alignment: 'right' },
                    { text: `Email: ${merchant.email || 'N/A'}\n`, fontSize: 9, color: '#4B5563', alignment: 'right' },
                    { text: `Phone: ${merchant.phoneNo || 'N/A'}\n`, fontSize: 9, color: '#4B5563', alignment: 'right' },
                    { text: `GSTIN: ${merchant.gstNo || 'N/A'}`, fontSize: 9, bold: true, color: '#111827', alignment: 'right' }
                ]
            }
        ]
    });

    // 3. Subscription Details Table
    const planType = plan.durationInDays === 365 ? 'YEARLY' : 'MONTHLY';
    contentList.push({
        table: {
            widths: ['auto', '*', 'auto', 'auto'],
            body: [
                [
                    { text: 'S.No', bold: true, fillColor: '#F3F4F6', fontSize: 10 },
                    { text: 'Description / Service Item', bold: true, fillColor: '#F3F4F6', fontSize: 10 },
                    { text: 'Validity / Plan Type', bold: true, fillColor: '#F3F4F6', fontSize: 10 },
                    { text: 'Amount (INR)', bold: true, alignment: 'right', fillColor: '#F3F4F6', fontSize: 10 }
                ],
                [
                    { text: '1', fontSize: 9 },
                    { text: `Product of Inictus Subscription Service\nPlan: ${plan.name || 'SaaS Plan'}`, fontSize: 9 },
                    { text: `${plan.durationInDays || 30} Days (${planType})`, fontSize: 9 },
                    { text: `Rs. ${basePrice.toFixed(2)}`, alignment: 'right', fontSize: 9 }
                ],
                [
                    { text: '', colSpan: 2 },
                    {},
                    { text: 'Subtotal (Excl. Tax)', fontSize: 9, bold: true },
                    { text: `Rs. ${basePrice.toFixed(2)}`, alignment: 'right', fontSize: 9 }
                ],
                [
                    { text: '', colSpan: 2 },
                    {},
                    { text: 'GST (Integrated 18%)', fontSize: 9, color: '#4B5563' },
                    { text: `Rs. ${gstAmount.toFixed(2)}`, alignment: 'right', fontSize: 9, color: '#4B5563' }
                ],
                [
                    { text: '', colSpan: 2 },
                    {},
                    { text: 'Grand Total (INR)', fontSize: 10, bold: true, fillColor: '#EEF2F6' },
                    { text: `Rs. ${baseAmount.toFixed(2)}`, alignment: 'right', fontSize: 10, bold: true, fillColor: '#EEF2F6' }
                ]
            ]
        },
        layout: {
            hLineWidth: (i, node) => (i === 0 || i === 1 || i === node.table.body.length - 1 || i === node.table.body.length) ? 1 : 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#E5E7EB',
            vLineColor: () => '#E5E7EB'
        },
        margin: [0, 0, 0, 20]
    });

    // 4. Net Payable Box (GCC Payroll Format)
    contentList.push({
        table: {
            widths: ['*'],
            body: [
                [
                    {
                        fillColor: '#F9FAFB',
                        margin: [10, 10, 10, 10],
                        text: [
                            { text: 'Total Net Payable: ', fontSize: 11, bold: true },
                            { text: `Rs. ${baseAmount.toFixed(2)}\n\n`, bold: true, fontSize: 16, color: '#059669' },
                            { text: `Amount in Words: `, fontSize: 9, bold: true },
                            { text: amountInWords, fontSize: 9, italics: true }
                        ]
                    }
                ]
            ]
        },
        layout: {
            hLineWidth: () => 1,
            vLineWidth: () => 1,
            hLineColor: () => '#E5E7EB',
            vLineColor: () => '#E5E7EB'
        },
        margin: [0, 0, 0, 15]
    });

    // 5. Payment Transaction Details Stamp
    const isPaid = invoice.status === 'PAID';
    contentList.push({
        table: {
            widths: ['*'],
            body: [
                [
                    {
                        fillColor: isPaid ? '#ECFDF5' : '#FEF2F2',
                        borderColor: isPaid ? '#10B981' : '#EF4444',
                        margin: [8, 8, 8, 8],
                        text: [
                            { text: 'PAYMENT STATUS: ', bold: true, fontSize: 10, color: isPaid ? '#065F46' : '#991B1B' },
                            { text: `${invoice.status}\n`, bold: true, fontSize: 12, color: isPaid ? '#047857' : '#DC2626' },
                            { text: `Payment Method: ${invoice.paymentMethod || 'N/A'} | `, fontSize: 9, color: '#374151' },
                            { text: `Paid At: ${isPaid ? paidAtStr : 'N/A'}`, fontSize: 9, color: '#374151' }
                        ]
                    }
                ]
            ]
        },
        margin: [0, 0, 0, 25]
    });

    // 6. Footer notes (Computer generated note & Powered by Cabalyst)
    contentList.push({
        margin: [0, 20, 0, 0],
        columns: [
            { text: 'Powered by Cabalyst\nPrepared By: Cabalyst Accounts Team | Product of Inictus', fontSize: 8, color: '#6B7280', bold: false },
            { text: 'This is a computer-generated document and does not require a physical signature.', fontSize: 8, alignment: 'right', color: '#9CA3AF' }
        ]
    });

    const docDefinition = {
        background: watermarkDataUrl ? function (currentPage, pageSize) {
            return [
                {
                    image: watermarkDataUrl,
                    width: 320,
                    opacity: 0.06,
                    alignment: 'center',
                    margin: [0, (pageSize.height - 320) / 2, 0, 0]
                }
            ];
        } : undefined,
        content: contentList,
        defaultStyle: {
            font: 'Helvetica',
        },
    };

    const doc = pdfmake.createPdf(docDefinition);
    return await doc.getBuffer();
};
