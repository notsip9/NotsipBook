# Quick Start: NotsipBookapp + PistonBrowser Integration

## What's New?

✨ **New Feature:** Click "Search" button in NotsipBookapp to open PistonBrowser with automatic authentication

## 5-Minute Setup

### Step 1: Sync JWT Secret
Both projects must use the **same JWT secret**. Choose one:

```bash
# Generate new secret
openssl rand -hex 32

# Or use for development (not production):
MyTestSecret123456789ABCDEFGHIJ
```

### Step 2: Update Environment Files

**NotsipBookapp/.env:**
```bash
JWT_SECRET=<generate-a-long-random-value>
NEXT_PUBLIC_PISTON_URL=http://localhost:3001
```

**PistonBrowser/server/.env:**
```bash
NOTSIP_JWT_SECRET=<use-the-same-generated-jwt-secret>
NOTSIP_BOOKAPP_JWT_SECRET=<use-the-same-generated-jwt-secret>
NOTSIP_API_URL=http://localhost:4000
```

### Step 3: Start Services

**Terminal 1:**
```bash
cd NotsipBookapp
pnpm install
pnpm db:migrate   # First time only
pnpm dev
```

**Terminal 2:**
```bash
cd PistonBrowser
npm install
npm run origin:dev
```

**Terminal 3:**
```bash
cd PistonBrowser
npm run start   # or npm run web for web version
```

### Step 4: Test It

1. Open http://localhost:3000
2. Log in or register
3. Click "Search" button (📚 icon) in header
4. ✅ Redirected to http://localhost:3001 - already logged in!

## Files Changed

| File | Change | Purpose |
|------|--------|---------|
| `NotsipBookapp/components/workspace-switcher.tsx` | **NEW** | Navigation button component |
| `NotsipBookapp/components/header.tsx` | Modified | Integrated workspace switcher |
| `NotsipBookapp/backend/src/modules/auth/routes.ts` | Modified | Added `/auth/cross-app/verify` endpoint |
| `NotsipBookapp/.env.example` | Modified | Added `NEXT_PUBLIC_PISTON_URL` |
| `PistonBrowser/server/src/auth.ts` | Modified | Added `verifyNotsipBookappToken()` function |
| `PistonBrowser/server/src/index.ts` | Modified | Added `requireAuthOrCrossApp()` middleware |
| `PistonBrowser/server/src/config.ts` | Modified | Added cross-app JWT config |
| `PistonBrowser/server/.env.example` | Modified | Added cross-app environment variables |

## How It Works

```
┌─────────────────────────────────────────────────────────┐
│  User logs into NotsipBookapp                           │
├─────────────────────────────────────────────────────────┤
│  JWT Token created & stored in localStorage             │
├─────────────────────────────────────────────────────────┤
│  User clicks "Search" button                            │
├─────────────────────────────────────────────────────────┤
│  Redirects to PistonBrowser with JWT token              │
├─────────────────────────────────────────────────────────┤
│  PistonBrowser verifies token (same JWT_SECRET)         │
├─────────────────────────────────────────────────────────┤
│  ✅ User automatically logged in                        │
└─────────────────────────────────────────────────────────┘
```

## Key Configuration

| Setting | NotsipBookapp | PistonBrowser | Purpose |
|---------|---------------|---------------|---------|
| **JWT_SECRET** | `JWT_SECRET` | `NOTSIP_JWT_SECRET` | Token signing (must match!) |
| **Cross-App Secret** | - | `NOTSIP_BOOKAPP_JWT_SECRET` | Verify NotsipBookapp tokens (same value) |
| **App URLs** | - | `NOTSIP_API_URL` | Used for cross-app API calls |
| **Piston URL** | `NEXT_PUBLIC_PISTON_URL` | - | Where to redirect to |

## Troubleshooting

### "Invalid token" error
```bash
# Check both have same JWT_SECRET
grep JWT_SECRET NotsipBookapp/.env
grep NOTSIP_BOOKAPP_JWT_SECRET PistonBrowser/server/.env
# Values should match!
```

### Redirect not working
```bash
# Check NEXT_PUBLIC_PISTON_URL is set
grep NEXT_PUBLIC_PISTON_URL NotsipBookapp/.env
# Should be http://localhost:3001 or your PistonBrowser URL
```

### CORS errors
```bash
# Update CORS_ORIGINS in PistonBrowser/.env
CORS_ORIGINS=http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001
```

## Docker Compose (All-in-One)

For production or easier testing:

```bash
# Place at project root (parent of both NotsipBookapp and PistonBrowser)
cp NotsipBookapp/docker-compose.unified.yml docker-compose.yml

# Create shared database setup
cat > init-databases.sql <<'EOF'
CREATE DATABASE IF NOT EXISTS notsipbook;
CREATE DATABASE IF NOT EXISTS notsipbrowser;
GRANT ALL PRIVILEGES ON DATABASE notsipbook TO postgres;
GRANT ALL PRIVILEGES ON DATABASE notsipbrowser TO notsip;
EOF

# Create .env with generated secrets
JWT_SECRET="$(openssl rand -base64 48)"
INTERNAL_SERVICE_TOKEN="$(openssl rand -base64 48)"
printf "JWT_SECRET=%s\nINTERNAL_SERVICE_TOKEN=%s\n" "$JWT_SECRET" "$INTERNAL_SERVICE_TOKEN" > .env

# Start all services
docker-compose up --build
```

**Services available:**
- NotsipBookapp: http://localhost:3000
- PistonBrowser: http://localhost:3001
- NotsipBookapp API: http://localhost:4000
- PistonBrowser API: http://localhost:4110
- MinIO: http://localhost:9001
- Meilisearch: http://localhost:7700

## Next Steps

1. ✅ Complete basic setup above
2. 📖 Read `INTEGRATION_GUIDE.md` for detailed configuration
3. ✔️ Run through `INTEGRATION_VERIFICATION_CHECKLIST.md` to test
4. 🚀 Configure for production deployment

---

**Need help?** See `INTEGRATION_GUIDE.md` → Troubleshooting section
