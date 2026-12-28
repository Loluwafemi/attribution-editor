'use client';

import { useState } from 'react';
import { Cloud, RefreshCw, Unplug } from 'lucide-react';
import { ConfirmDialog, Modal, useToast } from '@/components/ui';
import type { DriveSyncResult } from '@/lib/drive/client';

interface DriveSyncModalProps {
  open: boolean;
  onClose: () => void;
  status: DriveSyncResult;
  onStatusChange: (next: DriveSyncResult) => void;
}

export function DriveSyncModal({
  open,
  onClose,
  status,
  onStatusChange,
}: DriveSyncModalProps) {
  const { toast } = useToast();
  const [syncing, setSyncing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/drive/sync', { method: 'POST' });
      const data = (await res.json()) as DriveSyncResult;
      onStatusChange(data);
      if (!res.ok) {
        if (data.errorCode === 'DRIVE_TOKEN_EXPIRED') {
          toast.warning('Google Drive token expired', 'Reconnect Google Drive to resume sync.');
        } else {
          toast.error('Drive sync failed', data.errorCode ?? 'Unable to sync workspace.');
        }
        return;
      }
      toast.success(
        'Google Drive synced',
        `Mirrored ${data.syncedFiles?.join(', ') ?? 'workspace files'}.`,
      );
    } catch {
      toast.error('Drive sync failed', 'Network error while reaching /api/drive/sync.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    setConfirmDisconnect(false);
    const res = await fetch('/api/drive/disconnect', { method: 'DELETE' });
    if (res.ok) {
      onStatusChange({
        connected: false,
        folderId: null,
        lastSyncedAt: null,
        tokenExpired: false,
      });
      toast.info('Google Drive disconnected', 'Workspace mirror sync has been revoked.');
    } else {
      toast.error('Disconnect failed', 'Unable to revoke Google Drive sync.');
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Google Drive Workspace Sync"
        description="Mirrors manifests, Brand Vault metadata, and tickers to your isolated drive.file folder."
        size="sm"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            {status.connected ? (
              <button
                type="button"
                onClick={() => setConfirmDisconnect(true)}
                className="inline-flex items-center gap-1 rounded-md border border-semantic-danger/40 px-2.5 py-1.5 text-xs text-semantic-danger hover:bg-semantic-danger/10"
              >
                <Unplug className="h-3.5 w-3.5" />
                Disconnect
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              disabled={syncing || !status.connected}
              onClick={handleSync}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent-cyan px-3.5 py-1.5 text-xs font-semibold text-studio-canvas hover:bg-accent-cyan-hover disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Now'}
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between rounded-lg border border-studio-border bg-studio-canvas/70 p-3">
            <span className="flex items-center gap-2 text-studio-text">
              <Cloud className="h-4 w-4 text-accent-cyan" />
              Status
            </span>
            <span
              className={`font-medium ${
                status.tokenExpired
                  ? 'text-semantic-warning'
                  : status.connected
                    ? 'text-semantic-success'
                    : 'text-studio-muted'
              }`}
            >
              {status.tokenExpired
                ? 'Token Expired'
                : status.connected
                  ? 'Connected'
                  : 'Not Connected'}
            </span>
          </div>

          <div className="space-y-1.5 rounded-lg border border-studio-border bg-studio-canvas/70 p-3 font-mono text-[11px] text-studio-muted">
            <p>Folder: {status.folderId ?? '—'}</p>
            <p>
              Last synced:{' '}
              {status.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString() : 'Never'}
            </p>
          </div>

          {status.tokenExpired && (
            <div className="rounded-md border border-semantic-warning/40 bg-semantic-warning/10 p-2.5 text-[11px] text-semantic-warning">
              Your Drive token expired.{' '}
              <a href="/api/auth/google" className="underline">
                Reconnect Google Drive
              </a>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        onConfirm={handleDisconnect}
        title="Disconnect Google Drive?"
        description="Your existing files in Google Drive stay untouched, but automatic workspace mirroring will stop until you reconnect."
        confirmLabel="Disconnect Drive"
      />
    </>
  );
}
