import { io } from "socket.io-client";

const API = process.env.API_URL ?? "http://127.0.0.1:4000";
const identifier = process.argv[2] ?? "sarah@notsip.book";
const password = process.argv[3] ?? "NotsipBook123!";

async function login() {
  const res = await fetch(`${API}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier, password, tokenTransport: "json" }),
  });

  if (!res.ok) {
    throw new Error(`Login failed: ${res.status}`);
  }

  const json = await res.json();
  return json.accessToken;
}

async function main() {
  const token = await login();
  console.log("Got access token, connecting socket...");

  const socket = io(API, {
    auth: { token },
    transports: ["websocket"],
  });

  socket.on("connect", () => {
    console.log("socket connected", socket.id);
  });

  socket.on("connect_error", (err) => {
    console.error("connect_error", err);
  });

  socket.on("message_receive", (payload) => {
    console.log("message_receive ->", payload);
  });

  socket.on("message_send", (payload) => {
    console.log("message_send ->", payload);
  });

  socket.on("message_delivered", (payload) => {
    console.log("message_delivered ->", payload);
  });

  socket.on("user_online", (p) => console.log("user_online", p));
  socket.on("user_offline", (p) => console.log("user_offline", p));

  // keep running
  setInterval(() => {}, 1e6);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
