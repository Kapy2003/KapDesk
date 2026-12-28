import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildNewReplyEmail,
  buildTicketCreatedAdminEmail,
  buildTicketCreatedUserEmail,
  buildTicketUpdatedEmail,
  escapeHtml,
  parseAdminEmails,
  sendEmail,
} from '../lib/email.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../lib/session.ts';
import {
  canUserChangeStatus,
  isValidUuid,
  parseTicketFilters,
  summarizeKpis,
  validateCommentInput,
  validateTicketInput,
} from '../lib/tickets.ts';

const SAMPLE_UUID = '550e8400-e29b-41d4-a716-446655440000';
const APP_URL = 'https://kapydesk.example.com';

test('isValidUuid validates UUID strings', () => {
  assert.equal(isValidUuid(SAMPLE_UUID), true);
  assert.equal(isValidUuid(SAMPLE_UUID.toUpperCase()), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.equal(isValidUuid('1001'), false);
});

test('validateTicketInput trims and checks bounds & allowlists', () => {
  const valid = validateTicketInput({
    title: '  Login page broken  ',
    description: '  Clicking sign in returns HTTP 500 on Chrome.  ',
    category: 'bug',
    priority: 'urgent',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.title, 'Login page broken');
    assert.equal(valid.data.priority, 'urgent');
  }

  assert.equal(
    validateTicketInput({
      title: 'Hi',
      description: 'Valid description text.',
      category: 'bug',
      priority: 'low',
    }).ok,
    false,
  );
  assert.equal(
    validateTicketInput({
      title: 'Valid title',
      description: 'short',
      category: 'bug',
      priority: 'low',
    }).ok,
    false,
  );
  assert.equal(
    validateTicketInput({
      title: 'Valid title',
      description: 'Valid description text.',
      category: 'invalid',
      priority: 'low',
    }).ok,
    false,
  );
  assert.equal(
    validateTicketInput({
      title: 'Valid title',
      description: 'Valid description text.',
      category: 'other',
      priority: 'critical',
    }).ok,
    false,
  );
});

test('validateCommentInput rejects empty and oversized text', () => {
  assert.equal(validateCommentInput('   ').ok, false);
  assert.equal(validateCommentInput('a'.repeat(4001)).ok, false);
  const ok = validateCommentInput('  Thanks, checking now!  ');
  assert.deepEqual(ok, { ok: true, data: 'Thanks, checking now!' });
});

test('canUserChangeStatus enforces close/reopen rules', () => {
  assert.equal(canUserChangeStatus('open', 'closed'), true);
  assert.equal(canUserChangeStatus('in_progress', 'closed'), true);
  assert.equal(canUserChangeStatus('resolved', 'closed'), true);
  assert.equal(canUserChangeStatus('resolved', 'open'), true);
  assert.equal(canUserChangeStatus('closed', 'open'), true);

  assert.equal(canUserChangeStatus('closed', 'closed'), false);
  assert.equal(canUserChangeStatus('open', 'in_progress'), false);
  assert.equal(canUserChangeStatus('open', 'resolved'), false);
  assert.equal(canUserChangeStatus('closed', 'in_progress'), false);
});

test('parseTicketFilters sanitizes search query and enums', () => {
  const filters = parseTicketFilters({
    q: '  login,(test)%*  ',
    status: 'in_progress',
    priority: 'bogus',
    category: ['billing', 'bug'],
  });
  assert.deepEqual(filters, {
    q: 'login test',
    ticketNumber: null,
    status: 'in_progress',
    priority: '',
    category: 'billing',
  });

  const numFilter = parseTicketFilters({ q: '#1004' });
  assert.equal(numFilter.ticketNumber, 1004);
});

test('summarizeKpis aggregates statuses and urgent open count', () => {
  const kpis = summarizeKpis([
    { status: 'open', priority: 'urgent' },
    { status: 'in_progress', priority: 'high' },
    { status: 'resolved', priority: 'urgent' },
    { status: 'closed', priority: 'urgent' },
  ]);
  assert.deepEqual(kpis, {
    total: 4,
    open: 1,
    in_progress: 1,
    resolved: 1,
    closed: 1,
    urgentOpen: 2,
  });
});

test('password hashing verifies matches and rejects tampering', () => {
  const hashed = hashPassword('correct-horse-battery');
  assert.equal(verifyPassword('correct-horse-battery', hashed), true);
  assert.equal(verifyPassword('wrong-password', hashed), false);
  assert.equal(verifyPassword('correct-horse-battery', 'bad-format'), false);
});

test('session tokens verify valid signatures and reject tampering/expiry', () => {
  const secret = 'test-secret-key-at-least-16-chars';
  const token = signSessionToken(SAMPLE_UUID, 'admin', secret, 1000);
  const payload = verifySessionToken(token, secret, 1005);
  assert.deepEqual(payload, {
    sub: SAMPLE_UUID,
    role: 'admin',
    exp: 1000 + 60 * 60 * 24 * 7,
  });

  assert.equal(verifySessionToken(token, 'different-secret-key', 1005), null);
  assert.equal(
    verifySessionToken(`${token}x`, secret, 1005),
    null,
  );
  assert.equal(
    verifySessionToken(token, secret, 1000 + 60 * 60 * 24 * 7),
    null,
  );
  assert.equal(verifySessionToken('malformed', secret, 1005), null);
});

test('escapeHtml and parseAdminEmails handle edge cases', () => {
  assert.equal(
    escapeHtml(`<script>alert("x&y'z")</script>`),
    '&lt;script&gt;alert(&quot;x&amp;y&#39;z&quot;)&lt;/script&gt;',
  );
  assert.deepEqual(parseAdminEmails(undefined), []);
  assert.deepEqual(
    parseAdminEmails(' admin1@x.com , invalid, , admin2@y.org '),
    ['admin1@x.com', 'admin2@y.org'],
  );
});

test('email builders escape HTML and include ticket number and link', () => {
  const ticket = {
    id: SAMPLE_UUID,
    ticket_number: 1007,
    title: '<img src=x onerror=alert(1)> Billing',
    description: 'Charged twice <script>bad()</script>',
    category: 'billing' as const,
    priority: 'high' as const,
    status: 'open' as const,
  };

  const userMsg = buildTicketCreatedUserEmail(ticket, 'u@x.com', APP_URL);
  assert.match(userMsg.subject, /#1007/);
  assert.equal(userMsg.html.includes('<script>'), false);
  assert.equal(userMsg.html.includes('<img '), false);
  assert.equal(userMsg.html.includes(`${APP_URL}/tickets/${SAMPLE_UUID}`), true);

  const adminMsg = buildTicketCreatedAdminEmail(
    ticket,
    'u@x.com',
    ['ops@x.com'],
    APP_URL,
  );
  assert.deepEqual(adminMsg.to, ['ops@x.com']);
  assert.match(adminMsg.subject, /High/);

  const updateMsg = buildTicketUpdatedEmail(
    ticket,
    {
      oldStatus: 'open',
      newStatus: 'in_progress',
      oldPriority: 'high',
      newPriority: 'urgent',
    },
    'u@x.com',
    APP_URL,
  );
  assert.match(updateMsg.text, /Open -> In Progress/);
  assert.match(updateMsg.text, /High -> Urgent/);

  const replyMsg = buildNewReplyEmail(
    ticket,
    { authorName: '<b>Admin</b>', authorRole: 'admin', body: 'On it <now>!' },
    ['u@x.com'],
    APP_URL,
  );
  assert.equal(replyMsg.html.includes('<b>Admin</b>'), false);
  assert.equal(replyMsg.html.includes('&lt;now&gt;'), true);
  assert.match(replyMsg.text, /\(Support\)/);
});

test('sendEmail handles console fallback, validation, and Brevo v3 payload', async () => {
  const prevKey = process.env.BREVO_API_KEY;
  const prevSmtpKey = process.env.BREVO_SMTP_KEY;
  const prevSmtpUser = process.env.BREVO_SMTP_USER;
  const prevSmtpPort = process.env.BREVO_SMTP_PORT;
  const prevSender = process.env.BREVO_SENDER_EMAIL;
  const prevFetch = globalThis.fetch;
  try {
    delete process.env.BREVO_API_KEY;
    delete process.env.BREVO_SMTP_KEY;
    const fallback = await sendEmail({
      to: ['u@x.com'],
      subject: 'Hi',
      html: '<p>Hi</p>',
      text: 'Hi',
    });
    assert.deepEqual(fallback, { ok: true, mode: 'console' });

    process.env.BREVO_API_KEY = 'xkeysib-test';
    delete process.env.BREVO_SENDER_EMAIL;
    const missingSender = await sendEmail({
      to: ['u@x.com'],
      subject: 'Hi',
      html: '<p>Hi</p>',
      text: 'Hi',
    });
    assert.equal(missingSender.ok, false);

    process.env.BREVO_SENDER_EMAIL = 'sender@x.com';
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};
    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = init?.headers as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response('{}', { status: 201 });
    };

    const res = await sendEmail({
      to: ['a@x.com', 'b@x.com'],
      subject: 'Ticket #1',
      html: '<p>Body</p>',
      text: 'Body',
    });
    assert.deepEqual(res, { ok: true, mode: 'brevo' });
    assert.equal(capturedUrl, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(capturedHeaders['api-key'], 'xkeysib-test');
    assert.deepEqual(capturedBody.sender, {
      name: 'KapyDesk',
      email: 'sender@x.com',
    });
    assert.deepEqual(capturedBody.to, [
      { email: 'a@x.com' },
      { email: 'b@x.com' },
    ]);
    assert.equal(capturedBody.htmlContent, '<p>Body</p>');
    assert.equal(capturedBody.textContent, 'Body');

    delete process.env.BREVO_API_KEY;
    process.env.BREVO_SMTP_KEY = 'xsmtpsib-test';
    delete process.env.BREVO_SMTP_USER;
    const missingUser = await sendEmail({
      to: ['u@x.com'],
      subject: 'Hi',
      html: '<p>Hi</p>',
      text: 'Hi',
    });
    assert.deepEqual(missingUser, {
      ok: false,
      mode: 'brevo-smtp',
      error: 'Missing BREVO_SMTP_USER',
    });

    process.env.BREVO_SMTP_USER = 'user@smtp-brevo.com';
    process.env.BREVO_SMTP_PORT = '99999';
    const badPort = await sendEmail({
      to: ['u@x.com'],
      subject: 'Hi',
      html: '<p>Hi</p>',
      text: 'Hi',
    });
    assert.deepEqual(badPort, {
      ok: false,
      mode: 'brevo-smtp',
      error: 'Invalid BREVO_SMTP_PORT',
    });
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.BREVO_API_KEY;
    else process.env.BREVO_API_KEY = prevKey;
    if (prevSmtpKey === undefined) delete process.env.BREVO_SMTP_KEY;
    else process.env.BREVO_SMTP_KEY = prevSmtpKey;
    if (prevSmtpUser === undefined) delete process.env.BREVO_SMTP_USER;
    else process.env.BREVO_SMTP_USER = prevSmtpUser;
    if (prevSmtpPort === undefined) delete process.env.BREVO_SMTP_PORT;
    else process.env.BREVO_SMTP_PORT = prevSmtpPort;
    if (prevSender === undefined) delete process.env.BREVO_SENDER_EMAIL;
    else process.env.BREVO_SENDER_EMAIL = prevSender;
  }
});
