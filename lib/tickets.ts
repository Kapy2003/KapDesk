export const TICKET_STATUSES = [
  'open',
  'in_progress',
  'resolved',
  'closed',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_CATEGORIES = [
  'bug',
  'billing',
  'account',
  'feature',
  'other',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export type UserRole = 'user' | 'admin';

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export const CATEGORY_LABELS: Record<TicketCategory, string> = {
  bug: 'Bug',
  billing: 'Billing',
  account: 'Account',
  feature: 'Feature Request',
  other: 'Other',
};

export const STATUS_BADGE: Record<TicketStatus, string> = {
  open: 'bg-blue-50 text-blue-700 ring-blue-200',
  in_progress: 'bg-amber-50 text-amber-800 ring-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  closed: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export const PRIORITY_BADGE: Record<TicketPriority, string> = {
  low: 'bg-slate-100 text-slate-600 ring-slate-200',
  medium: 'bg-sky-50 text-sky-700 ring-sky-200',
  high: 'bg-orange-50 text-orange-700 ring-orange-200',
  urgent: 'bg-red-50 text-red-700 ring-red-200',
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function isTicketStatus(value: string): value is TicketStatus {
  return (TICKET_STATUSES as readonly string[]).includes(value);
}

export function isTicketPriority(value: string): value is TicketPriority {
  return (TICKET_PRIORITIES as readonly string[]).includes(value);
}

export function isTicketCategory(value: string): value is TicketCategory {
  return (TICKET_CATEGORIES as readonly string[]).includes(value);
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface NewTicketInput {
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
}

export function validateTicketInput(raw: {
  title?: unknown;
  description?: unknown;
  category?: unknown;
  priority?: unknown;
}): ValidationResult<NewTicketInput> {
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const description =
    typeof raw.description === 'string' ? raw.description.trim() : '';
  const category = typeof raw.category === 'string' ? raw.category : '';
  const priority = typeof raw.priority === 'string' ? raw.priority : '';

  if (title.length < 3 || title.length > 160) {
    return { ok: false, error: 'Title must be between 3 and 160 characters.' };
  }
  if (description.length < 10 || description.length > 5000) {
    return {
      ok: false,
      error: 'Description must be between 10 and 5000 characters.',
    };
  }
  if (!isTicketCategory(category)) {
    return { ok: false, error: 'Please select a valid category.' };
  }
  if (!isTicketPriority(priority)) {
    return { ok: false, error: 'Please select a valid priority.' };
  }
  return { ok: true, data: { title, description, category, priority } };
}

export function validateCommentInput(
  rawBody: unknown,
): ValidationResult<string> {
  const body = typeof rawBody === 'string' ? rawBody.trim() : '';
  if (body.length < 1 || body.length > 4000) {
    return { ok: false, error: 'Reply must be between 1 and 4000 characters.' };
  }
  return { ok: true, data: body };
}

export function canUserChangeStatus(
  current: TicketStatus,
  next: TicketStatus,
): boolean {
  if (current === next) return false;
  if (next === 'closed') return true;
  if (next === 'open' && (current === 'resolved' || current === 'closed')) {
    return true;
  }
  return false;
}

export interface TicketFilters {
  q: string;
  ticketNumber: number | null;
  status: TicketStatus | '';
  priority: TicketPriority | '';
  category: TicketCategory | '';
}

function firstParam(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
}

export function parseTicketFilters(
  params: Record<string, string | string[] | undefined>,
): TicketFilters {
  const rawQ = firstParam(params.q).trim().slice(0, 80);
  // Strip PostgREST filter delimiters so .or()/.ilike() queries stay well-formed.
  const q = rawQ.replace(/[,()*%\\"]/g, ' ').replace(/\s+/g, ' ').trim();
  const numMatch = q.match(/^#?(\d+)$/);
  const ticketNumber = numMatch ? Number.parseInt(numMatch[1], 10) : null;

  const rawStatus = firstParam(params.status);
  const rawPriority = firstParam(params.priority);
  const rawCategory = firstParam(params.category);

  return {
    q,
    ticketNumber:
      ticketNumber !== null && Number.isSafeInteger(ticketNumber)
        ? ticketNumber
        : null,
    status: isTicketStatus(rawStatus) ? rawStatus : '',
    priority: isTicketPriority(rawPriority) ? rawPriority : '',
    category: isTicketCategory(rawCategory) ? rawCategory : '',
  };
}

export interface TicketKpis {
  total: number;
  open: number;
  in_progress: number;
  resolved: number;
  closed: number;
  urgentOpen: number;
}

export function summarizeKpis(
  rows: ReadonlyArray<{ status: TicketStatus; priority: TicketPriority }>,
): TicketKpis {
  const kpis: TicketKpis = {
    total: rows.length,
    open: 0,
    in_progress: 0,
    resolved: 0,
    closed: 0,
    urgentOpen: 0,
  };
  for (const row of rows) {
    kpis[row.status] += 1;
    if (row.priority === 'urgent' && row.status !== 'closed') {
      kpis.urgentOpen += 1;
    }
  }
  return kpis;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}
