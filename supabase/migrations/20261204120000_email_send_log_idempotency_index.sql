-- Beschleunigt die Idempotenz-Prüfung in send-transactional-email.
-- Nicht eindeutig; der Code funktioniert auch ohne diesen Index.
CREATE INDEX IF NOT EXISTS idx_email_send_log_idem
  ON public.email_send_log ((metadata->>'idempotency_key'))
  WHERE metadata ? 'idempotency_key';
