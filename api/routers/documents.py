import io
import re
import html
import uuid
import asyncio
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Form, HTTPException, Request, UploadFile, File
from pydantic import BaseModel, Field
import httpx
import pypdf
from core.config import MAX_DOCUMENTS_PER_WORKSPACE
from core.security import workspace_id, validate_action_url_destination
from services.ai import text_splitter, generate_embeddings_batch
from services.cache import invalidate_document_cache, invalidate_workspace_cache

router = APIRouter(tags=["Knowledge Base"])

ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md", ".csv", ".json", ".html", ".htm", ".xml", ".log"}
INLINE_CHUNK_THRESHOLD = 30


class TextIngestRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=150)
    content: str = Field(..., min_length=10, max_length=500_000)
    category: str = Field("General", min_length=1, max_length=60)


class UrlIngestRequest(BaseModel):
    url: str = Field(..., min_length=8, max_length=2000)
    title: Optional[str] = Field(None, max_length=150)
    category: str = Field("General", min_length=1, max_length=60)


class DocumentUpdateRequest(BaseModel):
    filename: Optional[str] = Field(None, min_length=1, max_length=200)
    category: Optional[str] = Field(None, min_length=1, max_length=60)


def _strip_html(raw_html: str) -> str:
    cleaned = re.sub(r"<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", raw_html, flags=re.IGNORECASE | re.DOTALL)
    cleaned = re.sub(r"<(br|p|div|li|tr|h[1-6]|section|article)[^>]*>", "\n", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in cleaned.splitlines()]
    return "\n".join(line for line in lines if line)


def _extract_text_from_bytes(filename: str, file_bytes: bytes) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        try:
            pdf_reader = pypdf.PdfReader(io.BytesIO(file_bytes))
            pages_text = [page.extract_text() or "" for page in pdf_reader.pages]
            extracted = "\n".join(pages_text).strip()
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to parse PDF: {str(e)}")
        if not extracted:
            raise HTTPException(
                status_code=400,
                detail="This PDF contains no selectable text (it may be a scanned image). Please upload a text-based PDF or paste the text directly."
            )
        return extracted

    try:
        raw_text = file_bytes.decode("utf-8").strip()
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="File must be a valid UTF-8 text file or PDF.")

    if ext in {".html", ".htm"}:
        raw_text = _strip_html(raw_text)

    if not raw_text:
        raise HTTPException(status_code=400, detail="The uploaded file contains no readable text.")
    return raw_text


async def _embed_and_store_chunks(
    app,
    active_workspace: str,
    file_id: str,
    chunks: list[str],
    replace_existing: bool = False,
):
    batch_size = 100
    all_embeddings = []
    for i in range(0, len(chunks), batch_size):
        chunk_batch = chunks[i : i + batch_size]
        embeddings_batch = await generate_embeddings_batch(chunk_batch)
        all_embeddings.extend(embeddings_batch)

    records = [
        (chunk, "[" + ",".join(map(str, embedding.values)) + "]")
        for chunk, embedding in zip(chunks, all_embeddings)
    ]

    async with app.state.pool.acquire() as conn:
        async with conn.transaction():
            if replace_existing:
                await conn.execute(
                    "DELETE FROM documents WHERE file_id = $1 AND workspace_id = $2",
                    file_id, active_workspace,
                )
            await conn.executemany(
                "INSERT INTO documents (content, embedding, workspace_id, file_id) VALUES ($1, $2::vector, $3, $4)",
                [(content, embedding, active_workspace, file_id) for content, embedding in records],
            )
            await conn.execute(
                """
                UPDATE knowledge_documents
                SET status = 'ready', chunk_count = $1, error_message = NULL, updated_at = NOW()
                WHERE id = $2 AND workspace_id = $3
                """,
                len(records), file_id, active_workspace,
            )

    if replace_existing:
        await invalidate_document_cache(app, active_workspace, file_id)
    else:
        await invalidate_workspace_cache(app, active_workspace)
    return len(records)


async def _run_background_ingestion(
    app,
    active_workspace: str,
    file_id: str,
    chunks: list[str],
    replace_existing: bool = False,
):
    try:
        await _embed_and_store_chunks(app, active_workspace, file_id, chunks, replace_existing=replace_existing)
    except Exception as err:
        print(f"[INGESTION ERROR] doc={file_id}: {err}")
        try:
            async with app.state.pool.acquire() as conn:
                await conn.execute(
                    """
                    UPDATE knowledge_documents
                    SET status = 'failed', error_message = $1, updated_at = NOW()
                    WHERE id = $2 AND workspace_id = $3
                    """,
                    str(err)[:500], file_id, active_workspace,
                )
        except Exception:
            pass


def _spawn_background_task(app, coro):
    if not hasattr(app.state, "background_tasks") or app.state.background_tasks is None:
        app.state.background_tasks = set()
    task = asyncio.create_task(coro)
    app.state.background_tasks.add(task)
    task.add_done_callback(lambda t: app.state.background_tasks.discard(t))
    return task


async def _ingest_text_pipeline(
    app,
    active_workspace: str,
    filename: str,
    content_type: str,
    size_bytes: int,
    extracted_text: str,
    category: str = "General",
):
    async with app.state.pool.acquire() as conn:
        doc_count = await conn.fetchval(
            "SELECT COUNT(*) FROM knowledge_documents WHERE workspace_id = $1",
            active_workspace,
        )
        if MAX_DOCUMENTS_PER_WORKSPACE > 0 and (doc_count or 0) >= MAX_DOCUMENTS_PER_WORKSPACE:
            raise HTTPException(
                status_code=400,
                detail=f"Workspace document limit reached ({MAX_DOCUMENTS_PER_WORKSPACE} documents). Please remove an existing document to upload a new one."
            )

    chunks = text_splitter.split_text(extracted_text)
    if not chunks:
        raise HTTPException(status_code=400, detail="No text chunks could be extracted from this content.")

    file_id = uuid.uuid4().hex
    clean_category = (category or "General").strip()[:60] or "General"

    async with app.state.pool.acquire() as conn:
        await conn.execute(
            """
            INSERT INTO knowledge_documents (
                id, workspace_id, filename, content_type, size_bytes, chunk_count, status, version, category
            ) VALUES ($1, $2, $3, $4, $5, $6, 'processing', 1, $7)
            """,
            file_id, active_workspace, filename, content_type, size_bytes, len(chunks), clean_category,
        )

    if len(chunks) <= INLINE_CHUNK_THRESHOLD:
        try:
            stored_count = await _embed_and_store_chunks(app, active_workspace, file_id, chunks, replace_existing=False)
        except Exception as e:
            async with app.state.pool.acquire() as conn:
                await conn.execute("DELETE FROM knowledge_documents WHERE id = $1 AND workspace_id = $2", file_id, active_workspace)
            raise HTTPException(status_code=502, detail=f"Ingestion failed: {str(e)}")
        return {
            "filename": filename,
            "document_id": file_id,
            "size_bytes": size_bytes,
            "status": "ready",
            "version": 1,
            "category": clean_category,
            "message": f"Successfully indexed {stored_count} passages from {filename}.",
            "chunks_count": stored_count,
        }

    _spawn_background_task(app, _run_background_ingestion(app, active_workspace, file_id, chunks, replace_existing=False))
    return {
        "filename": filename,
        "document_id": file_id,
        "size_bytes": size_bytes,
        "status": "processing",
        "version": 1,
        "category": clean_category,
        "message": f"Queued {len(chunks)} passages from {filename} for background indexing.",
        "chunks_count": len(chunks),
    }


@router.post("/ingest/file")
async def ingest_file(
    request: Request,
    file: UploadFile = File(...),
    category: str = Form("General"),
):
    app = request.app
    active_workspace = workspace_id(request)

    filename = (file.filename or "uploaded_file").replace("\\", "/").split("/")[-1].strip()
    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail="Upload a PDF, TXT, Markdown, CSV, JSON, HTML, XML, or LOG file."
        )
    max_bytes = 15 * 1024 * 1024
    file_bytes = await file.read(max_bytes + 1)
    if len(file_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail="Files must be 15 MB or smaller.")

    extracted_text = _extract_text_from_bytes(filename, file_bytes)
    return await _ingest_text_pipeline(
        app=app,
        active_workspace=active_workspace,
        filename=filename,
        content_type=file.content_type or "application/octet-stream",
        size_bytes=len(file_bytes),
        extracted_text=extracted_text,
        category=category,
    )


@router.post("/ingest/text")
async def ingest_raw_text(request: Request, body: TextIngestRequest):
    active_workspace = workspace_id(request)
    raw = body.content.strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Content cannot be empty.")
    filename = body.title.strip()
    if not Path(filename).suffix:
        filename = f"{filename}.md"
    size_bytes = len(raw.encode("utf-8"))
    return await _ingest_text_pipeline(
        app=request.app,
        active_workspace=active_workspace,
        filename=filename,
        content_type="text/markdown",
        size_bytes=size_bytes,
        extracted_text=raw,
        category=body.category,
    )


@router.post("/ingest/url")
async def ingest_url(request: Request, body: UrlIngestRequest):
    active_workspace = workspace_id(request)
    target_url = body.url.strip()
    await validate_action_url_destination(target_url)

    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as http_client:
            res = await http_client.get(target_url, headers={"User-Agent": "Loopdesk-Knowledge-Bot/1.0"})
            res.raise_for_status()
            if len(res.content) > 5 * 1024 * 1024:
                raise HTTPException(status_code=413, detail="Remote page exceeds 5 MB limit.")
            content_type = (res.headers.get("content-type") or "text/html").split(";")[0].strip().lower()
            raw_text = res.text
    except HTTPException:
        raise
    except Exception as err:
        raise HTTPException(status_code=502, detail=f"Could not fetch URL: {str(err)}")

    if "html" in content_type or "<html" in raw_text[:500].lower():
        extracted_text = _strip_html(raw_text)
    else:
        extracted_text = raw_text.strip()

    if not extracted_text or len(extracted_text) < 20:
        raise HTTPException(status_code=400, detail="No readable text could be extracted from this URL.")

    default_name = target_url.replace("https://", "").replace("http://", "").rstrip("/").replace("/", "_")[:80]
    filename = (body.title or default_name or "imported-page").strip()
    return await _ingest_text_pipeline(
        app=request.app,
        active_workspace=active_workspace,
        filename=filename,
        content_type=content_type or "text/html",
        size_bytes=len(extracted_text.encode("utf-8")),
        extracted_text=extracted_text,
        category=body.category,
    )


@router.post("/documents/{doc_id}/reupload")
async def reupload_document(doc_id: str, request: Request, file: UploadFile = File(...)):
    """Re-uploads a new version of an existing document in place, incrementing its version."""
    app = request.app
    active_workspace = workspace_id(request)

    filename = (file.filename or "uploaded_file").replace("\\", "/").split("/")[-1].strip()
    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Upload a PDF, TXT, Markdown, CSV, JSON, HTML, XML, or LOG file.")

    max_bytes = 15 * 1024 * 1024
    file_bytes = await file.read(max_bytes + 1)
    if len(file_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail="Files must be 15 MB or smaller.")

    extracted_text = _extract_text_from_bytes(filename, file_bytes)
    chunks = text_splitter.split_text(extracted_text)
    if not chunks:
        raise HTTPException(status_code=400, detail="No text chunks could be extracted from the new file.")

    async with app.state.pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            UPDATE knowledge_documents
            SET filename = $1,
                content_type = $2,
                size_bytes = $3,
                chunk_count = $4,
                version = COALESCE(version, 1) + 1,
                status = 'processing',
                error_message = NULL,
                updated_at = NOW()
            WHERE id = $5 AND workspace_id = $6
            RETURNING id, filename, version, category;
            """,
            filename, file.content_type or "application/octet-stream", len(file_bytes), len(chunks), doc_id, active_workspace,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Document not found")

    if len(chunks) <= INLINE_CHUNK_THRESHOLD:
        try:
            stored_count = await _embed_and_store_chunks(app, active_workspace, doc_id, chunks, replace_existing=True)
        except Exception as e:
            async with app.state.pool.acquire() as conn:
                await conn.execute(
                    "UPDATE knowledge_documents SET status = 'failed', error_message = $1, updated_at = NOW() WHERE id = $2",
                    str(e)[:500], doc_id,
                )
            raise HTTPException(status_code=502, detail=f"Re-indexing failed: {str(e)}")
        return {
            "document_id": doc_id,
            "filename": row["filename"],
            "version": row["version"],
            "status": "ready",
            "chunks_count": stored_count,
            "message": f"Updated {row['filename']} to v{row['version']} ({stored_count} passages).",
        }

    _spawn_background_task(app, _run_background_ingestion(app, active_workspace, doc_id, chunks, replace_existing=True))
    return {
        "document_id": doc_id,
        "filename": row["filename"],
        "version": row["version"],
        "status": "processing",
        "chunks_count": len(chunks),
        "message": f"Queued {row['filename']} v{row['version']} ({len(chunks)} passages) for background indexing.",
    }


@router.patch("/documents/{doc_id}")
async def update_document_metadata(doc_id: str, request: Request, body: DocumentUpdateRequest):
    active_workspace = workspace_id(request)
    updates = {}
    if body.filename is not None:
        updates["filename"] = body.filename.strip()
    if body.category is not None:
        updates["category"] = body.category.strip()
    if not updates:
        raise HTTPException(status_code=400, detail="No valid update fields provided.")

    set_clauses = [f"{k} = ${i + 3}" for i, k in enumerate(updates.keys())]
    set_clauses.append("updated_at = NOW()")
    values = list(updates.values())

    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow(
            f"""
            UPDATE knowledge_documents
            SET {", ".join(set_clauses)}
            WHERE id = $1 AND workspace_id = $2
            RETURNING id, filename, content_type, size_bytes, chunk_count,
                      COALESCE(status, 'ready') AS status,
                      COALESCE(version, 1) AS version,
                      COALESCE(category, 'General') AS category,
                      error_message, created_at, updated_at;
            """,
            doc_id, active_workspace, *values,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Document not found")
        return dict(row)


@router.get("/documents")
async def list_documents(request: Request, limit: int = 50, offset: int = 0, category: Optional[str] = None):
    active_workspace = workspace_id(request)
    clean_category = category.strip() if category and category.strip().lower() not in {"", "all"} else None
    async with request.app.state.pool.acquire() as conn:
        if clean_category:
            total = await conn.fetchval(
                "SELECT COUNT(*) FROM knowledge_documents WHERE workspace_id = $1 AND LOWER(COALESCE(category, 'General')) = LOWER($2)",
                active_workspace, clean_category,
            )
            rows = await conn.fetch("""
                SELECT id, filename, content_type, size_bytes, chunk_count,
                       COALESCE(status, 'ready') AS status,
                       COALESCE(version, 1) AS version,
                       COALESCE(category, 'General') AS category,
                       error_message, created_at, updated_at
                FROM knowledge_documents
                WHERE workspace_id = $1 AND LOWER(COALESCE(category, 'General')) = LOWER($2)
                ORDER BY created_at DESC
                LIMIT $3 OFFSET $4
            """, active_workspace, clean_category, max(1, min(limit, 100)), max(0, offset))
        else:
            total = await conn.fetchval("SELECT COUNT(*) FROM knowledge_documents WHERE workspace_id = $1", active_workspace)
            rows = await conn.fetch("""
                SELECT id, filename, content_type, size_bytes, chunk_count,
                       COALESCE(status, 'ready') AS status,
                       COALESCE(version, 1) AS version,
                       COALESCE(category, 'General') AS category,
                       error_message, created_at, updated_at
                FROM knowledge_documents
                WHERE workspace_id = $1
                ORDER BY created_at DESC
                LIMIT $2 OFFSET $3
            """, active_workspace, max(1, min(limit, 100)), max(0, offset))

        category_rows = await conn.fetch(
            "SELECT DISTINCT COALESCE(category, 'General') AS category FROM knowledge_documents WHERE workspace_id = $1 ORDER BY 1",
            active_workspace,
        )
        legacy_chunks = await conn.fetchval("SELECT COUNT(*) FROM documents WHERE workspace_id = $1 AND file_id IS NULL", active_workspace)
        documents = [dict(row) for row in rows]
        if legacy_chunks and not clean_category:
            documents.append({
                "id": "legacy",
                "filename": "Previously uploaded content",
                "content_type": "legacy",
                "size_bytes": None,
                "chunk_count": legacy_chunks,
                "status": "ready",
                "version": 1,
                "category": "General",
                "error_message": None,
                "created_at": None,
                "updated_at": None,
            })
        return {
            "total": int(total or 0) + (1 if (legacy_chunks and not clean_category) else 0),
            "max_documents": MAX_DOCUMENTS_PER_WORKSPACE,
            "categories": [r["category"] for r in category_rows],
            "documents": documents,
        }


@router.delete("/documents/{doc_id}")
async def delete_document(request: Request, doc_id: str):
    app = request.app
    active_workspace = workspace_id(request)
    async with app.state.pool.acquire() as conn:
        async with conn.transaction():
            res = await conn.execute(
                "DELETE FROM knowledge_documents WHERE id = $1 AND workspace_id = $2",
                doc_id, active_workspace
            )
            if res == "DELETE 0" and doc_id.isdigit():
                res = await conn.execute(
                    "DELETE FROM documents WHERE id = $1 AND workspace_id = $2 AND file_id IS NULL",
                    int(doc_id), active_workspace
                )
            if res == "DELETE 0" and doc_id == "legacy":
                res = await conn.execute(
                    "DELETE FROM documents WHERE workspace_id = $1 AND file_id IS NULL",
                    active_workspace
                )
            if res == "DELETE 0":
                raise HTTPException(status_code=404, detail="Document not found")
    await invalidate_document_cache(app, active_workspace, doc_id)
    return {"ok": True, "message": "Document deleted successfully."}


@router.get("/documents/{doc_id}/chunks")
async def get_document_chunks(
    doc_id: str,
    request: Request,
    limit: int = 50,
    offset: int = 0,
    q: Optional[str] = None,
):
    """Retrieves paginated & searchable extracted text passages for a specific document."""
    active_workspace = workspace_id(request)
    safe_limit = max(1, min(limit, 100))
    safe_offset = max(0, offset)
    search_q = (q or "").strip()

    async with request.app.state.pool.acquire() as conn:
        if doc_id == "legacy":
            if search_q:
                total_chunks = await conn.fetchval(
                    "SELECT COUNT(*) FROM documents WHERE workspace_id = $1 AND file_id IS NULL AND content ILIKE $2",
                    active_workspace, f"%{search_q}%",
                )
                chunks = await conn.fetch(
                    """
                    SELECT id, content FROM documents
                    WHERE workspace_id = $1 AND file_id IS NULL AND content ILIKE $2
                    ORDER BY id ASC LIMIT $3 OFFSET $4
                    """,
                    active_workspace, f"%{search_q}%", safe_limit, safe_offset,
                )
            else:
                total_chunks = await conn.fetchval(
                    "SELECT COUNT(*) FROM documents WHERE workspace_id = $1 AND file_id IS NULL",
                    active_workspace,
                )
                chunks = await conn.fetch(
                    """
                    SELECT id, content FROM documents
                    WHERE workspace_id = $1 AND file_id IS NULL
                    ORDER BY id ASC LIMIT $2 OFFSET $3
                    """,
                    active_workspace, safe_limit, safe_offset,
                )
            return {
                "document_id": "legacy",
                "filename": "Previously uploaded content",
                "total_chunks": int(total_chunks or 0),
                "limit": safe_limit,
                "offset": safe_offset,
                "chunks": [{"id": c["id"], "content": c["content"]} for c in chunks],
            }

        doc = await conn.fetchrow(
            """
            SELECT id, filename, chunk_count, COALESCE(version, 1) AS version, COALESCE(status, 'ready') AS status
            FROM knowledge_documents
            WHERE id = $1 AND workspace_id = $2
            """,
            doc_id, active_workspace,
        )
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        if search_q:
            total_chunks = await conn.fetchval(
                "SELECT COUNT(*) FROM documents WHERE file_id = $1 AND workspace_id = $2 AND content ILIKE $3",
                doc_id, active_workspace, f"%{search_q}%",
            )
            chunks = await conn.fetch(
                """
                SELECT id, content FROM documents
                WHERE file_id = $1 AND workspace_id = $2 AND content ILIKE $3
                ORDER BY id ASC LIMIT $4 OFFSET $5
                """,
                doc_id, active_workspace, f"%{search_q}%", safe_limit, safe_offset,
            )
        else:
            total_chunks = await conn.fetchval(
                "SELECT COUNT(*) FROM documents WHERE file_id = $1 AND workspace_id = $2",
                doc_id, active_workspace,
            )
            chunks = await conn.fetch(
                """
                SELECT id, content FROM documents
                WHERE file_id = $1 AND workspace_id = $2
                ORDER BY id ASC LIMIT $3 OFFSET $4
                """,
                doc_id, active_workspace, safe_limit, safe_offset,
            )

        return {
            "document_id": doc_id,
            "filename": doc["filename"],
            "version": doc["version"],
            "status": doc["status"],
            "total_chunks": int(total_chunks or 0),
            "limit": safe_limit,
            "offset": safe_offset,
            "chunks": [{"id": c["id"], "content": c["content"]} for c in chunks],
        }
