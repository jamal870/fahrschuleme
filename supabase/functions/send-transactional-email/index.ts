import * as React from 'npm:react@18.3.1'
import { renderAsync } from 'npm:@react-email/components@0.0.22'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { TEMPLATES } from '../_shared/transactional-email-templates/registry.ts'
import { isDuplicateSend, maskEmail } from '../_shared/email-idempotency.ts'

// Configuration — eigener Versand über Resend, keine Lovable-Abhängigkeit.
// Absenderdomain = die in Resend verifizierte Domain (DNS bei tajo.host.ch).
const SITE_NAME = "Fahrschule me"
const SENDER_DOMAIN = "drive-me.ch"
const FROM_DOMAIN = "drive-me.ch"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
}

// Generate a cryptographically random 32-byte hex token
function generateToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

// Auth note: this function uses verify_jwt = true in config.toml, so Supabase's
// gateway validates the caller's JWT (anon or service_role) before the request
// reaches this code. No in-function auth check is needed.

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !supabaseServiceKey) {
    console.error('Missing required environment variables')
    return new Response(
      JSON.stringify({ error: 'Server configuration error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  // Parse request body
  let templateName: string
  let recipientEmail: string
  let idempotencyKey: string
  let messageId: string
  let hasExplicitKey = false
  let templateData: Record<string, any> = {}
  try {
    const body = await req.json()
    templateName = body.templateName || body.template_name
    recipientEmail = body.recipientEmail || body.recipient_email
    messageId = crypto.randomUUID()
    idempotencyKey = body.idempotencyKey || body.idempotency_key || messageId
    hasExplicitKey = !!(body.idempotencyKey || body.idempotency_key)
    if (body.templateData && typeof body.templateData === 'object') {
      templateData = body.templateData
    }
  } catch {
    return new Response(
      JSON.stringify({ error: 'Invalid JSON in request body' }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  if (!templateName) {
    return new Response(
      JSON.stringify({ error: 'templateName is required' }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  // 1. Look up template from registry (early — needed to resolve recipient)
  const template = TEMPLATES[templateName]

  if (!template) {
    console.error('Template not found in registry', { templateName })
    return new Response(
      JSON.stringify({
        error: `Template '${templateName}' not found. Available: ${Object.keys(TEMPLATES).join(', ')}`,
      }),
      {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  // Resolve effective recipient: template-level `to` takes precedence over
  // the caller-provided recipientEmail. This allows notification templates
  // to always send to a fixed address (e.g., site owner from env var).
  let effectiveRecipient: string = template.to || recipientEmail

  if (!effectiveRecipient) {
    return new Response(
      JSON.stringify({
        error: 'recipientEmail is required (unless the template defines a fixed recipient)',
      }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  // Create Supabase client with service role (bypasses RLS)
  const supabase = createClient(supabaseUrl, supabaseServiceKey)

  // ---------------------------------------------------------------------
  // Authorization: prevent this endpoint from being used as an open relay.
  // Privileged callers (service role or admin users) may send any template
  // to any recipient. Public (anon) callers are limited to a small allowlist
  // and the recipient must be verifiable / fixed.
  // ---------------------------------------------------------------------
  const FIXED_ADMIN_RECIPIENT = 'info@l-me.ch'
  const callerToken = (req.headers.get('Authorization') || '')
    .replace(/^Bearer\s+/i, '')
    .trim()

  let privileged = callerToken !== '' && callerToken === supabaseServiceKey
  if (!privileged && callerToken) {
    const { data: userData } = await supabase.auth.getUser(callerToken)
    if (userData?.user) {
      const { data: roleRow } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userData.user.id)
        .eq('role', 'admin')
        .maybeSingle()
      privileged = !!roleRow
    }
  }

  if (!privileged) {
    const deny = (msg: string) =>
      new Response(JSON.stringify({ error: msg }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    if (
      templateName === 'booking-confirmation' ||
      templateName === 'fahrstunden-confirmation'
    ) {
      const bookingId = templateData?.bookingId
      if (
        typeof bookingId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)
      ) {
        return deny('Not allowed')
      }
      const { data: bookingRow } = await supabase
        .from('bookings')
        .select('email')
        .eq('id', bookingId)
        .maybeSingle()
      if (
        !bookingRow?.email ||
        bookingRow.email.toLowerCase() !== effectiveRecipient.toLowerCase()
      ) {
        return deny('Not allowed')
      }
    } else if (
      templateName === 'fahrlehrer-trial-admin' ||
      templateName === 'admin-booking-notification' ||
      templateName === 'waitlist-admin-notification'
    ) {
      // Internal notifications: recipient is never caller-controlled
      effectiveRecipient = template.to || FIXED_ADMIN_RECIPIENT
    } else if (templateName === 'fahrlehrer-trial-confirmation') {
      // Contact-form auto-reply: fixed content, only name fields are variable
    } else {
      return deny('Not allowed')
    }
  }


  // Idempotenz: gleicher expliziter Key + Template + Empfänger wird nicht erneut
  // eingereiht. Fail-open: bei Prüffehler wird normal versendet.
  if (hasExplicitKey) {
    try {
      const { data: pendingRows, error: idemError } = await supabase
        .from('email_send_log')
        .select('message_id, template_name, recipient_email, status, created_at, metadata')
        .eq('status', 'pending')
        .eq('template_name', templateName)
        .eq('metadata->>idempotency_key', idempotencyKey)
      if (idemError) {
        console.error('Idempotency check failed — sending normally', idemError)
      } else {
        const ids = (pendingRows || [])
          .map((r: { message_id: string | null }) => r.message_id)
          .filter((id: string | null): id is string => !!id)
        let allRows = pendingRows || []
        let lookupFailed = false
        if (ids.length > 0) {
          const { data: related, error: relError } = await supabase
            .from('email_send_log')
            .select('message_id, template_name, recipient_email, status, created_at, metadata')
            .in('message_id', ids)
          if (relError) {
            console.error('Idempotency status lookup failed — sending normally', relError)
            lookupFailed = true
          } else {
            allRows = [...allRows, ...(related || [])]
          }
        }
        if (
          !lookupFailed &&
          isDuplicateSend(allRows, {
            idempotencyKey,
            templateName,
            recipient: effectiveRecipient,
          })
        ) {
          console.log('Duplicate email request skipped', {
            idempotencyKey,
            templateName,
            recipient: maskEmail(effectiveRecipient),
          })
          return new Response(
            JSON.stringify({ success: true, queued: false, duplicate: true }),
            {
              status: 200,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
          )
        }
      }
    } catch (err) {
      console.error('Idempotency check threw — sending normally', err)
    }
  }

  // Load admin-editable email settings and merge into template data as `settings`
  const { data: emailSettings } = await supabase
    .from('email_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle()
  if (emailSettings) {
    templateData = { ...templateData, settings: emailSettings }
  }

  // 2. Check suppression list (fail-closed: if we can't verify, don't send)
  const { data: suppressed, error: suppressionError } = await supabase
    .from('suppressed_emails')
    .select('id')
    .eq('email', effectiveRecipient.toLowerCase())
    .maybeSingle()

  if (suppressionError) {
    console.error('Suppression check failed — refusing to send', {
      error: suppressionError,
      effectiveRecipient,
    })
    return new Response(
      JSON.stringify({ error: 'Failed to verify suppression status' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  if (suppressed) {
    // Log the suppressed attempt
    await supabase.from('email_send_log').insert({
      message_id: messageId,
      template_name: templateName,
      recipient_email: effectiveRecipient,
      status: 'suppressed',
    })

    console.log('Email suppressed', { effectiveRecipient, templateName })
    return new Response(
      JSON.stringify({ success: false, reason: 'email_suppressed' }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  // 3. Get or create unsubscribe token (one token per email address)
  const normalizedEmail = effectiveRecipient.toLowerCase()
  let unsubscribeToken: string

  // Check for existing token for this email
  const { data: existingToken, error: tokenLookupError } = await supabase
    .from('email_unsubscribe_tokens')
    .select('token, used_at')
    .eq('email', normalizedEmail)
    .maybeSingle()

  if (tokenLookupError) {
    console.error('Token lookup failed', {
      error: tokenLookupError,
      email: normalizedEmail,
    })
    await supabase.from('email_send_log').insert({
      message_id: messageId,
      template_name: templateName,
      recipient_email: effectiveRecipient,
      status: 'failed',
      error_message: 'Failed to look up unsubscribe token',
    })
    return new Response(
      JSON.stringify({ error: 'Failed to prepare email' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  if (existingToken && !existingToken.used_at) {
    // Reuse existing unused token
    unsubscribeToken = existingToken.token
  } else if (!existingToken) {
    // Create new token — upsert handles concurrent inserts gracefully
    unsubscribeToken = generateToken()
    const { error: tokenError } = await supabase
      .from('email_unsubscribe_tokens')
      .upsert(
        { token: unsubscribeToken, email: normalizedEmail },
        { onConflict: 'email', ignoreDuplicates: true }
      )

    if (tokenError) {
      console.error('Failed to create unsubscribe token', {
        error: tokenError,
      })
      await supabase.from('email_send_log').insert({
        message_id: messageId,
        template_name: templateName,
        recipient_email: effectiveRecipient,
        status: 'failed',
        error_message: 'Failed to create unsubscribe token',
      })
      return new Response(
        JSON.stringify({ error: 'Failed to prepare email' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // If another request raced us, our upsert was silently ignored.
    // Re-read to get the actual stored token.
    const { data: storedToken, error: reReadError } = await supabase
      .from('email_unsubscribe_tokens')
      .select('token')
      .eq('email', normalizedEmail)
      .maybeSingle()

    if (reReadError || !storedToken) {
      console.error('Failed to read back unsubscribe token after upsert', {
        error: reReadError,
        email: normalizedEmail,
      })
      await supabase.from('email_send_log').insert({
        message_id: messageId,
        template_name: templateName,
        recipient_email: effectiveRecipient,
        status: 'failed',
        error_message: 'Failed to confirm unsubscribe token storage',
      })
      return new Response(
        JSON.stringify({ error: 'Failed to prepare email' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }
    unsubscribeToken = storedToken.token
  } else {
    // Token exists but is already used — email should have been caught by suppression check above.
    // This is a safety fallback; log and skip sending.
    console.warn('Unsubscribe token already used but email not suppressed', {
      email: normalizedEmail,
    })
    await supabase.from('email_send_log').insert({
      message_id: messageId,
      template_name: templateName,
      recipient_email: effectiveRecipient,
      status: 'suppressed',
      error_message:
        'Unsubscribe token used but email missing from suppressed list',
    })
    return new Response(
      JSON.stringify({ success: false, reason: 'email_suppressed' }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  // 4. Render React Email template to HTML and plain text
  const html = await renderAsync(
    React.createElement(template.component, templateData)
  )
  const plainText = await renderAsync(
    React.createElement(template.component, templateData),
    { plainText: true }
  )

  // Resolve subject — supports static string or dynamic function
  const resolvedSubject =
    typeof template.subject === 'function'
      ? template.subject(templateData)
      : template.subject

  // 5. Enqueue the pre-rendered email for async processing by the dispatcher.
  // The dispatcher (process-email-queue) handles sending, retries, and rate-limit backoff.

  // Log pending BEFORE enqueue so we have a record even if enqueue crashes
  await supabase.from('email_send_log').insert({
    message_id: messageId,
    template_name: templateName,
    recipient_email: effectiveRecipient,
    status: 'pending',
    ...(hasExplicitKey ? { metadata: { idempotency_key: idempotencyKey } } : {}),
  })

  const fromName = emailSettings?.from_name || SITE_NAME
  const replyTo = emailSettings?.reply_to_email || undefined

  const { error: enqueueError } = await supabase.rpc('enqueue_email', {
    queue_name: 'transactional_emails',
    payload: {
      message_id: messageId,
      to: effectiveRecipient,
      from: `${fromName} <noreply@${FROM_DOMAIN}>`,
      reply_to: replyTo,
      sender_domain: SENDER_DOMAIN,
      subject: resolvedSubject,
      html,
      text: plainText,
      purpose: 'transactional',
      label: templateName,
      idempotency_key: idempotencyKey,
      unsubscribe_token: unsubscribeToken,
      queued_at: new Date().toISOString(),
    },
  })

  if (enqueueError) {
    console.error('Failed to enqueue email', {
      error: enqueueError,
      templateName,
      effectiveRecipient,
    })

    await supabase.from('email_send_log').insert({
      message_id: messageId,
      template_name: templateName,
      recipient_email: effectiveRecipient,
      status: 'failed',
      error_message: 'Failed to enqueue email',
    })

    return new Response(JSON.stringify({ error: 'Failed to enqueue email' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  console.log('Transactional email enqueued', { templateName, effectiveRecipient })

  // Dispatcher direkt anstossen. Auf self-hosted Stacks sind pg_cron/pg_net/Vault
  // nicht zwingend eingerichtet – ohne diesen Aufruf bliebe die Mail in der Queue.
  try {
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (serviceKey) {
      const dispatch = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/process-email-queue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Lovable-Context': 'cron',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        body: '{}',
      })
      if (!dispatch.ok) {
        console.error('Dispatcher-Aufruf fehlgeschlagen', dispatch.status, (await dispatch.text()).slice(0, 300))
      }
    }
  } catch (e) {
    console.error('Dispatcher-Aufruf fehlgeschlagen', e)
  }


  return new Response(
    JSON.stringify({ success: true, queued: true }),
    {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    }
  )
})
