import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

export const sentinel = "Synthetic Term At Target privacy fixture\n";
const rootProperties = [
    "<d:resourcetype><d:collection/></d:resourcetype>",
    "<d:displayname>TAT fixture</d:displayname>"
].join("");
const fileProperties = [
    "<d:resourcetype/><d:displayname>sentinel.txt</d:displayname>",
    `<d:getcontentlength>${Buffer.byteLength(sentinel)}</d:getcontentlength>`,
    "<d:getcontenttype>text/plain</d:getcontenttype>"
].join("");

function entry(location, payload) {
    return `<d:response><d:href>${location}</d:href><d:propstat><d:prop>${payload}</d:prop>` +
        "<d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>";
}

const root = entry("/", rootProperties);
const file = entry("/sentinel.txt", fileProperties);

function reply(response, status, content = "", type = "text/plain") {
    response.writeHead(status, {
        Allow: "OPTIONS, PROPFIND, HEAD, GET",
        DAV: "1",
        "Content-Type": type,
        "Content-Length": Buffer.byteLength(content)
    });
    response.end(content);
}

function properties(request, response) {
    const rows = request.url === "/sentinel.txt" ? file : root + (request.headers.depth === "0" ? "" : file);
    const xml = `<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">${rows}</d:multistatus>`;
    reply(response, 207, xml, "application/xml; charset=utf-8");
}

function serveRequest(request, response) {
    request.resume();
    if (request.method === "OPTIONS") {
        reply(response, 200);
    } else if (request.method === "PROPFIND" && ["/", "/sentinel.txt"].includes(request.url)) {
        properties(request, response);
    } else if (["HEAD", "GET"].includes(request.method) && request.url === "/sentinel.txt") {
        reply(response, 200, sentinel);
    } else {
        reply(response, 404);
    }
}

if (import.meta.main) {
    const server = createServer(serveRequest);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    await writeFile(path.join(process.argv[2], "port.txt"), `${server.address().port}\n`);
}
