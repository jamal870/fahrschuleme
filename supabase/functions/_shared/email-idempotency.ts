// Reine Entscheidungslogik für die Mail-Idempotenz (keine Deno-/Remote-Importe,
// damit sie isoliert mit Node getestet werden kann).

export const IN_FLIGHT_WINDOW_MS = 2 * 60 * 60 * 1000

export interface EmailLogRow {
  message_id: string | null
  template_name?: string | null
  recipient_email?: string | null
  status: string
  created_at: string
  metadata?: Record<string, unknown> | null
}

export function normalizeRecipient(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

export function maskEmail(value: string | null | undefined): string {
  const v = normalizeRecipient(value)
  const at = v.indexOf('@')
  if (at < 1) return '***'
  return `${v[0]}***${v.slice(at)}`
}

// rows: pending-Zeilen mit passendem idempotency_key PLUS alle Log-Zeilen
// (beliebiger Status) zu deren message_ids. Duplikat, wenn für eine passende
// pending-Zeile (gleiches Template, gleicher Empfänger) eine sent-Zeile
// existiert, oder sie jünger als 2 h ist und weder dlq noch failed vorliegt.
export function isDuplicateSend(
  rows: EmailLogRow[],
  opts: {
    idempotencyKey: string
    templateName: string
    recipient: string
    now?: number
    windowMs?: number
  },
): boolean {
  const now = opts.now ?? Date.now()
  const windowMs = opts.windowMs ?? IN_FLIGHT_WINDOW_MS
  const recipient = normalizeRecipient(opts.recipient)

  const pendings = rows.filter(
    (r) =>
      r.status === 'pending' &&
      !!r.message_id &&
      r.template_name === opts.templateName &&
      normalizeRecipient(r.recipient_email) === recipient &&
      r.metadata?.idempotency_key === opts.idempotencyKey,
  )

  for (const p of pendings) {
    const same = rows.filter((r) => r.message_id === p.message_id)
    if (same.some((r) => r.status === 'sent')) return true
    const failedOrDlq = same.some(
      (r) => r.status === 'dlq' || r.status === 'failed',
    )
    const age = now - new Date(p.created_at).getTime()
    if (!failedOrDlq && age >= 0 && age < windowMs) return true
  }
  return false
}
