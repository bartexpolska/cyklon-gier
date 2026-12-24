import json
import os
import re
import time
from http.server import BaseHTTPRequestHandler
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

API = "https://api.steampowered.com"
OKNO = 60
LIMIT = 10
ostatnie = {}

WERSJE_TESTOWE = re.compile(
    r"(\btest|test server\)?|public test|friend's pass|open beta|online beta|service beta"
    r"|unstable|playable teaser|multiplayer mod|day 1 reference|\bdemo|\(skse\))$",
    re.IGNORECASE,
)


class Blad(Exception):
    def __init__(self, kod, tekst, prywatny=False):
        super().__init__(tekst)
        self.kod = kod
        self.tekst = tekst
        self.prywatny = prywatny


def pilnuj_limitu(adres_ip):
    teraz = time.monotonic()
    for ip in [ip for ip, czasy in ostatnie.items() if teraz - czasy[-1] > OKNO]:
        ostatnie.pop(ip, None)
    czasy = [t for t in ostatnie.get(adres_ip, []) if teraz - t <= OKNO]
    if len(czasy) >= LIMIT:
        raise Blad(429, "Za dużo prób naraz. Odczekaj minutę i spróbuj ponownie.")
    ostatnie[adres_ip] = [*czasy, teraz]


def zapytaj(metoda, **parametry):
    klucz = os.environ.get("STEAM_KLUCZ", "").strip()
    if not klucz:
        raise Blad(503, "Ta strona nie ma jeszcze ustawionego klucza Steam API.")
    try:
        with urlopen(f"{API}/{metoda}/?{urlencode({'key': klucz, **parametry})}", timeout=15) as odp:
            return json.load(odp).get("response", {})
    except HTTPError as e:
        if e.code == 429:
            raise Blad(429, "Za dużo osób naraz pyta Steam. Spróbuj za kilka minut.") from None
        if e.code in (401, 403):
            raise Blad(502, "Steam odrzucił klucz tej strony.") from None
        raise Blad(502, "Steam teraz nie odpowiada. Spróbuj za chwilę.") from None
    except (URLError, TimeoutError, ValueError):
        raise Blad(502, "Steam teraz nie odpowiada. Spróbuj za chwilę.") from None


def znajdz_steamid(link):
    link = link.strip()
    numer = re.search(r"steamcommunity\.com/profiles/(\d{17})(?!\d)", link) or re.fullmatch(r"(\d{17})", link)
    if numer:
        return numer[1]
    nazwa = re.search(r"steamcommunity\.com/id/([A-Za-z0-9_-]{2,32})", link) or re.fullmatch(r"([A-Za-z0-9_-]{2,32})", link)
    if not nazwa:
        raise Blad(400, "To nie wygląda na link do profilu. Powinien zaczynać się od steamcommunity.com/id/ albo steamcommunity.com/profiles/.")
    wynik = zapytaj("ISteamUser/ResolveVanityURL/v1", vanityurl=nazwa[1])
    if wynik.get("success") != 1:
        raise Blad(404, "Steam nie zna takiego profilu. Sprawdź, czy link jest cały.")
    return wynik["steamid"]


def biblioteka(steamid):
    gracze = zapytaj("ISteamUser/GetPlayerSummaries/v2", steamids=steamid).get("players", [])
    if not gracze:
        raise Blad(404, "Steam nie zna takiego profilu. Sprawdź, czy link jest cały.")
    odpowiedz = zapytaj(
        "IPlayerService/GetOwnedGames/v1",
        steamid=steamid, include_appinfo=1, include_played_free_games=1, skip_unvetted_apps=0,
    )
    if "games" not in odpowiedz:
        raise Blad(403, "Ten profil ukrywa listę gier.", prywatny=True)
    return {
        "steamid": steamid,
        "nick": gracze[0].get("personaname", "Profil Steam"),
        "gry": [
            {
                "id": g["appid"],
                "nazwa": g.get("name") or f"Gra {g['appid']}",
                "minuty": g.get("playtime_forever", 0),
                "ostatnio": g.get("rtime_last_played", 0),
            }
            for g in odpowiedz["games"]
            if not WERSJE_TESTOWE.search(g.get("name", "").strip())
        ],
    }


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            pilnuj_limitu(self.headers.get("x-vercel-forwarded-for") or self.client_address[0])
            rozmiar = int(self.headers.get("Content-Length") or 0)
            if not 0 < rozmiar <= 1000:
                raise Blad(400, "Wklej link do profilu Steam.")
            try:
                link = json.loads(self.rfile.read(rozmiar))["link"]
            except (ValueError, KeyError, TypeError):
                raise Blad(400, "Wklej link do profilu Steam.") from None
            self.wyslij(200, biblioteka(znajdz_steamid(str(link))))
        except Blad as b:
            self.wyslij(b.kod, {"blad": b.tekst, "prywatny": b.prywatny})

    def wyslij(self, kod, tresc):
        dane = json.dumps(tresc, ensure_ascii=False).encode("utf-8")
        self.send_response(kod)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(dane)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(dane)
