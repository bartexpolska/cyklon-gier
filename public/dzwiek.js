const Dzwiek = (() => {
  let ctx, glosnosc, wiatr, filtr, szum;
  let wlaczony = localStorage.getItem("dzwiek") !== "nie";

  function przygotuj() {
    if (ctx) return ctx.resume();
    ctx = new AudioContext();
    glosnosc = ctx.createGain();
    glosnosc.gain.value = wlaczony ? 0.55 : 0;
    glosnosc.connect(ctx.destination);
    szum = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const probki = szum.getChannelData(0);
    for (let i = 0; i < probki.length; i++) probki[i] = Math.random() * 2 - 1;
    const zrodlo = ctx.createBufferSource();
    zrodlo.buffer = szum;
    zrodlo.loop = true;
    filtr = ctx.createBiquadFilter();
    filtr.type = "bandpass";
    filtr.frequency.value = 180;
    filtr.Q.value = 1.4;
    wiatr = ctx.createGain();
    wiatr.gain.value = 0;
    zrodlo.connect(filtr).connect(wiatr).connect(glosnosc);
    zrodlo.start();
  }

  function sila(moc) {
    if (!ctx) return;
    const t = ctx.currentTime;
    wiatr.gain.setTargetAtTime(moc * 0.75, t, 0.35);
    filtr.frequency.setTargetAtTime(160 + moc * 720, t, 0.5);
  }

  function grzmot(moc = 1) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const zrodlo = ctx.createBufferSource();
    zrodlo.buffer = szum;
    const dol = ctx.createBiquadFilter();
    dol.type = "lowpass";
    dol.frequency.setValueAtTime(1600 * moc, t);
    dol.frequency.exponentialRampToValueAtTime(60, t + 1.6);
    const obwiednia = ctx.createGain();
    obwiednia.gain.setValueAtTime(0.9 * moc, t);
    obwiednia.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
    zrodlo.connect(dol).connect(obwiednia).connect(glosnosc);
    zrodlo.start(t, Math.random() * 1.5, 2.3);
  }

  function final() {
    if (!ctx) return;
    grzmot(1.3);
    const t = ctx.currentTime;
    [146.8, 220, 293.7, 370, 587.3].forEach((hz, i) => {
      const ton = ctx.createOscillator();
      const obwiednia = ctx.createGain();
      ton.type = i < 2 ? "sawtooth" : "triangle";
      ton.frequency.value = hz;
      obwiednia.gain.setValueAtTime(0, t);
      obwiednia.gain.linearRampToValueAtTime(i < 2 ? 0.05 : 0.13, t + 0.06 + i * 0.05);
      obwiednia.gain.exponentialRampToValueAtTime(0.001, t + 3.4);
      ton.connect(obwiednia).connect(glosnosc);
      ton.start(t);
      ton.stop(t + 3.5);
    });
  }

  function przelacz() {
    wlaczony = !wlaczony;
    localStorage.setItem("dzwiek", wlaczony ? "tak" : "nie");
    if (ctx) glosnosc.gain.setTargetAtTime(wlaczony ? 0.55 : 0, ctx.currentTime, 0.05);
    return wlaczony;
  }

  return { przygotuj, sila, grzmot, final, przelacz, get wlaczony() { return wlaczony; } };
})();
