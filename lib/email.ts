import nodemailer from 'nodemailer';
import {
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
} from './tickets.ts';
import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from './tickets.ts';

export interface EmailMessage {
  to: string[];
  subject: string;
  html: string;
  text: string;
}

export interface EmailTicketSummary {
  id: string;
  ticket_number: number;
  title: string;
  description?: string;
  category?: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function parseAdminEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.includes('@') && !/\s/.test(entry));
}

function ticketUrl(appUrl: string, ticketId: string): string {
  return `${appUrl.replace(/\/+$/, '')}/tickets/${ticketId}`;
}

function wrapHtml(heading: string, bodyHtml: string, linkUrl: string): string {
  const safeUrl = escapeHtml(linkUrl);
  return [
    '<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;line-height:1.5">',
    `<h2 style="font-size:18px;margin:0 0 12px">${escapeHtml(heading)}</h2>`,
    bodyHtml,
    `<p style="margin:20px 0 0"><a href="${safeUrl}" style="display:inline-block;background:#0f172a;color:#fff;text-decoration:none;padding:9px 14px;border-radius:6px;font-size:14px">View ticket</a></p>`,
    '<p style="margin:20px 0 0;font-size:12px;color:#64748b">KapyDesk Support</p>',
    '</div>',
  ].join('');
}

export function buildTicketCreatedUserEmail(
  ticket: EmailTicketSummary,
  userEmail: string,
  appUrl: string,
): EmailMessage {
  const url = ticketUrl(appUrl, ticket.id);
  const subject = `[KapyDesk #${ticket.ticket_number}] Ticket received: ${ticket.title}`;
  const priorityLabel = PRIORITY_LABELS[ticket.priority];
  const categoryLabel = ticket.category
    ? CATEGORY_LABELS[ticket.category]
    : 'Other';

  const html = wrapHtml(
    `We received your ticket #${ticket.ticket_number}`,
    `<p><strong>${escapeHtml(ticket.title)}</strong></p>` +
      `<p style="color:#475569;font-size:14px">Category: ${escapeHtml(categoryLabel)} &middot; Priority: ${escapeHtml(priorityLabel)} &middot; Status: Open</p>` +
      (ticket.description
        ? `<blockquote style="margin:12px 0;padding:10px 12px;background:#f8fafc;border-left:3px solid #cbd5e1;white-space:pre-wrap">${escapeHtml(ticket.description)}</blockquote>`
        : ''),
    url,
  );

  const text = [
    `We received your ticket #${ticket.ticket_number}: ${ticket.title}`,
    `Category: ${categoryLabel} | Priority: ${priorityLabel} | Status: Open`,
    ticket.description ? `\n${ticket.description}\n` : '',
    `View ticket: ${url}`,
  ].join('\n');

  return { to: [userEmail], subject, html, text };
}

export function buildTicketCreatedAdminEmail(
  ticket: EmailTicketSummary,
  userEmail: string,
  adminEmails: string[],
  appUrl: string,
): EmailMessage {
  const url = ticketUrl(appUrl, ticket.id);
  const subject = `[KapyDesk #${ticket.ticket_number}] New ${PRIORITY_LABELS[ticket.priority]} ticket: ${ticket.title}`;
  const categoryLabel = ticket.category
    ? CATEGORY_LABELS[ticket.category]
    : 'Other';

  const html = wrapHtml(
    `New ticket #${ticket.ticket_number} from ${userEmail}`,
    `<p><strong>${escapeHtml(ticket.title)}</strong></p>` +
      `<p style="color:#475569;font-size:14px">From: ${escapeHtml(userEmail)} &middot; Category: ${escapeHtml(categoryLabel)} &middot; Priority: ${escapeHtml(PRIORITY_LABELS[ticket.priority])}</p>` +
      (ticket.description
        ? `<blockquote style="margin:12px 0;padding:10px 12px;background:#f8fafc;border-left:3px solid #cbd5e1;white-space:pre-wrap">${escapeHtml(ticket.description)}</blockquote>`
        : ''),
    url,
  );

  const text = [
    `New ticket #${ticket.ticket_number} from ${userEmail}`,
    `Title: ${ticket.title}`,
    `Category: ${categoryLabel} | Priority: ${PRIORITY_LABELS[ticket.priority]}`,
    ticket.description ? `\n${ticket.description}\n` : '',
    `View ticket: ${url}`,
  ].join('\n');

  return { to: adminEmails, subject, html, text };
}

export function buildTicketUpdatedEmail(
  ticket: EmailTicketSummary,
  changes: {
    oldStatus?: TicketStatus;
    newStatus?: TicketStatus;
    oldPriority?: TicketPriority;
    newPriority?: TicketPriority;
  },
  userEmail: string,
  appUrl: string,
): EmailMessage {
  const url = ticketUrl(appUrl, ticket.id);
  const lines: string[] = [];
  if (changes.oldStatus && changes.newStatus) {
    lines.push(
      `Status: ${STATUS_LABELS[changes.oldStatus]} -> ${STATUS_LABELS[changes.newStatus]}`,
    );
  }
  if (changes.oldPriority && changes.newPriority) {
    lines.push(
      `Priority: ${PRIORITY_LABELS[changes.oldPriority]} -> ${PRIORITY_LABELS[changes.newPriority]}`,
    );
  }

  const subject = `[KapyDesk #${ticket.ticket_number}] Ticket updated: ${ticket.title}`;
  const html = wrapHtml(
    `Ticket #${ticket.ticket_number} was updated`,
    `<p><strong>${escapeHtml(ticket.title)}</strong></p>` +
      `<ul style="padding-left:18px;color:#334155">${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`,
    url,
  );

  const text = [
    `Ticket #${ticket.ticket_number} was updated: ${ticket.title}`,
    ...lines,
    `View ticket: ${url}`,
  ].join('\n');

  return { to: [userEmail], subject, html, text };
}

export function buildNewReplyEmail(
  ticket: EmailTicketSummary,
  comment: { authorName: string; authorRole: 'user' | 'admin'; body: string },
  recipientEmails: string[],
  appUrl: string,
): EmailMessage {
  const url = ticketUrl(appUrl, ticket.id);
  const roleTag = comment.authorRole === 'admin' ? 'Support' : 'Requester';
  const subject = `[KapyDesk #${ticket.ticket_number}] New reply: ${ticket.title}`;
  const html = wrapHtml(
    `New reply on ticket #${ticket.ticket_number}`,
    `<p style="color:#475569;font-size:14px">${escapeHtml(comment.authorName)} (${roleTag}) replied:</p>` +
      `<blockquote style="margin:12px 0;padding:10px 12px;background:#f8fafc;border-left:3px solid #cbd5e1;white-space:pre-wrap">${escapeHtml(comment.body)}</blockquote>`,
    url,
  );

  const text = [
    `New reply on ticket #${ticket.ticket_number}: ${ticket.title}`,
    `${comment.authorName} (${roleTag}) wrote:`,
    '',
    comment.body,
    '',
    `View ticket: ${url}`,
  ].join('\n');

  return { to: recipientEmails, subject, html, text };
}

export async function sendEmail(
  message: EmailMessage,
): Promise<{
  ok: boolean;
  mode: 'brevo' | 'brevo-smtp' | 'console' | 'skipped';
  error?: string;
}> {
  if (message.to.length === 0) {
    return { ok: true, mode: 'skipped' };
  }

  const apiKey = process.env.BREVO_API_KEY?.trim();
  const smtpKey = process.env.BREVO_SMTP_KEY?.trim();
  if (!apiKey && !smtpKey) {
    console.info('[KapyDesk email fallback]', {
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
    return { ok: true, mode: 'console' };
  }

  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || 'KapyDesk';
  if (!senderEmail) {
    console.error('[KapyDesk email error] Missing BREVO_SENDER_EMAIL');
    return {
      ok: false,
      mode: apiKey ? 'brevo' : 'brevo-smtp',
      error: 'Missing BREVO_SENDER_EMAIL',
    };
  }

  if (apiKey) {
    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: message.to.map((email) => ({ email })),
          subject: message.subject,
          htmlContent: message.html,
          textContent: message.text,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('[KapyDesk email error]', response.status, errorText);
        return {
          ok: false,
          mode: 'brevo',
          error: `Brevo HTTP ${response.status}`,
        };
      }

      return { ok: true, mode: 'brevo' };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown email error';
      console.error('[KapyDesk email error]', error);
      return { ok: false, mode: 'brevo', error };
    }
  }

  const host = process.env.BREVO_SMTP_HOST?.trim() || 'smtp-relay.brevo.com';
  const port = Number.parseInt(process.env.BREVO_SMTP_PORT?.trim() || '587', 10);
  const user = process.env.BREVO_SMTP_USER?.trim();
  if (!user) {
    console.error('[KapyDesk email error] Missing BREVO_SMTP_USER');
    return {
      ok: false,
      mode: 'brevo-smtp',
      error: 'Missing BREVO_SMTP_USER',
    };
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('[KapyDesk email error] Invalid BREVO_SMTP_PORT');
    return {
      ok: false,
      mode: 'brevo-smtp',
      error: 'Invalid BREVO_SMTP_PORT',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass: smtpKey },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
    await transporter.sendMail({
      from: { name: senderName, address: senderEmail },
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { ok: true, mode: 'brevo-smtp' };
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Unknown SMTP error';
    console.error('[KapyDesk email error]', error);
    return { ok: false, mode: 'brevo-smtp', error };
  }
}
