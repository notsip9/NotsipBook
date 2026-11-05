import { createHmac } from "node:crypto";
import { env } from "./env";
import { createMediaAccessToken } from "./media-access";

type RuntimeIceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
  credentialType?: "password";
};

export function buildRuntimeIceServers(
  userId: string | undefined,
  configuredIceServers: RuntimeIceServer[],
  buildTurnServers: (userId: string) => RuntimeIceServer[],
): RuntimeIceServer[] {
  if (!userId) {
    // Anonymous session bootstrap: exclude TURN servers entirely to prevent credential exposure.
    return configuredIceServers
      .filter(({ urls }) => {
        const urlList = Array.isArray(urls) ? urls : [urls];
        return urlList.every(url => !url.toLowerCase().startsWith('turn:'));
      })
      .map(({ urls }) => ({ urls }));
  }

  return [...configuredIceServers, ...buildTurnServers(userId)];
}

function buildTurnIceServer(userId: string): RuntimeIceServer[] {
  if (env.WEBRTC_TURN_URLS.length === 0) {
    return [];
  }

  if (env.WEBRTC_TURN_SECRET) {
    const expiresAt = Math.floor(Date.now() / 1000) + env.WEBRTC_TURN_TTL_SECONDS;
    const username = `${expiresAt}:${userId}`;
    const credential = createHmac("sha1", env.WEBRTC_TURN_SECRET).update(username).digest("base64");

    return [
      {
        urls: env.WEBRTC_TURN_URLS,
        username,
        credential,
        credentialType: "password",
      },
    ];
  }

  if (env.WEBRTC_TURN_USERNAME && env.WEBRTC_TURN_CREDENTIAL) {
    return [
      {
        urls: env.WEBRTC_TURN_URLS,
        username: env.WEBRTC_TURN_USERNAME,
        credential: env.WEBRTC_TURN_CREDENTIAL,
        credentialType: "password",
      },
    ];
  }

  return [];
}

export function buildRuntimeConfig(userId?: string, sessionId?: string) {
  const mediaAccess = userId && sessionId ? createMediaAccessToken({ sub: userId, sessionId }) : null;

  return {
    webrtcIceServers: buildRuntimeIceServers(userId, env.WEBRTC_ICE_SERVERS, buildTurnIceServer),
    mediaAccess,
  };
}
