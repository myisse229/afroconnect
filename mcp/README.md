# AFROCONNECT — ChatGPT MCP integration (read-only phase 1)

This folder contains an isolated MCP service for AFROCONNECT. It is designed for an MCP-compatible ChatGPT app, using the official MCP TypeScript SDK v2 and Streamable HTTP.

## Current status

- [x] Isolated Git branch: `feat/afroconnect-chatgpt-mcp`
- [x] MCP server skeleton and bearer-token gate
- [x] Read-only PostgreSQL transaction guard
- [x] Five read-only tools
- [x] Token and date-range unit tests
- [x] PostgreSQL least-privilege role script
- [ ] CI run and dependency audit
- [ ] Production read-only database credentials
- [ ] Separate HTTPS deployment
- [ ] Connection test in a ChatGPT plan/workspace that supports custom MCP apps

No production service, database, or default-branch file is changed by this branch.

## Tools

| Tool | Purpose |
| --- | --- |
| `afroconnect_dashboard_summary` | First activations and estimated ticket face value |
| `afroconnect_list_plans` | Package names, codes and prices |
| `afroconnect_reseller_performance` | Reseller sales aggregates and 10% commission estimate |
| `afroconnect_router_status` | Router status and aggregate active session counts |
| `afroconnect_weekly_sales` | Monday-to-Monday settlement preview, 10% / 90% |

All tools are read-only. They never create tickets, activate tickets, change packages, modify router configuration, or initiate payments.

## Accounting and privacy

- Only a ticket's first successful activation counts as a sale.
- Reconnection and ticket generation are not sales.
- Weekly periods use Monday 00:00 inclusive to the next Monday 00:00 exclusive.
- Business timezone: `Africa/Porto-Novo`.
- Amounts are reported in XOF using the stored ticket price snapshot. They are estimated ticket face value, not proof of confirmed Mobile Money receipt.
- Ticket codes, IP addresses, MAC addresses, router tokens, WhatsApp numbers and database credentials are not exposed by MCP tools.

## Database access

Use a dedicated database role, not the existing admin credentials or the existing broad backend API key.

1. Review `sql/create_readonly_role.sql`.
2. Run it as the database owner against the existing database.
3. Set the role password interactively using psql's `\\password afroconnect_mcp_ro` command, or the database provider's secure credential interface.
4. Verify that an INSERT is rejected while using that role.
5. Set the MCP service's `DATABASE_URL` to this role's connection string.

The role needs SELECT on `plans`, `resellers`, `routers`, `router_sessions`, and `tickets`. The router-status tool requires the existing MikroTik integration migration to have been applied. Do not run schema migrations from the MCP service.

## Configuration

Copy the names from `.env.example` into the hosting provider's secret environment. Do not commit a real `.env` file.

- `DATABASE_URL`: connection string for the dedicated read-only role.
- `MCP_BEARER_TOKEN`: random secret of at least 40 characters, separate from every other credential.
- `MCP_PUBLIC_HOST`: exact public hostname of the MCP service, without scheme or path.
- `BUSINESS_TIMEZONE`: defaults to `Africa/Porto-Novo`.
- `PORT`: supplied by the hosting provider.

## Local development

Requires Node.js 20+.

```sh
cd mcp
npm install
npm test
npm run check
npm start
```

The service exposes `GET /health` and the bearer-protected `POST /mcp`. Do not expose it until it has TLS, a verified read-only database role, and secrets configured.

## Separate hosting deployment

Deploy this directory as a new service, not as a change to the existing AFROCONNECT API service.

- Root directory: `mcp`
- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check: `/health`

Set all environment variables in the hosting dashboard. Use the existing PostgreSQL database only through the dedicated read-only role. Do not copy production credentials into GitHub Actions.

## Important production security prerequisite

The repository's `docs/SECURITE_ET_IMPORT.md` records that the public manager HTML contained hard-coded administrator credentials. Treat those credentials as compromised and rotate them. This MCP branch does not fix that existing issue. Do not connect any service to the production database until administrator access and the backend authentication path have been reviewed.

## ChatGPT connection

After deployment, the endpoint will be `https://<MCP_PUBLIC_HOST>/mcp`. A compatible ChatGPT app host must support remote MCP over Streamable HTTP and the configured bearer-token authentication. Availability depends on ChatGPT plan and workspace policy. This repository does not enable custom MCP connections on ChatGPT Go and does not publish an app to the ChatGPT catalog.

## Scope intentionally deferred

No write tools, payment reconciliation, ticket generation, router provisioning, live MikroTik control, WhatsApp messaging, or public customer data are included. These require a separate threat model, authorization design, audit trail and explicit approval.
