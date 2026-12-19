DO $migration$
DECLARE
  has_rows BOOLEAN;
BEGIN
  IF to_regclass('public.email_verifications') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.email_verifications)' INTO has_rows;
    IF has_rows THEN
      RAISE EXCEPTION 'email_verifications contiene registros; confirma antes de eliminarlos';
    END IF;
  END IF;
END
$migration$;

DROP TABLE IF EXISTS public.email_verifications;

ALTER TABLE IF EXISTS public.orders
  DROP COLUMN IF EXISTS gift_email_verified_at;
