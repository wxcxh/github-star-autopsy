#!/usr/bin/env node
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { runAutopsy } from "./src/autopsy.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(root, "public");
const port = Number(process.env.PORT ?? 4242);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (url.pathname === "/api/autopsy") {
      await handleAutopsy(url, response);
      return;
    }

    await serveStatic(url.pathname, response);
  } catch (error) {
    sendJson(response, 500, { error: formatError(error) });
  }
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${port} is already in use.`);
    console.error(`Try: PORT=${port + 1} npm run dev`);
    process.exit(1);
  }

  throw error;
});

server.listen(port, () => {
  console.log(`Star Autopsy UI running at http://localhost:${port}`);
});

async function handleAutopsy(url, response) {
  const repo = url.searchParams.get("repo");
  if (!repo) {
    sendJson(response, 400, { error: "Missing repo query parameter." });
    return;
  }

  const maxStarPages = Number(url.searchParams.get("maxStarPages") ?? "5");
  const includeHackerNews = url.searchParams.get("hn") !== "false";
  const result = await runAutopsy(repo, { maxStarPages, includeHackerNews });
  sendJson(response, 200, result);
}

async function serveStatic(pathname, response) {
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  const resolved = normalize(join(publicDir, cleanPath));

  if (!resolved.startsWith(publicDir)) {
    sendText(response, 403, "Forbidden");
    return;
  }

  try {
    const file = await readFile(resolved);
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(resolved)] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(file);
  } catch {
    sendText(response, 404, "Not found");
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function sendText(response, status, value) {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(value);
}

function formatError(error) {
  const message = error.message ?? String(error);
  if (message.includes("API rate limit exceeded")) {
    return "GitHub API 已限流。请用 GITHUB_TOKEN=你的_token npm run dev 重新启动，以获得更高额度。";
  }
  return message;
}
