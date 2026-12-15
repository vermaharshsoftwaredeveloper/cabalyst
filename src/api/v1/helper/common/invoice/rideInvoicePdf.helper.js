import axios from 'axios';
import pdfmake from 'pdfmake';
import prisma from '../../../config/db.js';
import { toRound2 } from '../../../utils/currency.js';
import { getMailTransporter } from '../../../utills/mail.js';
import { convertNumberToWords } from '../utils/numberToWords.helper.js';
import { ensureRideInvoiceForBooking, resolveMerchantInvoicePrefix } from './rideInvoice.helper.js';

pdfmake.setFonts({
    Helvetica: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
    },
});

pdfmake.setUrlAccessPolicy(() => true);
pdfmake.setLocalAccessPolicy(() => true);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = (value) => {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

const formatDateTimeIST = (dateValue) => {
    if (!dateValue) return 'N/A';
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return 'N/A';
    return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
    });
};

const resolvePdfCurrencyPrefix = (currencySymbol) => {
    const raw = String(currencySymbol || '').trim();
    if (!raw || raw === '₹' || /[^\x20-\x7E]/.test(raw)) {
        return 'Rs. ';
    }
    return `${raw} `;
};

const formatMoneyHtml = (amount, currencySymbol = '₹') => `${currencySymbol}${toRound2(amount).toFixed(2)}`;
const formatMoneyPdf = (amount, pdfPrefix = 'Rs. ') => `${pdfPrefix}${toRound2(amount).toFixed(2)}`;

const resolveName = (profile, fallback = 'Customer') => {
    if (!profile) return fallback;
    const fromParts = [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
    return fromParts || profile.user?.fullName || profile.user?.phoneNo || fallback;
};

const resolveLogoDataUrl = async (url) => {
    if (!url || !/^https?:\/\//i.test(String(url))) return null;
    try {
        const resp = await axios.get(url, { responseType: 'arraybuffer', timeout: 3000 });
        const contentType = resp.headers['content-type'] || 'image/png';
        if (!String(contentType).startsWith('image/')) return null;
        return `data:${contentType};base64,${Buffer.from(resp.data).toString('base64')}`;
    } catch {
        return null;
    }
};

/**
 * Extracts structured trip, participant, and itemized fare breakdown data from a full Booking record.
 */
export const buildBookingInvoiceModel = (booking, merchantSetting = null, invoice = null) => {
    const fb = booking.fareBreakdownSnapshot || {};
    const pc = fb.pricingRule?.pricingConfig || booking.pricingSnapshot?.pricingConfig || {};
    const rd = booking.rentalRideDetail || {};
    const od = booking.outstationRideDetail || {};
    const ad = booking.airportRideDetail || {};
    const pd = booking.parcelDetail || {};

    const currencySymbol = booking.pricingSnapshot?.country?.currencySymbol || '₹';
    const pdfCurrency = resolvePdfCurrencyPrefix(currencySymbol);

    const merchantDisplayName =
        merchantSetting?.companyName ||
        booking.merchant?.legalName ||
        booking.merchant?.name ||
        'Ride Operator';
    const merchantAddress = merchantSetting?.companyAddress
        ? `${merchantSetting.companyAddress}${merchantSetting.companyPincode ? ` - ${merchantSetting.companyPincode}` : ''}`
        : (booking.merchant?.address || null);
    const merchantSupportEmail = merchantSetting?.supportEmail || booking.merchant?.email || null;
    const merchantSupportPhone = merchantSetting?.supportNumber || booking.merchant?.phoneNo || null;
    const merchantGstNo = booking.merchant?.gstNo || null;
    const merchantLogoUrl = merchantSetting?.companyIcon || booking.merchant?.logoUrl || null;

    const passengerName = resolveName(booking.passenger, 'Valued Customer');
    const passengerPhone = booking.passenger?.user?.phoneNo || null;
    const passengerEmail = booking.passenger?.user?.email || null;

    const driverName = booking.driver ? resolveName(booking.driver, 'Assigned Driver') : 'N/A';
    const driverPhone = booking.driver?.user?.phoneNo || null;
    const vehicleCategoryName =
        booking.vehicleCategory?.name ||
        booking.vehicle?.vehicleCategory?.name ||
        booking.driver?.vehicle?.vehicleCategory?.name ||
        'Standard';
    const vehiclePlateNo =
        booking.vehicle?.vehiclePlateNo ||
        booking.driver?.vehicle?.vehiclePlateNo ||
        null;

    const rawType = String(booking.bookingType || 'NORMAL').toUpperCase();
    const serviceTypeLabel = (rawType === 'NORMAL' || rawType === 'LOCAL_RIDE')
        ? 'LOCAL RIDE'
        : rawType.replace(/_/g, ' ');

    const actualDistanceKm = (() => {
        const val = booking.actualDistance ?? fb.actualDistanceKm ?? fb.actualDistance ?? booking.estimatedDistance ?? fb.estimatedDistanceKm ?? od.estimatedDistanceKm;
        return val !== null && val !== undefined && Number(val) > 0 ? toRound2(val) : null;
    })();

    const actualDurationMin = (() => {
        const val = fb.actualDuration ?? fb.actualDurationMin ?? fb.actualDurationMinutes ?? booking.bookingDuration ?? fb.estimatedDuration ?? fb.estimatedDurationMin;
        return val !== null && val !== undefined && Number(val) > 0 ? Math.round(Number(val)) : null;
    })();

    // Itemized fare components
    const fareItems = [];
    const pushItem = (label, rawValue, note = null) => {
        const val = toRound2(rawValue || 0);
        if (val > 0) {
            fareItems.push({ label, amount: val, note });
        }
    };

    const resolvedBaseFare = toRound2(fb.baseFare ?? od.baseFare ?? pc.baseFare ?? 0);
    const resolvedPackageFare = toRound2(fb.packageFare ?? rd.packageFare ?? pc.packageFare ?? 0);

    if (rawType === 'RENTAL' && resolvedPackageFare > 0) {
        const pkgLabel = rd.packageName || pc.packageName || (rd.packageHours && rd.packageKms ? `${rd.packageHours} Hrs / ${rd.packageKms} Km` : null);
        pushItem('Rental Package Fare', resolvedPackageFare, pkgLabel);
    } else if (resolvedBaseFare > 0) {
        pushItem('Base Fare', resolvedBaseFare);
    }

    pushItem('Distance Charge', fb.distanceCharge, actualDistanceKm ? `${actualDistanceKm} km` : null);
    pushItem('Time / Ride Duration Charge', fb.timeCharge, actualDurationMin ? `${actualDurationMin} min` : null);
    pushItem('Extra Distance Charge', fb.extraKmCharge);
    pushItem('Extra Time Charge', fb.extraMinuteCharge);
    pushItem('Waiting Charge', fb.waitingCharge);
    pushItem('Night Charge', fb.nightCharge ?? od.nightCharge);
    pushItem('Peak Hour Surcharge', fb.peakHourCharge);
    pushItem('Weather Surcharge', fb.weatherCharge);
    pushItem('Airport Surcharge', fb.airportSurcharge);
    pushItem('Parking Charge', fb.parkingCharge ?? fb.parkingEstimate);
    pushItem('Toll Charges', fb.tollEstimate);
    pushItem('Halt Charge', fb.haltCharge);
    pushItem('Driver Allowance', fb.driverAllowance ?? booking.driverAllowance);
    pushItem('Minimum Fare Adjustment', fb.minimumFareAdjustment);
    pushItem('Parcel Handling Charge', fb.parcelHandlingCharge);
    pushItem('Platform Fee', fb.platformFee ?? fb.revenue?.platformFee ?? booking.pricingSnapshot?.revenue?.platformFee);
    pushItem('Cancellation Fee', fb.cancellationFee ?? fb.cancellationFeeDetails?.cancellationFee);
    pushItem('Previous Cancellation Fee', fb.previousCancellationFee ?? fb.cancellationFeeDetails?.previousCancellationFee);

    const subtotal = toRound2(booking.subtotal ?? booking.fare ?? invoice?.baseFare ?? booking.finalFare ?? 0);
    if (fareItems.length === 0 && subtotal > 0) {
        fareItems.push({ label: `${serviceTypeLabel} Fare`, amount: subtotal, note: null });
    }

    const promoDiscount = toRound2(booking.discount ?? 0);
    const rewardDiscount = toRound2(booking.rewardDiscountAmount ?? 0);
    const totalDiscount = toRound2(promoDiscount + rewardDiscount);
    const taxPercentage = toRound2(booking.taxPercentage ?? invoice?.taxPercentage ?? 0);
    const taxAmount = toRound2(booking.taxAmount ?? invoice?.taxAmount ?? 0);
    const platformFeeGst = toRound2(fb.platformFeeGst ?? fb.revenue?.platformFeeGst ?? 0);
    const tipAmount = toRound2(booking.tipAmount ?? 0);
    const finalFare = toRound2(booking.finalFare ?? booking.fare ?? invoice?.finalFare ?? 0);

    const isAdvancePaid = String(booking.advancePaymentStatus || '').toUpperCase() === 'PAID';
    const advancePaid = isAdvancePaid ? toRound2(booking.advanceAmount ?? 0) : 0;
    const remainingAmount = toRound2(Math.max(0, finalFare - advancePaid));

    // Service-specific metadata rows
    const serviceSpecificDetails = [];
    if (rawType === 'RENTAL' && booking.rentalRideDetail) {
        if (rd.packageName) serviceSpecificDetails.push({ label: 'Package', value: rd.packageName });
        if (rd.packageHours || rd.packageKms) {
            serviceSpecificDetails.push({ label: 'Package Limit', value: `${rd.packageHours || 0} Hrs / ${rd.packageKms || 0} Km` });
        }
    } else if (rawType === 'OUTSTATION' && booking.outstationRideDetail) {
        if (od.tripMode) serviceSpecificDetails.push({ label: 'Trip Mode', value: String(od.tripMode).replace(/_/g, ' ') });
        if (od.departureDate) serviceSpecificDetails.push({ label: 'Departure', value: formatDateTimeIST(od.departureDate) });
    } else if (rawType === 'AIRPORT' && booking.airportRideDetail) {
        if (ad.tripType) serviceSpecificDetails.push({ label: 'Airport Trip Type', value: String(ad.tripType).replace(/_/g, ' ') });
        if (ad.airportName) serviceSpecificDetails.push({ label: 'Airport', value: ad.airportName });
        if (ad.terminal) serviceSpecificDetails.push({ label: 'Terminal', value: ad.terminal });
        if (ad.flightNumber) serviceSpecificDetails.push({ label: 'Flight No.', value: ad.flightNumber });
    } else if (rawType === 'PARCEL' && booking.parcelDetail) {
        if (pd.parcelCategory) serviceSpecificDetails.push({ label: 'Parcel Category', value: pd.parcelCategory });
        if (pd.parcelWeightText || pd.actualWeight) {
            serviceSpecificDetails.push({ label: 'Parcel Weight', value: pd.parcelWeightText || `${pd.actualWeight} kg` });
        }
        if (pd.receiverName) {
            serviceSpecificDetails.push({ label: 'Receiver', value: `${pd.receiverName}${pd.receiverPhone ? ` (${pd.receiverPhone})` : ''}` });
        }
    }

    const displayBookingId = booking.displayId || booking.bookingId;
    const invoiceNumber = invoice?.invoiceNumber || `INV-${displayBookingId}`;
    const issuedAt = invoice?.issuedAt || booking.completedAt || booking.updatedAt || booking.createdAt || new Date();
    const paymentMethod = String(booking.paymentMethod || invoice?.paymentMethod || 'CASH').toUpperCase();
    const paymentStatus = String(booking.paymentStatus || (invoice?.status === 'PAID' ? 'PAID' : 'PENDING')).toUpperCase();

    return {
        invoiceNumber,
        issuedAt,
        displayBookingId,
        bookingId: booking.bookingId,
        serviceTypeLabel,
        paymentMethod,
        paymentStatus,
        currencySymbol,
        pdfCurrency,
        merchant: {
            name: merchantDisplayName,
            address: merchantAddress,
            supportEmail: merchantSupportEmail,
            supportPhone: merchantSupportPhone,
            gstNo: merchantGstNo,
            logoUrl: merchantLogoUrl,
        },
        passenger: {
            name: passengerName,
            phone: passengerPhone,
            email: passengerEmail,
            bookedFor: booking.bookedFor || 'SELF',
            bookedForName: booking.bookedForName || null,
            bookedForPhone: booking.bookedForPhone || null,
        },
        driver: {
            name: driverName,
            phone: driverPhone,
            vehicleCategoryName,
            vehiclePlateNo,
        },
        trip: {
            pickupAddress: booking.pickupAddress || 'N/A',
            dropAddress: booking.dropAddress || (rawType === 'RENTAL' ? 'As per rental package' : 'N/A'),
            stops: (booking.stops || []).map((s) => ({
                stopOrder: s.stopOrder,
                address: s.address,
            })),
            bookedAt: booking.createdAt,
            startedAt: booking.startedAt,
            completedAt: booking.completedAt,
            distanceKm: actualDistanceKm,
            durationMin: actualDurationMin,
            serviceSpecificDetails,
        },
        pricing: {
            fareItems,
            subtotal,
            promoDiscount,
            promoCode: booking.promoCode?.code || null,
            rewardDiscount,
            appliedRewardCoins: Number(booking.appliedRewardCoins || 0),
            totalDiscount,
            taxPercentage,
            taxAmount,
            platformFeeGst,
            tipAmount,
            finalFare,
            advancePaid,
            remainingAmount,
            amountInWords: convertNumberToWords(finalFare),
        },
    };
};

/**
 * Generates an itemized white-label PDF invoice Buffer using pdfmake.
 */
export const generateRideInvoicePdfBuffer = async (invoiceModel) => {
    const {
        invoiceNumber,
        issuedAt,
        displayBookingId,
        serviceTypeLabel,
        paymentMethod,
        paymentStatus,
        pdfCurrency,
        merchant,
        passenger,
        driver,
        trip,
        pricing,
    } = invoiceModel;

    const logoDataUrl = await resolveLogoDataUrl(merchant.logoUrl);

    const headerLeftStack = [];
    if (logoDataUrl) {
        headerLeftStack.push({
            image: logoDataUrl,
            width: 110,
            margin: [0, 0, 0, 6],
        });
    }

    const merchantContactParts = [];
    if (merchant.supportEmail) merchantContactParts.push(`Email: ${merchant.supportEmail}`);
    if (merchant.supportPhone) merchantContactParts.push(`Phone: ${merchant.supportPhone}`);
    if (merchant.gstNo) merchantContactParts.push(`GSTIN: ${merchant.gstNo}`);

    headerLeftStack.push({
        text: [
            { text: `${String(merchant.name).toUpperCase()}\n`, bold: true, fontSize: 13, color: '#0f172a' },
            ...(merchant.address ? [{ text: `${merchant.address}\n`, fontSize: 8.5, color: '#475569' }] : []),
            ...(merchantContactParts.length > 0 ? [{ text: merchantContactParts.join(' | '), fontSize: 8.5, color: '#475569' }] : []),
        ],
    });

    const fareTableBody = [
        [
            { text: 'Description', bold: true, fillColor: '#0f172a', color: '#ffffff', fontSize: 9.5, margin: [6, 6, 6, 6] },
            { text: 'Details', bold: true, fillColor: '#0f172a', color: '#ffffff', fontSize: 9.5, margin: [6, 6, 6, 6] },
            { text: 'Amount', bold: true, alignment: 'right', fillColor: '#0f172a', color: '#ffffff', fontSize: 9.5, margin: [6, 6, 6, 6] },
        ],
    ];

    for (const item of pricing.fareItems) {
        fareTableBody.push([
            { text: item.label, fontSize: 9, color: '#1e293b', margin: [6, 5, 6, 5] },
            { text: item.note || '-', fontSize: 8.5, color: '#64748b', margin: [6, 5, 6, 5] },
            { text: formatMoneyPdf(item.amount, pdfCurrency), alignment: 'right', fontSize: 9, color: '#0f172a', margin: [6, 5, 6, 5] },
        ]);
    }

    fareTableBody.push([
        { text: 'Subtotal', colSpan: 2, bold: true, fontSize: 9, color: '#334155', fillColor: '#f8fafc', margin: [6, 5, 6, 5] },
        {},
        { text: formatMoneyPdf(pricing.subtotal, pdfCurrency), alignment: 'right', bold: true, fontSize: 9, color: '#0f172a', fillColor: '#f8fafc', margin: [6, 5, 6, 5] },
    ]);

    if (pricing.promoDiscount > 0) {
        fareTableBody.push([
            {
                text: `Promo Discount${pricing.promoCode ? ` (${pricing.promoCode})` : ''}`,
                colSpan: 2,
                fontSize: 9,
                color: '#15803d',
                margin: [6, 4, 6, 4],
            },
            {},
            { text: `- ${formatMoneyPdf(pricing.promoDiscount, pdfCurrency)}`, alignment: 'right', fontSize: 9, color: '#15803d', margin: [6, 4, 6, 4] },
        ]);
    }

    if (pricing.rewardDiscount > 0) {
        fareTableBody.push([
            {
                text: `Reward Coins Discount${pricing.appliedRewardCoins ? ` (${pricing.appliedRewardCoins} coins)` : ''}`,
                colSpan: 2,
                fontSize: 9,
                color: '#15803d',
                margin: [6, 4, 6, 4],
            },
            {},
            { text: `- ${formatMoneyPdf(pricing.rewardDiscount, pdfCurrency)}`, alignment: 'right', fontSize: 9, color: '#15803d', margin: [6, 4, 6, 4] },
        ]);
    }

    if (pricing.taxAmount > 0) {
        fareTableBody.push([
            {
                text: `GST / Taxes${pricing.taxPercentage > 0 ? ` (${pricing.taxPercentage}%)` : ''}`,
                colSpan: 2,
                fontSize: 9,
                color: '#475569',
                margin: [6, 4, 6, 4],
            },
            {},
            { text: formatMoneyPdf(pricing.taxAmount, pdfCurrency), alignment: 'right', fontSize: 9, color: '#0f172a', margin: [6, 4, 6, 4] },
        ]);
    }

    if (pricing.platformFeeGst > 0) {
        fareTableBody.push([
            { text: 'GST on Platform Fee', colSpan: 2, fontSize: 9, color: '#475569', margin: [6, 4, 6, 4] },
            {},
            { text: formatMoneyPdf(pricing.platformFeeGst, pdfCurrency), alignment: 'right', fontSize: 9, color: '#0f172a', margin: [6, 4, 6, 4] },
        ]);
    }

    if (pricing.tipAmount > 0) {
        fareTableBody.push([
            { text: 'Driver Tip', colSpan: 2, fontSize: 9, color: '#475569', margin: [6, 4, 6, 4] },
            {},
            { text: formatMoneyPdf(pricing.tipAmount, pdfCurrency), alignment: 'right', fontSize: 9, color: '#0f172a', margin: [6, 4, 6, 4] },
        ]);
    }

    fareTableBody.push([
        { text: 'TOTAL FARE', colSpan: 2, bold: true, fontSize: 10.5, fillColor: '#eef2ff', color: '#0f172a', margin: [6, 7, 6, 7] },
        {},
        { text: formatMoneyPdf(pricing.finalFare, pdfCurrency), alignment: 'right', bold: true, fontSize: 10.5, fillColor: '#eef2ff', color: '#0f172a', margin: [6, 7, 6, 7] },
    ]);

    if (pricing.advancePaid > 0) {
        fareTableBody.push([
            { text: 'Advance Paid', colSpan: 2, fontSize: 9, color: '#15803d', margin: [6, 4, 6, 4] },
            {},
            { text: `- ${formatMoneyPdf(pricing.advancePaid, pdfCurrency)}`, alignment: 'right', fontSize: 9, color: '#15803d', margin: [6, 4, 6, 4] },
        ]);
        fareTableBody.push([
            { text: 'Balance Paid / Payable', colSpan: 2, bold: true, fontSize: 9, color: '#0f172a', margin: [6, 4, 6, 4] },
            {},
            { text: formatMoneyPdf(pricing.remainingAmount, pdfCurrency), alignment: 'right', bold: true, fontSize: 9, color: '#0f172a', margin: [6, 4, 6, 4] },
        ]);
    }

    const tripMetaStack = [
        { text: [{ text: 'Pickup: ', bold: true }, trip.pickupAddress], fontSize: 9, color: '#1e293b', margin: [0, 0, 0, 4] },
    ];
    if (trip.stops.length > 0) {
        for (const s of trip.stops) {
            tripMetaStack.push({
                text: [{ text: `Stop ${s.stopOrder}: `, bold: true }, s.address],
                fontSize: 8.5,
                color: '#475569',
                margin: [0, 0, 0, 3],
            });
        }
    }
    tripMetaStack.push({ text: [{ text: 'Drop: ', bold: true }, trip.dropAddress], fontSize: 9, color: '#1e293b', margin: [0, 0, 0, 4] });

    const metricsParts = [];
    if (trip.distanceKm !== null) metricsParts.push(`Distance: ${trip.distanceKm} km`);
    if (trip.durationMin !== null) metricsParts.push(`Duration: ${trip.durationMin} mins`);
    metricsParts.push(`Started: ${formatDateTimeIST(trip.startedAt)}`);
    metricsParts.push(`Completed: ${formatDateTimeIST(trip.completedAt)}`);
    tripMetaStack.push({ text: metricsParts.join('  |  '), fontSize: 8.5, color: '#475569', margin: [0, 2, 0, 0] });

    for (const extra of trip.serviceSpecificDetails) {
        tripMetaStack.push({
            text: [{ text: `${extra.label}: `, bold: true }, String(extra.value)],
            fontSize: 8.5,
            color: '#475569',
            margin: [0, 2, 0, 0],
        });
    }

    const isPaid = paymentStatus === 'PAID';

    const docDefinition = {
        pageSize: 'A4',
        pageMargins: [36, 36, 36, 42],
        content: [
            {
                columns: [
                    { width: '*', stack: headerLeftStack },
                    {
                        width: 'auto',
                        text: [
                            { text: 'RIDE TAX INVOICE\n', bold: true, fontSize: 16, color: '#0f172a', alignment: 'right' },
                            { text: `Invoice No: ${invoiceNumber}\n`, bold: true, fontSize: 9, color: '#334155', alignment: 'right' },
                            { text: `Booking ID: ${displayBookingId}\n`, fontSize: 9, color: '#475569', alignment: 'right' },
                            { text: `Service: ${serviceTypeLabel}\n`, fontSize: 9, color: '#475569', alignment: 'right' },
                            { text: `Issued: ${formatDateTimeIST(issuedAt)}`, fontSize: 8.5, color: '#64748b', alignment: 'right' },
                        ],
                    },
                ],
                margin: [0, 0, 0, 12],
            },
            {
                canvas: [{ type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 1, strokeColor: '#cbd5e1' }],
                margin: [0, 0, 0, 14],
            },
            {
                columns: [
                    {
                        width: '*',
                        stack: [
                            { text: 'BILLED TO (PASSENGER)', bold: true, fontSize: 9, color: '#4f46e5', margin: [0, 0, 0, 4] },
                            { text: passenger.name, bold: true, fontSize: 10.5, color: '#0f172a' },
                            ...(passenger.email ? [{ text: `Email: ${passenger.email}`, fontSize: 8.5, color: '#475569' }] : []),
                            ...(passenger.phone ? [{ text: `Phone: ${passenger.phone}`, fontSize: 8.5, color: '#475569' }] : []),
                            ...(passenger.bookedFor === 'OTHER' && passenger.bookedForName
                                ? [{ text: `Rider (Booked For): ${passenger.bookedForName}${passenger.bookedForPhone ? ` (${passenger.bookedForPhone})` : ''}`, fontSize: 8.5, color: '#475569', margin: [0, 2, 0, 0] }]
                                : []),
                        ],
                    },
                    {
                        width: '*',
                        stack: [
                            { text: 'TRIP & DRIVER DETAILS', bold: true, fontSize: 9, color: '#4f46e5', alignment: 'right', margin: [0, 0, 0, 4] },
                            { text: `Driver: ${driver.name}`, bold: true, fontSize: 10, color: '#0f172a', alignment: 'right' },
                            { text: `Category: ${driver.vehicleCategoryName}`, fontSize: 8.5, color: '#475569', alignment: 'right' },
                            ...(driver.vehiclePlateNo ? [{ text: `Vehicle No: ${driver.vehiclePlateNo}`, fontSize: 8.5, color: '#475569', alignment: 'right' }] : []),
                            ...(driver.phone ? [{ text: `Driver Phone: ${driver.phone}`, fontSize: 8.5, color: '#475569', alignment: 'right' }] : []),
                        ],
                    },
                ],
                margin: [0, 0, 0, 14],
            },
            {
                table: {
                    widths: ['*'],
                    body: [[{ fillColor: '#f8fafc', margin: [10, 8, 10, 8], stack: [{ text: 'ROUTE & RIDE SUMMARY', bold: true, fontSize: 9, color: '#0f172a', margin: [0, 0, 0, 5] }, ...tripMetaStack] }]],
                },
                layout: {
                    hLineWidth: () => 0.75,
                    vLineWidth: () => 0.75,
                    hLineColor: () => '#e2e8f0',
                    vLineColor: () => '#e2e8f0',
                },
                margin: [0, 0, 0, 14],
            },
            {
                table: {
                    headerRows: 1,
                    widths: ['*', 110, 95],
                    body: fareTableBody,
                },
                layout: {
                    hLineWidth: (i, node) => (i === 0 || i === 1 || i === node.table.body.length) ? 1 : 0.5,
                    vLineWidth: () => 0.5,
                    hLineColor: () => '#e2e8f0',
                    vLineColor: () => '#e2e8f0',
                },
                margin: [0, 0, 0, 14],
            },
            {
                table: {
                    widths: ['*', 'auto'],
                    body: [
                        [
                            {
                                fillColor: isPaid ? '#ecfdf5' : '#fff7ed',
                                margin: [10, 8, 10, 8],
                                text: [
                                    { text: 'Amount in Words: ', bold: true, fontSize: 8.5, color: '#334155' },
                                    { text: `${pricing.amountInWords}\n`, italics: true, fontSize: 8.5, color: '#0f172a' },
                                    { text: `Payment Method: ${paymentMethod}`, fontSize: 8.5, color: '#475569' },
                                ],
                            },
                            {
                                fillColor: isPaid ? '#ecfdf5' : '#fff7ed',
                                margin: [14, 8, 14, 8],
                                alignment: 'right',
                                text: [
                                    { text: 'PAYMENT STATUS\n', bold: true, fontSize: 8, color: isPaid ? '#065f46' : '#9a3412' },
                                    { text: paymentStatus, bold: true, fontSize: 12, color: isPaid ? '#047857' : '#c2410c' },
                                ],
                            },
                        ],
                    ],
                },
                layout: {
                    hLineWidth: () => 0.75,
                    vLineWidth: () => 0.75,
                    hLineColor: () => (isPaid ? '#a7f3d0' : '#fed7aa'),
                    vLineColor: () => (isPaid ? '#a7f3d0' : '#fed7aa'),
                },
                margin: [0, 0, 0, 20],
            },
            {
                columns: [
                    { text: `Issued by ${merchant.name}`, fontSize: 8, color: '#64748b' },
                    { text: 'This is a computer-generated invoice and does not require a physical signature.', fontSize: 8, alignment: 'right', color: '#94a3b8' },
                ],
            },
        ],
        defaultStyle: {
            font: 'Helvetica',
        },
    };

    return pdfmake.createPdf(docDefinition).getBuffer();
};

/**
 * Builds the detailed white-label HTML email body + plain-text fallback for the invoice email.
 */
export const buildRideInvoiceEmailContent = (invoiceModel, attachmentFilename) => {
    const {
        invoiceNumber,
        issuedAt,
        displayBookingId,
        serviceTypeLabel,
        paymentMethod,
        paymentStatus,
        currencySymbol,
        merchant,
        passenger,
        driver,
        trip,
        pricing,
    } = invoiceModel;

    const fareRowsHtml = pricing.fareItems
        .map(
            (item) => `
            <tr>
              <td style="padding: 8px 12px; color: #334155; font-size: 13px; border-bottom: 1px solid #f1f5f9;">
                ${escapeHtml(item.label)}${item.note ? ` <span style="color: #64748b; font-size: 12px;">(${escapeHtml(item.note)})</span>` : ''}
              </td>
              <td style="padding: 8px 12px; color: #0f172a; font-size: 13px; font-weight: 600; text-align: right; border-bottom: 1px solid #f1f5f9;">
                ${formatMoneyHtml(item.amount, currencySymbol)}
              </td>
            </tr>`,
        )
        .join('');

    const discountRowsHtml = [
        pricing.promoDiscount > 0
            ? `<tr>
                <td style="padding: 8px 12px; color: #15803d; font-size: 13px; border-bottom: 1px solid #f1f5f9;">
                  Promo Discount${pricing.promoCode ? ` (${escapeHtml(pricing.promoCode)})` : ''}
                </td>
                <td style="padding: 8px 12px; color: #15803d; font-size: 13px; font-weight: 600; text-align: right; border-bottom: 1px solid #f1f5f9;">
                  - ${formatMoneyHtml(pricing.promoDiscount, currencySymbol)}
                </td>
              </tr>`
            : '',
        pricing.rewardDiscount > 0
            ? `<tr>
                <td style="padding: 8px 12px; color: #15803d; font-size: 13px; border-bottom: 1px solid #f1f5f9;">
                  Reward Coins Discount${pricing.appliedRewardCoins ? ` (${pricing.appliedRewardCoins} coins)` : ''}
                </td>
                <td style="padding: 8px 12px; color: #15803d; font-size: 13px; font-weight: 600; text-align: right; border-bottom: 1px solid #f1f5f9;">
                  - ${formatMoneyHtml(pricing.rewardDiscount, currencySymbol)}
                </td>
              </tr>`
            : '',
        pricing.taxAmount > 0
            ? `<tr>
                <td style="padding: 8px 12px; color: #475569; font-size: 13px; border-bottom: 1px solid #f1f5f9;">
                  GST / Taxes${pricing.taxPercentage > 0 ? ` (${pricing.taxPercentage}%)` : ''}
                </td>
                <td style="padding: 8px 12px; color: #0f172a; font-size: 13px; font-weight: 600; text-align: right; border-bottom: 1px solid #f1f5f9;">
                  ${formatMoneyHtml(pricing.taxAmount, currencySymbol)}
                </td>
              </tr>`
            : '',
        pricing.platformFeeGst > 0
            ? `<tr>
                <td style="padding: 8px 12px; color: #475569; font-size: 13px; border-bottom: 1px solid #f1f5f9;">GST on Platform Fee</td>
                <td style="padding: 8px 12px; color: #0f172a; font-size: 13px; font-weight: 600; text-align: right; border-bottom: 1px solid #f1f5f9;">
                  ${formatMoneyHtml(pricing.platformFeeGst, currencySymbol)}
                </td>
              </tr>`
            : '',
        pricing.tipAmount > 0
            ? `<tr>
                <td style="padding: 8px 12px; color: #475569; font-size: 13px; border-bottom: 1px solid #f1f5f9;">Driver Tip</td>
                <td style="padding: 8px 12px; color: #0f172a; font-size: 13px; font-weight: 600; text-align: right; border-bottom: 1px solid #f1f5f9;">
                  ${formatMoneyHtml(pricing.tipAmount, currencySymbol)}
                </td>
              </tr>`
            : '',
    ].join('');

    const stopsHtml = trip.stops.length > 0
        ? trip.stops
            .map(
                (s) => `
                <tr>
                  <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9;">Stop ${s.stopOrder}</td>
                  <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; border-bottom: 1px solid #f1f5f9;">${escapeHtml(s.address)}</td>
                </tr>`,
            )
            .join('')
        : '';

    const serviceExtrasHtml = trip.serviceSpecificDetails
        .map(
            (d) => `
            <tr>
              <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9;">${escapeHtml(d.label)}</td>
              <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; font-weight: 600; border-bottom: 1px solid #f1f5f9;">${escapeHtml(d.value)}</td>
            </tr>`,
        )
        .join('');

    const isPaid = paymentStatus === 'PAID';
    const statusBadgeBg = isPaid ? '#dcfce7' : '#ffedd5';
    const statusBadgeColor = isPaid ? '#166534' : '#9a3412';

    const logoBlock = merchant.logoUrl && /^https?:\/\//i.test(merchant.logoUrl)
        ? `<img src="${escapeHtml(merchant.logoUrl)}" alt="${escapeHtml(merchant.name)}" style="max-height: 44px; max-width: 180px; margin-bottom: 10px; display: inline-block;" /><br/>`
        : '';

    const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 640px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 28px 28px 22px; text-align: center;">
        ${logoBlock}
        <h1 style="color: #ffffff; font-size: 20px; font-weight: 700; margin: 0;">${escapeHtml(merchant.name)}</h1>
        <p style="color: #94a3b8; font-size: 12px; margin: 6px 0 0 0; text-transform: uppercase; letter-spacing: 1px;">Ride Tax Invoice &amp; Trip Receipt</p>
      </div>

      <div style="padding: 28px;">
        <p style="color: #334155; font-size: 14px; margin: 0 0 18px 0;">
          Hello <strong>${escapeHtml(passenger.name)}</strong>, thank you for riding with <strong>${escapeHtml(merchant.name)}</strong>. Below is your detailed ride invoice for booking <strong>${escapeHtml(displayBookingId)}</strong>.
        </p>

        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px 20px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
          <div>
            <p style="margin: 0; font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Total Paid / Fare</p>
            <p style="margin: 4px 0 0 0; font-size: 26px; font-weight: 700; color: #0f172a;">${formatMoneyHtml(pricing.finalFare, currencySymbol)}</p>
            <p style="margin: 4px 0 0 0; font-size: 12px; color: #475569;">Invoice No: <strong>${escapeHtml(invoiceNumber)}</strong></p>
          </div>
          <div style="text-align: right;">
            <span style="display: inline-block; background: ${statusBadgeBg}; color: ${statusBadgeColor}; padding: 5px 12px; border-radius: 9999px; font-size: 12px; font-weight: 700;">
              ${escapeHtml(paymentStatus)} (${escapeHtml(paymentMethod)})
            </span>
            <p style="margin: 8px 0 0 0; font-size: 12px; color: #64748b;">${escapeHtml(formatDateTimeIST(issuedAt))}</p>
          </div>
        </div>

        <h3 style="color: #0f172a; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 10px 0;">Trip Summary</h3>
        <div style="border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin-bottom: 20px;">
          <table style="width: 100%; border-collapse: collapse;">
            <tbody>
              <tr>
                <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9; width: 34%;">Booking ID</td>
                <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; font-weight: 600; border-bottom: 1px solid #f1f5f9;">${escapeHtml(displayBookingId)}</td>
              </tr>
              <tr>
                <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9;">Service Type</td>
                <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; font-weight: 600; border-bottom: 1px solid #f1f5f9;">${escapeHtml(serviceTypeLabel)}</td>
              </tr>
              <tr>
                <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9;">Pickup Location</td>
                <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; border-bottom: 1px solid #f1f5f9;">${escapeHtml(trip.pickupAddress)}</td>
              </tr>
              ${stopsHtml}
              <tr>
                <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9;">Drop Location</td>
                <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; border-bottom: 1px solid #f1f5f9;">${escapeHtml(trip.dropAddress)}</td>
              </tr>
              ${trip.distanceKm !== null ? `
              <tr>
                <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9;">Distance &amp; Duration</td>
                <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; border-bottom: 1px solid #f1f5f9;">${trip.distanceKm} km${trip.durationMin !== null ? ` • ${trip.durationMin} mins` : ''}</td>
              </tr>` : ''}
              <tr>
                <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9;">Trip Completed At</td>
                <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; border-bottom: 1px solid #f1f5f9;">${escapeHtml(formatDateTimeIST(trip.completedAt || issuedAt))}</td>
              </tr>
              <tr>
                <td style="padding: 7px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9;">Driver &amp; Vehicle</td>
                <td style="padding: 7px 12px; color: #0f172a; font-size: 13px; border-bottom: 1px solid #f1f5f9;">${escapeHtml(driver.name)} • ${escapeHtml(driver.vehicleCategoryName)}${driver.vehiclePlateNo ? ` (${escapeHtml(driver.vehiclePlateNo)})` : ''}</td>
              </tr>
              ${serviceExtrasHtml}
            </tbody>
          </table>
        </div>

        <h3 style="color: #0f172a; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 10px 0;">Fare Breakdown</h3>
        <div style="border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin-bottom: 20px;">
          <table style="width: 100%; border-collapse: collapse;">
            <tbody>
              ${fareRowsHtml}
              <tr style="background: #f8fafc;">
                <td style="padding: 8px 12px; color: #334155; font-size: 13px; font-weight: 700; border-bottom: 1px solid #e2e8f0;">Subtotal</td>
                <td style="padding: 8px 12px; color: #0f172a; font-size: 13px; font-weight: 700; text-align: right; border-bottom: 1px solid #e2e8f0;">${formatMoneyHtml(pricing.subtotal, currencySymbol)}</td>
              </tr>
              ${discountRowsHtml}
              <tr style="background: #eef2ff;">
                <td style="padding: 10px 12px; color: #0f172a; font-size: 14px; font-weight: 700;">Total Fare</td>
                <td style="padding: 10px 12px; color: #0f172a; font-size: 15px; font-weight: 700; text-align: right;">${formatMoneyHtml(pricing.finalFare, currencySymbol)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div style="background: #f1f5f9; border: 1px dashed #94a3b8; border-radius: 8px; padding: 14px 16px;">
          <p style="margin: 0; font-size: 13px; font-weight: 700; color: #0f172a;">📎 Official PDF Invoice Attached</p>
          <p style="margin: 4px 0 0 0; font-size: 12px; color: #475569;">
            You can download your printable PDF tax invoice (<code>${escapeHtml(attachmentFilename)}</code>) directly from this email's attachments.
          </p>
        </div>
      </div>

      <div style="background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px 24px; text-align: center;">
        <p style="color: #0f172a; font-size: 13px; font-weight: 700; margin: 0 0 4px 0;">${escapeHtml(merchant.name)}</p>
        ${merchant.address ? `<p style="color: #64748b; font-size: 11px; margin: 0 0 4px 0;">${escapeHtml(merchant.address)}</p>` : ''}
        ${(merchant.supportEmail || merchant.supportPhone)
            ? `<p style="color: #64748b; font-size: 11px; margin: 0 0 4px 0;">Support: ${[merchant.supportEmail, merchant.supportPhone].filter(Boolean).map(escapeHtml).join(' | ')}</p>`
            : ''}
        <p style="color: #94a3b8; font-size: 11px; margin: 0;">This is an automated invoice email. Please do not reply directly.</p>
      </div>
    </div>
    `;

    const textLines = [
        `${merchant.name} - Ride Invoice (${invoiceNumber})`,
        `Booking ID: ${displayBookingId}`,
        `Service Type: ${serviceTypeLabel}`,
        `Passenger: ${passenger.name}`,
        `Pickup: ${trip.pickupAddress}`,
        `Drop: ${trip.dropAddress}`,
        ...(trip.distanceKm !== null ? [`Distance: ${trip.distanceKm} km`] : []),
        ...(trip.durationMin !== null ? [`Duration: ${trip.durationMin} mins`] : []),
        `Driver: ${driver.name}${driver.vehiclePlateNo ? ` (${driver.vehiclePlateNo})` : ''}`,
        '',
        'Fare Breakdown:',
        ...pricing.fareItems.map((item) => `- ${item.label}: ${formatMoneyHtml(item.amount, currencySymbol)}`),
        `Subtotal: ${formatMoneyHtml(pricing.subtotal, currencySymbol)}`,
        ...(pricing.promoDiscount > 0 ? [`Promo Discount: -${formatMoneyHtml(pricing.promoDiscount, currencySymbol)}`] : []),
        ...(pricing.rewardDiscount > 0 ? [`Reward Discount: -${formatMoneyHtml(pricing.rewardDiscount, currencySymbol)}`] : []),
        ...(pricing.taxAmount > 0 ? [`GST/Taxes: ${formatMoneyHtml(pricing.taxAmount, currencySymbol)}`] : []),
        ...(pricing.tipAmount > 0 ? [`Tip: ${formatMoneyHtml(pricing.tipAmount, currencySymbol)}`] : []),
        `Total Fare: ${formatMoneyHtml(pricing.finalFare, currencySymbol)} (${paymentStatus} via ${paymentMethod})`,
        '',
        `Your downloadable PDF invoice (${attachmentFilename}) is attached to this email.`,
    ];

    return {
        subject: `Ride Invoice ${invoiceNumber} (${displayBookingId}) — ${merchant.name}`,
        html,
        text: textLines.join('\n'),
    };
};

/**
 * Generates an itemized PDF invoice and emails it with full trip + fare summary to the passenger.
 */
export const sendRideInvoiceEmailWithPdf = async ({
    booking,
    targetEmail = null,
    merchantId = null,
}) => {
    const resolvedMerchantId = merchantId || booking.merchantId || null;

    const merchantSetting = resolvedMerchantId
        ? await prisma.merchantSetting.findUnique({ where: { merchantId: resolvedMerchantId } })
        : null;

    // Ensure persisted invoice_table record exists for completed booking
    let invoice = booking.invoice || null;
    if (!invoice && booking.passengerId && booking.driverId) {
        invoice = await ensureRideInvoiceForBooking(prisma, booking);
    }
    if (!invoice && !booking.driverId) {
        const prefix = await resolveMerchantInvoicePrefix(prisma, resolvedMerchantId);
        invoice = {
            invoiceNumber: `${prefix}${booking.displayId || booking.bookingId}`,
            issuedAt: booking.completedAt || new Date(),
            status: String(booking.paymentStatus || '').toUpperCase() === 'PAID' ? 'PAID' : 'ISSUED',
            paymentMethod: booking.paymentMethod,
            taxPercentage: booking.taxPercentage || 0,
            taxAmount: booking.taxAmount || 0,
            finalFare: booking.finalFare ?? booking.fare ?? 0,
        };
    }

    const invoiceModel = buildBookingInvoiceModel(booking, merchantSetting, invoice);

    const recipientEmail = String(
        targetEmail ||
        booking.passenger?.user?.email ||
        booking.bookedForEmail ||
        '',
    ).trim();

    if (!recipientEmail || !EMAIL_REGEX.test(recipientEmail)) {
        throw new Error('A valid recipient email address is required to send the invoice.');
    }

    const attachmentFilename = `Invoice-${String(invoiceModel.invoiceNumber).replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`;
    const pdfBuffer = await generateRideInvoicePdfBuffer(invoiceModel);
    const { subject, html, text } = buildRideInvoiceEmailContent(invoiceModel, attachmentFilename);
    const { transporter, from } = await getMailTransporter({ merchantId: resolvedMerchantId });

    const mailInfo = await transporter.sendMail({
        from,
        to: recipientEmail,
        subject,
        text,
        html,
        attachments: [
            {
                filename: attachmentFilename,
                content: pdfBuffer,
                contentType: 'application/pdf',
            },
        ],
    });

    return {
        bookingId: invoiceModel.bookingId,
        displayId: invoiceModel.displayBookingId,
        invoiceNumber: invoiceModel.invoiceNumber,
        invoiceId: invoice?.id || null,
        bookingType: booking.bookingType === 'NORMAL' ? 'LOCAL_RIDE' : booking.bookingType,
        status: booking.status,
        paymentMethod: invoiceModel.paymentMethod,
        paymentStatus: invoiceModel.paymentStatus,
        sentTo: recipientEmail,
        recipientName: invoiceModel.passenger.name,
        merchantName: invoiceModel.merchant.name,
        attachmentFilename,
        attachmentSizeBytes: pdfBuffer.length,
        subtotal: invoiceModel.pricing.subtotal,
        discount: invoiceModel.pricing.totalDiscount,
        taxPercentage: invoiceModel.pricing.taxPercentage,
        taxAmount: invoiceModel.pricing.taxAmount,
        tipAmount: invoiceModel.pricing.tipAmount,
        finalFare: invoiceModel.pricing.finalFare,
        currencySymbol: invoiceModel.currencySymbol,
        issuedAt: new Date(invoiceModel.issuedAt).toISOString(),
        messageId: mailInfo?.messageId || null,
    };
};

