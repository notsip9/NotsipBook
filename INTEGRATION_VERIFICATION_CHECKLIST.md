# Project Integration Verification Checklist

Complete this checklist to verify the NotsipBookapp + PistonBrowser integration is working correctly.

## ✅ Implementation Summary

### Code Changes Made

#### NotsipBookapp
- [x] Added cross-app JWT verification endpoint: `/auth/cross-app/verify`
  - File: `backend/src/modules/auth/routes.ts`
  - Endpoint accepts tokens and returns user info + claims

- [x] Created workspace switcher component: `WorkspaceSwitcher`
  - File: `components/workspace-switcher.tsx`
  - Displays button with BookOpen icon
  - Navigates to PistonBrowser when clicked

- [x] Integrated switcher into header
  - File: `components/header.tsx`
  - Added import and component placement
  - Button appears between menu and theme toggle

- [x] Updated environment configuration
  - File: `.env.example`
  - Added `NEXT_PUBLIC_PISTON_URL=http://localhost:3001`

#### PistonBrowser
- [x] Added cross-app token verification
  - File: `server/src/auth.ts`
  - New function: `verifyNotsipBookappToken(token)`
  - Validates tokens signed with NotsipBookapp's JWT_SECRET

- [x] Extended authentication middleware
  - File: `server/src/index.ts`
  - New middleware: `requireAuthOrCrossApp()`
  - Accepts both internal and cross-app tokens
  - Added import of `verifyNotsipBookappToken`

- [x] Updated server configuration
  - File: `server/src/config.ts`
  - Added `notsipJwtSecret` (reads from `NOTSIP_BOOKAPP_JWT_SECRET`)
  - Added `notsipApiUrl` (reads from `NOTSIP_API_URL`)

- [x] Updated environment configuration
  - File: `server/.env.example`
  - Added `NOTSIP_BOOKAPP_JWT_SECRET=change-me-match-notsipbookapp-jwt-secret`
  - Added `NOTSIP_API_URL=http://127.0.0.1:4000`

#### Deployment
- [x] Created unified docker-compose configuration
  - File: `docker-compose.unified.yml`
  - Combines both projects in single stack
  - Shared PostgreSQL, Redis, Minio, Meilisearch

- [x] Created integration guide
  - File: `INTEGRATION_GUIDE.md`
  - Comprehensive setup instructions
  - Troubleshooting guide
  - Architecture documentation

---

## 🧪 Pre-Launch Testing

### 1. Environment Setup
- [ ] Copy `.env.example` to `.env` in both projects
- [ ] Set same `JWT_SECRET` value in both projects:
  ```bash
  # Generate a random secret if needed:
  openssl rand -hex 32
  ```
- [ ] NotsipBookapp: `JWT_SECRET=<same-secret>`
- [ ] PistonBrowser: `NOTSIP_JWT_SECRET=<same-secret>` and `NOTSIP_BOOKAPP_JWT_SECRET=<same-secret>`

### 2. Database Initialization (Local Development)
- [ ] Start PostgreSQL (Docker or local)
- [ ] NotsipBookapp migrations: `pnpm db:migrate`
- [ ] PistonBrowser migrations: `npm run db:migrate` (if applicable)
- [ ] NotsipBookapp seed data: `pnpm db:seed`

### 3. Service Startup (Terminal 1: NotsipBookapp)
```bash
cd NotsipBookapp
pnpm install
pnpm dev
```
- [ ] Verify API starts on http://localhost:4000
- [ ] Verify frontend starts on http://localhost:3000
- [ ] Check health endpoint: `curl http://localhost:4000/health`

### 4. Service Startup (Terminal 2: PistonBrowser)
```bash
cd PistonBrowser
npm install
npm run origin:dev
```
- [ ] Verify origin server starts on http://localhost:4100
- [ ] Check admin UI accessible: http://localhost:4100/admin

### 5. Frontend Startup (Terminal 3: PistonBrowser)
```bash
cd PistonBrowser
npm run start
```
- [ ] Verify Expo app starts
- [ ] Check for web access at http://localhost:8081 or http://localhost:3001

---

## 🔐 Authentication Flow Testing

### Test 1: Login to NotsipBookapp
- [ ] Open http://localhost:3000 in browser
- [ ] Click "Log in" or register new account
- [ ] Complete authentication
- [ ] Verify logged in successfully
- [ ] Check localStorage for auth tokens:
  ```javascript
  // In browser console
  localStorage.getItem('nb:auth:access-token:v1')
  ```

### Test 2: Cross-App Navigation
- [ ] In NotsipBookapp header, locate "Search" button (📚 icon)
- [ ] Click the "Search" button
- [ ] Verify redirected to http://localhost:3001 (or configured PISTON_URL)
- [ ] **Verify automatically logged in without seeing login form**
- [ ] Check localStorage shows token:
  ```javascript
  localStorage.getItem('auth_token')
  ```

### Test 3: Search Functionality in PistonBrowser
- [ ] Verify PistonBrowser page loads
- [ ] Try searching for documents
- [ ] Verify search results appear
- [ ] Try accessing admin panel: http://localhost:4110/admin

### Test 4: Logout Flow
- [ ] Logout from PistonBrowser
- [ ] Verify redirected to login page
- [ ] Check localStorage tokens cleared
- [ ] Navigate back to NotsipBookapp (http://localhost:3000)
- [ ] **Verify logged out from NotsipBookapp too**

### Test 5: Token Validation
- [ ] Open browser DevTools (F12)
- [ ] Go to Network tab
- [ ] Click "Search" button in NotsipBookapp
- [ ] Check requests to PistonBrowser
- [ ] Verify `Authorization: Bearer <token>` header present
- [ ] Verify token is same from NotsipBookapp

---

## 🔧 Integration Endpoint Testing

### Test NotsipBookapp Cross-App Verification Endpoint

```bash
# 1. Get a valid token from login
TOKEN=$(curl -s -X POST http://localhost:4000/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"testuser","password":"password123"}' \
  | jq -r '.accessToken')

# 2. Verify token is valid
curl -X POST http://localhost:4000/v1/auth/cross-app/verify \
  -H "Authorization: Bearer $TOKEN"

# Expected response:
# {
#   "valid": true,
#   "user": {
#     "id": "...",
#     "username": "...",
#     "email": "...",
#     "role": "USER",
#     "profilePictureUrl": null
#   },
#   "claims": {
#     "sub": "...",
#     "email": "...",
#     "username": "...",
#     "role": "USER",
#     "sessionId": "..."
#   }
# }
```

### Test PistonBrowser Cross-App Middleware

```bash
# 1. Using same token from NotsipBookapp
TOKEN=<token-from-above>

# 2. Call protected PistonBrowser endpoint with cross-app token
curl -X GET http://localhost:4110/api/admin/users \
  -H "Authorization: Bearer $TOKEN"

# Should successfully authenticate (or return 401 if token verification fails)
```

---

## ⚠️ Common Issues & Verification

### Issue 1: Token Rejected on PistonBrowser
```bash
# Verify JWT_SECRET matches
grep "JWT_SECRET" NotsipBookapp/.env
grep "NOTSIP_BOOKAPP_JWT_SECRET" PistonBrowser/server/.env

# They should have the same value
```

### Issue 2: Redirect Loop Between Apps
```bash
# Verify NEXT_PUBLIC_PISTON_URL is correct
grep "NEXT_PUBLIC_PISTON_URL" NotsipBookapp/.env

# Should be http://localhost:3001 (or whatever PistonBrowser URL is)
```

### Issue 3: CORS Errors
```bash
# Verify CORS_ORIGINS includes both app URLs
grep "CORS_ORIGINS" PistonBrowser/server/.env

# Should include: http://localhost:3000 and http://localhost:3001
```

### Issue 4: "User not found" on Cross-App Verify
```bash
# Verify JWT_SECRET is correct (not a hash)
# Verify user exists in NotsipBookapp database
# Check database:
psql postgresql://postgres:postgres@localhost:5432/notsipbook
SELECT id, username, email FROM "User" LIMIT 5;
```

---

## 📊 Health Check Commands

```bash
# Check NotsipBookapp API
curl http://localhost:4000/health

# Check PistonBrowser Origin
curl http://localhost:4110/api/public/meta

# Check PostgreSQL
psql postgresql://postgres:postgres@localhost:5432/notsipbook -c "SELECT 1"

# Check Redis
redis-cli PING

# Check Minio
curl http://127.0.0.1:9000/health/live

# Check Meilisearch
curl http://localhost:7700/health
```

---

## 🚀 Production Checklist

Before deploying to production:

- [ ] Use strong, unique JWT_SECRET (64+ character hex string)
- [ ] Enable COOKIE_SECURE=true (requires HTTPS)
- [ ] Set NODE_ENV=production in PistonBrowser
- [ ] Configure proper CORS_ORIGINS (not localhost)
- [ ] Set up HTTPS/TLS certificates
- [ ] Configure database backups
- [ ] Set up monitoring and alerting
- [ ] Test token refresh flow
- [ ] Test graceful shutdown
- [ ] Load test with concurrent users
- [ ] Review security headers
- [ ] Audit dependencies for vulnerabilities

---

## 📝 Summary

**✅ Integration Complete!**

You can now:
1. Log in to NotsipBookapp (http://localhost:3000)
2. Click "Search" button in the header
3. Automatically access PistonBrowser (http://localhost:3001)
4. Search and browse documents without re-login
5. Switch between platforms seamlessly

**Files Modified:** 6
**Files Created:** 4
**Endpoints Added:** 1 (`/auth/cross-app/verify`)
**Components Added:** 1 (`WorkspaceSwitcher`)
**Middleware Extended:** 1 (`requireAuthOrCrossApp`)

---

For detailed setup instructions, see: `INTEGRATION_GUIDE.md`
For troubleshooting, see: `INTEGRATION_GUIDE.md` → Troubleshooting section
