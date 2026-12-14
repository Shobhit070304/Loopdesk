"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { DashboardLayout } from "../components";

const API = "/api/backend";
type Workflow = { id: number; name: string; description?: string | null; system_prompt: string; execution_mode: "manual" | "automatic"; execution_count: number };
type Simulation = { decision: { decision: string; confidence: number; reasoning: string; action_payload?: { message?: string } }; sources: { filename: string; chunk_id: number }[] };
const starterPrompt = "Use the company's policy documents to answer customer questions. If the policy does not clearly support an answer, choose ESCALATE. Keep replies warm, concise, and specific. Never invent a refund, replacement, or delivery promise.";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, init);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.detail || "The request could not be completed.");
  return result as T;
}

export default function WorkflowsPage() {
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [name, setName] = useState("Customer email support");
  const [description, setDescription] = useState("Answer customer questions using approved policy documents.");
  const [prompt, setPrompt] = useState(starterPrompt);
  const [mode, setMode] = useState<"manual" | "automatic">("manual");
  const [testEmail, setTestEmail] = useState("A customer asks whether a damaged item can be replaced.");
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const workflows = await api<Workflow[]>("/workflows");
      const current = workflows[0] || null;
      setWorkflow(current);
      if (current) {
        setName(current.name); setDescription(current.description || "");
        setPrompt(current.system_prompt); setMode(current.execution_mode);
      }
      setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load your workflow."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const input = { name: name.trim(), description: description.trim(), system_prompt: prompt.trim(), execution_mode: mode };
      const saved = await api<Workflow>(workflow ? `/workflows/${workflow.id}` : "/workflows", {
        method: workflow ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      setWorkflow(saved); setMessage("Your email workflow is saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save the workflow."); }
    finally { setBusy(false); }
  }

  async function simulate() {
    if (!workflow) { setError("Save your workflow before running a test."); return; }
    setBusy(true); setError(""); setSimulation(null);
    try {
      const result = await api<Simulation>(`/workflows/${workflow.id}/simulate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_text: testEmail, customer_email: "customer@example.com", subject: "Question for support" }),
      });
      setSimulation(result);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The email test failed."); }
    finally { setBusy(false); }
  }

  return <DashboardLayout active="workflows" title="Email workflow" subtitle="One clear set of instructions for every customer email.">
    {error && <div className="inline-error" role="alert">{error}</div>}
    {message && <div className="inline-success" role="status">{message}</div>}
    {loading ? <div className="settings-card">Loading workflow…</div> : <div className="workflow-mvp-grid">
      <form className="settings-card workflow-editor" onSubmit={(event) => void save(event)}>
        <div className="settings-kicker">WORKFLOW RULES</div>
        <h2>{workflow ? "Update your support workflow" : "Create your support workflow"}</h2>
        <p className="settings-muted">The free plan includes one workflow. It uses your policy documents to draft email replies.</p>
        <label>Workflow name<input required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Short description<input maxLength={255} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        <label>Instructions<textarea required minLength={20} maxLength={10000} rows={8} value={prompt} onChange={(event) => setPrompt(event.target.value)} /></label>
        <fieldset className="mode-options"><legend>When an email arrives</legend>
          <label className={mode === "manual" ? "selected" : ""}><input type="radio" checked={mode === "manual"} onChange={() => setMode("manual")} /><span><strong>Review each reply</strong><small>Read and edit the draft before it reaches the customer.</small></span></label>
          <label className={mode === "automatic" ? "selected" : ""}><input type="radio" checked={mode === "automatic"} onChange={() => setMode("automatic")} /><span><strong>Send confident replies</strong><small>Clear decisions above 80% confidence are sent automatically; uncertain requests wait for you.</small></span></label>
        </fieldset>
        <button className="button-primary" type="submit" disabled={busy}>{busy ? "Saving…" : workflow ? "Save changes" : "Create workflow"}</button>
      </form>
      <section className="settings-card workflow-test">
        <div className="settings-kicker">SAFE TEST</div><h2>Preview an email decision</h2>
        <p className="settings-muted">This uses your current instructions and policy documents. It does not send an email or save a customer request.</p>
        <label>Sample customer email<textarea rows={7} value={testEmail} onChange={(event) => setTestEmail(event.target.value)} /></label>
        <button className="button-secondary" type="button" disabled={busy} onClick={() => void simulate()}>{busy ? "Thinking…" : "Run preview"}</button>
        {simulation && <div className="simulation-result">
          <div className="simulation-meta"><span>{simulation.decision.decision}</span><span>{Math.round(simulation.decision.confidence * 100)}% confidence</span></div>
          <p>{simulation.decision.reasoning}</p>
          {simulation.decision.action_payload?.message && <div className="reply-preview">{simulation.decision.action_payload.message}</div>}
          {simulation.sources.length > 0 && <small>Based on: {simulation.sources.map((source) => `${source.filename} · passage ${source.chunk_id}`).join(", ")}</small>}
        </div>}
        {workflow && <div className="workflow-footnote"><span>Saved workflow</span><strong>{workflow.execution_count} email requests processed</strong></div>}
      </section>
    </div>}
  </DashboardLayout>;
}
