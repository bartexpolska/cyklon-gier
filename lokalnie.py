import json
import os
import sys
from getpass import getpass
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

FOLDER = Path(__file__).parent
PORT = 8780
NAGLOWKI = json.loads((FOLDER / "vercel.json").read_text("utf-8"))["headers"][0]["headers"]
sys.path.insert(0, str(FOLDER / "api"))

import opisy
import popularne
import profil

PROGRAMY = {"/api/profil": profil, "/api/opisy": opisy, "/api/popularne": popularne}


class Obsluga(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def __init__(self, *args):
        super().__init__(*args, directory=str(FOLDER / "public"))

    def przekaz(self, metoda):
        program = PROGRAMY.get(self.path.split("?")[0])
        if not program or not hasattr(program.handler, metoda):
            return False
        self.wyslij = lambda kod, tresc: program.handler.wyslij(self, kod, tresc)
        getattr(program.handler, metoda)(self)
        return True

    def do_GET(self):
        if not self.przekaz("do_GET"):
            super().do_GET()

    def do_POST(self):
        if not self.przekaz("do_POST"):
            self.send_error(404)

    def end_headers(self):
        for naglowek in NAGLOWKI:
            self.send_header(naglowek["key"], naglowek["value"])
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    if not os.environ.get("STEAM_KLUCZ") and sys.stdin and sys.stdin.isatty():
        os.environ["STEAM_KLUCZ"] = getpass("Klucz Steam API (nie zostanie zapisany): ")
    print(f"http://localhost:{PORT}  (Ctrl+C zamyka)", flush=True)
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), Obsluga).serve_forever()
    except KeyboardInterrupt:
        pass
