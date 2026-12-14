import io
import uuid
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
import pypdf

from core.config import FREE_MAX_DOCUMENTS, MAX_UPLOAD_BYTES
from core.security import workspace_id
from core.sql import query
from services.ai import generate_embeddings_batch, text_splitter
from services.cache import invalidate_workspace_cache

router = APIRouter(tags=["Knowledge Base"])
SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md", ".csv", ".json"}


@router.post("/ingest/file")
async def ingest_file(request: Request, file: UploadFile = File(...)):
    app = request.app
    workspace = workspace_id(request)
    async with app.state.pool.acquire() as conn:
        count = await conn.fetchval(query("documents.count_workspace_documents"), workspace)
    if count >= FREE_MAX_DOCUMENTS:
        raise HTTPException(status_code=409, detail=f"Free plan limit reached: {FREE_MAX_DOCUMENTS} knowledge documents.")

    filename = (file.filename or "uploaded_file").replace("\\", "/").split("/")[-1].strip()
    if Path(filename).suffix.lower() not in SUPPORTED_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Upload a PDF, TXT, Markdown, CSV, or JSON file.")
    file_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Files must be 15 MB or smaller.")

    try:
        if filename.lower().endswith(".pdf"):
            reader = pypdf.PdfReader(io.BytesIO(file_bytes))
            extracted = "\n".join(page.extract_text() or "" for page in reader.pages).strip()
        else:
            extracted = file_bytes.decode("utf-8").strip()
    except UnicodeDecodeError as error:
        raise HTTPException(status_code=400, detail="Text files must use UTF-8 encoding.") from error
    except Exception as error:
        raise HTTPException(status_code=400, detail="Could not read this PDF. Try exporting it as a text-searchable PDF.") from error
    if not extracted:
        raise HTTPException(status_code=400, detail="This file does not contain readable text.")

    chunks = text_splitter.split_text(extracted)
    try:
        embeddings = []
        for start in range(0, len(chunks), 100):
            embeddings.extend(await generate_embeddings_batch(chunks[start:start + 100]))
        file_id = uuid.uuid4().hex
        async with app.state.pool.acquire() as conn:
            async with conn.transaction():
                await conn.fetchval(query("core.lock_workspace_changes"), workspace)
                current_count = await conn.fetchval(query("documents.count_workspace_documents"), workspace)
                if current_count >= FREE_MAX_DOCUMENTS:
                    raise HTTPException(status_code=409, detail="Free plan document limit was reached. Delete a document and retry.")
                await conn.execute(
                    query("documents.insert_knowledge_document"), file_id, workspace, filename,
                    file.content_type or "application/octet-stream", len(file_bytes), len(chunks),
                )
                await conn.executemany(query("documents.insert_document_chunks"), [
                    (chunk, "[" + ",".join(map(str, vector.values)) + "]", workspace, file_id)
                    for chunk, vector in zip(chunks, embeddings)
                ])
        await invalidate_workspace_cache(app, workspace)
        return {"filename": filename, "document_id": file_id, "size_bytes": len(file_bytes), "chunks_count": len(chunks)}
    except HTTPException:
        raise
    except Exception as error:
        print(f"[DOCUMENT INGEST] workspace={workspace} filename={filename}: {type(error).__name__}: {error}")
        raise HTTPException(status_code=502, detail="Could not index this document. Check your embedding model configuration and try again.") from error


@router.get("/documents")
async def list_documents(request: Request, limit: int = 20, offset: int = 0):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        total = await conn.fetchval(query("documents.count_knowledge_documents"), workspace)
        rows = await conn.fetch(query("documents.list_knowledge_documents"), workspace, max(1, min(limit, 100)), max(0, offset))
        legacy_count = await conn.fetchval(query("documents.count_legacy_chunks"), workspace)
    result = [dict(row) for row in rows]
    if legacy_count:
        result.append({"id": "legacy", "filename": "Previous content", "content_type": "legacy", "size_bytes": None, "chunk_count": legacy_count, "created_at": None})
    return {"total": total + (1 if legacy_count else 0), "documents": result}


@router.delete("/documents/{document_id}")
async def delete_document(request: Request, document_id: str):
    app = request.app
    workspace = workspace_id(request)
    async with app.state.pool.acquire() as conn:
        async with conn.transaction():
            result = await conn.execute(query("documents.delete_knowledge_document"), document_id, workspace)
            if result == "DELETE 0" and document_id.isdigit():
                result = await conn.execute(query("documents.delete_legacy_chunk_by_id"), int(document_id), workspace)
            if result == "DELETE 0" and document_id == "legacy":
                result = await conn.execute(query("documents.delete_all_legacy_chunks"), workspace)
            if result == "DELETE 0":
                raise HTTPException(status_code=404, detail="Document not found.")
    await invalidate_workspace_cache(app, workspace)
    return {"ok": True}


@router.get("/documents/{document_id}/chunks")
async def get_document_chunks(document_id: str, request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        if document_id == "legacy":
            rows = await conn.fetch(query("documents.list_legacy_chunks"), workspace)
            filename = "Previous content"
        else:
            document = await conn.fetchrow(query("documents.get_knowledge_document"), document_id, workspace)
            if not document:
                raise HTTPException(status_code=404, detail="Document not found.")
            rows = await conn.fetch(query("documents.list_document_chunks"), document_id, workspace)
            filename = document["filename"]
    return {"document_id": document_id, "filename": filename, "chunks": [dict(row) for row in rows]}
