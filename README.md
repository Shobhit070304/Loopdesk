# Loopdesk

Loopdesk is a small customer support workspace. Teams add their policy documents, connect a Resend inbox, and review or automatically send grounded email replies. It is an email-only MVP: there are no webhook, chat, CRM, or other channel integrations.

## How the app works

1. A user signs in with Google. The API verifies the Google token, saves the user, and gives the browser a signed session. Each account's Google subject is its workspace ID.
2. The user uploads policy files. Loopdesk extracts text, splits it into passages, creates 768-dimensional embeddings, and stores the passages in PostgreSQL with pgvector. Full-text and vector search retrieve the most relevant passages for questions and incoming support email.
3. Loopdesk polls each connected Resend Inbox API every 30 seconds. Each inbound email is saved once, matched against policy, and assessed by Groq (with Gemini as fallback).
4. Manual mode puts every result in the Email inbox for review. Automatic mode sends only sufficiently confident results; missing policy, low confidence, and escalations always go to review. Replies are sent as email through Resend.
5. The dashboard and Profile page read counts from PostgreSQL. The free plan is enforced by the API, not only by the interface.

## Free plan

| Resource | Limit |
| --- | ---: |
| Customer emails received | 50 per calendar month |
| Policy Copilot questions | 50 per calendar month |
| Knowledge documents | 5 per account |
| Email workflow | 1 per account |
| Upload size | 15 MB per file |

Resend has separate account limits. Its current Free plan includes 3,000 sent and received emails per month, 100 per day, and 3 inboxes. Resend usage is managed in Resend and is not represented as Loopdesk usage in the Profile page.

## Requirements

- Node.js 20 or newer
- Python 3.11 or newer
- PostgreSQL with the `pgvector` extension available
- Google OAuth web client
- Google AI key for embeddings and Gemini fallback; Groq key for primary AI responses
- Resend account with an Inbox and a verified sending domain

Redis is optional. Loopdesk uses PostgreSQL-backed usage limits and continues to work without Redis.

## Local setup

### API

```powershell
cd api
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Set the values in `api/.env`, then run:

```powershell
uvicorn main:app --reload --port 8000
```

The API creates the base schema and applies each pending SQL migration at startup. PostgreSQL must allow `CREATE EXTENSION vector` (or have pgvector pre-enabled).

### Web app

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

Set the values in `frontend/.env.local`, then visit [http://localhost:3000](http://localhost:3000).

### Environment variables

`api/.env`:

| Variable | Purpose |
| --- | --- |
| `DB_URL` | PostgreSQL connection string |
| `AUTH_GOOGLE_ID` | Google OAuth client ID |
| `AUTH_SECRET` | Random session-signing secret; use at least 32 characters |
| `SECRET_ENCRYPTION_KEY` | A separate random secret of at least 32 characters used to encrypt saved Resend keys |
| `GEMINI_API_KEY` | Google AI key for embeddings and Gemini fallback |
| `GROQ_API_KEY` | Groq key for primary decision and Policy Copilot responses |
| `GROQ_MODEL` | Optional Groq model override |
| `LLM_MODEL` | Optional Gemini fallback model override |
| `EMBEDDING_MODEL` | Optional embedding model override |
| `CORS_ORIGINS` | Comma-separated web origins allowed to call the API |
| `ENVIRONMENT` | Set to `production` in production |
| `REDIS_URL` | Optional Redis cache; defaults to localhost |

`frontend/.env.local`:

| Variable | Purpose |
| --- | --- |
| `BACKEND_URL` | Internal API URL, such as `http://localhost:8000` |
| `NEXT_PUBLIC_AUTH_GOOGLE_ID` | Same Google OAuth client ID |
| `AUTH_SECRET` | Same signing secret as the API |

Create separate strong secrets for `AUTH_SECRET` and `SECRET_ENCRYPTION_KEY`. Keep both out of source control and back up the encryption key: saved Resend credentials cannot be decrypted if it is lost or rotated.

## Connect email

1. Create a Resend Inbox in the Resend dashboard and verify a domain that Resend can send from.
2. Create a full-access Resend API key. Loopdesk needs access to list inboxes and threads and to send email replies.
3. Sign in, create the email workflow, then open **Profile → Connect Resend** and enter the API key and exact Inbox address.
4. Send a message to the Resend Inbox address. It should appear in **Email inbox** after polling. Manual review is the default; use automatic mode only after uploading the policies used to answer customers.

The API key is encrypted before it is saved. Inbound message content and reply history are stored in the workspace database. The polling worker runs inside the API process; run one API worker/replica per deployment so multiple pollers do not compete.

## Project layout

```text
api/
  core/       Configuration, authentication helpers, database and named SQL loader
  queries/    Named application SQL, grouped by domain
  migrations/ Ordered database changes
  routers/    HTTP endpoints for auth, email, documents, workflows and stats
  services/   AI, Resend polling, email templates, retrieval and cache
  schema.sql  Base PostgreSQL schema
frontend/
  app/        Landing page and authenticated product pages
  lib/        Session and backend proxy helpers
```

Application SQL statements live in `api/queries/*.sql` and are called by their names (for example, `email.list_customer_emails`). Schema changes live in `api/schema.sql` or an ordered file under `api/migrations/`.

## Useful endpoints

The browser calls the FastAPI service through the Next.js backend proxy. Protected endpoints require a valid session.

| Endpoint | Purpose |
| --- | --- |
| `GET /health`, `GET /ready` | Process and database readiness |
| `POST /auth/google/verify` | Verify Google sign-in and create the user account |
| `GET /account/usage` | Current free plan usage and caps |
| `GET`, `PUT`, `DELETE /email/settings` | Read, save, and disconnect Resend |
| `POST /email/sync` | Manually poll the connected Resend inbox |
| `GET /customer-emails` | List inbound messages and AI decisions |
| `POST /ingest/file`, `GET /documents`, `DELETE /documents/{id}` | Manage policy documents |
| `POST /ask` | Ask a policy question |
| `GET`, `POST /workflows` and `/workflows/{id}` | Manage the one email workflow |
| `GET /workflow-executions` | Review and execution history |
| `POST /workflows/executions/{id}/approve`, `/reject`, `/retry` | Review or retry email replies |
| `GET /analytics` | Simple account-specific counts |

## Deployment notes

- Use managed PostgreSQL with pgvector and enable TLS for database connections.
- Set all production secrets and OAuth origins before deployment. Set the correct `CORS_ORIGINS` and `ENVIRONMENT=production`.
- Run the API as one process/replica while polling is hosted in the API lifespan.
- Configure the frontend's backend URL and OAuth client ID for the deployed domain.
- Set the API and frontend session secrets to exactly the same value. Keep the Resend encryption key stable.
- Start in manual review mode and verify real policy retrieval and email delivery before enabling automatic replies.
