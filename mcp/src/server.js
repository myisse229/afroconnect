import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import pg from 'pg';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const { Pool } = pg;
const PORT = Number(process.env.PORT || 8080);
const DATABASE_URL = process.env.DATABASE_URL;
const MCP_BEARER_TOKEN = process.env.MCP_BEARER_TOKEN;
const BUSINESS_TIMEZONE = process.env.BUSINESS_TIMEZONE || 'Africa/Porto-Novo';
const MCP_PUBLIC_HOST = process.env.MCP_PUBLIC_HOST;

if (!DATABASE_URL || !MCP_BEARER_TOKEN || MCP_BEARER_TOKEN.length < 40 || !MCP_PUBLIC_HOST) {
  console.error('Required configuration missing: DATABASE_URL, MCP_BEARER_TOKEN (40+ chars), MCP_PUBLIC_HOST.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000,
  // Defense in depth. The database role itself must also be SELECT-only.
  options: '-c default_transaction_read_only=on'
});

function safeTokenEqual(received, expected) {
  if (typeof received !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireMcpToken(req, res, next) {
  const header = req.get('authorization') || '';
  const match = /^Bearer (.+)$/i.exec(header);
  if (!match || !safeTokenEqual(match[1], MCP_BEARER_TOKEN)) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

async function readOnlyQuery(text, values = []) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const result = await client.query(text, values);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    throw error;
  } finally {
    client.release();
  }
}

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.');
const dateRangeSchema = z.object({
  startDate: dateSchema.optional().describe('Inclusive local business date, YYYY-MM-DD.'),
  endDate: dateSchema.optional().describe('Exclusive local business date, YYYY-MM-DD.'),
}).strict();

function validateDateRange(startDate, endDate, maxDays = 93) {
  if (!startDate || !endDate) throw new Error('Both startDate and endDate are required.');
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
      start.toISOString().slice(0, 10) !== startDate ||
      end.toISOString().slice(0, 10) !== endDate ||
      end <= start || (end - start) / 86400000 > maxDays) {
    throw new Error(`Invalid date range. Use valid dates, endDate after startDate, maximum ${maxDays} days.`);
  }
}

function textResult(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

function buildServer() {
  const server = new McpServer({
    name: 'afroconnect-readonly',
    version: '0.1.0'
  });

  server.registerTool(
    'afroconnect_dashboard_summary',
    {
      title: 'AFROCONNECT sales summary',
      description: 'Read-only sales totals and first ticket activations for a bounded date range. A sale is counted only on first successful activation. Amounts are ticket face values in XOF, not confirmed Mobile Money receipts. Dates use Africa/Porto-Novo.',
      inputSchema: dateRangeSchema
    },
    async ({ startDate, endDate }) => {
      try {
        if (startDate || endDate) validateDateRange(startDate, endDate, 93);
        const result = await readOnlyQuery(
          `WITH local_bounds AS (
             SELECT
               COALESCE($1::date, (now() AT TIME ZONE $3)::date - 29)::timestamp AT TIME ZONE $3 AS start_at,
               COALESCE($2::date, (now() AT TIME ZONE $3)::date + 1)::timestamp AT TIME ZONE $3 AS end_at
           )
           SELECT COUNT(t.id)::int AS activation_count,
                  COALESCE(SUM(t.price_minor_snapshot), 0)::bigint AS estimated_sales_xof_minor,
                  COUNT(DISTINCT t.reseller_id)::int AS resellers_with_sales
           FROM tickets t CROSS JOIN local_bounds b
           WHERE t.first_activated_at >= b.start_at AND t.first_activated_at < b.end_at`,
          [startDate || null, endDate || null, BUSINESS_TIMEZONE]
        );
        return textResult({
          timezone: BUSINESS_TIMEZONE,
          period: { startDate: startDate || '30 derniers jours locaux', endDateExclusive: endDate || 'demain local' },
          accountingNote: 'Valeur faciale des tickets activés pour la première fois ; ce montant ne prouve pas l’encaissement effectif d’un paiement.',
          summary: result.rows[0]
        });
      } catch (error) {
        return { ...textResult({ error: error.message }), isError: true };
      }
    }
  );

  server.registerTool(
    'afroconnect_list_plans',
    {
      title: 'AFROCONNECT packages',
      description: 'List published Wi-Fi packages and their prices. Read-only; does not change packages.',
      inputSchema: z.object({}).strict()
    },
    async () => {
      const result = await readOnlyQuery(
        `SELECT plan_code, name, price_minor, currency
         FROM plans ORDER BY price_minor, name LIMIT 100`
      );
      return textResult({ count: result.rowCount, plans: result.rows });
    }
  );

  server.registerTool(
    'afroconnect_reseller_performance',
    {
      title: 'AFROCONNECT reseller performance',
      description: 'List reseller names and first-activation sales aggregates. Personal contact numbers and ticket codes are never returned.',
      inputSchema: dateRangeSchema
    },
    async ({ startDate, endDate }) => {
      try {
        if (startDate || endDate) validateDateRange(startDate, endDate, 93);
        const result = await readOnlyQuery(
          `WITH local_bounds AS (
             SELECT
               COALESCE($1::date, (now() AT TIME ZONE $3)::date - 29)::timestamp AT TIME ZONE $3 AS start_at,
               COALESCE($2::date, (now() AT TIME ZONE $3)::date + 1)::timestamp AT TIME ZONE $3 AS end_at
           )
           SELECT r.reseller_code, r.display_name, r.active,
                  COUNT(t.id)::int AS activated_tickets,
                  COALESCE(SUM(t.price_minor_snapshot), 0)::bigint AS estimated_sales_xof_minor,
                  FLOOR(COALESCE(SUM(t.price_minor_snapshot), 0) * 0.10)::bigint AS commission_xof_minor
           FROM resellers r
           LEFT JOIN tickets t ON t.reseller_id = r.id
             AND t.first_activated_at >= (SELECT start_at FROM local_bounds)
             AND t.first_activated_at < (SELECT end_at FROM local_bounds)
           GROUP BY r.id, r.reseller_code, r.display_name, r.active
           ORDER BY estimated_sales_xof_minor DESC, r.display_name
           LIMIT 200`,
          [startDate || null, endDate || null, BUSINESS_TIMEZONE]
        );
        return textResult({ timezone: BUSINESS_TIMEZONE, rows: result.rows });
      } catch (error) {
        return { ...textResult({ error: error.message }), isError: true };
      }
    }
  );

  server.registerTool(
    'afroconnect_router_status',
    {
      title: 'AFROCONNECT router status',
      description: 'Read router online/offline state and aggregate active session counts. Never returns IP addresses, MAC addresses, credentials or router tokens.',
      inputSchema: z.object({}).strict()
    },
    async () => {
      const result = await readOnlyQuery(
        `SELECT r.router_code, r.display_name, r.model, r.active,
                r.last_seen_at,
                CASE WHEN r.last_seen_at >= now() - interval '2 minutes'
                     THEN 'ONLINE' ELSE 'OFFLINE' END AS status,
                COUNT(s.id) FILTER (WHERE s.active = TRUE)::int AS active_sessions
         FROM routers r
         LEFT JOIN router_sessions s ON s.router_id = r.id
         GROUP BY r.id
         ORDER BY r.display_name
         LIMIT 100`
      );
      return textResult({ routers: result.rows });
    }
  );

  server.registerTool(
    'afroconnect_weekly_sales',
    {
      title: 'AFROCONNECT weekly settlement preview',
      description: 'Calculate first-activation sales by reseller for the Monday-to-Monday business week containing the requested local date. Commission is 10%; remittance is 90%. Preview only: does not create or mark a settlement as paid.',
      inputSchema: z.object({
        weekContaining: dateSchema.describe('Any local business date in the target week, YYYY-MM-DD.')
      }).strict()
    },
    async ({ weekContaining }) => {
      try {
        validateDateRange(weekContaining, new Date(new Date(weekContaining + 'T00:00:00Z').getTime() + 86400000).toISOString().slice(0, 10), 1);
        const result = await readOnlyQuery(
          `WITH bounds AS (
             SELECT date_trunc('week', $1::date::timestamp) AT TIME ZONE $2 AS start_at,
                    (date_trunc('week', $1::date::timestamp) + interval '1 week') AT TIME ZONE $2 AS end_at
           )
           SELECT r.reseller_code, r.display_name,
                  COUNT(t.id)::int AS activated_tickets,
                  COALESCE(SUM(t.price_minor_snapshot), 0)::bigint AS gross_sales_xof_minor,
                  FLOOR(COALESCE(SUM(t.price_minor_snapshot), 0) * 0.10)::bigint AS commission_xof_minor,
                  (COALESCE(SUM(t.price_minor_snapshot), 0) -
                   FLOOR(COALESCE(SUM(t.price_minor_snapshot), 0) * 0.10))::bigint AS remittance_xof_minor
           FROM resellers r
           LEFT JOIN tickets t ON t.reseller_id = r.id
             AND t.first_activated_at >= (SELECT start_at FROM bounds)
             AND t.first_activated_at < (SELECT end_at FROM bounds)
           GROUP BY r.id, r.reseller_code, r.display_name
           ORDER BY gross_sales_xof_minor DESC, r.display_name
           LIMIT 200`,
          [weekContaining, BUSINESS_TIMEZONE]
        );
        return textResult({ timezone: BUSINESS_TIMEZONE, weekContaining, commissionRate: 0.10, rows: result.rows });
      } catch (error) {
        return { ...textResult({ error: error.message }), isError: true };
      }
    }
  );

  return server;
}

const app = createMcpExpressApp({
  host: '0.0.0.0',
  allowedHosts: [MCP_PUBLIC_HOST]
});
app.disable('x-powered-by');
app.use(helmet());

app.get('/health', async (_req, res) => {
  try {
    await readOnlyQuery('SELECT 1');
    res.json({ status: 'ok', database: 'connected', mode: 'read-only' });
  } catch {
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

const mcpHandler = createMcpHandler(buildServer, { responseMode: 'json' });
const nodeHandler = toNodeHandler(mcpHandler);
app.all('/mcp', requireMcpToken, (req, res) => void nodeHandler(req, res, req.body));

const httpServer = app.listen(PORT, '0.0.0.0', () => {
  console.error(`AFROCONNECT read-only MCP listening on port ${PORT}`);
});

async function shutdown() {
  httpServer.close();
  await mcpHandler.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
