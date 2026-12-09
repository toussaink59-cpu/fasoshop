-- =====================================================
-- Migration 044 — fenêtres de rate-limit PostgreSQL
--
-- Utilisée uniquement lorsque RATE_LIMIT_STORAGE=postgres
-- est explicitement activé sur une Preview isolée.
-- Production continue d'utiliser Upstash Redis.
-- Les clés métier/IP sont stockées sous forme SHA-256.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.api_rate_limit_windows (
  bucket_key TEXT PRIMARY KEY CHECK (length(bucket_key) = 64),
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  window_expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limit_windows_expires_at
  ON public.api_rate_limit_windows (window_expires_at);
