const $ = (id) => document.getElementById(id);
const czekaj = (ms) => new Promise((gotowe) => setTimeout(gotowe, ms));
const pamiec = {
  czytaj(klucz, domyslnie) {
    try { return JSON.parse(localStorage.getItem(klucz)) ?? domyslnie; } catch { return domyslnie; }
  },
  zapisz: (klucz, wartosc) => localStorage.setItem(klucz, JSON.stringify(wartosc)),
};

const PACZKA = 100;
const NA_START = 120;
const NAJWIECEJ_OKLADEK = innerWidth < 760 || navigator.connection?.saveData ? 250 : Infinity;
const STARE_OBRAZY = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps";
const ROK = 365 * 86400;
const teraz = Date.now() / 1000;
const kiedy = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric" });

const STANY = {
  wszystkie: ["wszystkie", () => true],
  nowe: ["nigdy nieuruchomione", (g) => g.minuty === 0],
  napoczete: ["porzucone przed 2. godziną", (g) => g.minuty > 0 && g.minuty < 120],
  dawne: ["niegrane od roku", (g) => g.minuty > 0 && g.ostatnio > ROK && teraz - g.ostatnio > ROK],
};
const TRYBY = {
  dowolny: ["dowolny", () => true],
  solo: ["dla jednej osoby", (g) => g.solo],
  razem: ["ze znajomymi", (g) => g.razem],
};
const OCENY = { 0: "dowolne", 70: "od 70%", 80: "od 80%", 90: "od 90%", 95: "od 95%" };

let gry = [];
let pula = [];
let profil = null;
let partia = 0;
let ukryte = new Set(pamiec.czytaj("ukryte", []));
let historia = [];
let biezaca = null;

function liczebnik(n, jedna, kilka, wiele) {
  const d = n % 10, s = n % 100;
  if (n === 1) return jedna;
  return d >= 2 && d <= 4 && (s < 12 || s > 14) ? kilka : wiele;
}

function losowaLiczba(n) {
  const granica = Math.floor(2 ** 32 / n) * n;
  const los = new Uint32Array(1);
  do crypto.getRandomValues(los); while (los[0] >= granica);
  return los[0] % n;
}

function narysujZastepcza(gra, szer, obraz) {
  const c = document.createElement("canvas");
  c.width = szer;
  c.height = szer * 1.5;
  const x = c.getContext("2d");
  x.fillStyle = `hsl(${gra.id * 47 % 360} 38% 26%)`;
  x.fillRect(0, 0, c.width, c.height);
  if (obraz) x.drawImage(obraz, 0, c.height * 0.2, szer, szer * obraz.height / obraz.width);
  x.fillStyle = "#fbf1e0";
  const rozmiar = szer / 9;
  x.font = `800 ${rozmiar}px Anybody, "Arial Black", sans-serif`;
  const wiersze = [""];
  for (const slowo of gra.nazwa.split(" ")) {
    const proba = `${wiersze.at(-1)} ${slowo}`.trim();
    if (x.measureText(proba).width > szer * 0.84 && wiersze.at(-1)) wiersze.push(slowo);
    else wiersze[wiersze.length - 1] = proba;
  }
  wiersze.slice(0, 5).forEach((w, i) => x.fillText(w, szer * 0.08, c.height * 0.62 + i * rozmiar * 1.15, szer * 0.84));
  return c;
}

async function pobierzObraz(adres, opcje) {
  const odp = await fetch(adres);
  if (!odp.ok) throw new Error(adres);
  return createImageBitmap(await odp.blob(), opcje);
}

async function okladka(gra, szer) {
  try {
    return await pobierzObraz(gra.obrazy.okladka, { resizeWidth: szer, resizeHeight: szer * 1.5, resizeQuality: "high" });
  } catch {}
  try {
    return narysujZastepcza(gra, szer, await pobierzObraz(gra.obrazy.naglowek));
  } catch {}
  return narysujZastepcza(gra, szer);
}

async function pobierzJson(adres, opcje) {
  let odp;
  try {
    odp = await fetch(adres, opcje);
  } catch {
    throw { blad: "Brak połączenia z internetem." };
  }
  const tresc = await odp.json().catch(() => ({ blad: "Serwer nie odpowiada. Spróbuj za chwilę." }));
  if (!odp.ok) throw tresc;
  return tresc;
}

async function dodajOpisy(lista, naPostep) {
  const paczki = [];
  for (let i = 0; i < lista.length; i += PACZKA) paczki.push(lista.slice(i, i + PACZKA));
  const opisy = new Map();
  let nastepna = 0;
  let gotowe = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (nastepna < paczki.length) {
      const paczka = paczki[nastepna++];
      const wynik = await pobierzJson(`api/opisy?ids=${paczka.map((g) => g.id).join(",")}`).catch(() => []);
      wynik.forEach((o) => opisy.set(o.id, o));
      gotowe += paczka.length;
      naPostep(gotowe);
    }
  }));
  return lista.map((g) => {
    const opis = opisy.get(g.id);
    return {
      minuty: 0, ostatnio: 0, typ: 0, ocena: 0, tagi: [], solo: false, razem: false,
      ...g, ...opis,
      nazwa: opis?.nazwa || g.nazwa || `Gra ${g.id}`,
      obrazy: opis?.obrazy.okladka ? opis.obrazy : {
        okladka: `${STARE_OBRAZY}/${g.id}/library_600x900.jpg`,
        tlo: `${STARE_OBRAZY}/${g.id}/library_hero.jpg`,
        naglowek: `${STARE_OBRAZY}/${g.id}/header.jpg`,
        ...opis?.obrazy,
      },
    };
  }).filter((g) => g.typ === 0);
}

async function wczytajOkladki(moja) {
  const lista = gry;
  const potrzebne = Math.min(NA_START, lista.length);
  let nastepna = 0;
  let gotowe = 0;
  let wystarczy;
  const start = new Promise((r) => { wystarczy = r; });
  const pracownik = async () => {
    while (nastepna < lista.length && moja === partia) {
      const nr = nastepna++;
      const obraz = nr < NAJWIECEJ_OKLADEK ? await okladka(lista[nr], Burza.komorka) : narysujZastepcza(lista[nr], Burza.komorka);
      if (moja !== partia) break;
      Burza.wgraj(nr, obraz);
      gotowe++;
      if (document.body.dataset.stan === "ladowanie") pokazIle(gotowe, `z ${lista.length} gier wciągnęła już burza`);
      if (gotowe === potrzebne) wystarczy();
      if (nr >= NAJWIECEJ_OKLADEK && nr % 20 === 0) await czekaj(0);
    }
    wystarczy();
  };
  for (let i = 0; i < 12; i++) pracownik();
  await start;
}

function pokazIle(liczba, opis) {
  $("liczba").textContent = liczba;
  $("opis").textContent = opis;
}

function wypelnij(id, opcje) {
  $(id).replaceChildren(...opcje.map(([wartosc, tekst]) => new Option(tekst, wartosc)));
}

function przygotujFiltry() {
  const zliczone = (zestaw) => Object.entries(zestaw)
    .map(([k, [tekst, warunek]]) => [k, tekst, gry.filter(warunek).length])
    .filter(([, , ile], i) => !i || ile)
    .map(([k, tekst, ile]) => [k, `${tekst} (${ile})`]);
  const tagi = new Map();
  gry.forEach((g) => g.tagi.forEach((t) => tagi.set(t, (tagi.get(t) ?? 0) + 1)));
  const czeste = [...tagi].sort((a, b) => b[1] - a[1]).slice(0, 40).sort((a, b) => a[0].localeCompare(b[0], "pl"));
  wypelnij("f-stan", zliczone(STANY));
  wypelnij("f-tryb", zliczone(TRYBY));
  wypelnij("f-tag", [["", "dowolny"], ...czeste.map(([t, ile]) => [t, `${t} (${ile})`])]);
  wypelnij("f-ocena", Object.entries(OCENY));
}

function pasuje(g) {
  if (ukryte.has(g.id)) return false;
  if (!profil) return true;
  const tag = $("f-tag").value;
  return STANY[$("f-stan").value][1](g)
    && TRYBY[$("f-tryb").value][1](g)
    && (!tag || g.tagi.includes(tag))
    && g.ocena >= Number($("f-ocena").value);
}

function odswiezPule() {
  pula = gry.filter(pasuje);
  Burza.ustawPule(pasuje);
  const n = pula.length;
  if (!n) pokazIle(0, "gier pasuje do tych filtrów. Poluzuj któryś z nich.");
  else if (profil) pokazIle(n, `${liczebnik(n, "gra krąży", "gry krążą", "gier krąży")} w cyklonie`);
  else pokazIle(n, `${liczebnik(n, "popularna gra krąży", "popularne gry krążą", "popularnych gier krąży")} teraz w cyklonie`);
  const zajete = !n || document.body.dataset.stan === "ladowanie";
  $("losuj").disabled = zajete;
  $("popularne").disabled = zajete;
  const pominiete = gry.filter((g) => ukryte.has(g.id)).length;
  $("przywroc").hidden = !pominiete;
  $("przywroc").textContent = `Przywróć ${pominiete} ${liczebnik(pominiete, "pominiętą grę", "pominięte gry", "pominiętych gier")}`;
}

function pokazHistorie() {
  $("historia").replaceChildren(...historia.map((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = g.nazwa;
    b.setAttribute("aria-label", `Pokaż ponownie: ${g.nazwa}`);
    const i = new Image();
    i.onerror = () => { b.textContent = g.nazwa.slice(0, 2); };
    i.alt = "";
    i.src = g.obrazy.okladka;
    b.append(i);
    b.onclick = () => pokazWynik(g);
    return b;
  }));
}

function czasGry(minuty) {
  if (!minuty) return "jeszcze nic";
  if (minuty < 60) return `${minuty} min`;
  return `${Math.round(minuty / 60).toLocaleString("pl-PL")} godz.`;
}

function pokazTlo(g) {
  const pole = $("w-tlo");
  const kolejne = [[g.obrazy.tlo, ""], [g.obrazy.naglowek, "zastepcze"], [g.obrazy.okladka, "zastepcze"]].filter(([a]) => a);
  const nastepne = () => {
    const [adres, klasa] = kolejne.shift() ?? [];
    pole.hidden = !adres;
    if (!adres) return;
    pole.className = klasa;
    pole.src = adres;
  };
  pole.onerror = nastepne;
  nastepne();
}

function pokazWynik(g) {
  biezaca = g;
  pokazTlo(g);
  $("w-logo").hidden = true;
  $("w-logo").onload = () => { $("w-logo").hidden = false; };
  $("w-logo").src = `${STARE_OBRAZY}/${g.id}/logo.png`;
  $("w-nazwa").textContent = g.nazwa;
  $("w-gatunki").textContent = g.tagi.join(", ");
  const i = new Image();
  i.alt = "";
  i.onerror = async () => {
    const zastepcza = await okladka({ ...g, obrazy: { naglowek: g.obrazy.naglowek } }, 480);
    if (biezaca === g) $("w-okladka").replaceChildren(zastepcza);
  };
  i.src = g.obrazy.okladka;
  $("w-okladka").replaceChildren(i);

  const fakty = [];
  if (profil) fakty.push(["Czas w grze", czasGry(g.minuty)]);
  if (g.minuty && g.ostatnio > ROK) fakty.push(["Ostatnio grana", kiedy.format(g.ostatnio * 1000)]);
  if (g.ocena) fakty.push(["Pozytywne oceny", `${g.ocena}%`]);
  $("w-fakty").replaceChildren(...fakty.map(([nazwa, wartosc]) => {
    const d = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = nazwa;
    dd.textContent = wartosc;
    d.append(dt, dd);
    return d;
  }));
  $("w-graj").textContent = profil ? "Zagraj w Steam" : "Zobacz w Steam";
  $("w-graj").href = profil ? `steam://run/${g.id}` : `steam://store/${g.id}`;
  $("w-sklep").href = `https://store.steampowered.com/app/${g.id}`;
  $("wynik").hidden = true;
  void $("wynik").offsetWidth;
  $("wynik").hidden = false;
  $("wynik").scrollTop = 0;
  document.body.dataset.stan = "wynik";
  Burza.zatrzymaj();
}

function wrocDoBurzy() {
  $("wynik").hidden = true;
  document.body.dataset.stan = "gotowe";
  Burza.wznow();
  odswiezPule();
}

async function losuj() {
  if (["losowanie", "ladowanie"].includes(document.body.dataset.stan)) return;
  if (document.body.dataset.stan === "wynik") wrocDoBurzy();
  if (!pula.length) return;
  const gra = pula[losowaLiczba(pula.length)];
  document.body.dataset.stan = "losowanie";
  if (!Burza.spokojnie) {
    Dzwiek.przygotuj();
    const przebieg = Burza.losuj(pula, gra, (n) => { $("licznik").textContent = n; });
    przebieg.finalisci.forEach((g) => {
      const nr = gry.indexOf(g);
      if (!Burza.czyGotowa(nr)) Burza.wgraj(nr, narysujZastepcza(g, Burza.komorka));
    });
    const koniec = przebieg.start();
    przebieg.finalisci.forEach(async (g, i) => {
      const obraz = await okladka(g, 512);
      if (document.body.dataset.stan !== "losowanie") return;
      Burza.wgrajDuza(i, obraz);
      Burza.duzaGotowa(i);
    });
    await koniec;
    Dzwiek.final();
    $("blysk").animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: "ease-out" });
  }
  historia = [gra, ...historia.filter((g) => g !== gra)].slice(0, 6);
  pokazHistorie();
  pokazWynik(gra);
  $("w-graj").focus({ preventScroll: true, focusVisible: false });
}

async function pokazBiblioteke(lista, nowyProfil) {
  if (!Burza.spokojnie && gry.length) {
    Burza.rozwiej();
    await czekaj(1300);
  }
  const moja = ++partia;
  gry = lista;
  profil = nowyProfil;
  historia = [];
  pokazHistorie();
  document.body.dataset.stan = "ladowanie";
  document.body.dataset.tryb = profil ? "profil" : "popularne";
  $("nick").textContent = profil?.nick ?? "";
  $("losuj").disabled = true;
  $("popularne").disabled = true;
  Burza.przygotuj(gry);
  if (profil) przygotujFiltry();
  await wczytajOkladki(moja);
  if (moja !== partia) return;
  document.body.dataset.stan = "gotowe";
  odswiezPule();
}

async function pokazPopularne() {
  try {
    const numery = await pobierzJson("api/popularne");
    const lista = await dodajOpisy(numery.map((id) => ({ id })), () => {});
    if (!$("wciagnij").disabled) await pokazBiblioteke(lista, null);
  } catch {
    if (!gry.length) pokazIle("", "Burza czeka na Twoje gry");
  }
}

async function porwij(link) {
  if (!link.trim() || $("wciagnij").disabled) return;
  $("komunikat").textContent = "";
  $("prywatny").hidden = true;
  $("wciagnij").disabled = true;
  $("wciagnij").textContent = "Szukam gier";
  try {
    const dane = await pobierzJson("api/profil", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ link }),
    });
    if (!dane.gry.length) throw { blad: "Ten profil nie ma żadnych gier." };
    const lista = await dodajOpisy(dane.gry, (n) => { $("wciagnij").textContent = `${n} z ${dane.gry.length} gier`; });
    pamiec.zapisz("profil", dane.steamid);
    history.replaceState(null, "", `#${dane.steamid}`);
    await pokazBiblioteke(lista, { nick: dane.nick });
  } catch (e) {
    $("komunikat").textContent = e.blad ?? "Coś poszło nie tak. Spróbuj jeszcze raz.";
    $("prywatny").hidden = !e.prywatny;
    if (!gry.length) pokazPopularnePoBledzie();
  } finally {
    $("wciagnij").disabled = false;
    $("wciagnij").textContent = "Porwij bibliotekę";
  }
}

function pokazPopularnePoBledzie() {
  setTimeout(pokazPopularne, 0);
}

function pokazDzwiek() {
  $("dzwiek").textContent = Dzwiek.wlaczony ? "Dźwięk włączony" : "Dźwięk wyłączony";
  $("dzwiek").setAttribute("aria-pressed", Dzwiek.wlaczony);
}

for (const id of ["losuj", "popularne", "w-dalej"]) {
  $(id).onclick = (e) => { e.stopPropagation(); losuj(); };
}
$("wejscie").onsubmit = (e) => { e.preventDefault(); porwij($("link").value); };
$("zmien").onclick = () => {
  localStorage.removeItem("profil");
  history.replaceState(null, "", location.pathname);
  $("link").value = "";
  pokazPopularne();
};
$("w-wroc").onclick = wrocDoBurzy;
$("w-ukryj").onclick = () => {
  ukryte.add(biezaca.id);
  pamiec.zapisz("ukryte", [...ukryte]);
  wrocDoBurzy();
};
$("przywroc").onclick = () => {
  gry.forEach((g) => ukryte.delete(g.id));
  pamiec.zapisz("ukryte", [...ukryte]);
  odswiezPule();
};
$("dzwiek").onclick = () => { Dzwiek.przelacz(); pokazDzwiek(); };
$("filtry").onsubmit = (e) => e.preventDefault();
$("filtry").onchange = odswiezPule;

addEventListener("click", () => { if (document.body.dataset.stan === "losowanie") Burza.zakoncz(); });
addEventListener("keydown", (e) => {
  const s = document.body.dataset.stan;
  if (e.key === "Escape" && s === "wynik") wrocDoBurzy();
  if (e.key === "Escape" && s === "losowanie") Burza.zakoncz();
  if (e.code === "Space" && !e.target.closest?.("button, select, a, input")) {
    e.preventDefault();
    if (s === "losowanie") Burza.zakoncz();
    else losuj();
  }
});

(async () => {
  pokazDzwiek();
  Burza.przygotuj([]);
  await document.fonts.load('800 20px "Anybody"').catch(() => {});
  const zapamietany = decodeURIComponent(location.hash.slice(1)) || pamiec.czytaj("profil", "");
  if (zapamietany) {
    $("link").value = zapamietany;
    await porwij(zapamietany);
  } else await pokazPopularne();
})();
