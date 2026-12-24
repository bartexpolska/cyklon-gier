# Cyklon gier

Wklejasz link do profilu Steam, burza porywa całą bibliotekę i losuje, w co dziś zagrasz.

## Jak działa

| Plik | Zadanie |
| --- | --- |
| `public/` | strona: burza w WebGL, dźwięk, losowanie i filtry |
| `api/profil.py` | zamienia link do profilu na listę gier (wymaga klucza Steam) |
| `api/opisy.py` | dokłada okładki, oceny, tagi i tryby gry |
| `api/popularne.py` | gry na ekran startowy |
| `lokalnie.py` | uruchamia całość na własnym komputerze |

Projekt używa tylko biblioteki standardowej Pythona (3.12 lub nowszy).

## Własna kopia w internecie

1. Wygeneruj klucz na [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey).
2. Wrzuć zawartość tego folderu do repozytorium na GitHubie.
3. Na [vercel.com/new](https://vercel.com/new) zaimportuj repozytorium.
4. Przed wdrożeniem dodaj zmienną środowiskową `STEAM_KLUCZ` z kluczem jako wartością.
5. Kliknij Deploy.

Klucza nie wpisuj do żadnego pliku. Ma istnieć tylko w ustawieniach Vercela. Gdyby wyciekł, unieważnisz go na tej samej stronie, na której powstał.

## Zapora (zalecana, darmowa)

`api/profil.py` przepuszcza 10 prób na minutę z jednego adresu. Limit dla całego API ustawia się w panelu Vercela:

1. Otwórz projekt, potem Firewall → Configure → New Rule.
2. Warunek: Request Path, zaczyna się od `/api/`.
3. Akcja: Rate Limit, Fixed Window, 60 sekund, 100 zapytań, klucz IP.
4. Zapisz regułę i kliknij Publish.

## Na własnym komputerze

```
py lokalnie.py
```

Program zapyta o klucz. Potem otwórz http://localhost:8780.

## Dlaczego profil jest pusty

Steam pokazuje listę gier tylko wtedy, gdy w [ustawieniach prywatności](https://steamcommunity.com/my/edit/settings) „Szczegóły gry” są publiczne. Gry z Rodziny Steam nie należą do profilu, więc nie biorą udziału w losowaniu.

Strona fanowska, niezwiązana z Valve.
