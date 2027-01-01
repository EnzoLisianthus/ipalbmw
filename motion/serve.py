#!/usr/bin/env python3
"""Start the standalone motion archive on localhost."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import webbrowser
import argparse
import functools
import threading

if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--port", type=int, default=8000)
    args.add_argument("--no-open", action="store_true")
    cfg = args.parse_args()
    root = Path(__file__).resolve().parent
    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(root))
    SimpleHTTPRequestHandler.extensions_map.update({".wasm": "application/wasm", ".js": "text/javascript", ".woff2": "font/woff2"})
    with ThreadingHTTPServer(("127.0.0.1", cfg.port), handler) as server:
        url = f"http://127.0.0.1:{cfg.port}/#still"
        print(f"Human in Motion · Touch Lab: {url}\nPress Ctrl+C to stop.")
        if not cfg.no_open:
            threading.Timer(.2, lambda: webbrowser.open(url)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
