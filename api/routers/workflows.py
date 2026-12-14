import json
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from core.config import FREE_MAX_WORKFLOWS
from core.security import workspace_id
from core.sql import query
from services.ai import generate_workflow_decision
from services.search import hybrid_search

router = APIRouter(tags=["Workflows"])


class WorkflowCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    description: Optional[str] = Field(None, max_length=255)
    system_prompt: str = Field(..., min_length=20, max_length=10000)
    execution_mode: Literal["automatic", "manual"] = "manual"


class WorkflowUpdateRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    description: Optional[str] = Field(None, max_length=255)
    system_prompt: Optional[str] = Field(None, min_length=20, max_length=10000)
    execution_mode: Optional[Literal["automatic", "manual"]] = None


class WorkflowModeUpdate(BaseModel):
    execution_mode: Literal["automatic", "manual"]


class WorkflowSimulateRequest(BaseModel):
    event_text: str = Field(..., min_length=2, max_length=10000)
    customer_email: Optional[str] = "customer@example.com"
    subject: Optional[str] = "Customer email inquiry"


@router.post("/workflows")
async def create_workflow(request: Request, body: WorkflowCreateRequest):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        async with conn.transaction():
            await conn.fetchval(query("core.lock_workspace_changes"), workspace)
            count = await conn.fetchval(query("workflows.count_workspace_workflows"), workspace)
            if count >= FREE_MAX_WORKFLOWS:
                raise HTTPException(status_code=409, detail="The Free plan includes one email workflow. Edit or remove your existing workflow to replace it.")
            row = await conn.fetchrow(
                query("workflows.create_workflow"), body.name.strip(),
                body.description.strip() if body.description else None,
                body.system_prompt.strip(), body.execution_mode,
                body.execution_mode == "manual", workspace,
            )
    return dict(row)


@router.get("/workflows")
async def list_workflows(request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        rows = await conn.fetch(query("workflows.list_workflows"), workspace)
    return [dict(row) for row in rows]


@router.get("/workflows/{workflow_id}")
async def get_workflow(workflow_id: int, request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow(query("workflows.get_workflow"), workflow_id, workspace)
    if not row:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return dict(row)


@router.patch("/workflows/{workflow_id}")
async def update_workflow(workflow_id: int, request: Request, body: WorkflowUpdateRequest):
    workspace = workspace_id(request)
    if not body.model_fields_set:
        raise HTTPException(status_code=422, detail="Change at least one workflow field.")
    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow(
            query("workflows.update_workflow"),
            body.name.strip() if body.name is not None else None,
            body.description.strip() if body.description else None,
            body.system_prompt.strip() if body.system_prompt is not None else None,
            body.execution_mode, workflow_id, workspace,
        )
    if not row:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return dict(row)


@router.delete("/workflows/{workflow_id}")
async def delete_workflow(workflow_id: int, request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        result = await conn.execute(query("workflows.delete_workflow"), workflow_id, workspace)
    if result == "DELETE 0":
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return {"ok": True}


@router.patch("/workflows/{workflow_id}/execution-mode")
async def update_workflow_execution_mode(workflow_id: int, request: Request, body: WorkflowModeUpdate):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow(query("workflows.update_workflow_mode"), body.execution_mode, workflow_id, workspace)
    if not row:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return dict(row)


@router.post("/workflows/{workflow_id}/simulate")
async def simulate_workflow_execution(workflow_id: int, request: Request, body: WorkflowSimulateRequest):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        workflow = await conn.fetchrow(query("workflows.get_workflow"), workflow_id, workspace)
    if not workflow:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    try:
        search = await hybrid_search(request.app, body.event_text, top_k=3, workspace=workspace)
        passages = search.get("results", [])
        context = "\n\n".join(f"[{item['filename']}] {item['content']}" for item in passages)
        prompt = (
            f"Workflow rules:\n{workflow['system_prompt']}\n\n"
            f"Relevant policy passages:\n{context or 'No policy passages found; escalate.'}\n\n"
            f"Customer email from {body.customer_email}, subject {body.subject}:\n{body.event_text}"
        )
        decision = await generate_workflow_decision(prompt)
        return {"decision": decision, "sources": [
            {"filename": item["filename"], "chunk_id": item["id"]} for item in passages
        ]}
    except HTTPException:
        raise
    except Exception as error:
        print(f"[WORKFLOW SIMULATION] workflow={workflow_id}: {type(error).__name__}: {error}")
        raise HTTPException(status_code=502, detail="Could not simulate this email. Check your AI provider configuration and try again.") from error
