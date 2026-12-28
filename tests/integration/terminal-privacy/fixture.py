from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os, sys

SENTINEL = b"Synthetic Term At Target privacy fixture\n"
ROOT = '<d:response><d:href>/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><d:displayname>TAT fixture</d:displayname></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>'
FILE = f'<d:response><d:href>/sentinel.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:displayname>sentinel.txt</d:displayname><d:getcontentlength>{len(SENTINEL)}</d:getcontentlength><d:getcontenttype>text/plain</d:getcontenttype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>'

class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body=b"", content_type="text/plain", write=True):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("DAV", "1")
        self.send_header("Allow", "OPTIONS, PROPFIND, HEAD, GET")
        self.end_headers()
        if write and body:
            self.wfile.write(body)

    def do_OPTIONS(self):
        self.reply(200)

    def do_PROPFIND(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if self.path not in ("/", "/sentinel.txt"):
            self.reply(404)
            return
        rows = FILE if self.path == "/sentinel.txt" else ROOT + (FILE if self.headers.get("Depth") != "0" else "")
        result = f'<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">{rows}</d:multistatus>'
        self.reply(207, result.encode(), "application/xml; charset=utf-8")

    def get(self, write=True):
        if self.path == "/sentinel.txt":
            self.reply(200, SENTINEL, write=write)
        else:
            self.reply(404)

    def do_HEAD(self):
        self.get(write=False)

    def do_GET(self):
        self.get()

base = Path(sys.argv[1])
server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
(base / "port.txt").write_text(str(server.server_port) + "\n")
(base / "pid.txt").write_text(str(os.getpid()) + "\n")
server.serve_forever()
