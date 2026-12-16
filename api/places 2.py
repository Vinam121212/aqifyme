import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from aqifyme.handlers import handle_places  # noqa: E402
from aqifyme.http import make_handler  # noqa: E402

handler = make_handler(handle_places)
