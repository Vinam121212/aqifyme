import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from aqifyme.handlers import handle_search  # noqa: E402
from aqifyme.http import make_handler  # noqa: E402


class handler(make_handler(handle_search), BaseHTTPRequestHandler):
    """Vercel entry point for /api/search."""
