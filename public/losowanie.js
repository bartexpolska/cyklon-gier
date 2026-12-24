const $ = (id) => document.getElementById(id);
const czekaj = (ms) => new Promise((gotowe) => setTimeout(gotowe, ms));
const pamiec = {
  czytaj(klucz, domyslnie) {
    try { return JSON.parse(localStorage.getItem(klucz)) ?? domyslnie; } catch { return domyslnie; }
  },
  zapisz: (klucz, wartosc) => localStorage.setItem(klucz, JSON.stringify(wartosc)),
};

const PACZKA = 100;
const NAJWIECEJ_OPISOW = 8000;
const NA_START = 120;
const NAJWIECEJ_OKLADEK = navigator.connection?.saveData ? 150 : innerWidth < 760 ? 400 : 1200;
const STARE_OBRAZY = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps";
const ROK = 365 * 86400;
const teraz = Date.now() / 1000;
const kiedy = new Intl.DateTimeFormat(T.region, { month: "long", year: "numeric" });

const STANY = {
  wszystkie: [T.wszystkie, () => true],
  nowe: [T.nowe, (g) => g.minuty === 0],
  napoczete: [T.napoczete, (g) => g.minuty > 0 && g.minuty < 120],
  dawne: [T.dawne, (g) => g.minuty > 0 && g.ostatnio > ROK && teraz - g.ostatnio > ROK],
};
const TRYBY = {
  dowolny: [T.dowolny, () => true],
  solo: [T.solo, (g) => g.solo],
  razem: [T.razem, (g) => g.razem],
};
const PYTANIA = ["tryb", "stan", "tag", "ocena", "tag", "tag"];
const FINALISCI = 8;
const OCENY = [0, 70, 80, 90, 95].map((o) => [o, o ? T.ocenaOd(o) : T.dowolne]);

let gry = [];
let pula = [];
let profil = null;
let partia = 0;
let ukryte = new Set(pamiec.czytaj("ukryte", []));
let historia = [];
let biezaca = null;
let sciezka = [];
let kolejka = [];
let pracownicy = 0;
let poOkladce = () => {};
let przerwijStart = () => {};
const pobierane = new Set();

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

function pomniejsz(obraz, szer) {
  const c = document.createElement("canvas");
  c.width = szer;
  c.height = szer * 1.5;
  c.getContext("2d").drawImage(obraz, 0, 0, c.width, c.height);
  return c;
}

async function podglad(gra) {
  const obraz = await pobierzObraz(gra.obrazy.maly);
  const c = document.createElement("canvas");
  c.width = Burza.podglad;
  c.height = Burza.podglad * 1.5;
  const wycinek = obraz.height / 1.5;
  c.getContext("2d").drawImage(obraz, (obraz.width - wycinek) / 2, 0, wycinek, obraz.height, 0, 0, c.width, c.height);
  return c;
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
    throw { blad: "brak_sieci" };
  }
  const tresc = await odp.json().catch(() => ({}));
  if (!odp.ok) throw { blad: odp.status === 429 ? "limit" : "serwer", ...tresc };
  return tresc;
}

async function dodajOpisy(lista, naPostep) {
  const paczki = [];
  for (let i = 0; i < Math.min(lista.length, NAJWIECEJ_OPISOW); i += PACZKA) paczki.push(lista.slice(i, i + PACZKA));
  const opisy = new Map();
  let nastepna = 0;
  let gotowe = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (nastepna < paczki.length) {
      const paczka = paczki[nastepna++];
      const wynik = await pobierzJson(`api/opisy?jezyk=${JEZYK}&ids=${paczka.map((g) => g.id).join(",")}`).catch(() => []);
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
      nazwa: opis?.nazwa || g.nazwa || `${T.gra} ${g.id}`,
      maOkladke: Boolean(opis?.obrazy.okladka),
      obrazy: opis?.obrazy.okladka ? opis.obrazy : {
        okladka: `${STARE_OBRAZY}/${g.id}/library_600x900.jpg`,
        tlo: `${STARE_OBRAZY}/${g.id}/library_hero.jpg`,
        naglowek: `${STARE_OBRAZY}/${g.id}/header.jpg`,
        ...opis?.obrazy,
      },
    };
  }).filter((g) => g.typ === 0);
}

async function pobierajOkladki() {
  pracownicy++;
  while (kolejka.length) {
    const g = kolejka.shift();
    const moja = partia;
    const nowa = !Burza.czyGotowa(g.nr);
    pobierane.add(g);
    const maly = nowa && g.obrazy.maly ? await podglad(g).catch(() => null) : null;
    const obraz = maly ?? await okladka(g, Burza.komorka);
    if (moja !== partia) continue;
    pobierane.delete(g);
    if (maly) {
      Burza.wgrajPodglad(g.nr, maly);
      kolejka.push(g);
    } else Burza.wgraj(g.nr, obraz);
    if (nowa) poOkladce();
  }
  pracownicy--;
}

function ustawKolejke(lista) {
  const brakuje = lista.filter((g) => !Burza.czyGotowa(g.nr) && !pobierane.has(g));
  const miejsce = NAJWIECEJ_OKLADEK - (lista.length - brakuje.length);
  const nieostre = lista.filter((g) => Burza.czyGotowa(g.nr) && !Burza.czyPelna(g.nr) && !pobierane.has(g));
  kolejka = [
    ...brakuje.sort((a, b) => b.maOkladke - a.maOkladke || a.los - b.los).slice(0, Math.max(0, miejsce)),
    ...nieostre,
  ];
  while (pracownicy < Math.min(12, pobierane.size + kolejka.length) && kolejka.length) pobierajOkladki();
}

function wczytajOkladki() {
  const lista = gry.filter(pasuje);
  const potrzebne = Math.min(NA_START, lista.length);
  let gotowe = 0;
  return new Promise((wystarczy) => {
    przerwijStart = wystarczy;
    poOkladce = () => {
      gotowe++;
      if (document.body.dataset.stan === "ladowanie") pokazIle(gotowe, T.wciagnela(lista.length));
      if (gotowe === potrzebne) wystarczy();
    };
    ustawKolejke(lista);
    if (!potrzebne) wystarczy();
  });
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
  const czeste = [...tagi].sort((a, b) => b[1] - a[1]).slice(0, 40).sort((a, b) => a[0].localeCompare(b[0], JEZYK));
  wypelnij("f-stan", zliczone(STANY));
  wypelnij("f-tryb", zliczone(TRYBY));
  wypelnij("f-tag", [["", T.dowolny], ...czeste.map(([t, ile]) => [t, `${t} (${ile})`])]);
  wypelnij("f-ocena", OCENY);
}

function pasuje(g) {
  if (ukryte.has(g.id) || !sciezka.every((k) => k.warunek(g))) return false;
  if (!profil) return true;
  const tag = $("f-tag").value;
  return STANY[$("f-stan").value][1](g)
    && TRYBY[$("f-tryb").value][1](g)
    && (!tag || g.tagi.includes(tag))
    && g.ocena >= Number($("f-ocena").value);
}

function odswiezPule(zWyrzutem = false) {
  pula = gry.filter(pasuje);
  Burza.ustawPule(pasuje, zWyrzutem);
  ustawKolejke(pula);
  const n = pula.length;
  if (!n) pokazIle(0, T.pustaPula);
  else pokazIle(n, profil ? T.krazy(n) : T.krazyPopularne(n));
  const zajete = !n || document.body.dataset.stan === "ladowanie";
  $("losuj").disabled = zajete;
  $("popularne").disabled = zajete;
  $("prowadz").disabled = zajete || n < 2;
  const pominiete = gry.filter((g) => ukryte.has(g.id)).length;
  $("przywroc").hidden = !pominiete;
  $("przywroc").textContent = T.przywroc(pominiete);
}

function pokazHistorie() {
  $("historia").replaceChildren(...historia.map((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = g.nazwa;
    b.setAttribute("aria-label", `${T.pokazPonownie}: ${g.nazwa}`);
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
  if (!minuty) return T.jeszczeNic;
  if (minuty < 60) return `${minuty} min`;
  return `${Math.round(minuty / 60).toLocaleString(T.region)} ${T.godz}`;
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
  if (profil) fakty.push([T.czasWGrze, czasGry(g.minuty)]);
  if (g.minuty && g.ostatnio > ROK) fakty.push([T.ostatnioGrana, kiedy.format(g.ostatnio * 1000)]);
  if (g.ocena) fakty.push([T.pozytywne, `${g.ocena}%`]);
  $("w-fakty").replaceChildren(...fakty.map(([nazwa, wartosc]) => {
    const d = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = nazwa;
    dd.textContent = wartosc;
    d.append(dt, dd);
    return d;
  }));
  $("w-graj").textContent = profil ? T.zagraj : T.zobacz;
  $("w-graj").href = profil ? `steam://run/${g.id}` : `steam://store/${g.id}`;
  $("w-sklep").href = `https://store.steampowered.com/app/${g.id}`;
  $("wynik").hidden = true;
  void $("wynik").offsetWidth;
  $("wynik").hidden = false;
  $("wynik").scrollTop = 0;
  document.body.dataset.stan = "wynik";
  Burza.zatrzymaj();
}

function wrocDoBurzy(zeSciezka = false) {
  if (!zeSciezka) sciezka = [];
  $("wynik").hidden = true;
  document.body.dataset.stan = "gotowe";
  Burza.wznow();
  odswiezPule();
}

function losowyZ(lista) {
  return lista[losowaLiczba(lista.length)];
}

function tagiDoWyboru() {
  const uzyte = new Set([...T.tagiPomijane, ...sciezka.flatMap((k) => k.tagi)]);
  const zliczone = new Map();
  for (const g of pula) for (const t of g.tagi) if (!uzyte.has(t)) zliczone.set(t, (zliczone.get(t) ?? 0) + 1);
  const dobre = [...zliczone]
    .filter(([, ile]) => ile >= Math.max(2, pula.length * 0.06) && ile <= pula.length * 0.7)
    .sort((a, b) => b[1] - a[1]).slice(0, 14).map(([t]) => t);
  if (dobre.length < 2) return [];
  const wspolne = (a, b) => pula.filter((g) => g.tagi.includes(a) && g.tagi.includes(b)).length;
  const wybrane = [losowyZ(dobre.slice(0, 5))];
  while (wybrane.length < 3 && wybrane.length < dobre.length) {
    const [najlepszy] = dobre.filter((t) => !wybrane.includes(t))
      .map((t) => [t, wybrane.reduce((suma, w) => suma + wspolne(t, w), 0) + Math.random() * pula.length * 0.1])
      .sort((a, b) => a[1] - b[1]);
    wybrane.push(najlepszy[0]);
  }
  return wybrane;
}

function ulozPytanie(typ) {
  if (typ === "tag") {
    const tagi = tagiDoWyboru();
    const nr = sciezka.filter((k) => k.typ === "tag").length;
    return { tytul: T.pytaniaTag[nr], tagi, opcje: tagi.map((t) => [t, (g) => g.tagi.includes(t)]) };
  }
  if (typ === "tryb") return { tytul: T.pytanieTryb, tagi: [], opcje: [[T.sam, (g) => g.solo], [T.zInnymi, (g) => g.razem]] };
  if (typ === "stan") return { tytul: T.pytanieStan, tagi: [], opcje: [[T.nowosc, (g) => !g.minuty], [T.powrot, (g) => g.minuty > 0]] };
  return { tytul: T.pytanieOcena, tagi: [], opcje: [[T.pewniak, (g) => g.ocena >= 85], [T.ryzyko, (g) => g.ocena > 0 && g.ocena < 85]] };
}

function nastepnePytanie() {
  for (let nr = (sciezka.at(-1)?.nr ?? -1) + 1; nr < PYTANIA.length; nr++) {
    const pytanie = { nr, typ: PYTANIA[nr], ...ulozPytanie(PYTANIA[nr]) };
    pytanie.opcje = pytanie.opcje.map(([tekst, warunek]) => ({ tekst, warunek, ile: pula.filter(warunek).length })).filter((o) => o.ile);
    if (pytanie.opcje.length > 1 && pytanie.opcje.some((o) => o.ile < pula.length)) return pytanie;
  }
  return null;
}

function przyciskOpcji({ tekst, warunek, ile }, wybierz) {
  const b = document.createElement("button");
  const licznik = document.createElement("small");
  b.type = "button";
  licznik.textContent = T.tyleGier(ile);
  b.append(tekst, licznik);
  b.onpointerenter = (e) => { if (e.pointerType === "mouse") Burza.podswietl(warunek); };
  b.onfocus = () => { if (b.matches(":focus-visible")) Burza.podswietl(warunek); };
  b.onpointerleave = b.onblur = () => Burza.podswietl(null);
  b.onclick = (e) => { e.stopPropagation(); wybierz(warunek); };
  return b;
}

function zadajPytanie() {
  const pytanie = pula.length > FINALISCI ? nastepnePytanie() : null;
  if (!pytanie) return losuj();
  const { nr, typ, tagi } = pytanie;
  const wybierz = (warunek) => {
    sciezka.push({ nr, typ, tagi, warunek });
    Burza.podswietl(null);
    Burza.uderz(0.7);
    Burza.napiecie(0.07 * sciezka.length);
    odswiezPule(true);
    zadajPytanie();
  };
  document.body.dataset.stan = "wybory";
  $("p-tytul").textContent = pytanie.tytul;
  $("p-ile").textContent = T.zostalo(pula.length);
  $("p-opcje").replaceChildren(...pytanie.opcje.map((o) => przyciskOpcji(o, wybierz)));
  $("p-obojetnie").onclick = (e) => { e.stopPropagation(); wybierz(() => true); };
  $("p-opcje").firstChild.focus({ preventScroll: true, focusVisible: false });
}

function cofnijWybor() {
  Burza.podswietl(null);
  if (!sciezka.pop()) {
    Burza.napiecie(0);
    document.body.dataset.stan = "gotowe";
    odswiezPule();
    $("prowadz").focus({ preventScroll: true, focusVisible: false });
    return;
  }
  Burza.napiecie(0.07 * sciezka.length);
  odswiezPule();
  zadajPytanie();
}

async function losuj() {
  if (["losowanie", "ladowanie"].includes(document.body.dataset.stan)) return;
  if (document.body.dataset.stan === "wynik") wrocDoBurzy(pula.length > 1);
  if (!pula.length) return;
  const gra = losowyZ(pula);
  document.body.dataset.stan = "losowanie";
  if (!Burza.spokojnie) {
    Dzwiek.przygotuj();
    const przebieg = Burza.losuj(pula, gra, (n) => { $("licznik").textContent = n; });
    const dociagane = przebieg.finalisci.filter((g) => !Burza.czyGotowa(g.nr));
    dociagane.forEach((g) => Burza.wgraj(g.nr, narysujZastepcza(g, Burza.komorka)));
    const moja = partia;
    const koniec = przebieg.start();
    przebieg.finalisci.forEach(async (g, i) => {
      const obraz = await okladka(g, 512);
      if (moja !== partia) return;
      if (dociagane.includes(g) && Burza.czyGotowa(g.nr)) Burza.wgraj(g.nr, pomniejsz(obraz, Burza.komorka));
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
  przerwijStart();
  sciezka = [];
  pobierane.clear();
  kolejka = [];
  gry = lista.map((g, nr) => ({ ...g, nr, los: Math.random() }));
  profil = nowyProfil;
  historia = [];
  pokazHistorie();
  document.body.dataset.stan = "ladowanie";
  document.body.dataset.tryb = profil ? "profil" : "popularne";
  $("nick").textContent = profil?.nick ?? "";
  $("losuj").disabled = true;
  $("popularne").disabled = true;
  $("prowadz").disabled = true;
  Burza.przygotuj(gry, NAJWIECEJ_OKLADEK);
  if (profil) przygotujFiltry();
  await wczytajOkladki();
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
    if (!gry.length) pokazIle("", T.czeka);
  }
}

async function porwij(link) {
  if (!link.trim() || $("wciagnij").disabled) return;
  $("komunikat").textContent = "";
  $("prywatny").hidden = true;
  $("wciagnij").disabled = true;
  $("wciagnij").textContent = T.szukam;
  try {
    const dane = await pobierzJson("api/profil", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ link }),
    });
    if (!dane.gry.length) throw { blad: "bez_gier" };
    const lista = await dodajOpisy(dane.gry, (n) => { $("wciagnij").textContent = T.postep(n, dane.gry.length); });
    pamiec.zapisz("profil", dane.steamid);
    history.replaceState(null, "", `#${dane.steamid}`);
    await pokazBiblioteke(lista, { nick: dane.nick });
  } catch (e) {
    $("komunikat").textContent = T.bledy[e.blad] ?? T.bledy.inny;
    $("prywatny").hidden = !e.prywatny;
    if (!gry.length) pokazPopularnePoBledzie();
  } finally {
    $("wciagnij").disabled = false;
    $("wciagnij").textContent = T.porwij;
  }
}

function pokazPopularnePoBledzie() {
  setTimeout(pokazPopularne, 0);
}

function pokazDzwiek() {
  $("dzwiek").textContent = Dzwiek.wlaczony ? T.dzwiekTak : T.dzwiekNie;
  $("dzwiek").setAttribute("aria-pressed", Dzwiek.wlaczony);
}

for (const id of ["losuj", "popularne", "w-dalej", "p-losuj"]) {
  $(id).onclick = (e) => { e.stopPropagation(); losuj(); };
}
$("wejscie").onsubmit = (e) => { e.preventDefault(); porwij($("link").value); };
$("zmien").onclick = () => {
  localStorage.removeItem("profil");
  history.replaceState(null, "", location.pathname);
  $("link").value = "";
  pokazPopularne();
};
$("prowadz").onclick = () => { Dzwiek.przygotuj(); zadajPytanie(); };
$("p-wstecz").onclick = cofnijWybor;
$("w-wroc").onclick = () => wrocDoBurzy();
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
$("filtry").onchange = () => odswiezPule();

addEventListener("click", () => { if (document.body.dataset.stan === "losowanie") Burza.zakoncz(); });
addEventListener("keydown", (e) => {
  const s = document.body.dataset.stan;
  if (e.key === "Escape" && s === "wynik") wrocDoBurzy();
  if (e.key === "Escape" && s === "losowanie") Burza.zakoncz();
  if (e.key === "Escape" && s === "wybory") cofnijWybor();
  if (s === "wybory") return;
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
