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
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-only-key";
  process.env.ALLOWED_ORIGINS = "https://simulator.example";
}

afterEach(() => {
  process.env = { ...originalEnv };
  globalThis.fetch = originalFetch;
});

test("public bridge reads the active demo login without a session", async () => {
  setBridgeEnv();
  const requestedUrls = [];
  globalThis.fetch = async (url, options = {}) => {
    requestedUrls.push(url);
    assert.equal(options.headers.Authorization, "Bearer server-only-key");
    return new Response(JSON.stringify([{ value: "12345" }]), { status: 200 });
  };
  const response = makeResponse();

  await handler({
    method: "GET",
    url: "/api/demo/bridge?active=1",
    headers: { origin: "https://simulator.example" },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { login: "12345" });
  assert.deepEqual(requestedUrls, [
    "https://project.supabase.co/rest/v1/demo_bridge_settings?key=eq.active_demo_login&select=value",
  ]);
  assert.equal(response.headers["Access-Control-Allow-Headers"], "Content-Type, Authorization");
});

test("public bridge accepts the Supabase secret key environment variable", async () => {
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "server-secret-key";
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  let authorization = "";
  globalThis.fetch = async (_url, options = {}) => {
    authorization = options.headers.Authorization;
    return new Response(JSON.stringify([{ value: "12345" }]), { status: 200 });
  };
  const response = makeResponse();

  await handler({
    method: "GET",
    url: "/api/demo/bridge?active=1",
    headers: {},
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(authorization, "Bearer server-secret-key");
});

test("public bridge reads saved state from its dedicated table", async () => {
  setBridgeEnv();
  const requestedUrls = [];
  const state = { accountKind: "demo", login: "12345", balance: 602, balanceUpdatedAt: 456 };
  globalThis.fetch = async (url) => {
    requestedUrls.push(url);
    return new Response(JSON.stringify([{ state }]), { status: 200 });
  };
  const response = makeResponse();

  await handler({
    method: "GET",
    url: "/api/demo/bridge?login=12345&readOnly=1",
    headers: {},
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { ...state, persisted: true });
  assert.deepEqual(requestedUrls, [
    "https://project.supabase.co/rest/v1/demo_bridge_accounts?login=eq.12345&select=state",
  ]);
});

test("public bridge accepts balance updates without a Supabase session", async () => {
  setBridgeEnv();
  let requestUrl = "";
  let requestOptions;
  globalThis.fetch = async (url, options = {}) => {
    requestUrl = url;
    requestOptions = options;
    return new Response(null, { status: 204 });
  };
  const response = makeResponse();

  await handler({
    method: "POST",
    url: "/api/demo/bridge",
    headers: { origin: "https://simulator.example" },
    body: JSON.stringify({ accountKind: "demo", login: 12345, balance: 500, balanceUpdatedAt: 10 }),
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(requestUrl, "https://project.supabase.co/rest/v1/rpc/sync_demo_bridge_account");
  assert.equal(requestOptions.headers.Authorization, "Bearer server-only-key");
  assert.deepEqual(JSON.parse(requestOptions.body), {
    p_login: "12345",
    p_payload: { accountKind: "demo", login: 12345, balance: 500, balanceUpdatedAt: 10 },
  });
});

test("public bridge persists a validated per-app trade snapshot", async () => {
  setBridgeEnv();
  let requestPayload;
  const tradeSnapshot = {
    updatedAt: 1_700_000_001_000,
    positions: [{
      id: 21, symbol: "EURUSD", side: "buy", lots: 0.1, openPrice: 1.08,
      openTime: 1_700_000_000_000, swap: 0, commission: 0,
      markPrice: 1.081, floatingProfit: 10, margin: 108,
    }],
    history: [{
      id: 20, symbol: "EURUSD", side: "sell", lots: 0.1, openPrice: 1.08,
      openTime: 1_700_000_000_000, closePrice: 1.079, closeTime: 1_700_000_001_000,
      swap: 0, commission: 0, profit: 10, reason: "manual",
    }],
  };
  globalThis.fetch = async (_url, options = {}) => {
    requestPayload = JSON.parse(options.body);
    return new Response(null, { status: 204 });
  };
  const response = makeResponse();

  await handler({
    method: "POST",
    url: "/api/demo/bridge",
    headers: {},
    body: JSON.stringify({
      accountKind: "demo", login: 12345, balance: 500, balanceUpdatedAt: 10,
      tradeApp: "deriv", tradeSnapshot: {
        ...tradeSnapshot,
        positions: [{
          ...tradeSnapshot.positions[0],
          symbol: "V75",
          sourceSymbol: "R_100",
          contractType: "CALL",
          stake: 10,
        }],
        history: [{
          ...tradeSnapshot.history[0],
          symbol: "V75",
          sourceSymbol: "R_100",
          contractType: "CALL",
          stake: 10,
        }],
      },
    }),
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(requestPayload.p_payload.tradeApp, "deriv");
  assert.equal(requestPayload.p_payload.tradeSnapshot.positions[0].sourceSymbol, "R_100");
  assert.equal(requestPayload.p_payload.tradeSnapshot.history[0].stake, 10);
});

test("public bridge rejects malformed trade snapshots before storage", async () => {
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
    body: JSON.stringify({
      accountKind: "demo", login: 12345, balance: 500,
      tradeApp: "unknown",
      tradeSnapshot: { updatedAt: 1, positions: [], history: [] },
    }),
  }, response);

  assert.equal(response.statusCode, 400);
  assert.equal(fetchCalls, 0);
});

test("public bridge rejects requests from unlisted browser origins", async () => {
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
    headers: { origin: "https://unlisted.example" },
  }, response);

  assert.equal(response.statusCode, 403);
  assert.equal(fetchCalls, 0);
});
