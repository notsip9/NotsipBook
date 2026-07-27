import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const APP_URL = process.env.QA_APP_URL || "http://127.0.0.1:3010";
const CHROME_PATH =
  process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const DEBUG_PORT = Number(process.env.CHROME_DEBUG_PORT || 9333);
const FRONTEND_MODE = process.env.QA_FRONTEND_MODE === "development" ? "development" : "production";
const PRODUCTION_AUTH = process.env.QA_PRODUCTION_AUTH === "true";
const projectRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "..");
const qaUserId = "00000000-0000-4000-8000-000000000001";

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function logStage(message) {
  console.log(`[qa] ${message}`);
}

async function waitFor(action, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await action();
      if (value) {
        return value;
      }
    } catch (error) {
      lastError = error;
    }
    await delay(250);
  }

  throw new Error(`${label} timed out.${lastError ? ` ${lastError.message}` : ""}`);
}

async function isReachable(url) {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
}

async function startLocalServers() {
  let frontend = null;
  let frontendFailure = null;

  const stop = () => {
    frontend?.kill();
  };

  try {
    if (!(await isReachable(APP_URL))) {
      logStage(`Starting local ${FRONTEND_MODE} frontend on port 3010.`);
      frontend = spawn(
        process.execPath,
        [
          "node_modules/next/dist/bin/next",
          FRONTEND_MODE === "development" ? "dev" : "start",
          "--hostname",
          "127.0.0.1",
          "--port",
          "3010",
        ],
        {
          cwd: projectRoot,
          env: {
            ...process.env,
            API_PROXY_ORIGIN: "http://127.0.0.1:9",
            NEXT_PUBLIC_SOCKET_TRANSPORTS: "websocket",
          },
          stdio: "inherit",
          windowsHide: true,
        },
      );
      frontend.once("error", (error) => {
        frontendFailure = error;
      });
      frontend.once("exit", (code, signal) => {
        frontendFailure ??= new Error(`Local frontend exited (${code ?? signal ?? "unknown"}).`);
      });
      await waitFor(
        () => {
          if (frontendFailure) {
            throw frontendFailure;
          }
          return isReachable(APP_URL);
        },
        "Local frontend",
        90_000,
      );
    }
  } catch (error) {
    stop();
    throw error;
  }

  return {
    stop,
  };
}

function buildSessionBootstrapSource(snapshotOverride = null) {
  const now = new Date().toISOString();
  const snapshot = snapshotOverride ?? {
    user: {
      id: qaUserId,
      username: "qa_navigation",
      email: "qa_navigation@notsipbook.com",
      accountType: null,
      verificationStatus: "UNVERIFIED",
      verifiedAt: null,
      verifiedCredentialSummary: null,
      bio: null,
      profilePictureUrl: null,
      coverPhotoUrl: null,
      dateOfBirth: null,
      themePreference: "SYSTEM",
      privacySettings: {},
      notificationPreferences: {},
      createdAt: now,
      updatedAt: now,
      lastActive: now,
      lastLogin: now,
      isOnline: true,
      role: "USER",
    },
    stats: {
      friends: 0,
      followers: 0,
      following: 0,
      posts: 0,
      reels: 0,
    },
    runtimeConfig: {
      webrtcIceServers: [],
      mediaAccess: null,
    },
    savedAt: Date.now(),
  };

  return `localStorage.setItem('nb:session-snapshot:v1', ${JSON.stringify(JSON.stringify(snapshot))});`;
}

async function createProductionQaSession() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required when QA_PRODUCTION_AUTH=true so the temporary account can be removed.");
  }

  const username = `qa_nav_${Date.now().toString(36)}`;
  const response = await fetch(`${APP_URL}/api/v1/auth/register`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      username,
      password: "QaNavigation2026!",
      tokenTransport: "json",
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.accessToken || !payload?.user?.id) {
    throw new Error(`Production QA registration failed with HTTP ${response.status}.`);
  }

  return {
    accessToken: payload.accessToken,
    userId: payload.user.id,
    username,
    snapshot: {
      user: payload.user,
      stats: payload.stats,
      runtimeConfig: payload.runtime,
      savedAt: Date.now(),
    },
  };
}

async function deleteProductionQaSession(session) {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    await prisma.user.deleteMany({
      where: {
        id: session.userId,
        username: session.username,
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

class CdpClient {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.nextId = 1;
    this.pending = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.socket.addEventListener("open", resolve, { once: true });
      this.socket.addEventListener("error", reject, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const payload = JSON.parse(String(event.data));
      if (!payload.id) {
        return;
      }

      const pending = this.pending.get(payload.id);
      if (!pending) {
        return;
      }

      this.pending.delete(payload.id);
      if (payload.error) {
        pending.reject(new Error(payload.error.message));
      } else {
        pending.resolve(payload.result);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || "Browser evaluation failed.");
    }
    return result.result?.value;
  }

  close() {
    this.socket.close();
  }
}

async function runBrowserQa(sessionFixture) {
  const servers = await startLocalServers();
  const profileDirectory = await mkdtemp(path.join(os.tmpdir(), "notsipbook-chrome-"));
  logStage("Starting headless Chrome.");
  const chrome = spawn(
    CHROME_PATH,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDirectory}`,
      "about:blank",
    ],
    {
      stdio: "ignore",
      windowsHide: true,
    },
  );

  let client;
  try {
    logStage("Waiting for Chrome DevTools.");
    await waitFor(
      async () => {
        const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
        return response.ok;
      },
      "Chrome DevTools",
    );

    const pageResponse = await fetch(
      `http://127.0.0.1:${DEBUG_PORT}/json/new?${encodeURIComponent("about:blank")}`,
      { method: "PUT" },
    );
    const page = await pageResponse.json();
    client = new CdpClient(page.webSocketDebuggerUrl);
    await client.connect();
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await client.send("Network.enable");
    await client.send("Network.setCookie", {
      name: "nb_access_token",
      value: sessionFixture?.accessToken ?? "qa-session-placeholder",
      url: APP_URL,
      path: "/",
      sameSite: "Lax",
    });
    await client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: buildSessionBootstrapSource(sessionFixture?.snapshot),
    });
    await client.send("Page.navigate", {
      url: APP_URL,
    });

    logStage("Waiting for the initial application shell.");
    await waitFor(
      () => client.evaluate(`document.readyState === 'complete' && location.origin === ${JSON.stringify(new URL(APP_URL).origin)}`),
      "Initial page load",
    );

    logStage("Verifying authenticated main-tab history.");
    await waitFor(
      () => client.evaluate("[...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Feed')"),
      "Authenticated app shell",
    );
    await client.evaluate(`(() => {
      window.__nbQaHistoryEvents = [];
      const record = (type, state) => {
        window.__nbQaHistoryEvents.push({
          type,
          activeTab: state?.shell?.activeTab ?? null,
          length: history.length,
          at: performance.now()
        });
      };
      const originalPushState = history.pushState.bind(history);
      const originalReplaceState = history.replaceState.bind(history);
      history.pushState = (state, title, url) => {
        record('push:before', state);
        const result = originalPushState(state, title, url);
        record('push:after', history.state);
        return result;
      };
      history.replaceState = (state, title, url) => {
        record('replace:before', state);
        const result = originalReplaceState(state, title, url);
        record('replace:after', history.state);
        return result;
      };
      addEventListener('popstate', (event) => record('popstate', event.state));
    })()`);

    const initialHistoryLength = await client.evaluate("history.length");
    await client.evaluate("[...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Feed')?.click()");
    try {
      await waitFor(
        () => client.evaluate("history.state?.shell?.activeTab === 'feed'"),
        "Feed history entry",
      );
    } catch (error) {
      const diagnostics = await client.evaluate(`({
        href: location.href,
        historyLength: history.length,
        historyState: history.state,
        historyEvents: window.__nbQaHistoryEvents,
        persistedShell: localStorage.getItem('nb:app-shell:v1'),
        body: document.body?.innerText?.slice(0, 500) ?? null,
        serviceWorkerControlled: Boolean(navigator.serviceWorker.controller),
        feedButtons: [...document.querySelectorAll('button')]
          .filter((button) => button.textContent?.trim() === 'Feed')
          .map((button) => ({
            disabled: button.disabled,
            display: getComputedStyle(button).display,
            visibility: getComputedStyle(button).visibility
          }))
      })`);
      throw new Error(`${error.message} Diagnostics: ${JSON.stringify(diagnostics)}`);
    }
    await client.evaluate("[...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Profile')?.click()");
    await waitFor(
      () => client.evaluate("history.state?.shell?.activeTab === 'profile'"),
      "Profile history entry",
    );
    const expandedHistoryLength = await client.evaluate("history.length");
    if (expandedHistoryLength < initialHistoryLength + 2) {
      throw new Error("Main-tab navigation did not create browser history entries.");
    }

    await client.evaluate("history.back()");
    try {
      await waitFor(
        () => client.evaluate("history.state?.shell?.activeTab === 'feed'"),
        "Back navigation to Feed",
      );
    } catch (error) {
      const diagnostics = await client.evaluate(`({
        href: location.href,
        historyLength: history.length,
        historyState: history.state,
        historyEvents: window.__nbQaHistoryEvents,
        persistedShell: localStorage.getItem('nb:app-shell:v1'),
        activeButtons: [...document.querySelectorAll('button')]
          .filter((button) => button.getAttribute('data-state') === 'active' || button.getAttribute('aria-current'))
          .map((button) => button.textContent?.trim())
      })`);
      throw new Error(`${error.message} Diagnostics: ${JSON.stringify(diagnostics)}`);
    }
    await client.evaluate("history.back()");
    await waitFor(
      () => client.evaluate("history.state?.shell?.activeTab === 'chats'"),
      "Back navigation to Chats",
    );

    logStage("Verifying service-worker control.");
    await client.evaluate(`(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        location.reload();
      }
      return true;
    })()`);
    await waitFor(
      () => client.evaluate("Boolean(navigator.serviceWorker.controller)"),
      "Service worker control",
      45_000,
    );

    await client.evaluate(`new Promise((resolve, reject) => {
      const request = indexedDB.open('notsipbook-offline', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('outbox')) {
          const store = db.createObjectStore('outbox', { keyPath: 'id' });
          store.createIndex('userId', 'userId');
          store.createIndex('createdAt', 'createdAt');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('outbox', 'readwrite');
        tx.objectStore('outbox').put({
          id: 'qa-offline-record',
          kind: 'CHAT_ATTACHMENT',
          userId: 'qa-offline-user',
          payload: {
            tempId: 'qa-offline-record',
            chatId: '00000000-0000-0000-0000-000000000000',
            messageType: 'DOCUMENT',
            caption: null,
            replyToId: null,
            expiresAt: null,
            metadata: {}
          },
          files: [{
            blob: new Blob(['offline'], { type: 'text/plain' }),
            name: 'offline.txt',
            type: 'text/plain',
            lastModified: Date.now()
          }],
          uploadedMedia: [],
          createdAt: new Date().toISOString(),
          attempts: 0,
          lastError: null
        });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      };
    })`);

    logStage("Verifying offline reload and IndexedDB binary persistence.");
    await client.send("Network.emulateNetworkConditions", {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await client.send("Page.reload", { ignoreCache: false });
    try {
      await waitFor(
        () => client.evaluate("document.readyState === 'complete' && document.body.textContent?.includes('Chats')"),
        "Offline app-shell reload",
        20_000,
      );
    } catch (error) {
      const diagnostics = await client.evaluate(`(async () => ({
        href: location.href,
        readyState: document.readyState,
        body: document.body?.innerText?.slice(0, 800) ?? null,
        controlled: Boolean(navigator.serviceWorker.controller),
        sessionSnapshot: localStorage.getItem('nb:session-snapshot:v1'),
        historyState: history.state,
        caches: await Promise.all((await caches.keys()).map(async (name) => ({
          name,
          requests: (await (await caches.open(name)).keys()).map((request) => request.url)
        })))
      }))()`);
      throw new Error(`${error.message} Diagnostics: ${JSON.stringify(diagnostics)}`);
    }
    const persistedRecord = await client.evaluate(`new Promise((resolve, reject) => {
      const request = indexedDB.open('notsipbook-offline', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('outbox', 'readonly');
        const getRequest = tx.objectStore('outbox').get('qa-offline-record');
        getRequest.onsuccess = () => resolve(Boolean(getRequest.result?.files?.[0]?.blob));
        getRequest.onerror = () => reject(getRequest.error);
      };
    })`);
    if (!persistedRecord) {
      throw new Error("IndexedDB did not preserve the queued binary record across offline reload.");
    }

    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await client.evaluate(`new Promise((resolve, reject) => {
      const request = indexedDB.open('notsipbook-offline', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('outbox', 'readwrite');
        tx.objectStore('outbox').delete('qa-offline-record');
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      };
    })`);

    console.log(JSON.stringify({
      ok: true,
      history: {
        initial: initialHistoryLength,
        expanded: expandedHistoryLength,
        backSequence: ["profile", "feed", "chats"],
      },
      serviceWorkerControlled: true,
      offlineReload: true,
      indexedDbBinaryPersistence: true,
    }, null, 2));
  } finally {
    client?.close();
    chrome.kill();
    servers.stop();
    const resolvedProfile = path.resolve(profileDirectory);
    const resolvedTemp = path.resolve(os.tmpdir());
    if (resolvedProfile.startsWith(`${resolvedTemp}${path.sep}`)) {
      await rm(resolvedProfile, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

async function main() {
  const productionSession = PRODUCTION_AUTH ? await createProductionQaSession() : null;
  try {
    await runBrowserQa(productionSession);
  } finally {
    if (productionSession) {
      await deleteProductionQaSession(productionSession);
      logStage("Removed the temporary production navigation account.");
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
