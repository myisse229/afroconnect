-- Run once as the database owner against the existing AFROCONNECT database.
-- Create the password interactively afterwards with: \password afroconnect_mcp_ro
-- Do not put a real password in this file, GitHub, or a chat message.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'afroconnect_mcp_ro') THEN
    CREATE ROLE afroconnect_mcp_ro LOGIN;
  END IF;
END
$$;

-- Keep the role unprivileged even if it was created manually beforehand.
ALTER ROLE afroconnect_mcp_ro
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
ALTER ROLE afroconnect_mcp_ro SET default_transaction_read_only = on;

DO $$
BEGIN
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO afroconnect_mcp_ro',
    current_database()
  );
END
$$;

GRANT USAGE ON SCHEMA public TO afroconnect_mcp_ro;
GRANT SELECT ON TABLE
  public.plans,
  public.resellers,
  public.routers,
  public.router_sessions,
  public.tickets
TO afroconnect_mcp_ro;

-- Confirm the role cannot write before using it in the MCP service:
-- SET ROLE afroconnect_mcp_ro;
-- BEGIN;
-- INSERT INTO public.plans (plan_code, name, price_minor, currency)
-- VALUES ('MCP_WRITE_TEST', 'Must fail', 1, 'XOF');
-- ROLLBACK;
-- The INSERT must be rejected. Do not remove the read-only role setting.
