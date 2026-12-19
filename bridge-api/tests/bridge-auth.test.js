import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import handler from "../api/demo/bridge.js";

const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;

function makeResponse() {
  return {
    headers: {},
    statusCode: 0,
    body: "",
    setHeader(name, value) {
      this.headers[name] = value;
    },
    end(body = "") {
      this.body = body;
    },
  };
}

function setBridgeEnv() {
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_ANON_KEY = "public-anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-only-key";
  process.env.DEMO_BRIDGE_ALLOWED_USER_ID = "allowed-user";
  process.env.ALLOWED_ORIGINS = "https://simulator.example";
}

afterEach(() => {
  process.env = { ...originalEnv };
  globalThis.fetch = originalFetch;
});

test("hosted bridge rejects requests without a Supabase session", async () => {
  setBridgeEnv();
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("Unexpected request");
  };
  const response = makeResponse();

  await handler({
    method: "GET",
    url: "/api/demo/bridge?active=1",
    headers: { origin: "https://simulator.example" },
  }, response);

  assert.equal(response.statusCode, 401);
  assert.equal(fetchCalls, 0);
  assert.equal(response.headers["Access-Control-Allow-Headers"], "Content-Type, Authorization");
});

test("hosted bridge rejects unauthenticated writes before reading or storing them", async () => {
  setBridgeEnv();
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("Unexpected request");
  };
  const response = makeResponse();

  await handler({
    method: "POST",
    url: "/api/demo/bridge",
    headers: {},
    body: JSON.stringify({ accountKind: "demo", login: 12345, balance: 500 }),
  }, response);

  assert.equal(response.statusCode, 401);
  assert.equal(fetchCalls, 0);
});

test("hosted bridge rejects authenticated users outside the allowlist", async () => {
  setBridgeEnv();
  const requestedUrls = [];
  globalThis.fetch = async (url) => {
    requestedUrls.push(url);
    return new Response(JSON.stringify({ id: "other-user" }), { status: 200 });
  };
  const response = makeResponse();

  await handler({
    method: "GET",
    url: "/api/demo/bridge?active=1",
    headers: {
      origin: "https://simulator.example",
      authorization: "Bearer user-session-token",
    },
  }, response);

  assert.equal(response.statusCode, 403);
  assert.deepEqual(requestedUrls, ["https://project.supabase.co/auth/v1/user"]);
});

test("auth configuration is public but excludes server credentials", async () => {
  setBridgeEnv();
  globalThis.fetch = async () => {
    throw new Error("Auth configuration should not verify a session");
  };
  const response = makeResponse();

  await handler({
    method: "GET",
    url: "/api/demo/bridge?authConfig=1",
    headers: { origin: "https://simulator.example" },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), {
    supabaseUrl: "https://project.supabase.co",
    anonKey: "public-anon-key",
  });
  assert.equal(response.body.includes("server-only-key"), false);
});

test("allowlisted Supabase sessions can read the shared active login", async () => {
  setBridgeEnv();
  const requestedUrls = [];
  const requestHeaders = [];
  globalThis.fetch = async (url, options = {}) => {
    requestedUrls.push(url);
    requestHeaders.push(options.headers);
    if (url.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "allowed-user" }), { status: 200 });
    }
    return new Response(JSON.stringify([{ value: "12345" }]), { status: 200 });
  };
  const response = makeResponse();

  await handler({
    method: "GET",
    url: "/api/demo/bridge?active=1",
    headers: {
      origin: "https://simulator.example",
      authorization: "Bearer user-session-token",
    },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { login: "12345" });
  assert.equal(requestedUrls.length, 2);
  assert.equal(requestedUrls[0], "https://project.supabase.co/auth/v1/user");
  assert.equal(requestedUrls[1], "https://project.supabase.co/rest/v1/demo_bridge_settings?key=eq.active_demo_login&select=value");
  assert.equal(requestHeaders[0].Authorization, "Bearer user-session-token");
  assert.equal(requestHeaders[1].Authorization, "Bearer server-only-key");
});
