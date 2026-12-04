-- Stored PayMongo messages no longer keep the payer's details (name, email, phone, address, card digits): the app
-- never reads them, and an account that deletes itself must not live on in there. New messages are cleaned before
-- they're stored (src/lib/paymongo.ts, withoutPersonalDetails: the same field names); this cleans the older ones.
CREATE OR REPLACE FUNCTION pg_temp.without_personal_details(v jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  IF jsonb_typeof(v) = 'object' THEN
    RETURN (
      SELECT coalesce(jsonb_object_agg(e.key, pg_temp.without_personal_details(e.value)), '{}'::jsonb)
      FROM jsonb_each(v) AS e
      WHERE e.key <> ALL (ARRAY['address', 'billing', 'customer', 'customer_email', 'email', 'last4', 'phone', 'shipping'])
    );
  ELSIF jsonb_typeof(v) = 'array' THEN
    RETURN (
      SELECT coalesce(jsonb_agg(pg_temp.without_personal_details(a.value) ORDER BY a.n), '[]'::jsonb)
      FROM jsonb_array_elements(v) WITH ORDINALITY AS a(value, n)
    );
  END IF;
  RETURN v;
END
$$;

UPDATE "webhook_events" SET "payload" = pg_temp.without_personal_details("payload");
