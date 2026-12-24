import json
from http.server import BaseHTTPRequestHandler
from urllib.error import URLError
from urllib.request import urlopen

ADRES = "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/"


def popularne():
    with urlopen(ADRES, timeout=15) as odp:
        return [g["appid"] for g in json.load(odp)["response"]["ranks"]][:100]


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            self.wyslij(200, popularne())
        except (URLError, TimeoutError, ValueError, KeyError):
            self.wyslij(502, {"blad": "Steam teraz nie odpowiada."})

    def wyslij(self, kod, tresc):
        dane = json.dumps(tresc, ensure_ascii=False).encode("utf-8")
        self.send_response(kod)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(dane)))
        self.send_header("Cache-Control", "public, max-age=3600, s-maxage=86400" if kod == 200 else "no-store")
        self.end_headers()
        self.wfile.write(dane)
