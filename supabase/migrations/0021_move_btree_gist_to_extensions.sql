-- 0021_move_btree_gist_to_extensions.sql
-- Keep third-party extensions out of the exposed public schema. Existing
-- exclusion constraints retain their operator-class dependencies by OID.

CREATE SCHEMA IF NOT EXISTS extensions;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_extension e
    JOIN pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'btree_gist'
      AND n.nspname = 'public'
  ) THEN
    ALTER EXTENSION btree_gist SET SCHEMA extensions;
  END IF;
END;
$$;
