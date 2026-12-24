import json
from functools import lru_cache
from http.server import BaseHTTPRequestHandler
from urllib.error import URLError
from urllib.parse import parse_qs, quote, urlsplit
from urllib.request import urlopen

API = "https://api.steampowered.com"
OBRAZY = "https://shared.fastly.steamstatic.com/store_item_assets/"
NAJWIECEJ = 100
SOLO = 2
RAZEM = {1, 9, 24, 27, 36, 38, 39, 48, 49}


def pobierz(adres):
    with urlopen(adres, timeout=20) as odp:
        return json.load(odp)["response"]


@lru_cache(maxsize=1)
def nazwy_tagow():
    return {t["tagid"]: t["name"] for t in pobierz(f"{API}/IStoreService/GetTagList/v1/?language=polish")["tags"]}


def adresy_obrazow(zasoby):
    wzor = zasoby.get("asset_url_format")
    if not wzor:
        return {}
    pola = {"okladka": "library_capsule", "tlo": "library_hero", "naglowek": "header"}
    return {
        rodzaj: OBRAZY + wzor.replace("${FILENAME}", zasoby[pole])
        for rodzaj, pole in pola.items()
        if zasoby.get(pole)
    }


def opisz(gra):
    tryby = set(gra.get("categories", {}).get("supported_player_categoryids", []))
    tagi = nazwy_tagow()
    return {
        "id": gra["appid"],
        "nazwa": gra.get("name", ""),
        "typ": gra.get("type", 0),
        "ocena": gra.get("reviews", {}).get("summary_filtered", {}).get("percent_positive", 0),
        "tagi": [tagi[t["tagid"]] for t in gra.get("tags", []) if t["tagid"] in tagi],
        "solo": SOLO in tryby,
        "razem": bool(tryby & RAZEM),
        "obrazy": adresy_obrazow(gra.get("assets", {})),
    }


def opisy(numery):
    zapytanie = {
        "ids": [{"appid": n} for n in numery],
        "context": {"language": "polish", "country_code": "PL"},
        "data_request": {"include_assets": True, "include_reviews": True, "include_tag_count": 6},
    }
    adres = f"{API}/IStoreBrowseService/GetItems/v1/?input_json={quote(json.dumps(zapytanie, separators=(',', ':')))}"
    return [opisz(g) for g in pobierz(adres).get("store_items", []) if g.get("success") == 1 and g.get("appid")]


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        tekst = parse_qs(urlsplit(self.path).query).get("ids", [""])[0]
        numery = [n for n in tekst.split(",") if n.isascii() and n.isdigit() and len(n) <= 10]
        if not numery or len(numery) > NAJWIECEJ:
            return self.wyslij(400, {"blad": f"Podaj od 1 do {NAJWIECEJ} numerów gier."})
        try:
            self.wyslij(200, opisy([int(n) for n in numery]))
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
