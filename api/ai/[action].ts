import type { IncomingMessage, ServerResponse } from "node:http";
import { handleAiAction } from "../../src/server/aiService.ts";

interface VercelRequestLike extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponseLike extends ServerResponse {
  status: (code: number) => VercelResponseLike;
  json: (data: unknown) => void;
}

const MAX_RAW_BODY_BYTES = 16 * 1024 * 1024; // 16 MB JSON limit (accommodates 10 MB base64 document)

async function readJsonBody(req: VercelRequestLike): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string" && req.body.trim()) {
    if (Buffer.byteLength(req.body, "utf8") > MAX_RAW_BODY_BYTES) {
      const err = new Error("Payload too large. Please upload a file under 10 MB.");
      err.name = "PayloadTooLargeError";
      throw err;
    }
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    totalBytes += buf.length;
    if (totalBytes > MAX_RAW_BODY_BYTES) {
      const err = new Error("Payload too large. Please upload a file under 10 MB.");
      err.name = "PayloadTooLargeError";
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: VercelResponseLike, statusCode: number, data: Record<string, unknown>) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(statusCode).json(data);
    return;
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed. Use POST." });
    return;
  }

  const rawAction = req.query?.action;
  const action = Array.isArray(rawAction) ? rawAction[0] : rawAction || "";

  try {
    const body = await readJsonBody(req);
    const result = await handleAiAction(action, body);
    sendJson(res, result.status, result.body);
  } catch (error) {
    if (error instanceof Error && error.name === "PayloadTooLargeError") {
      sendJson(res, 413, { error: error.message });
      return;
    }
    const message =
      error instanceof SyntaxError
        ? "Malformed JSON request payload."
        : "Invalid request payload.";
    sendJson(res, 400, { error: message });
  }
}
