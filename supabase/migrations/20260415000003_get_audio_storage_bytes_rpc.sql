-- ============================================================
-- Migration: 20260415000003_get_audio_storage_bytes_rpc.sql
-- Purpose: Add storage usage aggregation RPC for admin/server checks
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_audio_storage_bytes()
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(file_size_bytes), 0)::BIGINT
  FROM public.audio_files;
$$;

REVOKE ALL ON FUNCTION public.get_audio_storage_bytes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_audio_storage_bytes() TO service_role;
