"""Local stand-in for Vercel: serves /api/<name> from api/<name>.py on http://localhost:8000."""
import os
import sys
from http.server import ThreadingHTTPServer
from urllib.parse import urlparse

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from aqifyme import handlers  # noqa: E402
from aqifyme.http import make_handler  # noqa: E402

ROUTES = {name: make_handler(getattr(handlers, f"handle_{name}")) for name in ("places", "search", "now", "details")}


class Router(ROUTES["now"]):
    def do_GET(self):
        name = urlparse(self.path).path.rstrip("/").rsplit("/", 1)[-1]
        if name not in ROUTES:
            self.send_error(404)
            return
        ROUTES[name].do_GET(self)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    print(f"API on http://localhost:{port}/api/now")
    ThreadingHTTPServer(("127.0.0.1", port), Router).serve_forever()
