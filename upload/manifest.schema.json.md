{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://attribution-editor.local/schemas/manifest.v1.json",
  "title": "CompositionManifestV1",
  "type": "object",
  "required": ["version", "tenantId", "output", "slots", "audioPolicy"],
  "$defs": {
    "slotConfig": {
      "type": "object",
      "required": ["assetId"],
      "properties": {
        "assetId": { "type": "string", "minLength": 1 },
        "trimStartSec": { "type": "number", "minimum": 0, "default": 0 },
        "trimEndSec": { "type": ["number", "null"], "minimum": 0, "default": null },
        "volume": { "type": "number", "minimum": 0, "maximum": 2, "default": 1 },
        "muted": { "type": "boolean", "default": false },
        "fadeInSec": { "type": "number", "minimum": 0, "default": 0 },
        "fadeOutSec": { "type": "number", "minimum": 0, "default": 0 },
        "transitionOut": {
          "type": "object",
          "properties": {
            "type": { "enum": ["cut", "cross_dissolve", "fade_to_black"], "default": "cut" },
            "durationSec": { "type": "number", "minimum": 0, "maximum": 3, "default": 0.5 }
          }
        }
      }
    }
  },
  "properties": {
    "version": { "const": "1.0" },
    "tenantId": { "type": "string", "minLength": 1 },
    "projectId": { "type": "string" },
    "output": {
      "type": "object",
      "required": ["resolution", "fps", "format"],
      "properties": {
        "resolution": { "enum": ["720p", "1080p", "4k"] },
        "aspectRatio": { "enum": ["16:9", "9:16", "1:1"], "default": "16:9" },
        "fitMode": { "enum": ["fit", "fill"], "default": "fit" },
        "fps": { "enum": [24, 25, 30, 60] },
        "format": { "enum": ["mp4", "webm"] },
        "posterFrameSec": { "type": "number", "minimum": 0, "default": 0 }
      }
    },
    "slots": {
      "type": "object",
      "required": ["main"],
      "properties": {
        "intro": { "oneOf": [{ "type": "null" }, { "$ref": "#/$defs/slotConfig" }] },
        "main": { "$ref": "#/$defs/slotConfig" },
        "cast": { "oneOf": [{ "type": "null" }, { "$ref": "#/$defs/slotConfig" }] },
        "outro": { "oneOf": [{ "type": "null" }, { "$ref": "#/$defs/slotConfig" }] }
      }
    },
    "pipFlyer": {
      "type": ["object", "null"],
      "required": ["assetId", "window", "startSec", "durationSec"],
      "properties": {
        "assetId": { "type": "string", "description": "Asset ID of kind=flyer" },
        "startSec": { "type": "number", "minimum": 0 },
        "durationSec": { "type": "number", "exclusiveMinimum": 0 },
        "window": {
          "type": "object",
          "description": "Normalized coordinates (0.0 to 1.0) inside flyer canvas",
          "required": ["x", "y", "width", "height"],
          "properties": {
            "x": { "type": "number", "minimum": 0, "maximum": 1 },
            "y": { "type": "number", "minimum": 0, "maximum": 1 },
            "width": { "type": "number", "exclusiveMinimum": 0, "maximum": 1 },
            "height": { "type": "number", "exclusiveMinimum": 0, "maximum": 1 },
            "borderRadiusPx": { "type": "number", "minimum": 0, "default": 0 }
          }
        },
        "duckMainAudioDb": { "type": "number", "maximum": 0, "default": 0 }
      }
    },
    "watermark": {
      "type": ["object", "null"],
      "required": ["assetId", "position", "opacity", "scale"],
      "properties": {
        "assetId": { "type": "string", "description": "Asset ID of kind=watermark" },
        "position": { "enum": ["top-left", "top-right", "bottom-left", "bottom-right", "center"] },
        "opacity": { "type": "number", "minimum": 0.05, "maximum": 1 },
        "scale": { "type": "number", "minimum": 0.05, "maximum": 0.5 },
        "marginPx": { "type": "integer", "minimum": 0, "default": 24 },
        "animated": { "type": "boolean", "default": false }
      }
    },
    "tickers": {
      "type": "array",
      "description": "Selected news tickers and their scheduled time windows in the assembled video",
      "default": [],
      "items": {
        "type": "object",
        "required": ["id", "tickerId", "startSec", "position"],
        "properties": {
          "id": { "type": "string", "minLength": 1 },
          "tickerId": { "type": "string", "minLength": 1, "description": "Reference to news_tickers.id" },
          "scope": { "enum": ["full_video", "main_only"], "default": "full_video" },
          "startSec": { "type": "number", "minimum": 0 },
          "endSec": { "type": ["number", "null"], "description": "Optional end timestamp in seconds; null plays until end of scope" },
          "position": { "enum": ["top", "bottom"], "default": "bottom" },
          "opacity": { "type": "number", "minimum": 0.1, "maximum": 1, "default": 0.95 },
          "zIndex": { "type": "integer", "minimum": 1, "default": 10 }
        }
      }
    },
    "audioPolicy": {
      "type": "object",
      "required": ["sampleRate", "normalizeLoudness"],
      "properties": {
        "sampleRate": { "enum": [44100, 48000] },
        "normalizeLoudness": { "type": "boolean", "default": true },
        "targetLufs": { "type": "number", "default": -14 }
      }
    },
    "attribution": {
      "type": "object",
      "properties": {
        "creatorName": { "type": "string" },
        "copyrightNotice": { "type": "string" },
        "sourceUrl": { "type": "string", "format": "uri" },
        "embedMetadata": { "type": "boolean", "default": true }
      }
    }
  }
}
