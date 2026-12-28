import type { CompositionManifestV1 } from '@/lib/manifest';
import type { NewsTickerRecord } from '@/lib/providers/types';
import { computeSlotSegments } from '@/lib/timeline';

export interface CompileRenderPlanInput {
  manifest: CompositionManifestV1;
  assetPaths: Record<string, string>;
  assetDurations: Record<string, number>;
  tickerPresets: NewsTickerRecord[];
  outputPath: string;
  posterPath: string;
  videoBitrateMbps?: number;
  audioBitrateKbps?: number;
}

export interface CompiledRenderPlan {
  width: number;
  height: number;
  fps: number;
  totalDurationSec: number;
  inputs: string[];
  filterComplex: string;
  ffmpegArgs: string[];
  posterArgs: string[];
}

export function resolveOutputDimensions(
  resolution: '720p' | '1080p' | '4k',
  aspectRatio: '16:9' | '9:16' | '1:1',
): { width: number; height: number } {
  const base = resolution === '720p' ? 720 : resolution === '4k' ? 2160 : 1080;
  if (aspectRatio === '9:16') {
    return { width: base, height: Math.round((base * 16) / 9 / 2) * 2 };
  }
  if (aspectRatio === '1:1') {
    return { width: base, height: base };
  }
  return { width: Math.round((base * 16) / 9 / 2) * 2, height: base };
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/%/g, '\\%')
    .replace(/\r?\n/g, ' ');
}

function dbToLinearGain(db: number): number {
  const clamped = Math.min(0, Math.max(-48, db));
  return Math.round(Math.pow(10, clamped / 20) * 10000) / 10000;
}

function buildScaleFitOrFill(
  width: number,
  height: number,
  fitMode: 'fit' | 'fill',
): string {
  if (fitMode === 'fill') {
    return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
  }
  return `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`;
}

function buildWatermarkOverlayPosition(
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center',
  marginPx: number,
): string {
  switch (position) {
    case 'top-left':
      return `${marginPx}:${marginPx}`;
    case 'top-right':
      return `W-w-${marginPx}:${marginPx}`;
    case 'bottom-left':
      return `${marginPx}:H-h-${marginPx}`;
    case 'bottom-right':
      return `W-w-${marginPx}:H-h-${marginPx}`;
    case 'center':
      return '(W-w)/2:(H-h)/2';
  }
}

/**
 * Pure, deterministic FFmpeg filtergraph compiler for CompositionManifestV1.
 * Covers: trim, aspect ratio fit/fill, per-slot audio fades/mute/volume, transitions,
 * PiP flyer overlay + audio ducking, watermark anchor/opacity, timed scrolling tickers,
 * loudness normalization (-14 LUFS), attribution metadata, and poster frame extraction.
 */
export function compileFfmpegRenderPlan(input: CompileRenderPlanInput): CompiledRenderPlan {
  const { manifest, assetPaths, assetDurations, tickerPresets, outputPath, posterPath } = input;
  const { width, height } = resolveOutputDimensions(
    manifest.output.resolution,
    manifest.output.aspectRatio,
  );
  const fps = manifest.output.fps;
  const { segments, totalDurationSec } = computeSlotSegments(manifest, assetDurations);

  if (segments.length === 0) {
    throw new Error('Cannot compile FFmpeg plan with zero timeline segments');
  }

  const inputs: string[] = [];
  const filters: string[] = [];
  const scaleFilter = buildScaleFitOrFill(width, height, manifest.output.fitMode);
  const sampleRate = manifest.audioPolicy.sampleRate;

  // 1. Normalize each timeline slot (trim, scale fit/fill, fps, audio volume/mute/fade)
  segments.forEach((seg, idx) => {
    const slotCfg = manifest.slots[seg.slotKey];
    const src = assetPaths[seg.assetId];
    if (!src) throw new Error(`Missing local render input for asset ${seg.assetId}`);
    inputs.push(src);

    const vParts = [
      `trim=start=${seg.trimStartSec}:end=${seg.trimEndSec}`,
      'setpts=PTS-STARTPTS',
      scaleFilter,
      `fps=${fps}`,
      'format=yuv420p',
    ];
    if (seg.transitionOutType === 'fade_to_black' && seg.transitionOutSec > 0) {
      const fadeStart = Math.max(0, seg.durationSec - seg.transitionOutSec);
      vParts.push(`fade=t=out:st=${fadeStart.toFixed(2)}:d=${seg.transitionOutSec.toFixed(2)}`);
    }
    filters.push(`[${idx}:v]${vParts.join(',')}[v${idx}]`);

    const gain = slotCfg?.muted ? 0 : (slotCfg?.volume ?? 1);
    const aParts = [
      `atrim=start=${seg.trimStartSec}:end=${seg.trimEndSec}`,
      'asetpts=PTS-STARTPTS',
      `aresample=${sampleRate}`,
      `aformat=sample_rates=${sampleRate}:channel_layouts=stereo`,
      `volume=${gain.toFixed(3)}`,
    ];
    if (slotCfg?.fadeInSec && slotCfg.fadeInSec > 0) {
      aParts.push(`afade=t=in:st=0:d=${slotCfg.fadeInSec.toFixed(2)}`);
    }
    if (slotCfg?.fadeOutSec && slotCfg.fadeOutSec > 0) {
      const fadeStart = Math.max(0, seg.durationSec - slotCfg.fadeOutSec);
      aParts.push(`afade=t=out:st=${fadeStart.toFixed(2)}:d=${slotCfg.fadeOutSec.toFixed(2)}`);
    }
    filters.push(`[${idx}:a]${aParts.join(',')}[a${idx}]`);
  });

  // 2. Concatenate or cross-dissolve segments
  let videoLabel = 'v0';
  let audioLabel = 'a0';
  let runningDuration = segments[0].durationSec;

  if (segments.length > 1) {
    for (let i = 1; i < segments.length; i += 1) {
      const prevSeg = segments[i - 1];
      const nextV = `vx${i}`;
      const nextA = `ax${i}`;
      if (prevSeg.transitionOutType === 'cross_dissolve' && prevSeg.transitionOutSec > 0) {
        const trDur = Math.min(
          prevSeg.transitionOutSec,
          prevSeg.durationSec / 2,
          segments[i].durationSec / 2,
        );
        const offset = Math.max(0, runningDuration - trDur);
        filters.push(
          `[${videoLabel}][v${i}]xfade=transition=fade:duration=${trDur.toFixed(2)}:offset=${offset.toFixed(2)}[${nextV}]`,
        );
        filters.push(`[${audioLabel}][a${i}]acrossfade=d=${trDur.toFixed(2)}[${nextA}]`);
        runningDuration = Math.max(0.25, runningDuration + segments[i].durationSec - trDur);
      } else {
        filters.push(
          `[${videoLabel}][${audioLabel}][v${i}][a${i}]concat=n=2:v=1:a=1[${nextV}][${nextA}]`,
        );
        runningDuration += segments[i].durationSec;
      }
      videoLabel = nextV;
      audioLabel = nextA;
    }
  }

  // 3. Optional PiP Flyer window overlay + main audio ducking
  if (manifest.pipFlyer) {
    const pip = manifest.pipFlyer;
    const pipIdx = inputs.length;
    const pipPath = assetPaths[pip.assetId];
    if (!pipPath) throw new Error(`Missing local render input for asset ${pip.assetId}`);
    inputs.push(pipPath);

    const px = Math.round(pip.window.x * width);
    const py = Math.round(pip.window.y * height);
    const pw = Math.max(32, Math.round(pip.window.width * width));
    const ph = Math.max(32, Math.round(pip.window.height * height));
    const endSec = pip.startSec + pip.durationSec;

    filters.push(`[${pipIdx}:v]scale=${pw}:${ph}[pipScaled]`);
    filters.push(
      `[${videoLabel}][pipScaled]overlay=${px}:${py}:enable='between(t,${pip.startSec.toFixed(2)},${endSec.toFixed(2)})'[vpip]`,
    );
    videoLabel = 'vpip';

    if (pip.duckMainAudioDb < 0) {
      const duckGain = dbToLinearGain(pip.duckMainAudioDb);
      filters.push(
        `[${audioLabel}]volume=${duckGain}:enable='between(t,${pip.startSec.toFixed(2)},${endSec.toFixed(2)})'[aduck]`,
      );
      audioLabel = 'aduck';
    }
  }

  // 4. Optional Watermark overlay
  if (manifest.watermark) {
    const wm = manifest.watermark;
    const wmIdx = inputs.length;
    const watermarkPath = assetPaths[wm.assetId];
    if (!watermarkPath) throw new Error(`Missing local render input for asset ${wm.assetId}`);
    inputs.push(watermarkPath);

    const wmWidth = Math.max(24, Math.round(width * wm.scale));
    const overlayPos = buildWatermarkOverlayPosition(wm.position, wm.marginPx);
    filters.push(
      `[${wmIdx}:v]scale=${wmWidth}:-1,format=rgba,colorchannelmixer=aa=${wm.opacity.toFixed(2)}[wmPrepared]`,
    );
    filters.push(`[${videoLabel}][wmPrepared]overlay=${overlayPos}[vwm]`);
    videoLabel = 'vwm';
  }

  // 5. Timed scrolling news tickers[]
  const mainSegment = segments.find((segment) => segment.slotKey === 'main');
  [...manifest.tickers]
    .sort((left, right) => left.zIndex - right.zIndex)
    .forEach((scheduled, idx) => {
      const preset = tickerPresets.find((t) => t.id === scheduled.tickerId);
      if (!preset) throw new Error(`Missing tenant ticker preset ${scheduled.tickerId}`);
      if (preset.itemsJson.length === 0) return;

      const endSec = scheduled.endSec ?? totalDurationSec;
      const windows =
        scheduled.scope === 'main_only' && mainSegment
          ? [
              {
                start: Math.max(scheduled.startSec, mainSegment.startSec),
                end: Math.min(endSec, mainSegment.endSec),
              },
            ].filter((window) => window.end > window.start)
          : scheduled.scope === 'main_only'
            ? []
            : [{ start: scheduled.startSec, end: endSec }];
      if (windows.length === 0) return;
      if (
        !/^#[\da-f]{6}$/i.test(preset.bgColor) ||
        !/^#[\da-f]{6}$/i.test(preset.textColor) ||
        !Number.isInteger(preset.heightPx) ||
        preset.heightPx < 10 ||
        preset.heightPx > 500 ||
        !Number.isInteger(preset.speedPxPerSec) ||
        preset.speedPxPerSec < 1 ||
        preset.speedPxPerSec > 2_000
      ) {
        throw new Error(`Ticker preset ${preset.id} has invalid rendering settings`);
      }
      const enableExpr = windows
        .map((window) => `between(t,${window.start.toFixed(2)},${window.end.toFixed(2)})`)
        .join('+');
      const scrollStart = windows[0].start;
      const barY = scheduled.position === 'top' ? '0' : `ih-${preset.heightPx}`;
      const textY =
        scheduled.position === 'top'
          ? `${Math.round(preset.heightPx / 2 - 9)}`
          : `h-${Math.round(preset.heightPx / 2 + 9)}`;
      const text = escapeDrawtext(preset.itemsJson.join(preset.separator));
      const nextLabel = `vtck${idx}`;

      filters.push(
        `[${videoLabel}]drawbox=x=0:y=${barY}:w=iw:h=${preset.heightPx}:color=${preset.bgColor}@${scheduled.opacity.toFixed(2)}:t=fill:enable='${enableExpr}',drawtext=text='${text}':fontcolor=${preset.textColor}@${scheduled.opacity.toFixed(2)}:fontsize=20:y=${textY}:x=w-mod((t-${scrollStart.toFixed(2)})*${preset.speedPxPerSec}\\,w+tw):enable='${enableExpr}'[${nextLabel}]`,
      );
      videoLabel = nextLabel;
    });

  // 6. Optional loudness normalization (-14 LUFS default)
  if (manifest.audioPolicy.normalizeLoudness) {
    const targetLufs = manifest.audioPolicy.targetLufs ?? -14;
    if (!Number.isFinite(targetLufs) || targetLufs < -36 || targetLufs > 0) {
      throw new Error('audioPolicy.targetLufs must be between -36 and 0');
    }
    filters.push(`[${audioLabel}]loudnorm=I=${targetLufs}:TP=-1.5:LRA=11[aout]`);
    audioLabel = 'aout';
  }

  const filterComplex = filters.join(';');
  const ffmpegArgs: string[] = ['-y'];
  for (const src of inputs) {
    ffmpegArgs.push('-i', src);
  }
  ffmpegArgs.push(
    '-filter_complex',
    filterComplex,
    '-map',
    `[${videoLabel}]`,
    '-map',
    `[${audioLabel}]`,
    '-r',
    String(fps),
    '-c:v',
    manifest.output.format === 'webm' ? 'libvpx-vp9' : 'libx264',
    '-c:a',
    manifest.output.format === 'webm' ? 'libopus' : 'aac',
  );
  if (input.videoBitrateMbps !== undefined) {
    ffmpegArgs.push('-b:v', `${input.videoBitrateMbps}M`);
  }
  if (input.audioBitrateKbps !== undefined) {
    ffmpegArgs.push('-b:a', `${input.audioBitrateKbps}k`);
  }
  if (manifest.output.format === 'mp4') ffmpegArgs.push('-movflags', '+faststart');

  if (manifest.attribution?.embedMetadata) {
    if (manifest.attribution.creatorName) {
      ffmpegArgs.push('-metadata', `artist=${manifest.attribution.creatorName}`);
    }
    if (manifest.attribution.copyrightNotice) {
      ffmpegArgs.push('-metadata', `copyright=${manifest.attribution.copyrightNotice}`);
    }
    if (manifest.attribution.sourceUrl) {
      ffmpegArgs.push('-metadata', `comment=${manifest.attribution.sourceUrl}`);
    }
  }

  ffmpegArgs.push(outputPath);

  const posterTime = Math.min(Math.max(0, manifest.output.posterFrameSec), totalDurationSec);
  const posterArgs = [
    '-y',
    '-ss',
    posterTime.toFixed(2),
    '-i',
    outputPath,
    '-frames:v',
    '1',
    '-q:v',
    '2',
    posterPath,
  ];

  return {
    width,
    height,
    fps,
    totalDurationSec,
    inputs,
    filterComplex,
    ffmpegArgs,
    posterArgs,
  };
}
