// @vitest-environment node
import { createServer, request, type Server } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";
import { devServer } from "./proxy.ts";

async function listen(server: Server) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP listener");
    return new URL(`http://127.0.0.1:${address.port}/stage/`);
}

it.each(["http://localhost:4210", "http://127.0.0.1:4321"])("routes requests and checks origins for %s", async (origin) => {
    const backend = createServer(async (req, res) => {
        let body = "";
        for await (const part of req) body += part;
        res.writeHead(201).end([req.headers.origin, req.url, req.headers.authorization, body].join("|"));
    });
    const url = await listen(backend);
    const address = new URL(origin);
    const proxy = devServer({ backend: url, origin }, { backend: url, origin: "https://app.example" });
    try {
        const base = await listen(proxy);
        const alias = address.hostname === "localhost" ? "127.0.0.1" : "localhost";
        const callback = "/?code=test&state=example";
        const redirect = await new Promise((resolve, reject) => {
            request(new URL(callback, base), { headers: { host: alias + ":" + address.port } }, (res) => {
                res.resume();
                resolve([res.statusCode, res.headers.location]);
            }).on("error", reject).end();
        });
        expect(redirect).toEqual([302, origin + callback]);
        function post(path: string, from = origin) {
            return new Promise((resolve, reject) => {
                request(new URL("/api" + path, base), {
                    method: "POST",
                    headers: { host: address.host, origin: from, authorization: "Bearer test" },
                }, async (res) => {
                    let body = "";
                    for await (const part of res) body += part;
                    resolve([res.statusCode, body]);
                }).on("error", reject).end("data");
            });
        }
        expect(await post("/sync?q=1")).toEqual([201, "https://app.example|/stage/sync?q=1|Bearer test|data"]);
        expect(await post("/auth/exchange")).toEqual([201, origin + "|/stage/auth/exchange|Bearer test|data"]);
        expect(await post("/sync", "https://other.example")).toEqual([403, ""]);
    } finally {
        proxy.close();
        backend.close();
    }
});
