# KnowledgeSync

A document intelligence app: upload PDFs and Markdown, catalog them, and use RAG search. You will be **debugging** the existing codebase, then **adding feature(s)**.  The scope is intentionally open-ended.

**Branch:** Create a branch named with your name (e.g. `jane-doe`) and work there. You may be asked to push periodically so the interviewer can run tests against your bug fixes.

## Architecture (brief)

- **Monorepo**: `client` (Vite + React + TypeScript) and `server` (Node.js + Express + TypeScript).
- **Data**: SQLite for document metadata; Qdrant (Docker) for vector embeddings. Chunks are indexed with `doc_id` for per-document deletion.
- **Stack**: LangChain, Zod, Tailwind, React Router. CORS is set for local dev.

## Setup

1. **Install dependencies** (from repo root):

   ```bash
   npm install
   ```

2. **Start Qdrant** (needed for RAG):

   ```bash
   docker-compose up -d
   ```

3. **Environment**: Create `server/.env` with `OPENAI_API_KEY` (see `server/.env.example` if present).

4. **Run preflight** (from repo root):

   ```bash
   npm run preflight
   ```

   This checks dependencies, Docker/Qdrant, and API key. Fix any reported issues before continuing.

5. **Run the app**:
   - From root: `npm run dev` (server on port 3030, client on 3031).
   - Or: `npm run dev:server` and `npm run dev:client` separately.

## Preflight

From the repo root:

```bash
npm run preflight
```

Run this after cloning or changing env/Docker to confirm the environment is ready for development and seeding.

## Seed and clean

**Seed** populates the app with documents: it uses files in `server/test-fixtures/` (PDFs and Markdown), runs the full pipeline (metadata extraction, DB, chunking, embedding), and upserts into Qdrant so RAG search has data. Run it once after setup to get a working corpus:

```bash
npm run seed
```

(The backend will be started if needed. If `test-fixtures` is empty, the seed script can download sample PDFs.)

**Clean** removes all documents from the app (SQLite, Qdrant, and uploaded files). It will start the backend if needed and stop it when done (same as seed). Use this when you want a clean slate:

```bash
npm run clean
```

To also clear the fixture files so the next seed re-downloads PDFs:

```bash
npm run clean:fixtures
```
