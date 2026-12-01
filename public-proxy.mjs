import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const projectDirectory = path.dirname(fileURLToPath(import.meta.url));
let backendProcess = null;

function startBackendIfNeeded() {
  if (backendProcess && backendProcess.exitCode === null) return;
  backendProcess = spawn(process.execPath, [path.join(projectDirectory, "backend", "server.mjs")], {
    cwd: projectDirectory,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  backendProcess.unref();
  backendProcess.once("exit", () => { backendProcess = null; });
}

function checkBackend() {
  const healthRequest = http.get({ hostname: "127.0.0.1", port: 4000, path: "/api/auth/me" }, (healthResponse) => {
    healthResponse.resume();
  });
  healthRequest.on("error", startBackendIfNeeded);
}

function createProxyServer() {
  return http.createServer((request, response) => {
    const isApi = request.url?.startsWith("/api/");
    const targetPort = isApi ? 4000 : 3001;
    const bodyChunks = [];
    request.on("data", (chunk) => bodyChunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(bodyChunks);
      function forward(attempt) {
        const proxyRequest = http.request({
          hostname: "127.0.0.1",
          port: targetPort,
          path: request.url,
          method: request.method,
          headers: { ...request.headers, host: "127.0.0.1:" + targetPort },
        }, (proxyResponse) => {
          const headers = { ...proxyResponse.headers };
          const contentType = String(headers["content-type"] || "");
          if (!isApi && contentType.includes("text/html")) headers["cache-control"] = "no-store, max-age=0";
          response.writeHead(proxyResponse.statusCode || 502, headers);
          proxyResponse.pipe(response);
        });
        proxyRequest.on("error", () => {
          if (isApi && attempt === 0) {
            startBackendIfNeeded();
            setTimeout(() => forward(1), 700);
            return;
          }
          response.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
          response.end("Local service is unavailable.");
        });
        proxyRequest.end(body);
      }
      forward(0);
    });
  });
}

checkBackend();
createProxyServer().listen(3000, "0.0.0.0", () => console.log("Local app listening on http://localhost:3000"));
createProxyServer().listen(8080, "127.0.0.1", () => console.log("Public proxy listening on http://127.0.0.1:8080"));
