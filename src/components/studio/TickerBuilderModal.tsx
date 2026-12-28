'use client';

import { useEffect, useState } from 'react';
import { Modal, useToast } from '@/components/ui';
import type { NewsTickerRecord } from '@/lib/providers/types';

interface TickerBuilderModalProps {
  open: boolean;
  onClose: () => void;
  editing?: NewsTickerRecord | null;
  onSaved: (ticker: NewsTickerRecord, isEdit: boolean) => void;
}

export function TickerBuilderModal({
  open,
  onClose,
  editing,
  onSaved,
}: TickerBuilderModalProps) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [itemsText, setItemsText] = useState('');
  const [speedPxPerSec, setSpeedPxPerSec] = useState(90);
  const [position, setPosition] = useState<'top' | 'bottom'>('bottom');
  const [heightPx, setHeightPx] = useState(44);
  const [bgColor, setBgColor] = useState('#0B0D10');
  const [textColor, setTextColor] = useState('#F3F6FA');
  const [accentColor, setAccentColor] = useState('#06B6D4');
  const [separator, setSeparator] = useState(' • ');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setItemsText(editing.itemsJson.join('\n'));
      setSpeedPxPerSec(editing.speedPxPerSec);
      setPosition(editing.position);
      setHeightPx(editing.heightPx);
      setBgColor(editing.bgColor);
      setTextColor(editing.textColor);
      setAccentColor(editing.accentColor);
      setSeparator(editing.separator);
    } else {
      setName('');
      setItemsText('Breaking update from Studio Slate\nSubscribe for attribution-ready templates');
      setSpeedPxPerSec(90);
      setPosition('bottom');
      setHeightPx(44);
      setBgColor('#0B0D10');
      setTextColor('#F3F6FA');
      setAccentColor('#06B6D4');
      setSeparator(' • ');
    }
  }, [open, editing]);

  const previewItems = itemsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const handleSave = async () => {
    if (!name.trim() || previewItems.length === 0) {
      toast.warning('Missing fields', 'Enter a ticker name and at least one headline item.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        items: previewItems,
        speedPxPerSec,
        position,
        heightPx,
        bgColor,
        textColor,
        accentColor,
        separator: separator || ' • ',
        loopCount: 0,
      };
      const url = editing ? `/api/tickers/${encodeURIComponent(editing.id)}` : '/api/tickers';
      const method = editing ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ticker?: NewsTickerRecord; error?: string };
      if (!res.ok || !data.ticker) {
        throw new Error(data.error ?? 'Failed to save ticker');
      }

      toast.success(
        editing ? 'Ticker updated' : 'Ticker created',
        `"${data.ticker.name}" saved to your reusable ticker library.`,
      );
      onSaved(data.ticker, Boolean(editing));
      onClose();
    } catch (error) {
      toast.error('Ticker save failed', error instanceof Error ? error.message : 'Unexpected error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit News Ticker' : 'Create News Ticker'}
      description="Reusable scrolling strip preset persisted per tenant."
      size="lg"
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-md border border-studio-border bg-studio-elevated px-3.5 py-1.5 text-xs text-studio-text"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-md bg-accent-cyan px-3.5 py-1.5 text-xs font-semibold text-studio-canvas hover:bg-accent-cyan-hover disabled:opacity-50"
          >
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Ticker'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Live Preview Strip */}
        <div
          className="overflow-hidden rounded-md border border-studio-border px-3 flex items-center whitespace-nowrap text-xs font-medium"
          style={{
            backgroundColor: bgColor,
            color: textColor,
            height: `${Math.min(Math.max(heightPx, 28), 72)}px`,
            borderTop: position === 'bottom' ? `2px solid ${accentColor}` : undefined,
            borderBottom: position === 'top' ? `2px solid ${accentColor}` : undefined,
          }}
        >
          <span className="truncate">
            {(previewItems.length > 0 ? previewItems : ['Live ticker preview']).join(separator)}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Preset Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Breaking News"
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-3 py-1.5 text-xs text-studio-text outline-none focus:border-accent-cyan"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Position</label>
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value as 'top' | 'bottom')}
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-3 py-1.5 text-xs text-studio-text outline-none focus:border-accent-cyan"
            >
              <option value="bottom">Bottom</option>
              <option value="top">Top</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-studio-muted">
            Headlines (one per line)
          </label>
          <textarea
            rows={3}
            value={itemsText}
            onChange={(e) => setItemsText(e.target.value)}
            className="w-full rounded-md border border-studio-border bg-studio-canvas px-3 py-2 text-xs text-studio-text outline-none focus:border-accent-cyan"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Speed (px/s)</label>
            <input
              type="number"
              min={20}
              max={400}
              value={speedPxPerSec}
              onChange={(e) => setSpeedPxPerSec(Number(e.target.value))}
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-2.5 py-1.5 font-mono text-xs text-studio-text"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Height (px)</label>
            <input
              type="number"
              min={24}
              max={120}
              value={heightPx}
              onChange={(e) => setHeightPx(Number(e.target.value))}
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-2.5 py-1.5 font-mono text-xs text-studio-text"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Separator</label>
            <input
              type="text"
              value={separator}
              onChange={(e) => setSeparator(e.target.value)}
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-2.5 py-1.5 font-mono text-xs text-studio-text"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <label className="flex items-center justify-between rounded-md border border-studio-border bg-studio-canvas px-2.5 py-1.5 text-[11px] text-studio-muted">
            Background
            <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} />
          </label>
          <label className="flex items-center justify-between rounded-md border border-studio-border bg-studio-canvas px-2.5 py-1.5 text-[11px] text-studio-muted">
            Text
            <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} />
          </label>
          <label className="flex items-center justify-between rounded-md border border-studio-border bg-studio-canvas px-2.5 py-1.5 text-[11px] text-studio-muted">
            Accent
            <input
              type="color"
              value={accentColor}
              onChange={(e) => setAccentColor(e.target.value)}
            />
          </label>
        </div>
      </div>
    </Modal>
  );
}
