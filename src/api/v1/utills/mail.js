import nodemailer from 'nodemailer';
import prisma from '../config/db.js';
import '../config/env.js';
import { getMerchantOriginUrl } from '../helper/common/cors/dynamicCors.helper.js';
import path from 'path';
import fs from 'fs';

const CABALYST_LOGO_PATH = path.join(process.cwd(), 'static', 'logos', 'cabalyst-wordmark.png');

export const getCabalystLogoAttachment = () => {
  if (fs.existsSync(CABALYST_LOGO_PATH)) {
    return {
      filename: 'cabalyst-wordmark.png',
      path: CABALYST_LOGO_PATH,
      cid: 'cabalystWordmarkLogo',
    };
  }
  return null;
};

const getLogoHeaderHtml = (subtitle = '') => {
  const hasLogo = fs.existsSync(CABALYST_LOGO_PATH);
  return `
    <div style="text-align: center; margin-bottom: 24px;">
      ${hasLogo
        ? `<div style="display: inline-block; margin-bottom: 8px;">
            <img src="cid:cabalystWordmarkLogo" alt="Cabalyst" style="max-height: 48px; max-width: 200px; height: auto; display: block; margin: 0 auto;" />
           </div>`
        : `<h1 style="color: #0f172a; margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">🚗 Cabalyst</h1>`
      }
      ${subtitle ? `<p style="color: #64748b; font-size: 13px; margin: 4px 0 0 0; font-weight: 500; text-transform: uppercase; letter-spacing: 0.5px;">${subtitle}</p>` : ''}
    </div>
  `;
};

const smokeMailCapture = globalThis.__cabalystMailSmokeCapture ??= {
  otpByEmail: new Map(),
  resetTokenByEmail: new Map(),
};

/**
 * Returns a nodemailer transporter and sender email based on the context (Merchant vs Admin vs Fallback)
 * @param {object} options
 * @param {string|null} options.merchantId - If provided, attempts to use that Merchant's SMTP credentials
 * @returns {Promise<{ transporter: object, from: string }>}
 */
export const getMailTransporter = async ({ merchantId = null } = {}) => {
  // 1. Merchant Context: Check if merchant has custom SMTP configured
  if (merchantId) {
    try {
      const merchantSetting = await prisma.merchantSetting.findUnique({
        where: { merchantId },
      });
      if (
        merchantSetting?.mailHost &&
        merchantSetting?.mailPort &&
        merchantSetting?.mailUser &&
        merchantSetting?.mailPass
      ) {
        return {
          transporter: nodemailer.createTransport(
            {
              host: merchantSetting.mailHost,
              port: Number(merchantSetting.mailPort),
              secure: Number(merchantSetting.mailPort) === 465,
              auth: {
                user: merchantSetting.mailUser,
                pass: merchantSetting.mailPass,
              },
            },
            {
              replyTo: merchantSetting.supportEmail || merchantSetting.mailUser,
            }
          ),
          from: merchantSetting.mailUser,
          replyTo: merchantSetting.supportEmail || merchantSetting.mailUser,
        };
      }
    } catch (err) {
      console.error('[Mail] Failed to load merchant SMTP settings:', err);
    }
  }

  // 2. Admin Context: Check if Admin has custom SMTP configured in AdminSetting
  try {
    const adminSetting = await prisma.adminSetting.findFirst();
    if (
      adminSetting?.mailHost &&
      adminSetting?.mailPort &&
      adminSetting?.mailUser &&
      adminSetting?.mailPass
    ) {
      const company = adminSetting.companyName || 'RideSwift';
      return {
        transporter: nodemailer.createTransport(
          {
            host: adminSetting.mailHost,
            port: Number(adminSetting.mailPort),
            secure: Number(adminSetting.mailPort) === 465,
            auth: {
              user: adminSetting.mailUser,
              pass: adminSetting.mailPass,
            },
          },
          {
            replyTo: adminSetting.adminSupportEmail || adminSetting.mailUser,
          }
        ),
        from: `"${company}" <${adminSetting.mailUser}>`,
        replyTo: adminSetting.adminSupportEmail || adminSetting.mailUser,
      };
    }
  } catch (err) {
    console.error('[Mail] Failed to load admin SMTP settings:', err);
  }

  // 3. Fallback Context: Fallback to .env variables or smoke transport
  const mailHost = process.env.MAIL_HOST || process.env.SMTP_HOST;
  const mailPort = process.env.MAIL_PORT || process.env.SMTP_PORT;
  const mailUser = process.env.MAIL_USER || process.env.SMTP_USER;
  const mailPass = process.env.MAIL_PASS || process.env.SMTP_PASS;

  const shouldUseFallbackTransport =
    !mailHost ||
    !mailPort ||
    !mailUser ||
    !mailPass ||
    process.env.MAIL_SMOKE_MODE === 'true';

  const fallbackTransport = shouldUseFallbackTransport
    ? nodemailer.createTransport({ jsonTransport: true })
    : nodemailer.createTransport(
      {
        host: mailHost,
        port: Number(mailPort),
        secure: process.env.SMTP_SECURE === 'true' || Number(mailPort) === 465,
        auth: {
          user: mailUser,
          pass: mailPass,
        },
      },
      {
        replyTo: process.env.EMAIL_FROM || mailUser || 'noreply@cabalyst.com',
      }
    );

  return {
    transporter: fallbackTransport,
    from: mailUser ? `"RideSwift" <${mailUser}>` : (process.env.EMAIL_FROM || 'noreply@cabalyst.com'),
    replyTo: process.env.EMAIL_FROM || mailUser || 'noreply@cabalyst.com',
  };
};

const captureOtpMail = (to, otp) => {
  smokeMailCapture.otpByEmail.set(to, otp);
};

const captureResetMail = (to, token) => {
  smokeMailCapture.resetTokenByEmail.set(to, token);
};

export const getCapturedOtpForEmail = (email) => smokeMailCapture.otpByEmail.get(email) || null;

export const getCapturedResetTokenForEmail = (email) =>
  smokeMailCapture.resetTokenByEmail.get(email) || null;

export const sendOtpEmail = async (to, otp) => {
  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter();
  const info = await mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: 'Password Reset OTP — Cabalyst',
    text: `Your OTP is ${otp}. It will expire in 10 minutes.`,
    html: `
          <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e0e0e0; border-radius: 8px;">
            <h2 style="color: #1a1a2e; margin-bottom: 8px;">Password Reset Request</h2>
            <p style="color: #555; margin-bottom: 24px;">We received a request to reset your Cabalyst account password. Use the OTP below to proceed:</p>

            <div style="background: #f4f6fb; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 24px;">
              <p style="margin: 0 0 8px 0; color: #888; font-size: 13px; text-transform: uppercase; letter-spacing: 1px;">Your One-Time Password</p>
              <p style="margin: 0; font-size: 40px; font-weight: bold; letter-spacing: 12px; color: #1a1a2e;">${otp}</p>
            </div>

            <p style="color: #e74c3c; font-size: 13px;">⏱ This OTP is valid for <strong>10 minutes</strong> only.</p>
            <p style="color: #888; font-size: 12px;">If you did not request a password reset, please ignore this email. Your password will remain unchanged.</p>
            <br/>
            <p style="color: #555; font-size: 13px;">Best regards,<br/><strong>Cabalyst Team</strong></p>
            <div style="text-align: center; margin-top: 20px; border-top: 1px solid #e0e0e0; padding-top: 14px;">
              <p style="color: #64748b; font-size: 12px; font-weight: 600; margin: 0; letter-spacing: 0.3px;">⚡ Powered by Cabalyst</p>
            </div>
          </div>
        `,
  });

  captureOtpMail(to, otp);
  return info;
};

export const sendEmailVerificationOtpEmail = async (to, otp, options = {}) => {
  const { merchantId = null } = options;
  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId });
  const info = await mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: 'Email Verification OTP — RideSwift',
    text: `Your email verification OTP is ${otp}. It will expire in 10 minutes.`,
    html: `
          <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e0e0e0; border-radius: 8px;">
            <h2 style="color: #1a1a2e; margin-bottom: 8px;">Verify Your Email Address</h2>
            <p style="color: #555; margin-bottom: 24px;">Please use the one-time verification code below to verify your email address:</p>

            <div style="background: #f4f6fb; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 24px;">
              <p style="margin: 0 0 8px 0; color: #888; font-size: 13px; text-transform: uppercase; letter-spacing: 1px;">Verification Code</p>
              <p style="margin: 0; font-size: 40px; font-weight: bold; letter-spacing: 12px; color: #1a1a2e;">${otp}</p>
            </div>

            <p style="color: #e74c3c; font-size: 13px;">⏱ This code is valid for <strong>10 minutes</strong> only.</p>
            <p style="color: #888; font-size: 12px;">If you did not request this verification code, please ignore this email.</p>
            <br/>
            <p style="color: #555; font-size: 13px;">Best regards,<br/><strong>RideSwift Team</strong></p>
            <div style="text-align: center; margin-top: 20px; border-top: 1px solid #e0e0e0; padding-top: 14px;">
              <p style="color: #64748b; font-size: 12px; font-weight: 600; margin: 0; letter-spacing: 0.3px;">⚡ Powered by RideSwift</p>
            </div>
          </div>
        `,
  });

  captureOtpMail(to, otp);
  return info;
};

export const sendResetPasswordLink = async (to, token, options = {}) => {
  const { merchantId = null, userRole = null, originUrl = null } = options;
  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId });

  let baseAppUrl = originUrl;
  if (!baseAppUrl && merchantId) {
    const roleUpper = userRole ? String(userRole).toUpperCase() : '';
    if (roleUpper === 'DRIVER') {
      baseAppUrl = await getMerchantOriginUrl(merchantId, 'DRIVER_WEB', 'DRIVER_APP_URL');
    } else if (['PASSENGER', 'USER', 'RIDER'].includes(roleUpper)) {
      baseAppUrl = await getMerchantOriginUrl(merchantId, 'WEB_APP', 'PASSENGER_APP_URL');
    } else {
      baseAppUrl = await getMerchantOriginUrl(merchantId, 'MERCHANT_WEB', 'MERCHANT_PORTAL_URL');
    }
  }
  if (!baseAppUrl) {
    const roleUpper = userRole ? String(userRole).toUpperCase() : '';
    if (['SUPER_ADMIN', 'ADMIN'].includes(roleUpper)) {
      baseAppUrl = process.env.ADMIN_PORTAL_URL || process.env.ADMIN_BASE_URL || 'https://cabalystadmin.netlify.app';
    } else if (roleUpper === 'DRIVER') {
      baseAppUrl = process.env.DRIVER_APP_URL || process.env.FRONTEND_BASE_URL || 'https://driver.cabalyst.com';
    } else if (['PASSENGER', 'USER', 'RIDER'].includes(roleUpper)) {
      baseAppUrl = process.env.PASSENGER_APP_URL || process.env.FRONTEND_BASE_URL || 'https://cabalyst.com';
    } else {
      baseAppUrl = process.env.FRONTEND_BASE_URL || 'https://cabalyst.com';
    }
  }
  const cleanBase = String(baseAppUrl).replace(/\/+$/, '');
  const resetLink = `${cleanBase}/forget/reset-password/${token}`;

  const info = await mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: 'Your verification link',
    text: `Click this link to reset your password: ${resetLink}. It will expire in 10 minutes.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #1a1a2e; margin-bottom: 8px;">Reset Password</h2>
        <p style="color: #555; margin-bottom: 20px;">Click the button below to reset your password. This link will expire in 10 minutes.</p>
        <div style="text-align: center; margin: 24px 0;">
          <a href="${resetLink}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 14px;">Reset Password &rarr;</a>
        </div>
        <p style="color: #888; font-size: 12px; margin-top: 16px;">If the button does not work, copy and paste this link into your browser:<br/><a href="${resetLink}" style="color: #2563eb; word-break: break-all;">${resetLink}</a></p>
        <div style="text-align: center; margin-top: 24px; border-top: 1px solid #e0e0e0; padding-top: 14px;">
          <p style="color: #64748b; font-size: 12px; font-weight: 600; margin: 0; letter-spacing: 0.3px;">⚡ Powered by Cabalyst</p>
        </div>
      </div>
    `,
  });

  captureResetMail(to, token);
  return info;
};

export const sendInviteLink = async (to, token) => {
  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter();
  const frontendBaseUrl = process.env.FRONTEND_BASE_URL;
  const inviteLink = `${frontendBaseUrl}/forget/reset-password/${token}`;

  return mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: 'Your invite link',
    text: `Click this link to accept invite: ${inviteLink}. It will expire in 10 minutes.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #1a1a2e; margin-bottom: 8px;">You're Invited!</h2>
        <p style="color: #555; margin-bottom: 20px;">Click the button below to accept your invitation. This link will expire in 10 minutes.</p>
        <div style="text-align: center; margin: 24px 0;">
          <a href="${inviteLink}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 14px;">Accept Invite &rarr;</a>
        </div>
        <div style="text-align: center; margin-top: 24px; border-top: 1px solid #e0e0e0; padding-top: 14px;">
          <p style="color: #64748b; font-size: 12px; font-weight: 600; margin: 0; letter-spacing: 0.3px;">⚡ Powered by Cabalyst</p>
        </div>
      </div>
    `,
  });
};

export const generateRandomPassword = (length = 10) => {
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lowers = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const specials = '@#$%&*!';
  const allChars = uppers + lowers + digits + specials;

  let password = '';
  password += uppers.charAt(Math.floor(Math.random() * uppers.length));
  password += lowers.charAt(Math.floor(Math.random() * lowers.length));
  password += digits.charAt(Math.floor(Math.random() * digits.length));
  password += specials.charAt(Math.floor(Math.random() * specials.length));

  for (let i = password.length; i < length; i++) {
    password += allChars.charAt(Math.floor(Math.random() * allChars.length));
  }

  return password.split('').sort(() => 0.5 - Math.random()).join('');
};

export const sendMerchantAccountCreatedEmail = async ({
  to,
  contactName,
  legalName,
  email,
  password,
  loginUrl,
  merchantId = null,
}) => {
  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId });
  let portalLoginUrl = loginUrl;
  if (!portalLoginUrl && merchantId) {
    const merchantWebUrl = await getMerchantOriginUrl(merchantId, 'MERCHANT_WEB', 'MERCHANT_PORTAL_URL');
    if (merchantWebUrl) {
      portalLoginUrl = `${merchantWebUrl.replace(/\/+$/, '')}/sign-in`;
    }
  }
  if (!portalLoginUrl) {
    const frontendBaseUrl = (process.env.MERCHANT_PORTAL_URL || process.env.FRONTEND_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
    portalLoginUrl = `${frontendBaseUrl}/sign-in`;
  }
  const recipientName = contactName || legalName || 'Partner';

  const logoAttachment = getCabalystLogoAttachment();
  return mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: 'Welcome to Cabalyst — Your Merchant Account is Ready!',
    text: `Hello ${recipientName},\n\nYour Cabalyst merchant account for "${legalName || 'your business'}" has been created successfully.\n\nPortal URL: ${portalLoginUrl}\nEmail: ${email}\nPassword: ${password}\n\nPlease login and change your password upon first login.`,
    attachments: logoAttachment ? [logoAttachment] : [],
    html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; color: #1e293b;">
            ${getLogoHeaderHtml('Merchant SaaS Platform')}

            <div style="border-top: 1px solid #f1f5f9; padding-top: 20px; margin-bottom: 20px;">
              <h2 style="color: #0f172a; font-size: 18px; font-weight: 600; margin-bottom: 8px;">Welcome, ${recipientName}!</h2>
              <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 20px;">
                Your merchant account for <strong>${legalName || 'your business'}</strong> has been created successfully. You can now log in to the Merchant Portal to manage your fleets, configure pricing, view analytics, and start operations.
              </p>

              <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
                <p style="margin: 0 0 12px 0; color: #334155; font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
                  🔑 Login Credentials
                </p>
                <table style="width: 100%; font-size: 14px; color: #1e293b; border-collapse: collapse;">
                  <tr>
                    <td style="padding: 6px 0; color: #64748b; width: 100px;">Portal URL:</td>
                    <td style="padding: 6px 0; font-weight: 500;"><a href="${portalLoginUrl}" style="color: #2563eb; text-decoration: none;">${portalLoginUrl}</a></td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #64748b;">Login Email:</td>
                    <td style="padding: 6px 0; font-weight: 600;">${email}</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #64748b;">Password:</td>
                    <td style="padding: 6px 0;">
                      <code style="background: #e2e8f0; padding: 4px 8px; border-radius: 4px; font-family: monospace; font-size: 14px; color: #0f172a; font-weight: bold;">${password}</code>
                    </td>
                  </tr>
                </table>

                <div style="margin-top: 16px; padding: 12px 14px; background: #fff7ed; border: 1px solid #fed7aa; border-left: 4px solid #ea580c; border-radius: 6px;">
                  <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #c2410c;">
                    🔒 <strong style="color: #9a3412;">Security Note:</strong> We recommend changing your password after logging in for the first time. If you did not request this account, please contact support.
                  </p>
                </div>
              </div>

              <div style="text-align: center; margin-bottom: 28px;">
                <a href="${portalLoginUrl}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 14px;">
                  Login to Merchant Portal &rarr;
                </a>
              </div>
            </div>

            <div style="text-align: center; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 16px;">
              <p style="color: #64748b; font-size: 12px; font-weight: 600; margin: 0 0 6px 0; letter-spacing: 0.3px;">⚡ Powered by Cabalyst</p>
              <p style="color: #94a3b8; font-size: 12px; margin: 0;">&copy; ${new Date().getFullYear()} Cabalyst SaaS. All rights reserved.</p>
            </div>
          </div>
        `,
  });
};

export const sendMerchantPlanAssignedEmail = async ({
  to,
  contactName,
  legalName,
  planName,
  price,
  durationInDays,
  startDate,
  endDate,
  googleTokens,
  smsTokens,
  invoiceNumber,
  invoicePdfBuffer = null,
  isQueued = false,
  merchantId = null,
  dashboardUrl: customDashboardUrl = null,
}) => {
  let dashboardUrl = customDashboardUrl;
  if (!dashboardUrl && merchantId) {
    const merchantWebUrl = await getMerchantOriginUrl(merchantId, 'MERCHANT_WEB', 'MERCHANT_PORTAL_URL');
    if (merchantWebUrl) {
      dashboardUrl = `${merchantWebUrl.replace(/\/+$/, '')}/subscription`;
    }
  }
  if (!dashboardUrl) {
    const frontendBaseUrl = (process.env.MERCHANT_PORTAL_URL || process.env.FRONTEND_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
    dashboardUrl = `${frontendBaseUrl}/subscription`;
  }
  const recipientName = contactName || legalName || 'Partner';

  const formattedStartDate = startDate ? new Date(startDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Immediate';
  const formattedEndDate = endDate ? new Date(endDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : `${durationInDays || 30} Days`;
  const formattedPrice = price !== undefined && price !== null ? `₹${Number(price).toLocaleString('en-IN')}` : 'Included';

  const statusBadge = isQueued
    ? '<span style="background: #fef3c7; color: #92400e; padding: 4px 10px; border-radius: 9999px; font-size: 12px; font-weight: 600;">QUEUED (Future Activation)</span>'
    : '<span style="background: #dcfce7; color: #166534; padding: 4px 10px; border-radius: 9999px; font-size: 12px; font-weight: 600;">ACTIVE</span>';

  const attachmentFilename = `Tax-Invoice-${invoiceNumber || 'Subscription'}.pdf`;

  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId });

  const logoAttachment = getCabalystLogoAttachment();
  const mailAttachments = [];
  if (logoAttachment) {
    mailAttachments.push(logoAttachment);
  }
  if (invoicePdfBuffer) {
    mailAttachments.push({
      filename: attachmentFilename,
      content: invoicePdfBuffer,
      contentType: 'application/pdf',
    });
  }

  return mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: `Subscription ${isQueued ? 'Queued' : 'Activated'}: ${planName} — Cabalyst`,
    text: `Hello ${recipientName},\n\nA subscription plan "${planName}" has been ${isQueued ? 'queued' : 'activated'} for your merchant account "${legalName}".\n\nPlan: ${planName}\nPrice: ${formattedPrice}\nValidity: ${formattedStartDate} to ${formattedEndDate}\nInvoice: ${invoiceNumber || 'N/A'}\n\nGoogle API Tokens: ${googleTokens || 0}\nSMS Tokens: ${smsTokens || 0}\n\n${invoicePdfBuffer ? 'Your official Tax Invoice PDF is attached to this email.\n\n' : ''}Access your dashboard: ${dashboardUrl}`,
    attachments: mailAttachments,
    html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; color: #1e293b;">
            ${getLogoHeaderHtml('Subscription Management')}

            <div style="border-top: 1px solid #f1f5f9; padding-top: 20px; margin-bottom: 20px;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                <h2 style="color: #0f172a; font-size: 18px; font-weight: 600; margin: 0;">Subscription ${isQueued ? 'Queued' : 'Activated'}!</h2>
                ${statusBadge}
              </div>
              <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 20px;">
                Hello <strong>${recipientName}</strong>, the <strong>${planName}</strong> plan has been successfully assigned to <strong>${legalName || 'your business'}</strong>.
              </p>

              <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
                <p style="margin: 0 0 12px 0; color: #334155; font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
                  📋 Plan Details
                </p>
                <table style="width: 100%; font-size: 14px; color: #1e293b; border-collapse: collapse;">
                  <tr>
                    <td style="padding: 6px 0; color: #64748b; width: 140px;">Plan Name:</td>
                    <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">${planName}</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #64748b;">Billing Amount:</td>
                    <td style="padding: 6px 0; font-weight: 600;">${formattedPrice}</td>
                  </tr>
                  ${invoiceNumber ? `
                  <tr>
                    <td style="padding: 6px 0; color: #64748b;">Invoice Reference:</td>
                    <td style="padding: 6px 0; font-family: monospace; color: #475569;">${invoiceNumber}</td>
                  </tr>` : ''}
                  <tr>
                    <td style="padding: 6px 0; color: #64748b;">Active Period:</td>
                    <td style="padding: 6px 0;">${formattedStartDate} &rarr; ${formattedEndDate}</td>
                  </tr>
                </table>
              </div>

              ${invoicePdfBuffer ? `
              <div style="background: #f1f5f9; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 12px 16px; margin-bottom: 20px; display: flex; align-items: center;">
                <span style="font-size: 20px; margin-right: 12px;">📎</span>
                <div>
                  <p style="margin: 0; font-size: 13px; font-weight: 600; color: #0f172a;">Official Tax Invoice Attached</p>
                  <p style="margin: 2px 0 0 0; font-size: 12px; color: #64748b;">A PDF copy <code>${attachmentFilename}</code> has been attached to this email for your accounting records.</p>
                </div>
              </div>` : ''}

              <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px 20px; margin-bottom: 24px;">
                <p style="margin: 0 0 8px 0; color: #166534; font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
                  🎁 Quota Allocations
                </p>
                <table style="width: 100%; font-size: 13px; color: #14532d; border-collapse: collapse;">
                  <tr>
                    <td style="padding: 4px 0;">Google API Token Balance:</td>
                    <td style="padding: 4px 0; font-weight: 600; text-align: right;">${Number(googleTokens || 0).toLocaleString('en-IN')} Tokens</td>
                  </tr>
                  <tr>
                    <td style="padding: 4px 0;">SMS Token Balance:</td>
                    <td style="padding: 4px 0; font-weight: 600; text-align: right;">${Number(smsTokens || 0).toLocaleString('en-IN')} SMS</td>
                  </tr>
                </table>
              </div>

              <div style="text-align: center; margin-bottom: 24px;">
                <a href="${dashboardUrl}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 14px;">
                  View Subscription in Dashboard &rarr;
                </a>
              </div>
            </div>

            <div style="text-align: center; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 16px;">
              <p style="color: #64748b; font-size: 12px; font-weight: 600; margin: 0 0 6px 0; letter-spacing: 0.3px;">⚡ Powered by Cabalyst</p>
              <p style="color: #94a3b8; font-size: 12px; margin: 0;">&copy; ${new Date().getFullYear()} Cabalyst SaaS. All rights reserved.</p>
            </div>
          </div>
        `,
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// Shared HTML building blocks
// ─────────────────────────────────────────────────────────────────────────────

const emailWrapper = (headerSubtitle, bodyHtml, brandTitle = '🚗 Cabalyst') => `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0;">
    <!-- Header -->
    <div style="background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%); padding: 32px 32px 28px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.5px;">${brandTitle}</h1>
      <p style="color: #94a3b8; font-size: 13px; margin: 6px 0 0 0; font-weight: 400;">${headerSubtitle}</p>
    </div>
    <!-- Body -->
    <div style="padding: 32px;">
      ${bodyHtml}
    </div>
    <!-- Footer -->
    <div style="background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px 32px; text-align: center;">
      <p style="color: #64748b; font-size: 12px; font-weight: 600; margin: 0 0 6px 0; letter-spacing: 0.3px;">⚡ Powered by Cabalyst</p>
      <p style="color: #94a3b8; font-size: 12px; margin: 0;">&copy; ${new Date().getFullYear()} ${brandTitle.replace(/^[^a-zA-Z0-9]+/, '')} Platform. All rights reserved.</p>
      <p style="color: #cbd5e1; font-size: 11px; margin: 4px 0 0 0;">This is an automated message. Please do not reply to this email.</p>
    </div>
  </div>
`;

const credentialsBlock = (email, password) => `
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 20px 24px; margin: 20px 0;">
    <p style="margin: 0 0 14px 0; color: #334155; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;">🔑 Login Credentials</p>
    <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
      <tr>
        <td style="padding: 8px 0; color: #64748b; width: 110px; vertical-align: top;">Email</td>
        <td style="padding: 8px 0; color: #0f172a; font-weight: 600;">${email}</td>
      </tr>
      <tr>
        <td style="padding: 8px 0; color: #64748b; vertical-align: top;">Password</td>
        <td style="padding: 8px 0;">
          <code style="background: #1e293b; color: #f1f5f9; padding: 5px 12px; border-radius: 6px; font-family: 'Courier New', monospace; font-size: 14px; font-weight: bold; letter-spacing: 1px;">${password}</code>
        </td>
      </tr>
    </table>
    <div style="margin-top: 16px; padding: 12px 14px; background: #fff7ed; border: 1px solid #fed7aa; border-left: 4px solid #ea580c; border-radius: 6px;">
      <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #c2410c;">
        🔒 <strong style="color: #9a3412;">Security Note:</strong> We recommend changing your password after logging in for the first time. If you did not request this account, please contact support.
      </p>
    </div>
  </div>
`;

const securityNotice = () => `
  <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 12px 16px; margin-top: 20px;">
    <p style="margin: 0; font-size: 12px; color: #92400e;">🔒 <strong>Security Note:</strong> Please change your password immediately after your first login to keep your account secure.</p>
  </div>
`;

const ctaButton = (url, label) => `
  <div style="text-align: center; margin: 28px 0 8px;">
    <a href="${url}" style="display: inline-block; background: linear-gradient(135deg, #1e40af, #0f172a); color: #ffffff; text-decoration: none; padding: 14px 36px; border-radius: 8px; font-weight: 700; font-size: 14px; letter-spacing: 0.3px;">
      ${label} &rarr;
    </a>
  </div>
`;

// ─────────────────────────────────────────────────────────────────────────────
// Passenger / User Welcome Email
// ─────────────────────────────────────────────────────────────────────────────

export const sendPassengerWelcomeEmail = async ({ to, fullName, email, password, merchantId = null, appUrl: customAppUrl = null, businessName = null }) => {
  let companyName = businessName;
  if (merchantId && !companyName) {
    const merchant = await prisma.merchant.findUnique({
      where: { merchantId },
      select: { name: true, legalName: true },
    });
    companyName = merchant?.name || merchant?.legalName || null;
  }
  const brandName = companyName || 'Cabalyst';
  const brandTitle = companyName ? `🚗 ${companyName}` : '🚗 Cabalyst';

  let appUrl = customAppUrl;
  if (!appUrl && merchantId) {
    appUrl = await getMerchantOriginUrl(merchantId, 'WEB_APP', 'PASSENGER_APP_URL');
  }
  if (!appUrl) {
    appUrl = process.env.PASSENGER_APP_URL || process.env.FRONTEND_BASE_URL || 'https://cabalyst.com';
  }
  const name = fullName || 'Valued Customer';

  const body = `
    <h2 style="color: #0f172a; font-size: 20px; font-weight: 700; margin: 0 0 8px;">Welcome, ${name}! 🎉</h2>
    <p style="color: #475569; font-size: 14px; line-height: 1.7; margin: 0 0 4px;">
      Your <strong>${brandName} passenger account</strong> has been successfully created. You can now book rides seamlessly using the credentials below.
    </p>
    ${credentialsBlock(email, password)}
    ${ctaButton(appUrl, `Open ${brandName} App`)}
    ${securityNotice()}
    <p style="color: #94a3b8; font-size: 13px; margin-top: 24px;">
      If you have any questions, feel free to contact our support team.<br/>
      <strong style="color: #475569;">— Team ${brandName}</strong>
    </p>
  `;

  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId });

  return mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: `Welcome to ${brandName} — Your Account Has Been Created`,
    text: `Hello ${name},\n\nYour ${brandName} passenger account has been created.\n\nEmail: ${email}\nPassword: ${password}\n\nLogin: ${appUrl}\n\nPlease change your password after first login.\n\n— Team ${brandName}`,
    html: emailWrapper(`${brandName} Onboarding`, body, brandTitle),
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// Driver Welcome Email
// ─────────────────────────────────────────────────────────────────────────────

export const sendDriverWelcomeEmail = async ({ to, fullName, email, password, merchantId = null, appUrl: customAppUrl = null, businessName = null }) => {
  let companyName = businessName;
  if (merchantId && !companyName) {
    const merchant = await prisma.merchant.findUnique({
      where: { merchantId },
      select: { name: true, legalName: true },
    });
    companyName = merchant?.name || merchant?.legalName || null;
  }
  const brandName = companyName || 'Cabalyst';
  const brandTitle = companyName ? `🚗 ${companyName}` : '🚗 Cabalyst';

  let appUrl = customAppUrl;
  if (!appUrl && merchantId) {
    appUrl = await getMerchantOriginUrl(merchantId, 'DRIVER_WEB', 'DRIVER_APP_URL');
  }
  if (!appUrl) {
    appUrl = process.env.DRIVER_APP_URL || process.env.FRONTEND_BASE_URL || 'https://driver.cabalyst.com';
  }
  const name = fullName || 'Driver Partner';

  const body = `
    <h2 style="color: #0f172a; font-size: 20px; font-weight: 700; margin: 0 0 8px;">Welcome Aboard, ${name}! 🚗</h2>
    <p style="color: #475569; font-size: 14px; line-height: 1.7; margin: 0 0 4px;">
      Your <strong>${brandName} Driver Partner account</strong> is ready. Use the credentials below to sign in to the Driver App and start receiving trips.
    </p>
    ${credentialsBlock(email, password)}
    ${ctaButton(appUrl, `Login to ${brandName} Driver App`)}
    ${securityNotice()}
    <p style="color: #94a3b8; font-size: 13px; margin-top: 24px;">
      For any operational queries, please contact your fleet manager.<br/>
      <strong style="color: #475569;">— Team ${brandName}</strong>
    </p>
  `;

  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId });

  return mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: `Welcome to ${brandName} — Your Driver Account Has Been Created`,
    text: `Hello ${name},\n\nYour ${brandName} driver partner account has been created.\n\nEmail: ${email}\nPassword: ${password}\n\nLogin: ${appUrl}\n\nPlease change your password after first login.\n\n— Team ${brandName}`,
    html: emailWrapper(`${brandName} Driver Onboarding`, body, brandTitle),
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// Staff / Employee Welcome Email (Merchant RBAC & Admin RBAC)
// ─────────────────────────────────────────────────────────────────────────────

export const sendStaffWelcomeEmail = async ({
  to,
  fullName,
  email,
  password,
  role,
  designation,
  permissionGroupNames = [],
  portalUrl,
  merchantId = null,
  businessName = null,
}) => {
  let companyName = businessName;
  if (merchantId && !companyName) {
    const merchant = await prisma.merchant.findUnique({
      where: { merchantId },
      select: { name: true, legalName: true },
    });
    companyName = merchant?.name || merchant?.legalName || null;
  }
  const isPlatformAdmin = !merchantId || ['ADMIN', 'SUPER_ADMIN'].includes(role);
  const brandName = companyName || (isPlatformAdmin ? 'Cabalyst Admin' : 'Cabalyst');
  const brandTitle = companyName ? `🏢 ${companyName}` : (isPlatformAdmin ? '🛡️ Cabalyst Admin' : '🚗 Cabalyst');

  let portalLoginUrl = portalUrl;
  if (!portalLoginUrl && merchantId) {
    const merchantWebUrl = await getMerchantOriginUrl(merchantId, 'MERCHANT_WEB', 'MERCHANT_PORTAL_URL');
    if (merchantWebUrl) {
      portalLoginUrl = `${merchantWebUrl.replace(/\/+$/, '')}/sign-in`;
    }
  }
  if (!portalLoginUrl) {
    if (isPlatformAdmin) {
      const adminBaseUrl = (process.env.ADMIN_PORTAL_URL || process.env.ADMIN_BASE_URL || 'https://cabalystadmin.netlify.app').replace(/\/+$/, '');
      portalLoginUrl = `${adminBaseUrl}/sign-in`;
    } else {
      const merchantBaseUrl = (process.env.MERCHANT_PORTAL_URL || process.env.FRONTEND_BASE_URL || 'https://merchant.cabalyst.com').replace(/\/+$/, '');
      portalLoginUrl = `${merchantBaseUrl}/sign-in`;
    }
  }
  const name = fullName || 'Team Member';

  const isAdminRole = ['MERCHANT_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(role);
  const roleBadgeBg = isAdminRole ? '#dbeafe' : '#f0fdf4';
  const roleBadgeColor = isAdminRole ? '#1d4ed8' : '#166534';

  const permissionsHtml = permissionGroupNames.length
    ? permissionGroupNames
      .map(g => `<span style="display:inline-block; background:#e2e8f0; color:#334155; border-radius:4px; padding:2px 10px; font-size:12px; font-weight:600; margin:2px 4px 2px 0;">${g}</span>`)
      .join('')
    : '<span style="color:#94a3b8; font-size:13px;">No groups assigned</span>';

  const body = `
    <h2 style="color: #0f172a; font-size: 20px; font-weight: 700; margin: 0 0 8px;">Hello, ${name}! 👋</h2>
    <p style="color: #475569; font-size: 14px; line-height: 1.7; margin: 0 0 16px;">
      You have been onboarded as a staff member for <strong>${brandName}</strong> on the Management Portal. Use the credentials below to access your account.
    </p>

    ${credentialsBlock(email, password)}

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 20px 24px; margin: 20px 0;">
      <p style="margin: 0 0 14px 0; color: #334155; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;">🪪 Role &amp; Access</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr>
          <td style="padding: 8px 0; color: #64748b; width: 130px; vertical-align: top;">Role</td>
          <td style="padding: 8px 0;">
            <span style="background: ${roleBadgeBg}; color: ${roleBadgeColor}; padding: 3px 12px; border-radius: 9999px; font-size: 12px; font-weight: 700;">${role}</span>
          </td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; vertical-align: top;">Designation</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600;">${designation}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; vertical-align: top;">Permissions</td>
          <td style="padding: 8px 0; line-height: 2;">${permissionsHtml}</td>
        </tr>
      </table>
    </div>

    ${ctaButton(portalLoginUrl, `Login to ${brandName} Portal`)}
    <p style="color: #94a3b8; font-size: 13px; margin-top: 24px;">
      If you did not expect this invitation, please contact your administrator immediately.<br/>
      <strong style="color: #475569;">— Team ${brandName}</strong>
    </p>
  `;

  const { transporter: mailTransport, from: senderEmail } = await getMailTransporter({ merchantId });

  return mailTransport.sendMail({
    from: senderEmail,
    to,
    subject: `Welcome to ${brandName} — Your Staff Account Has Been Created`,
    text: `Hello ${name},\n\nYour staff account for ${brandName} has been created.\n\nEmail: ${email}\nPassword: ${password}\nRole: ${role}\nDesignation: ${designation}\nPermissions: ${permissionGroupNames.join(', ') || 'None'}\n\nPortal: ${portalLoginUrl}\n\nPlease change your password after first login.\n\n— Team ${brandName}`,
    html: emailWrapper(`${brandName} Staff Portal`, body, brandTitle),
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// SOS / Emergency Alert Email Dispatch
// ─────────────────────────────────────────────────────────────────────────────

export const sendSosEmergencyAlertEmail = async ({
  to,
  senderRole = 'USER',
  senderName = 'N/A',
  senderPhone = 'N/A',
  senderEmail = 'N/A',
  primaryContactName = 'Emergency Contact',
  primaryContactRelation = 'Primary Contact',
  counterpartName = 'N/A',
  counterpartPhone = 'N/A',
  vehicleModel = 'N/A',
  vehiclePlate = 'N/A',
  bookingId = 'N/A',
  pickupAddress = 'N/A',
  dropoffAddress = 'N/A',
  bookingStatus = 'IN_PROGRESS',
  alertType = 'SOS',
  callStatus = 'INITIATED',
  latitude = null,
  longitude = null,
  note = null,
  merchantId = null,
}) => {
  if (!to) return null;

  const isUserSender = senderRole === 'USER' || senderRole === 'PASSENGER';
  const mapsLink = (latitude && longitude) ? `https://www.google.com/maps?q=${latitude},${longitude}` : null;

  const body = `
      <div style="background: #fef2f2; border: 1px solid #fca5a5; border-radius: 8px; padding: 14px 16px; margin-bottom: 20px;">
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="font-size: 14px; color: #991b1b; font-weight: 700;">📞 Call Status:</td>
            <td style="text-align: right;">
              <span style="background: #dc2626; color: #ffffff; padding: 4px 12px; border-radius: 9999px; font-size: 12px; font-weight: 700; text-transform: uppercase;">
                ${callStatus || 'INITIATED'}
              </span>
            </td>
          </tr>
        </table>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
        <h3 style="margin: 0 0 12px 0; color: #0f172a; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700;">
          👤 Sender Information (${isUserSender ? 'PASSENGER' : 'DRIVER'})
        </h3>
        <table style="width: 100%; font-size: 13px; border-collapse: collapse;">
          <tr>
            <td style="padding: 4px 0; color: #64748b; width: 130px;">Full Name:</td>
            <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${senderName}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;">Phone Number:</td>
            <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${senderPhone}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;">Email:</td>
            <td style="padding: 4px 0; color: #0f172a;">${senderEmail}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;">Primary Contact:</td>
            <td style="padding: 4px 0; font-weight: 600; color: #dc2626;">${primaryContactName} (${primaryContactRelation})</td>
          </tr>
        </table>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
        <h3 style="margin: 0 0 12px 0; color: #0f172a; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700;">
          🚘 ${isUserSender ? 'Driver & Vehicle Details' : 'Passenger Details'}
        </h3>
        <table style="width: 100%; font-size: 13px; border-collapse: collapse;">
          <tr>
            <td style="padding: 4px 0; color: #64748b; width: 130px;">Name:</td>
            <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${counterpartName}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;">Phone:</td>
            <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${counterpartPhone}</td>
          </tr>
          ${isUserSender ? `
          <tr>
            <td style="padding: 4px 0; color: #64748b;">Vehicle Info:</td>
            <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${vehicleModel} (${vehiclePlate})</td>
          </tr>` : ''}
        </table>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
        <h3 style="margin: 0 0 12px 0; color: #0f172a; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700;">
          📍 Route & Location
        </h3>
        <table style="width: 100%; font-size: 13px; border-collapse: collapse;">
          <tr>
            <td style="padding: 4px 0; color: #64748b; width: 130px; vertical-align: top;">Booking ID:</td>
            <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${bookingId || 'N/A'}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b; vertical-align: top;">Status:</td>
            <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${bookingStatus}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b; vertical-align: top;">Pickup:</td>
            <td style="padding: 4px 0; color: #0f172a;">${pickupAddress}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b; vertical-align: top;">Dropoff:</td>
            <td style="padding: 4px 0; color: #0f172a;">${dropoffAddress}</td>
          </tr>
        </table>
      </div>

      ${mapsLink ? `
      <div style="text-align: center; margin: 24px 0 16px;">
        <a href="${mapsLink}" target="_blank" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px;">
          📍 View Live SOS Location on Google Maps &rarr;
        </a>
      </div>` : ''}

      ${note ? `
      <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 12px 16px; margin-top: 16px;">
        <p style="margin: 0; font-size: 12px; color: #92400e;"><strong>Note:</strong> ${note}</p>
      </div>` : ''}
    `;

  const { transporter: mailTransport, from: senderEmailAddress } = await getMailTransporter({ merchantId });

  return mailTransport.sendMail({
    from: senderEmailAddress,
    to,
    subject: `🚨 CRITICAL SOS EMERGENCY ALERT — ${senderName} (${isUserSender ? 'Passenger' : 'Driver'})`,
    text: `EMERGENCY ALERT TRIGGERED BY ${senderName} (${senderPhone}).\nBooking: ${bookingId}\nPickup: ${pickupAddress}\nDropoff: ${dropoffAddress}\nCall Status: ${callStatus}\nLocation: ${mapsLink || 'N/A'}`,
    html: emailWrapper('🚨 SOS Emergency Alert Dispatch', body),
  });
};

