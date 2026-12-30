import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { handleAiAction } from "./src/server/aiService.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "20mb" }));

app.post("/api/medicines/discover", async (req, res) => {
  const result = await handleAiAction("medicine-discover", req.body);
  return res.status(result.status).json(result.body);
});

app.post("/api/ai/:action", async (req, res) => {
  const result = await handleAiAction(req.params.action, req.body);
  return res.status(result.status).json(result.body);
});

app.use("/api", (_req, res) => {
  return res.status(404).json({ error: "API route not found." });
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (req.path.startsWith("/api/")) {
      const message = err instanceof Error ? err.message : "Invalid API request.";
      return res.status(400).json({ error: message });
    }
    return next(err);
  }
);

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FairMeds server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
