"""Glue between Vercel's Python runtime (BaseHTTPRequestHandler) and the pure handlers."""
import json
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qsl, urlparse


def make_handler(fn):
    class handler(BaseHTTPRequestHandler):
        def do_GET(self):
            query = dict(parse_qsl(urlparse(self.path).query))
            status, body, headers = fn(query)
            raw = json.dumps(body, ensure_ascii=False, allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            for k, v in headers.items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, *args):
            pass
    return handler
