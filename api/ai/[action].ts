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

async function readJsonBody(req: VercelRequestLike): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string" && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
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
    const message = error instanceof Error ? error.message : "Invalid request payload.";
    sendJson(res, 400, { error: message });
  }
}
