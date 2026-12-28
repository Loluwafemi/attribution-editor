import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { isKeyOwnedByTenant } from '@/db/tenant-scope';

export interface PresignPutParams {
  tenantId: string;
  storageKey: string;
  contentType: string;
  sizeBytes: number;
}

export interface WaveformExtractionRequest {
  tenantId: string;
  assetId: string;
  storageKey: string;
  waveformKey: string;
}

export function getS3Client(): S3Client {
  const endpoint = process.env.S3_ENDPOINT;
  const region = process.env.S3_REGION ?? 'us-east-1';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey || !process.env.S3_BUCKET) {
    throw new Error('S3 storage credentials (S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY) are required in live mode');
  }

  return new S3Client({
    region,
    endpoint: endpoint || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    credentials: { accessKeyId, secretAccessKey },
  });
}

export async function createPresignedPutUrl(params: PresignPutParams): Promise<string> {
  if (!isKeyOwnedByTenant(params.storageKey, params.tenantId)) {
    throw new Error('Storage key does not belong to tenant');
  }

  const bucket = process.env.S3_BUCKET;
  if (!bucket) {
    throw new Error('S3_BUCKET is not configured');
  }

  const expiresIn = Number(process.env.S3_PRESIGN_EXPIRES_SEC ?? 900);
  const client = getS3Client();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: params.storageKey,
    ContentType: params.contentType,
    ContentLength: params.sizeBytes,
  });

  return getSignedUrl(client, command, { expiresIn });
}

/**
 * Waveform extraction hook payload.
 * In Phase 4 this payload is pushed to Redis/BullMQ for FFmpeg/ffprobe peak extraction.
 */
export function buildWaveformExtractionJob(request: WaveformExtractionRequest) {
  if (!isKeyOwnedByTenant(request.storageKey, request.tenantId)) {
    throw new Error('Source storage key does not belong to tenant');
  }
  if (!isKeyOwnedByTenant(request.waveformKey, request.tenantId)) {
    throw new Error('Waveform storage key does not belong to tenant');
  }
  return {
    type: 'probe_and_waveform' as const,
    tenantId: request.tenantId,
    assetId: request.assetId,
    storageKey: request.storageKey,
    waveformKey: request.waveformKey,
    sampleBins: 64,
    enqueuedAt: new Date().toISOString(),
  };
}
