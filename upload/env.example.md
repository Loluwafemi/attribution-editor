# App & Runtime
NODE_ENV=development
APP_URL=http://localhost:3000
# Required for API key creation/authentication; use a high-entropy value in live deployments.
API_KEY_PEPPER=change-me-to-a-long-random-secret

# Database (PostgreSQL)
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/attribution_editor

# Queue & Cache (Redis)
REDIS_URL=redis://localhost:6379
# Run the separate render consumer with: pnpm worker:render

# Object Storage (S3 / Cloudflare R2 / MinIO)
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_BUCKET=attribution-editor
S3_ACCESS_KEY_ID=minioadmin
S3_SECRET_ACCESS_KEY=minioadmin
S3_FORCE_PATH_STYLE=true
S3_PRESIGN_EXPIRES_SEC=900

# Authentication & Google Drive Sync
AUTH_SECRET=change-me-auth-secret
GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
GOOGLE_DRIVE_SCOPES="openid email profile https://www.googleapis.com/auth/drive.file"
TOKEN_ENCRYPTION_KEY=change-me-32-byte-base64-or-hex-key

# FFmpeg Render Worker
FFMPEG_PATH=ffmpeg
FFPROBE_PATH=ffprobe
WORKER_CONCURRENCY=1
WORKER_JOB_TIMEOUT_SEC=900
MAX_ACTIVE_JOBS_PER_TENANT=2
DEFAULT_TARGET_LUFS=-14

# Optional Webhooks & Feature Flags
WEBHOOK_SIGNING_SECRET=change-me-webhook-secret
FEATURE_4K_EXPORT=false
FEATURE_ANIMATED_WATERMARK=false
FEATURE_MULTI_TICKER_OVERLAP=true
