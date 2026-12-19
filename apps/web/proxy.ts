import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
    ".woff2": "font/woff2",
};

export interface Target {
    backend: URL;
    origin: string;
}

export function devServer(local: Target, live?: Target) {
    const address = new URL(local.origin);
    if (address.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(address.hostname) || address.port === "0") {
        throw new Error("Local RAIDEN_WEB_RETURN_URL must use HTTP on localhost or 127.0.0.1 with a nonzero port.");
    }
    const alias = new URL(local.origin);
    alias.hostname = address.hostname === "localhost" ? "127.0.0.1" : "localhost";
    return createServer(async (req, res) => {
        const fail = (status: number) => {
            if (res.headersSent) return res.destroy();
            res.writeHead(status).end();
        };
        const path = req.url ?? "/";
        // Keep OAuth state and the callback on the same browser origin.
        if (req.headers.host === alias.host && req.method === "GET" && path.startsWith("/")) {
            res.writeHead(302, { location: local.origin + path }).end();
            return;
        }
        if (req.headers.host !== address.host || (req.headers.origin && req.headers.origin !== local.origin)) {
            return fail(403);
        }
        const pathname = path.split("?")[0];
        if (pathname.startsWith("/api/")) {
            if (req.headers.origin !== local.origin && req.headers["sec-fetch-site"] !== "same-origin") {
                return fail(403);
            }
            if (req.method !== "GET" && req.method !== "POST") return fail(405);
            // The deployed OAuth exchange only accepts the deployed callback.
            const { backend, origin } = pathname === "/api/auth/exchange" ? local : live ?? local;
            const headers: Record<string, string> = { origin };
            for (const key of ["authorization", "content-type", "content-length"]) {
                const value = req.headers[key];
                if (typeof value === "string") headers[key] = value;
            }
            const request = backend.protocol === "https:" ? httpsRequest : httpRequest;
            const upstream = request(backend, {
                path: backend.pathname.replace(/\/+$/, "") + path.slice("/api".length),
                method: req.method,
                headers,
            }, (reply) => {
                res.setHeader("cache-control", "no-store");
                for (const key of ["content-type", "content-encoding", "retry-after", "x-ratelimit-remaining"]) {
                    const value = reply.headers[key];
                    if (value) res.setHeader(key, value);
                }
                res.writeHead(reply.statusCode ?? 502);
                reply.on("error", () => res.destroy()).pipe(res);
            });
            upstream.on("error", () => fail(502));
            res.on("close", () => upstream.destroy());
            req.pipe(upstream);
            return;
        }
        if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
        const file = pathname === "/" ? "/index.html" : pathname;
        const type = types[extname(file)];
        if (!type || !/^\/(fonts\/)?[\w.-]+$/.test(file)) return fail(404);
        try {
            const body = await readFile("dist/apps/web-local" + file);
            res.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(body);
        } catch {
            fail(404);
        }
    });
}
