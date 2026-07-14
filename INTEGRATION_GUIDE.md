# Project Integration Guide: NotsipBookapp + PistonBrowser

This guide explains how to integrate and run both projects together.

## Overview

- **NotsipBookapp**: Social platform running on http://localhost:3000
- **PistonBrowser**: Knowledge/search platform running on http://localhost:3001
- **Shared Authentication**: Both platforms share JWT tokens
- **Cross-App Navigation**: Button in NotsipBookapp navigates to PistonBrowser

## Prerequisites

1. Both projects cloned to same parent directory:
   ```
   /projects/
   ├── NotsipBookapp/
   └── PistonBrowser/
   ```

2. Environment variables configured:
   - NotsipBookapp: `.env` file (existing)
   - PistonBrowser: `server/.env` file (existing)

## Running Both Projects Together

### Option 1: Native (Node.js) - Recommended for Development

**Terminal 1 - NotsipBookapp:**
```bash
cd NotsipBookapp
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm dev
```
- Frontend: http://localhost:3000
- API: http://localhost:4000
- Wallet: http://localhost:4100

**Terminal 2 - PistonBrowser:**
```bash
cd PistonBrowser
npm install
npm run origin:dev
```
- Origin Server: http://localhost:4100
- Admin UI: http://localhost:4100/admin

**Terminal 3 - PistonBrowser Frontend:**
```bash
cd PistonBrowser
npm run start
```
- App: http://localhost:8081 (Expo) or http://localhost:3001 (web)

### Option 2: Docker Compose - Recommended for Production

**Prerequisites:**
- Docker and Docker Compose installed
- Both projects in same parent directory

**Setup:**

1. **Create unified docker-compose.yml** at project root:
   ```bash
   cp NotsipBookapp/docker-compose.unified.yml docker-compose.yml
   ```

2. **Create database initialization script** at project root:
   ```bash
   cat > init-databases.sql <<'EOF'
   CREATE DATABASE IF NOT EXISTS notsipbook;
   CREATE DATABASE IF NOT EXISTS notsipbrowser;
   GRANT ALL PRIVILEGES ON DATABASE notsipbook TO postgres;
   GRANT ALL PRIVILEGES ON DATABASE notsipbrowser TO notsip;
   EOF
   ```

3. **Configure shared JWT secret** in `.env` file:
   ```bash
   cat > .env <<'EOF'
   JWT_SECRET=your-64-character-hex-secret-string-here
   INTERNAL_SERVICE_TOKEN=another-64-character-secret
   EOF
   ```

4. **Start the unified stack:**
   ```bash
   docker-compose up --build
   ```

5. **Access the services:**
   - NotsipBookapp: http://localhost:3000
   - PistonBrowser: http://localhost:3001
   - NotsipBookapp API: http://localhost:4000
   - PistonBrowser Origin: http://localhost:4110
   - MinIO Console: http://localhost:9001
   - Meilisearch: http://localhost:7700

## Key Integration Points

### 1. JWT Token Verification

**NotsipBookapp** → New endpoint: `POST /auth/cross-app/verify`
- Verifies tokens from any cross-app client
- Returns user info and token claims

**PistonBrowser** → New middleware: `requireAuthOrCrossApp()`
- Accepts both internal tokens and NotsipBookapp tokens
- Uses shared `NOTSIP_BOOKAPP_JWT_SECRET` to verify

### 2. Workspace Navigation Button

**Location:** NotsipBookapp Header component
**File:** `app/components/workspace-switcher.tsx`
**URL:** Uses `NEXT_PUBLIC_PISTON_URL` environment variable
**Action:** Redirects to PistonBrowser search workspace

### 3. Environment Variables

#### NotsipBookapp (`.env`)
```bash
JWT_SECRET=match-piston-browser-secret
NEXT_PUBLIC_PISTON_URL=http://localhost:3001
```

#### PistonBrowser (`server/.env`)
```bash
NOTSIP_JWT_SECRET=match-notsipbookapp-secret
NOTSIP_BOOKAPP_JWT_SECRET=match-notsipbookapp-secret
NOTSIP_API_URL=http://localhost:4000
```

## Authentication Flow

1. User logs into NotsipBookapp (http://localhost:3000)
2. JWT token stored in localStorage/cookies
3. User clicks "Search" button in header
4. Redirected to PistonBrowser (http://localhost:3001)
5. PistonBrowser reads JWT from localStorage
6. Token validated via `POST /auth/cross-app/verify` (if needed)
7. User logged in automatically without re-authentication

## Token Sync Between Platforms

### Frontend Token Persistence
- **NotsipBookapp:** Stores token in `localStorage` or `HttpOnly` cookies
- **PistonBrowser:** Reads same token from `localStorage` on app load
- **Middleware:** `verifyNotsipBookappToken()` validates token format and signature

### Token Rotation
- NotsipBookapp: Refresh token every 30 minutes
- PistonBrowser: Accepts both fresh and recently-refreshed tokens
- Both: Use same JWT_SECRET for signing/verification

## Troubleshooting

### Issue: "Invalid token" when navigating to PistonBrowser

**Cause:** JWT_SECRET mismatch between projects

**Solution:**
1. Verify both `.env` files have same `JWT_SECRET` value
2. For Docker: Ensure `JWT_SECRET` in root `.env` is passed to both services
3. Restart services after changing JWT_SECRET

### Issue: CORS errors between platforms

**Solution:** Ensure `CORS_ORIGINS` in PistonBrowser includes NotsipBookapp URLs:
```bash
CORS_ORIGINS=http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001
```

### Issue: Token expires immediately in PistonBrowser

**Cause:** Token TTL mismatch or clock skew

**Solution:**
1. Verify system clocks are synchronized
2. Check `ACCESS_TOKEN_TTL_MINUTES` in both apps (should be 30+)
3. Ensure Meilisearch and PostgreSQL are ready before starting services

## Database Management

### NotsipBookapp Database
```bash
# Connect to notsipbook database
psql postgresql://postgres:postgres@localhost:5432/notsipbook

# Run migrations
cd NotsipBookapp
pnpm db:migrate
```

### PistonBrowser Database
```bash
# Connect to notsipbrowser database
psql postgresql://notsip:notsip@localhost:5432/notsipbrowser
```

### Docker PostgreSQL Access
```bash
# From host machine
docker-compose exec postgres psql -U postgres -d notsipbook

# From another container
docker-compose exec postgres psql -h postgres -U postgres -d notsipbook
```

## File Changes Summary

### New Files
- `NotsipBookapp/components/workspace-switcher.tsx` - Navigation button component
- `PistonBrowser/server/src/auth.ts` - New function `verifyNotsipBookappToken()`

### Modified Files
- `NotsipBookapp/backend/src/modules/auth/routes.ts` - Added `/auth/cross-app/verify` endpoint
- `NotsipBookapp/components/header.tsx` - Imported and added WorkspaceSwitcher component
- `NotsipBookapp/.env.example` - Added `NEXT_PUBLIC_PISTON_URL`
- `PistonBrowser/server/src/config.ts` - Added `notsipJwtSecret` and `notsipApiUrl` config
- `PistonBrowser/server/src/index.ts` - Added `requireAuthOrCrossApp()` middleware
- `PistonBrowser/server/.env.example` - Added new cross-app variables

## Next Steps

1. **Testing:**
   - [ ] Log in to NotsipBookapp
   - [ ] Click "Search" button in header
   - [ ] Verify redirected to PistonBrowser
   - [ ] Verify already authenticated (no login form)
   - [ ] Use search functionality
   - [ ] Log out and verify both apps cleared

2. **Production Deployment:**
   - [ ] Use strong, unique JWT_SECRET (64+ character hex string)
   - [ ] Configure proper CORS_ORIGINS
   - [ ] Set up HTTPS/TLS certificates
   - [ ] Configure database backups
   - [ ] Set up monitoring and alerts

3. **Performance:**
   - [ ] Add request caching headers
   - [ ] Configure database connection pooling
   - [ ] Monitor token refresh performance
   - [ ] Profile search/auth endpoints

## Support

For issues or questions:
1. Check troubleshooting section above
2. Review environment variable configuration
3. Check logs: `docker-compose logs <service-name>`
4. Verify network connectivity: `docker network ls`
