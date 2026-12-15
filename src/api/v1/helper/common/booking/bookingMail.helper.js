import path from 'path';
import fs from 'fs';
import prisma from '../../../config/db.js';
import { getMailTransporter } from '../../../utills/mail.js';

// Absolute path to Cabalyst wordmark logo
const LOGO_PATH = path.join(process.cwd(), 'static', 'logos', 'cabalyst-wordmark.png');

/**
 * Common Booking Email Wrapper with Cabalyst Wordmark Logo in Header and "Powered by Cabalyst" footer
 */
const bookingEmailTemplate = ({
    title,
    subtitle,
    bodyHtml,
    merchantName = null,
}) => {
    return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0;">
      <!-- Header with Cabalyst Wordmark Logo -->
      <div style="background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%); padding: 32px 32px 24px; text-align: center;">
        <div style="display: inline-block; background: #ffffff; padding: 10px 22px; border-radius: 10px; margin-bottom: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
          <img src="cid:cabalystWordmarkLogo" alt="Cabalyst" style="max-height: 48px; max-width: 190px; height: auto; display: block;" />
        </div>
        <p style="color: #94a3b8; font-size: 13px; margin: 4px 0 0 0; font-weight: 500; text-transform: uppercase; letter-spacing: 1px;">${title}</p>
      </div>

      <!-- Main Body -->
      <div style="padding: 32px 28px;">
        ${subtitle ? `<h2 style="color: #0f172a; font-size: 18px; font-weight: 600; margin: 0 0 16px;">${subtitle}</h2>` : ''}
        ${bodyHtml}
      </div>

      <!-- Footer with Mandatory "Powered by Cabalyst" -->
      <div style="background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px 24px; text-align: center;">
        <p style="color: #0f172a; font-size: 13px; font-weight: 700; margin: 0 0 6px 0; letter-spacing: 0.3px;">⚡ Powered by Cabalyst</p>
        <p style="color: #64748b; font-size: 12px; margin: 0 0 4px 0;">Product of Inictus | &copy; ${new Date().getFullYear()} Cabalyst. All rights reserved.</p>
        <p style="color: #94a3b8; font-size: 11px; margin: 0;">This is an automated notification. Please do not reply directly to this email.</p>
      </div>
    </div>
    `;
};

/**
 * Returns attachments array with Cabalyst logo if file exists
 */
const getMailAttachments = () => {
    if (fs.existsSync(LOGO_PATH)) {
        return [
            {
                filename: 'cabalyst-wordmark.png',
                path: LOGO_PATH,
                cid: 'cabalystWordmarkLogo',
            },
        ];
    }
    return [];
};

/**
 * Reusable detail table block for emails
 */
const renderBookingDetailsTable = (details = []) => {
    const rows = details
        .filter((d) => d && d.value !== undefined && d.value !== null && d.value !== '')
        .map(
            (d) => `
        <tr>
          <td style="padding: 8px 12px; color: #64748b; font-size: 13px; border-bottom: 1px solid #f1f5f9; width: 38%; vertical-align: top;">${d.label}</td>
          <td style="padding: 8px 12px; color: #0f172a; font-size: 13px; font-weight: 600; border-bottom: 1px solid #f1f5f9;">${d.value}</td>
        </tr>
      `
        )
        .join('');

    return `
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin: 18px 0;">
        <table style="width: 100%; border-collapse: collapse;">
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
};

/**
 * Fetch full booking payload required for dispatching emails
 */
const fetchBookingForEmail = async (bookingId) => {
    try {
        return await prisma.booking.findUnique({
            where: { bookingId },
            include: {
                passenger: {
                    include: {
                        user: {
                            select: {
                                fullName: true,
                                email: true,
                                phoneNo: true,
                            },
                        },
                    },
                },
                driver: {
                    include: {
                        user: {
                            select: {
                                fullName: true,
                                email: true,
                                phoneNo: true,
                            },
                        },
                        vehicle: {
                            select: {
                                vehiclePlateNo: true,
                                rcNo: true,
                            },
                        },
                    },
                },
                vehicleCategory: {
                    select: {
                        name: true,
                    },
                },
                merchant: {
                    select: {
                        merchantId: true,
                        name: true,
                        legalName: true,
                        email: true,
                        phoneNo: true,
                    },
                },
            },
        });
    } catch (err) {
        console.error('[BookingMail] Error fetching booking for email:', err);
        return null;
    }
};

/**
 * 1. Send Booking Creation Emails:
 *    - To Merchant
 *    - To Passenger / Booked For
 *    - To Driver (if driver is assigned at creation)
 */
export const sendBookingCreatedEmails = async ({ bookingId, merchantId = null }) => {
    try {
        const booking = await fetchBookingForEmail(bookingId);
        if (!booking) return;

        const resolvedMerchantId = merchantId || booking.merchantId || null;
        let merchantSetting = null;
        if (resolvedMerchantId) {
            merchantSetting = await prisma.merchantSetting.findUnique({
                where: { merchantId: resolvedMerchantId },
            });
        }

        const operatorName = merchantSetting?.companyName || booking.merchant?.name || booking.merchant?.legalName || null;
        const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId: resolvedMerchantId });
        const attachments = getMailAttachments();

        const displayBookingId = booking.displayId || booking.bookingId;
        const passengerName = booking.bookedForName || booking.passenger?.user?.fullName || 'Valued Customer';
        const passengerEmail = booking.bookedForEmail || booking.passenger?.user?.email || null;
        const merchantEmail = booking.merchant?.email || merchantSetting?.supportEmail || null;

        const driverName = booking.driver?.user?.fullName || null;
        const driverEmail = booking.driver?.user?.email || null;
        const vehiclePlate = booking.driver?.vehicle?.vehiclePlateNo || null;

        const bookingFareStr = `₹${Number(booking.finalFare ?? booking.fare ?? 0).toFixed(2)}`;
        const serviceTypeStr = String(booking.bookingType || 'RIDE').replace(/_/g, ' ');

        const commonDetails = [
            { label: 'Booking ID', value: displayBookingId },
            { label: 'Service Type', value: serviceTypeStr },
            { label: 'Vehicle Category', value: booking.vehicleCategory?.name || 'Standard' },
            { label: 'Pickup Location', value: booking.pickupAddress || 'Address not specified' },
            { label: 'Drop Location', value: booking.dropAddress || 'As per route' },
            { label: 'Total Fare', value: bookingFareStr },
            { label: 'Payment Method', value: String(booking.paymentMethod || 'CASH').toUpperCase() },
            { label: 'Ride OTP', value: booking.startOtp ? `<span style="letter-spacing: 2px; color: #1e40af; font-size: 15px;">${booking.startOtp}</span>` : null },
            { label: 'Scheduled Time', value: booking.scheduledAt ? new Date(booking.scheduledAt).toLocaleString('en-IN') : 'Immediate / Book Now' },
            ...(operatorName ? [{ label: 'Service Provider', value: operatorName }] : []),
        ];

        const sendPromises = [];

        // A. Notify Merchant
        if (merchantEmail) {
            const merchantDetails = [
                ...commonDetails,
                { label: 'Passenger Name', value: passengerName },
                { label: 'Passenger Phone', value: booking.bookedForPhone || booking.passenger?.user?.phoneNo || 'N/A' },
                { label: 'Assigned Driver', value: driverName ? `${driverName} (${vehiclePlate || 'Vehicle assigned'})` : 'Not yet assigned' },
            ];

            const merchantHtml = bookingEmailTemplate({
                title: 'New Booking Alert',
                subtitle: `New ${serviceTypeStr} booking received`,
                bodyHtml: `
                  <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                    A new booking <strong>${displayBookingId}</strong> has been successfully placed on Cabalyst.
                  </p>
                  ${renderBookingDetailsTable(merchantDetails)}
                `,
                merchantName: operatorName,
            });

            sendPromises.push(
                mailTransport.sendMail({
                    from: senderEmail,
                    to: merchantEmail,
                    subject: `🔔 New Booking Received — ${displayBookingId} (${serviceTypeStr})`,
                    html: merchantHtml,
                    attachments,
                }).catch((err) => console.error('[BookingMail] Failed to notify merchant:', err?.message))
            );
        }

        // B. Notify Passenger
        if (passengerEmail) {
            const passengerDetails = [
                ...commonDetails,
                { label: 'Driver Status', value: driverName ? `${driverName} (${vehiclePlate || ''})` : 'Finding nearby driver...' },
            ];

            const passengerHtml = bookingEmailTemplate({
                title: 'Booking Confirmed',
                subtitle: `Hello ${passengerName}, your ride is booked!`,
                bodyHtml: `
                  <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                    Thank you for choosing <strong>Cabalyst</strong>. Your booking details are summarized below:
                  </p>
                  ${renderBookingDetailsTable(passengerDetails)}
                  <p style="color: #64748b; font-size: 12px; margin-top: 16px;">
                    Share your Ride OTP with the driver once they arrive to begin your trip.
                  </p>
                `,
                merchantName: operatorName,
            });

            sendPromises.push(
                mailTransport.sendMail({
                    from: senderEmail,
                    to: passengerEmail,
                    subject: `🚗 Booking Confirmed — ${displayBookingId} (Cabalyst)`,
                    html: passengerHtml,
                    attachments,
                }).catch((err) => console.error('[BookingMail] Failed to notify passenger:', err?.message))
            );
        }

        // C. Notify Driver (if driver was assigned at creation time)
        if (driverEmail) {
            const driverDetails = [
                { label: 'Booking ID', value: displayBookingId },
                { label: 'Service Type', value: serviceTypeStr },
                { label: 'Passenger Name', value: passengerName },
                { label: 'Passenger Phone', value: booking.bookedForPhone || booking.passenger?.user?.phoneNo || 'N/A' },
                { label: 'Pickup Location', value: booking.pickupAddress || 'Address not specified' },
                { label: 'Drop Location', value: booking.dropAddress || 'As per route' },
                { label: 'Estimated Fare', value: bookingFareStr },
                { label: 'Scheduled At', value: booking.scheduledAt ? new Date(booking.scheduledAt).toLocaleString('en-IN') : 'Immediate' },
            ];

            const driverHtml = bookingEmailTemplate({
                title: 'New Trip Assignment',
                subtitle: `Hello ${driverName}, you have a new trip!`,
                bodyHtml: `
                  <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                    A new trip has been assigned to you on Cabalyst. Please check the pickup location and arrive on time.
                  </p>
                  ${renderBookingDetailsTable(driverDetails)}
                `,
                merchantName: operatorName,
            });

            sendPromises.push(
                mailTransport.sendMail({
                    from: senderEmail,
                    to: driverEmail,
                    subject: `📍 New Trip Assigned — ${displayBookingId} (Cabalyst)`,
                    html: driverHtml,
                    attachments,
                }).catch((err) => console.error('[BookingMail] Failed to notify driver:', err?.message))
            );
        }

        await Promise.allSettled(sendPromises);
    } catch (err) {
        console.error('[BookingMail] sendBookingCreatedEmails unexpected error:', err);
    }
};

/**
 * 2. Send Booking Status Changed Emails:
 *    - To Passenger
 *    - To Driver
 *    Fires on important statuses: ACCEPTED, ARRIVED, IN_PROGRESS, COMPLETED, CANCELED
 */
export const sendBookingStatusChangedEmail = async ({
    bookingId,
    previousStatus = null,
    newStatus,
    reason = null,
    note = null,
}) => {
    try {
        const normalizedStatus = String(newStatus || '').toUpperCase();
        const importantStatuses = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELED'];

        if (!importantStatuses.includes(normalizedStatus)) {
            return;
        }

        const booking = await fetchBookingForEmail(bookingId);
        if (!booking) return;

        const resolvedMerchantId = booking.merchantId || null;
        let merchantSetting = null;
        if (resolvedMerchantId) {
            merchantSetting = await prisma.merchantSetting.findUnique({
                where: { merchantId: resolvedMerchantId },
            });
        }

        const operatorName = merchantSetting?.companyName || booking.merchant?.name || booking.merchant?.legalName || null;
        const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId: resolvedMerchantId });
        const attachments = getMailAttachments();

        const displayBookingId = booking.displayId || booking.bookingId;
        const passengerName = booking.bookedForName || booking.passenger?.user?.fullName || 'Valued Customer';
        const passengerEmail = booking.bookedForEmail || booking.passenger?.user?.email || null;
        const driverName = booking.driver?.user?.fullName || null;
        const driverEmail = booking.driver?.user?.email || null;
        const vehiclePlate = booking.driver?.vehicle?.vehiclePlateNo || null;

        const bookingFareStr = `₹${Number(booking.finalFare ?? booking.fare ?? 0).toFixed(2)}`;

        const sendPromises = [];

        switch (normalizedStatus) {
            case 'ACCEPTED': {
                // Passenger notification
                if (passengerEmail) {
                    const tableData = [
                        { label: 'Booking ID', value: displayBookingId },
                        { label: 'Driver Name', value: driverName || 'Driver assigned' },
                        { label: 'Driver Phone', value: booking.driver?.user?.phoneNo || 'Available in app' },
                        { label: 'Vehicle Plate', value: vehiclePlate || 'Vehicle assigned' },
                        { label: 'Ride OTP', value: booking.startOtp ? `<span style="letter-spacing: 2px; color: #1e40af; font-size: 15px;">${booking.startOtp}</span>` : null },
                        { label: 'Pickup Location', value: booking.pickupAddress || 'As specified' },
                    ];

                    const html = bookingEmailTemplate({
                        title: 'Driver Assigned',
                        subtitle: `Driver is on the way!`,
                        bodyHtml: `
                          <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                            Good news! A driver has accepted your booking <strong>${displayBookingId}</strong>.
                          </p>
                          ${renderBookingDetailsTable(tableData)}
                          <p style="color: #64748b; font-size: 12px;">You can track your driver in real-time from the Cabalyst app.</p>
                        `,
                        merchantName: operatorName,
                    });

                    sendPromises.push(
                        mailTransport.sendMail({
                            from: senderEmail,
                            to: passengerEmail,
                            subject: `🚗 Driver Assigned — ${displayBookingId} (Cabalyst)`,
                            html,
                            attachments,
                        }).catch((err) => console.error('[BookingMail] ACCEPTED mail error passenger:', err?.message))
                    );
                }

                // Driver notification
                if (driverEmail) {
                    const tableData = [
                        { label: 'Booking ID', value: displayBookingId },
                        { label: 'Passenger', value: passengerName },
                        { label: 'Pickup Location', value: booking.pickupAddress || 'As specified' },
                        { label: 'Drop Location', value: booking.dropAddress || 'As per route' },
                        { label: 'Estimated Fare', value: bookingFareStr },
                    ];

                    const html = bookingEmailTemplate({
                        title: 'Booking Accepted',
                        subtitle: `Trip confirmed`,
                        bodyHtml: `
                          <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                            You have accepted booking <strong>${displayBookingId}</strong>. Please proceed to the pickup point.
                          </p>
                          ${renderBookingDetailsTable(tableData)}
                        `,
                        merchantName: operatorName,
                    });

                    sendPromises.push(
                        mailTransport.sendMail({
                            from: senderEmail,
                            to: driverEmail,
                            subject: `✅ Trip Confirmed — ${displayBookingId} (Cabalyst)`,
                            html,
                            attachments,
                        }).catch((err) => console.error('[BookingMail] ACCEPTED mail error driver:', err?.message))
                    );
                }
                break;
            }

            case 'ARRIVED': {
                if (passengerEmail) {
                    const tableData = [
                        { label: 'Booking ID', value: displayBookingId },
                        { label: 'Driver', value: driverName ? `${driverName} (${vehiclePlate || ''})` : 'Your Driver' },
                        { label: 'Driver Contact', value: booking.driver?.user?.phoneNo || 'In-app call' },
                        { label: 'Ride OTP', value: booking.startOtp ? `<span style="letter-spacing: 2px; color: #1e40af; font-size: 16px; font-weight: bold;">${booking.startOtp}</span>` : null },
                        { label: 'Pickup Location', value: booking.pickupAddress || 'Pickup Point' },
                    ];

                    const html = bookingEmailTemplate({
                        title: 'Driver Arrived',
                        subtitle: `Your driver has arrived at the pickup location`,
                        bodyHtml: `
                          <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                            Your driver is waiting at the pickup location. Please meet the driver and share your Ride OTP to start.
                          </p>
                          ${renderBookingDetailsTable(tableData)}
                        `,
                        merchantName: operatorName,
                    });

                    sendPromises.push(
                        mailTransport.sendMail({
                            from: senderEmail,
                            to: passengerEmail,
                            subject: `📍 Driver Arrived — ${displayBookingId} (Cabalyst)`,
                            html,
                            attachments,
                        }).catch((err) => console.error('[BookingMail] ARRIVED mail error passenger:', err?.message))
                    );
                }
                break;
            }

            case 'IN_PROGRESS': {
                if (passengerEmail) {
                    const tableData = [
                        { label: 'Booking ID', value: displayBookingId },
                        { label: 'Driver', value: driverName ? `${driverName} (${vehiclePlate || ''})` : 'Assigned Driver' },
                        { label: 'Destination', value: booking.dropAddress || 'Destination' },
                        { label: 'Fare', value: bookingFareStr },
                    ];

                    const html = bookingEmailTemplate({
                        title: 'Trip Started',
                        subtitle: `Have a safe journey!`,
                        bodyHtml: `
                          <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                            Your ride <strong>${displayBookingId}</strong> has officially started.
                          </p>
                          ${renderBookingDetailsTable(tableData)}
                        `,
                        merchantName: operatorName,
                    });

                    sendPromises.push(
                        mailTransport.sendMail({
                            from: senderEmail,
                            to: passengerEmail,
                            subject: `🚀 Trip Started — ${displayBookingId} (Cabalyst)`,
                            html,
                            attachments,
                        }).catch((err) => console.error('[BookingMail] IN_PROGRESS mail error passenger:', err?.message))
                    );
                }
                break;
            }

            case 'COMPLETED': {
                // Passenger Completion Summary
                if (passengerEmail) {
                    const tableData = [
                        { label: 'Booking ID', value: displayBookingId },
                        { label: 'Final Fare', value: bookingFareStr },
                        { label: 'Payment Method', value: String(booking.paymentMethod || 'CASH').toUpperCase() },
                        { label: 'Payment Status', value: String(booking.paymentStatus || 'PAID').toUpperCase() },
                        { label: 'Driver', value: driverName ? `${driverName} (${vehiclePlate || ''})` : 'Driver' },
                        { label: 'Pickup Address', value: booking.pickupAddress || 'N/A' },
                        { label: 'Drop Address', value: booking.dropAddress || 'N/A' },
                        ...(operatorName ? [{ label: 'Service Provider', value: operatorName }] : []),
                    ];

                    const html = bookingEmailTemplate({
                        title: 'Trip Completed',
                        subtitle: `Thank you for riding with Cabalyst!`,
                        bodyHtml: `
                          <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                            Your trip <strong>${displayBookingId}</strong> has been completed. Here is your trip receipt:
                          </p>
                          ${renderBookingDetailsTable(tableData)}
                          <p style="color: #64748b; font-size: 13px; text-align: center; margin-top: 18px;">
                            We hope you had a pleasant experience with <strong>Cabalyst</strong>.
                          </p>
                        `,
                        merchantName: operatorName,
                    });

                    sendPromises.push(
                        mailTransport.sendMail({
                            from: senderEmail,
                            to: passengerEmail,
                            subject: `✅ Trip Completed & Receipt — ${displayBookingId} (Cabalyst)`,
                            html,
                            attachments,
                        }).catch((err) => console.error('[BookingMail] COMPLETED mail error passenger:', err?.message))
                    );
                }

                // Driver Completion Summary
                if (driverEmail) {
                    const tableData = [
                        { label: 'Booking ID', value: displayBookingId },
                        { label: 'Passenger', value: passengerName },
                        { label: 'Total Fare', value: bookingFareStr },
                        { label: 'Payment Mode', value: String(booking.paymentMethod || 'CASH').toUpperCase() },
                    ];

                    const html = bookingEmailTemplate({
                        title: 'Trip Completed',
                        subtitle: `Trip finished successfully`,
                        bodyHtml: `
                          <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                            Trip <strong>${displayBookingId}</strong> has been marked as completed on Cabalyst.
                          </p>
                          ${renderBookingDetailsTable(tableData)}
                        `,
                        merchantName: operatorName,
                    });

                    sendPromises.push(
                        mailTransport.sendMail({
                            from: senderEmail,
                            to: driverEmail,
                            subject: `🏁 Trip Completed — ${displayBookingId} (Cabalyst)`,
                            html,
                            attachments,
                        }).catch((err) => console.error('[BookingMail] COMPLETED mail error driver:', err?.message))
                    );
                }
                break;
            }

            case 'CANCELED': {
                const cancelReasonText = reason || note || booking.cancellationReason || 'No specific reason provided';

                // Passenger Cancellation Notice
                if (passengerEmail) {
                    const tableData = [
                        { label: 'Booking ID', value: displayBookingId },
                        { label: 'Cancellation Reason', value: cancelReasonText },
                        { label: 'Status', value: '<span style="color: #dc2626; font-weight: bold;">CANCELED</span>' },
                    ];

                    const html = bookingEmailTemplate({
                        title: 'Booking Cancelled',
                        subtitle: `Your booking has been cancelled`,
                        bodyHtml: `
                          <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                            Your booking <strong>${displayBookingId}</strong> has been cancelled.
                          </p>
                          ${renderBookingDetailsTable(tableData)}
                          <p style="color: #64748b; font-size: 12px; margin-top: 14px;">
                            If you believe this was done in error or require assistance, please contact Cabalyst support.
                          </p>
                        `,
                        merchantName: operatorName,
                    });

                    sendPromises.push(
                        mailTransport.sendMail({
                            from: senderEmail,
                            to: passengerEmail,
                            subject: `❌ Booking Cancelled — ${displayBookingId} (Cabalyst)`,
                            html,
                            attachments,
                        }).catch((err) => console.error('[BookingMail] CANCELED mail error passenger:', err?.message))
                    );
                }

                // Driver Cancellation Notice
                if (driverEmail) {
                    const tableData = [
                        { label: 'Booking ID', value: displayBookingId },
                        { label: 'Reason', value: cancelReasonText },
                        { label: 'Status', value: '<span style="color: #dc2626; font-weight: bold;">CANCELED</span>' },
                    ];

                    const html = bookingEmailTemplate({
                        title: 'Booking Cancelled',
                        subtitle: `Trip has been cancelled`,
                        bodyHtml: `
                          <p style="color: #475569; font-size: 14px; margin: 0 0 12px;">
                            Trip <strong>${displayBookingId}</strong> has been cancelled.
                          </p>
                          ${renderBookingDetailsTable(tableData)}
                          <p style="color: #64748b; font-size: 12px;">You are now available to receive new trip requests on Cabalyst.</p>
                        `,
                        merchantName: operatorName,
                    });

                    sendPromises.push(
                        mailTransport.sendMail({
                            from: senderEmail,
                            to: driverEmail,
                            subject: `❌ Trip Cancelled — ${displayBookingId} (Cabalyst)`,
                            html,
                            attachments,
                        }).catch((err) => console.error('[BookingMail] CANCELED mail error driver:', err?.message))
                    );
                }
                break;
            }

            default:
                break;
        }

        await Promise.allSettled(sendPromises);
    } catch (err) {
        console.error('[BookingMail] sendBookingStatusChangedEmail unexpected error:', err);
    }
};
