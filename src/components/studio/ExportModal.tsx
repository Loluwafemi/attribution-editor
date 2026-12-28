'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Download, KeyRound, Play, Trash2, XCircle } from 'lucide-react';
import { ConfirmDialog, Modal, useToast } from '@/components/ui';
import { API_KEY_SCOPES, type ApiKeyScope } from '@/lib/auth/api-key-scopes';
import type { CompositionManifestV1 } from '@/lib/manifest';
import type { ApiKeyRecord } from '@/lib/providers/types';
import { estimateOutputSizeMb, EXPORT_PRESETS } from '@/lib/render/presets';
import { isTerminalStage, type RenderStage } from '@/lib/render/state-machine';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  manifest: CompositionManifestV1;
  totalDurationSec: number;
}

interface ActiveJob {
  jobId: string;
  stage: RenderStage;
  progressPct: number;
  errorCode: string | null;
  outputUrl?: string | null;
  posterUrl?: string | null;
}

export function ExportModal({
  open,
  onClose,
  projectId,
  manifest,
  totalDurationSec,
}: ExportModalProps) {
  const { toast } = useToast();
  const [tab, setTab] = useState<'export' | 'api_keys'>('export');
  const [presetId, setPresetId] = useState('standard_1080p');
  const [submitting, setSubmitting] = useState(false);
  const [activeJob, setActiveJob] = useState<ActiveJob | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  // Scoped API keys state
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScopes, setNewKeyScopes] = useState<ApiKeyScope[]>([
    'render:write',
    'assets:read',
  ]);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const pollFailureNotified = useRef(false);

  const loadApiKeys = useCallback(async () => {
    const res = await fetch('/api/api-keys');
    if (res.ok) {
      const data = (await res.json()) as { apiKeys: ApiKeyRecord[] };
      setApiKeys(data.apiKeys);
    }
  }, []);

  useEffect(() => {
    if (open && tab === 'api_keys') {
      void loadApiKeys();
    }
  }, [open, tab, loadApiKeys]);

  // Live polling for render job progress + stage transition toasts
  useEffect(() => {
    if (!activeJob || isTerminalStage(activeJob.stage)) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/renders/${encodeURIComponent(activeJob.jobId)}`);
        if (!res.ok) throw new Error(`Render status request failed (${res.status})`);
        const data = (await res.json()) as ActiveJob;
        pollFailureNotified.current = false;
        if (data.stage !== activeJob.stage) {
          if (data.stage === 'COMPLETED') {
            toast.success('Render completed', `Job ${data.jobId} finished.`);
          } else if (data.stage === 'FAILED') {
            toast.error('Render failed', data.errorCode ?? 'Worker reported a failure.');
          } else {
            toast.info(`Render: ${data.stage}`, `${data.progressPct}% complete`);
          }
        }
        setActiveJob(data);
      } catch {
        if (!pollFailureNotified.current) {
          pollFailureNotified.current = true;
          toast.warning('Render status unavailable', 'The editor will keep checking for progress.');
        }
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [activeJob, toast]);

  const handleStartExport = async () => {
    const preset = EXPORT_PRESETS.find((p) => p.id === presetId) ?? EXPORT_PRESETS[1];
    setSubmitting(true);
    try {
      const idempotencyKey = `exp_${projectId}_${preset.id}_${Date.now()}`;
      const res = await fetch('/api/renders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          projectId,
          preset: preset.id,
          manifest: {
            ...manifest,
            output: {
              ...manifest.output,
              resolution: preset.resolution,
              aspectRatio: preset.aspectRatio,
              fps: preset.fps,
              format: preset.format,
            },
          },
        }),
      });
      const data = (await res.json()) as ActiveJob & { error?: string };
      if (!res.ok || !data.jobId) {
        throw new Error(data.error ?? 'Failed to enqueue render');
      }
      setActiveJob({
        jobId: data.jobId,
        stage: data.stage,
        progressPct: data.progressPct,
        errorCode: null,
      });
      toast.info('Render queued', `Job ${data.jobId} (${preset.label}) started.`);
    } catch (error) {
      toast.error('Export failed', error instanceof Error ? error.message : 'Unexpected error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRender = async () => {
    if (!activeJob) return;
    setConfirmCancel(false);
    const res = await fetch(`/api/renders/${encodeURIComponent(activeJob.jobId)}/cancel`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = (await res.json()) as ActiveJob;
      setActiveJob(data);
      toast.warning('Render cancelled', `Job ${data.jobId} stopped.`);
    }
  };

  const handleCreateApiKey = async () => {
    if (!newKeyName.trim() || newKeyScopes.length === 0) {
      toast.warning('Missing details', 'Provide a key name and select at least one scope.');
      return;
    }
    const res = await fetch('/api/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newKeyName.trim(), scopes: newKeyScopes }),
    });
    const data = (await res.json()) as {
      apiKey?: ApiKeyRecord;
      plaintextToken?: string;
      error?: string;
    };
    if (!res.ok || !data.apiKey || !data.plaintextToken) {
      toast.error('Key creation failed', data.error ?? 'Unexpected error');
      return;
    }
    setApiKeys((prev) => [...prev, data.apiKey!]);
    setCreatedToken(data.plaintextToken);
    setNewKeyName('');
    toast.success('API key created', 'Copy this token now — it is only shown once.');
  };

  const handleRevokeKey = async (id: string) => {
    const res = await fetch(`/api/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      setApiKeys((prev) => prev.filter((k) => k.id !== id));
      toast.info('API key revoked', 'Agent access removed immediately.');
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={tab === 'export' ? 'Export & Render Pipeline' : 'AI Agent API Keys'}
        description={
          tab === 'export'
            ? 'Server-side FFmpeg worker render with idempotent queueing and poster frame output.'
            : 'Scoped ave_... tokens for automated AI agent render pipelines.'
        }
        size="lg"
        footer={
          tab === 'export' ? (
            <div className="flex w-full items-center justify-between">
              {activeJob && !isTerminalStage(activeJob.stage) ? (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-semantic-danger/40 px-3 py-1.5 text-xs text-semantic-danger hover:bg-semantic-danger/10"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancel Render
                </button>
              ) : (
                <span className="font-mono text-[10px] text-studio-muted">
                  Poster frame @ {manifest.output.posterFrameSec}s
                </span>
              )}
              <button
                type="button"
                disabled={submitting || (activeJob !== null && !isTerminalStage(activeJob.stage))}
                onClick={handleStartExport}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent-cyan px-4 py-1.5 text-xs font-semibold text-studio-canvas hover:bg-accent-cyan-hover disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {submitting ? 'Queueing...' : 'Start Export'}
              </button>
            </div>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div className="flex gap-1 rounded-md border border-studio-border bg-studio-canvas p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab('export')}
              className={`flex-1 rounded px-3 py-1.5 font-medium transition ${
                tab === 'export'
                  ? 'bg-accent-cyan text-studio-canvas'
                  : 'text-studio-muted hover:text-studio-text'
              }`}
            >
              Export Presets
            </button>
            <button
              type="button"
              onClick={() => setTab('api_keys')}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded px-3 py-1.5 font-medium transition ${
                tab === 'api_keys'
                  ? 'bg-accent-cyan text-studio-canvas'
                  : 'text-studio-muted hover:text-studio-text'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              API Keys (ave_...)
            </button>
          </div>

          {tab === 'export' ? (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                {EXPORT_PRESETS.map((preset) => {
                  const selected = preset.id === presetId;
                  const estMb = estimateOutputSizeMb(preset, totalDurationSec);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setPresetId(preset.id)}
                      className={`rounded-lg border p-3 text-left transition ${
                        selected
                          ? 'border-accent-cyan bg-accent-cyan/10'
                          : 'border-studio-border bg-studio-canvas/60 hover:border-studio-muted'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-studio-text">
                          {preset.label}
                        </span>
                        <span className="font-mono text-[10px] text-accent-cyan">~{estMb} MB</span>
                      </div>
                      <p className="mt-1 text-[11px] text-studio-muted">{preset.description}</p>
                      <p className="mt-1 font-mono text-[10px] text-studio-muted">
                        {preset.resolution} · {preset.aspectRatio} · {preset.fps}fps ·{' '}
                        {preset.format.toUpperCase()}
                      </p>
                    </button>
                  );
                })}
              </div>

              {activeJob && (
                <div className="space-y-2 rounded-lg border border-studio-border bg-studio-canvas/70 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-studio-text">
                      <Play className="h-3 w-3 text-accent-cyan" />
                      {activeJob.stage}
                    </span>
                    <span className="font-mono text-accent-cyan">{activeJob.progressPct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-studio-elevated">
                    <div
                      className={`h-full transition-all ${
                        activeJob.stage === 'FAILED'
                          ? 'bg-semantic-danger'
                          : activeJob.stage === 'COMPLETED'
                            ? 'bg-semantic-success'
                            : 'bg-accent-cyan'
                      }`}
                      style={{ width: `${activeJob.progressPct}%` }}
                    />
                  </div>
                  <p className="font-mono text-[10px] text-studio-muted">
                    Job ID: {activeJob.jobId}
                    {activeJob.errorCode ? ` · Error: ${activeJob.errorCode}` : ''}
                  </p>
                  {activeJob.stage === 'COMPLETED' && activeJob.outputUrl && (
                    <div className="flex gap-3 text-xs">
                      <a className="text-accent-cyan underline" href={activeJob.outputUrl}>
                        Download video
                      </a>
                      {activeJob.posterUrl && (
                        <a className="text-accent-cyan underline" href={activeJob.posterUrl}>
                          Download poster
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {createdToken && (
                <div className="space-y-1.5 rounded-md border border-semantic-warning/40 bg-semantic-warning/10 p-3 text-xs">
                  <p className="font-semibold text-semantic-warning">
                    Save this key now (shown once)
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 truncate rounded bg-studio-canvas px-2 py-1 font-mono text-[11px] text-studio-text">
                      {createdToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(createdToken);
                        toast.success('Copied API key', 'Token copied to clipboard.');
                      }}
                      className="rounded border border-studio-border bg-studio-elevated p-1.5 text-accent-cyan"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2 rounded-lg border border-studio-border bg-studio-canvas/60 p-3">
                <input
                  type="text"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder="Key name (e.g. CI Render Agent)"
                  className="w-full rounded border border-studio-border bg-studio-panel px-2.5 py-1.5 text-xs text-studio-text"
                />
                <div className="flex flex-wrap gap-1.5">
                  {API_KEY_SCOPES.map((scope) => {
                    const checked = newKeyScopes.includes(scope);
                    return (
                      <button
                        key={scope}
                        type="button"
                        onClick={() =>
                          setNewKeyScopes((prev) =>
                            checked ? prev.filter((s) => s !== scope) : [...prev, scope],
                          )
                        }
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                          checked
                            ? 'border-accent-cyan bg-accent-cyan/15 text-accent-cyan'
                            : 'border-studio-border text-studio-muted'
                        }`}
                      >
                        {scope}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleCreateApiKey}
                  className="rounded-md bg-accent-cyan px-3 py-1.5 text-xs font-semibold text-studio-canvas"
                >
                  Create Scoped Key
                </button>
              </div>

              <ul className="space-y-1.5">
                {apiKeys.map((key) => (
                  <li
                    key={key.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-studio-border bg-studio-canvas/50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-studio-text">{key.name}</p>
                      <p className="font-mono text-[10px] text-studio-muted">
                        {key.prefix}•••• · {key.scopes.join(', ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Revoke ${key.name}`}
                      onClick={() => handleRevokeKey(key.id)}
                      className="rounded p-1 text-semantic-danger hover:bg-semantic-danger/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
                {apiKeys.length === 0 && (
                  <li className="rounded-md border border-dashed border-studio-border p-3 text-center text-[11px] text-studio-muted">
                    No active API keys yet.
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={handleCancelRender}
        title="Cancel Active Render?"
        description="Stopping this render job will mark it FAILED with error code CANCELLED_BY_USER."
        confirmLabel="Cancel Render"
      />
    </>
  );
}
