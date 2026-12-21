# Resource CDN & Data-Split Migration Guide

This guide documents the long-term plan to cut git repository bloat and keep `dist` well below deployment budgets while preserving the existing local-first architecture.

## 1. Current Asset Footprint
- `public/unitpics/assets/*` (~14.4 MB, 1,412 files)
- `public/tactical-icons/assets/*` (~1.4 MB, 335 files)
- `public/bar-models/assets/*` (~1.7 MB, 81 files)
- `src/data/unit-defaults.json` (~5.7 MB, 1 monolithic file)

## 2. Reusing the Existing R2 Proxy in `vercel.json`
`vercel.json` already proxies `/bar-model-cdn/:path*` to Cloudflare R2 with `Cache-Control: public, max-age=31536000, immutable`.

Recommended bucket prefixes:
- `editp-assets/unitpics/assets/<hash>.webp`
- `editp-assets/tactical-icons/assets/<hash>.webp`
- `editp-assets/bar-models/assets/<hash>.webp`

Recommended Vercel rewrites (only enable after uploading assets):
```json
{
  "rewrites": [
    { "source": "/unitpics/assets/:path*", "destination": "https://<r2-domain>/editp-assets/unitpics/assets/:path*" },
    { "source": "/tactical-icons/assets/:path*", "destination": "https://<r2-domain>/editp-assets/tactical-icons/assets/:path*" },
    { "source": "/bar-models/assets/:path*", "destination": "https://<r2-domain>/editp-assets/bar-models/assets/:path*" }
  ]
}
```

## 3. Incremental Uploads
Run `node scripts/prepare-cdn-assets.mjs --write-index` to generate a SHA-256 index and print only new/changed files since the last upload (`.cache/cdn-asset-index.json`). Upload only entries reported in `toUpload` using `wrangler r2 object put` or `aws s3 cp` (R2 S3-compatible endpoint). Never delete older content-addressed hashes until cached builds expire.

## 4. Rollout & Rollback
1. Upload all current `unitpics`, `tactical-icons`, and `bar-models` hashes to R2.
2. Verify HTTP 200 + `immutable` headers against representative URLs from each manifest.
3. Add the Vercel rewrites above (or switch manifest base URLs via `VITE_ASSET_CDN_BASE`).
4. Remove the binary directories from git only after confirming production serves them cleanly.
5. Rollback: revert the `vercel.json` rewrite commit (or unset `VITE_ASSET_CDN_BASE`) while keeping manifests pinned.

## 5. Splitting `src/data/unit-defaults.json`
To reduce upfront JSON parsing and localize git diffs:
- Emit per-faction shards (`arm`, `cor`, `leg`, `rap`, `scav`, `other`) during `finalize-game-data-snapshot.mjs`.
- Keep the merged `unit-defaults.json` compatibility loader for Node tests/audits while allowing `useCoreGameData.js` to lazy-load shards as needed.
