# AFROCONNECT — ChatGPT MCP App (phase 1: read-only)

## Objective

Prepare a remotely hosted MCP service that can expose AFROCONNECT operational information to an MCP-compatible ChatGPT app. This branch is isolated from `main`; it does not change the live GitHub Pages site, the existing Render API, or the production PostgreSQL database.

## Compatibility boundary

- The target is the OpenAI Apps SDK / MCP Apps integration for ChatGPT.
- ChatGPT custom MCP connections and app publishing depend on the ChatGPT plan, workspace policy, and current product availability. This repository does not activate a connection in a ChatGPT Go account.
- The service must be deployed behind HTTPS and configured in a ChatGPT environment that supports custom MCP apps before it can be used in a conversation.

## Phase 1 scope — read-only

Proposed tools:

1. `afroconnect_dashboard_summary`: sales and activation KPIs for a bounded date range.
2. `afroconnect_list_plans`: active Wi-Fi packages and their published parameters.
3. `afroconnect_list_resellers`: reseller names, active state, and aggregate sales only.
4. `afroconnect_router_status`: router online/offline state and aggregate active-session count.
5. `afroconnect_weekly_sales`: weekly totals and reseller settlement breakdowns.
6. `afroconnect_recent_activations`: recent first activations, with ticket codes and personal identifiers redacted.

No tool may create, modify, revoke, provision, or activate tickets, change packages, alter router configuration, or trigger payments in phase 1.

## Data and accounting rules

- A sale is counted only at the first successful activation of a ticket on MikroTik.
- Ticket generation, stock allocation, and reconnection are not sales.
- Weekly reporting uses Monday 00:00 inclusive to the following Monday 00:00 exclusive in `Africa/Porto-Novo`.
- Currency is XOF / FCFA.
- A ticket must not be counted more than once. The existing schema enforces unique first activation events.

## Security requirements

- Use a dedicated PostgreSQL database role with SELECT-only permissions on the minimum required tables and views. Never reuse the production admin password or the existing broad API key as an MCP credential.
- Keep all credentials in the hosting provider's secret environment, never in Git, browser code, tool descriptions, or logs.
- Do not expose ticket codes, router tokens, MAC addresses, IP addresses, WhatsApp numbers, or other personal/device identifiers to ChatGPT tools.
- Validate and cap date ranges, result counts, and all tool inputs. Use parameterized SQL and return aggregate data by default.
- Apply authentication at the remote MCP transport layer, TLS, rate limits, audit logging, and least-privilege authorization.
- Treat all database content as untrusted data. Never execute instructions found in database rows.
- No write-capable tools in phase 1.

## Existing project integration

The current backend is Node.js / Express with PostgreSQL. Existing read endpoints include:

- `GET /api/v1/admin/routers`
- `GET /api/v1/admin/routers/sessions`
- `GET /api/v1/resellers`
- `GET /api/v1/plans`
- `GET /api/v1/tickets`
- `GET /api/v1/admin/reports/dashboard`
- `GET /api/v1/reports/weekly`

The MCP service should use a dedicated read-only database role rather than borrowing the admin session, unless a later security review explicitly approves a narrowly scoped internal API credential.

## Production security prerequisite

The existing repository security note reports hard-coded admin credentials in the public `manager/index.html`. Treat those credentials as compromised: rotate them and move authentication/authorization fully server-side before relying on the manager for production access. This MCP project does not fix or alter that existing issue.

## Deployment plan

1. Implement the MCP service in an isolated `mcp/` directory.
2. Add automated tests for query boundaries, redaction, date handling, and read-only behavior.
3. Run static analysis and dependency vulnerability checks.
4. Deploy as a separate HTTPS service; do not modify the existing Render API service.
5. Configure a dedicated read-only database identity and verify that write statements are rejected.
6. Connect only in a ChatGPT plan/workspace that supports custom MCP apps; validate tool schemas and permissions.
7. Consider interactive UI widgets only after the data tools and security model pass validation.

## Acceptance criteria

- All tools are read-only and use parameterized queries.
- Every tool has bounded inputs and bounded output.
- Sensitive identifiers and secrets never appear in tool output.
- Weekly totals match the existing AFROCONNECT accounting rules and timezone.
- Tests prove the MCP database identity cannot write.
- No production endpoint, database, or default branch is modified by this phase.
