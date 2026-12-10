// MCP server for HTU Bridge.
// Exposes 4 read-only tools: list_courses, get_page, get_assignment_criteria, search_course.
// Connects to the Chrome extension via the native messaging host (TCP 127.0.0.1:18765).
// Reads MCP protocol from stdin (for Claude Desktop, Claude Code, OpenCode).
//
// Usage: node server.js
// Prerequisite: The extension must already be connected to the native host
// (user approved MCP pairing in the extension popup/options).

const net = require("net");
const HOST = "127.0.0.1";
const PORT = 18765;

let sock = null;
let pending = new Map();
let seq = 0;
let buf = Buffer.alloc(0);

// --- MCP protocol helpers ---------------------------------------------------
// MCP stdio transport uses Content-Length framing (LSP-style). We also accept
// newline-delimited JSON for local debugging.
function writeMcp(msg) {
  const body = Buffer.from(JSON.stringify(msg), "utf8");
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "utf8");
  process.stdout.write(Buffer.concat([header, body]));
}

function mcpError(id, code, message) {
  writeMcp({ jsonrpc: "2.0", id, error: { code, message } });
}

function mcpResult(id, result) {
  writeMcp({ jsonrpc: "2.0", id, result });
}

// --- Native messaging (TCP) helpers ----------------------------------------
function sendToExtension(payload) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const msg = Object.assign({ id }, payload || {});
    const data = Buffer.from(JSON.stringify(msg), "utf8");
    const frame = Buffer.concat([
      Buffer.from([(data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff]),
      data,
    ]);
    if (!sock || sock.destroyed) {
      reject(new Error("Not connected to extension. Open HTU Bridge options and enable MCP Bridge, then retry."));
      return;
    }
    pending.set(id, { resolve, reject });
    sock.write(frame);
  });
}

function processFrame(frame) {
  let msg;
  try {
    msg = JSON.parse(frame.toString("utf8"));
  } catch (e) {
    return;
  }
  const { id } = msg;
  const waiter = pending.get(id);
  if (!waiter) return;
  pending.delete(id);
  if (msg.ok === false) {
    waiter.reject(new Error(msg.error || "extension error"));
  } else {
    waiter.resolve(msg.result || msg);
  }
}

function connectToExtension() {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    function tryConnect() {
      sock = net.createConnection({ host: HOST, port: PORT });
      sock.on("connect", () => resolve(sock));
      sock.on("error", (e) => {
        attempts++;
        if (attempts > 30) {
          reject(e);
          return;
        }
        setTimeout(tryConnect, 500);
      });
      sock.on("data", (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 4) {
          const size = buf.readUInt32BE(0);
          if (buf.length < 4 + size) break;
          processFrame(buf.subarray(4, 4 + size));
          buf = buf.subarray(4 + size);
        }
      });
      sock.on("end", () => { sock = null; });
    }
    tryConnect();
  });
}

// --- MCP capability response ------------------------------------------------
const CAPABILITIES = {
  tools: {
    list_courses: {
      description: "List all crawled courses stored in HTU Bridge.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
    get_page: {
      description: "Get a specific crawled page's content by course ID and page index or URL.",
      inputSchema: {
        type: "object",
        properties: {
          courseId: { type: "string", description: "Moodle course ID" },
          pageIndex: { type: "number", description: "Zero-based index of the page in the crawl" },
          sourceUrl: { type: "string", description: "Full URL of the page" },
        },
        additionalProperties: false,
      },
    },
    get_assignment_criteria: {
      description: "Get assignment criteria (Pass/Merit/Distinction) for a course.",
      inputSchema: {
        type: "object",
        properties: {
          courseId: { type: "string", description: "Moodle course ID" },
        },
        additionalProperties: false,
      },
    },
    search_course: {
      description: "Search course content by keyword across all crawled pages.",
      inputSchema: {
        type: "object",
        properties: {
          courseId: { type: "string", description: "Moodle course ID (optional, searches all if omitted)" },
          query: { type: "string", description: "Search keyword" },
        },
        additionalProperties: false,
      },
    },
  },
};

function handleMcpMessage(msg) {
  const { jsonrpc, id, method, params } = msg;
  if (jsonrpc !== "2.0" || !method) return;
  const isNotification = id === undefined || id === null;

  (async () => {
    try {
      if (method === "initialize") {
        mcpResult(id, {
          protocolVersion: "2024-11-05",
          capabilities: CAPABILITIES,
          serverInfo: { name: "htu-bridge", version: "0.7.4" },
        });
      } else if (method === "notifications/initialized" || method === "initialized") {
        return; // notification
      } else if (method === "ping") {
        mcpResult(id, {});
      } else if (method === "tools/list") {
        mcpResult(id, { tools: Object.entries(CAPABILITIES.tools).map(([name, def]) => ({ name, ...def })) });
      } else if (method === "tools/call") {
        const { name, arguments: args } = params || {};
        let result;
        if (name === "list_courses") {
          result = await sendToExtension({ tool: "list_courses", args: {} });
        } else if (name === "get_page") {
          result = await sendToExtension({ tool: "get_page", args: args || {} });
        } else if (name === "get_assignment_criteria") {
          result = await sendToExtension({ tool: "get_assignment_criteria", args: args || {} });
        } else if (name === "search_course") {
          result = await sendToExtension({ tool: "search_course", args: args || {} });
        } else {
          throw new Error(`Unknown tool: ${name}`);
        }
        mcpResult(id, { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] });
      } else {
        if (!isNotification) mcpError(id, -32601, `Method not found: ${method}`);
      }
    } catch (e) {
      if (!isNotification) mcpError(id, -32603, e.message || "Internal error");
    }
  })();
}

// --- MCP stdio input -------------------------------------------------------
let inBuf = Buffer.alloc(0);

function tryParseJson(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}

function drainMcpInput() {
  while (true) {
    // Content-Length framed message
    const headerEnd = inBuf.indexOf("\r\n\r\n");
    const headerEndLf = inBuf.indexOf("\n\n");
    const useLf = headerEnd < 0 || (headerEndLf >= 0 && headerEndLf < headerEnd);
    const end = useLf ? headerEndLf : headerEnd;
    const sepLen = useLf ? 2 : 4;
    if (end >= 0) {
      const header = inBuf.slice(0, end).toString("utf8");
      const m = /Content-Length:\s*(\d+)/i.exec(header);
      if (m) {
        const len = Number(m[1]);
        const total = end + sepLen + len;
        if (inBuf.length < total) return;
        const body = inBuf.slice(end + sepLen, total).toString("utf8");
        inBuf = inBuf.slice(total);
        const msg = tryParseJson(body);
        if (msg) handleMcpMessage(msg);
        continue;
      }
      // No Content-Length header; fall through to newline mode.
    }

    // Newline-delimited JSON (debug-friendly)
    const nl = inBuf.indexOf("\n");
    if (nl < 0) return;
    const line = inBuf.slice(0, nl).toString("utf8").trim().replace(/\r$/, "");
    inBuf = inBuf.slice(nl + 1);
    if (!line) continue;
    if (line.toLowerCase().startsWith("content-length:")) continue; // stray header line
    const msg = tryParseJson(line);
    if (msg) handleMcpMessage(msg);
  }
}

process.stdin.on("data", (chunk) => {
  inBuf = Buffer.concat([inBuf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
  drainMcpInput();
});
process.stdin.resume();

// --- Startup ---------------------------------------------------------------
connectToExtension()
  .then(() => {
    // Send an initialized notification to signal readiness
    writeMcp({ jsonrpc: "2.0", method: "initialized" });
  })
  .catch((e) => {
    // Don't exit - keep retrying; the extension may not be connected yet
    setTimeout(() => connectToExtension().catch(() => {}), 1000);
  });
