import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const planTierEnum = pgEnum('plan_tier', ['free', 'pro']);
export const userRoleEnum = pgEnum('user_role', ['owner', 'editor', 'viewer']);
export const assetKindEnum = pgEnum('asset_kind', [
  'main',
  'intro',
  'cast',
  'flyer',
  'outro',
  'watermark',
]);
export const assetStatusEnum = pgEnum('asset_status', [
  'pending_upload',
  'uploaded',
  'ready',
  'failed',
]);
export const tickerPositionEnum = pgEnum('ticker_position', ['top', 'bottom']);
export const renderStageEnum = pgEnum('render_stage', [
  'QUEUED',
  'PROBING',
  'NORMALIZING',
  'COMPOSITING',
  'UPLOADING',
  'COMPLETED',
  'FAILED',
]);
export const driveSyncStatusEnum = pgEnum('drive_sync_status', [
  'connected',
  'token_expired',
  'disconnected',
  'error',
]);

export const tenants = pgTable(
  'tenants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    planTier: planTierEnum('plan_tier').notNull().default('free'),
    quotaRenderMinutes: integer('quota_render_minutes').notNull().default(60),
    retentionDays: integer('retention_days').notNull().default(30),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('tenants_slug_idx').on(table.slug)],
);

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    googleSub: text('google_sub').notNull(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    avatarUrl: text('avatar_url'),
    role: userRoleEnum('role').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('users_tenant_id_idx').on(table.tenantId),
    uniqueIndex('users_google_sub_idx').on(table.googleSub),
    uniqueIndex('users_email_idx').on(table.email),
  ],
);

export const apiKeys = pgTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    keyHash: text('key_hash').notNull(),
    scopes: jsonb('scopes').$type<string[]>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('api_keys_tenant_id_idx').on(table.tenantId),
    uniqueIndex('api_keys_key_hash_idx').on(table.keyHash),
  ],
);

export const assets = pgTable(
  'assets',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    kind: assetKindEnum('kind').notNull(),
    filename: text('filename').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    storageKey: text('storage_key').notNull(),
    waveformKey: text('waveform_key'),
    durationSec: real('duration_sec'),
    fps: real('fps'),
    width: integer('width'),
    height: integer('height'),
    audioChannels: integer('audio_channels'),
    sha256: text('sha256'),
    status: assetStatusEnum('status').notNull().default('pending_upload'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('assets_tenant_id_idx').on(table.tenantId),
    index('assets_tenant_kind_idx').on(table.tenantId, table.kind),
    uniqueIndex('assets_storage_key_idx').on(table.storageKey),
  ],
);

export const brandKits = pgTable(
  'brand_kits',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    introAssetId: text('intro_asset_id').references(() => assets.id, { onDelete: 'set null' }),
    outroAssetId: text('outro_asset_id').references(() => assets.id, { onDelete: 'set null' }),
    watermarkAssetId: text('watermark_asset_id').references(() => assets.id, {
      onDelete: 'set null',
    }),
    watermarkConfigJson: jsonb('watermark_config_json').$type<Record<string, unknown>>(),
    attributionJson: jsonb('attribution_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('brand_kits_tenant_id_idx').on(table.tenantId)],
);

export const newsTickers = pgTable(
  'news_tickers',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    itemsJson: jsonb('items_json').$type<string[]>().notNull(),
    speedPxPerSec: integer('speed_px_per_sec').notNull().default(90),
    position: tickerPositionEnum('position').notNull().default('bottom'),
    heightPx: integer('height_px').notNull().default(44),
    bgColor: text('bg_color').notNull().default('#0E1116'),
    textColor: text('text_color').notNull().default('#E6ECF3'),
    accentColor: text('accent_color').notNull().default('#22D3EE'),
    separator: text('separator').notNull().default(' • '),
    loopCount: integer('loop_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('news_tickers_tenant_id_idx').on(table.tenantId)],
);

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    activeManifestJson: jsonb('active_manifest_json').$type<Record<string, unknown>>().notNull(),
    autosavedAt: timestamp('autosaved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('projects_tenant_id_idx').on(table.tenantId)],
);

export const renderJobs = pgTable(
  'render_jobs',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    manifestSnapshotJson: jsonb('manifest_snapshot_json')
      .$type<Record<string, unknown>>()
      .notNull(),
    preset: text('preset').notNull().default('standard'),
    stage: renderStageEnum('stage').notNull().default('QUEUED'),
    progressPct: integer('progress_pct').notNull().default(0),
    outputKey: text('output_key'),
    posterKey: text('poster_key'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('render_jobs_tenant_id_idx').on(table.tenantId),
    index('render_jobs_tenant_stage_idx').on(table.tenantId, table.stage),
    uniqueIndex('render_jobs_tenant_idempotency_idx').on(table.tenantId, table.idempotencyKey),
  ],
);

export const usageEvents = pgTable(
  'usage_events',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    quantity: real('quantity').notNull().default(1),
    unit: text('unit').notNull().default('count'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('usage_events_tenant_id_idx').on(table.tenantId),
    index('usage_events_tenant_type_idx').on(table.tenantId, table.eventType),
  ],
);

export const driveSyncLinks = pgTable(
  'drive_sync_links',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    encryptedAccessToken: text('encrypted_access_token').notNull(),
    encryptedRefreshToken: text('encrypted_refresh_token'),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    folderId: text('folder_id'),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    status: driveSyncStatusEnum('status').notNull().default('connected'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('drive_sync_links_tenant_id_idx').on(table.tenantId),
    uniqueIndex('drive_sync_links_tenant_user_idx').on(table.tenantId, table.userId),
  ],
);
