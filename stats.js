/* Zuglotse Coach – Statistik: Eröffnungen erkennen und Partien zusammenfassen (reine Rechnung, keine Oberfläche).
   Braucht chess.js. Eine Partie ist ein kleiner Eintrag aus zlc_stat:
   {id, d Datum, r 'S'|'R'|'N'|'P', c Farbe, cls Bedenkzeit, op Eröffnung, a/oa Genauigkeit, n eigene Züge, b beste Züge,
    ph [[Züge, Summe Genauigkeit, grobe Fehler] × Eröffnung/Mittelspiel/Endspiel], th {Fehlerart: Anzahl},
    mf/mm Matt gefunden/verpasst, g/u Fehler des Gegners/davon genutzt, v10 Bewertung nach Zug 10 aus eigener Sicht, win stand auf Gewinn} */
(function () {
  const LINES = `e4|Königsbauernspiel
e4 e5|Königsbauernspiel
e4 e5 Nf3|Königsspringerspiel
e4 e5 Nf3 Nc6|Königsspringerspiel
e4 e5 Nf3 Nc6 Bc4|Italienische Partie
e4 e5 Nf3 Nc6 Bb5|Spanische Partie
e4 e5 Nf3 Nc6 d4|Schottische Partie
e4 e5 Nf3 Nc6 c3|Ponziani-Eröffnung
e4 e5 Nf3 Nc6 Nc3|Dreispringerspiel
e4 e5 Nf3 Nc6 Nc3 Nf6|Vierspringerspiel
e4 e5 Nf3 Nf6|Russische Verteidigung
e4 e5 Nf3 d6|Philidor-Verteidigung
e4 e5 Nf3 d5|Elefantengambit
e4 e5 Nf3 f5|Lettisches Gambit
e4 e5 Nf3 f6|Damiano-Verteidigung
e4 e5 Bc4|Läuferspiel
e4 e5 Nc3|Wiener Partie
e4 e5 f4|Königsgambit
e4 e5 d4|Mittelgambit
e4 e5 d4 exd4 c3|Nordisches Gambit
e4 e5 Qh5|Früher Damenangriff (Dh5)
e4 e5 Qf3|Früher Damenangriff (Df3)
e4 c5|Sizilianische Verteidigung
e4 e6|Französische Verteidigung
e4 c6|Caro-Kann-Verteidigung
e4 d5|Skandinavische Verteidigung
e4 d6|Pirc-Verteidigung
e4 g6|Moderne Verteidigung
e4 Nf6|Aljechin-Verteidigung
e4 Nc6|Nimzowitsch-Verteidigung
e4 b6|Owen-Verteidigung
e4 a6|St.-George-Verteidigung
d4|Damenbauernspiel
d4 d5|Damenbauernspiel
d4 d5 Nf3|Damenbauernspiel
d4 d5 c4|Damengambit
d4 d5 c4 e6|Abgelehntes Damengambit
d4 d5 c4 c6|Slawische Verteidigung
d4 d5 c4 dxc4|Angenommenes Damengambit
d4 d5 e4|Blackmar-Diemer-Gambit
d4 d5 Nf3 Nf6 e3|Colle-System
d4 d5 Bf4|Londoner System
d4 Nf6 Bf4|Londoner System
d4 e6 Bf4|Londoner System
d4 d5 Nf3 Nf6 Bf4|Londoner System
d4 d5 Nf3 Nc6 Bf4|Londoner System
d4 d5 Nf3 e6 Bf4|Londoner System
d4 d5 Nf3 c5 Bf4|Londoner System
d4 Nf6 Nf3 e6 Bf4|Londoner System
d4 Nf6 Nf3 g6 Bf4|Londoner System
d4 Nf6|Indische Verteidigung
d4 Nf6 Nf3|Indische Verteidigung
d4 Nf6 c4|Indische Verteidigung
d4 Nf6 Bg5|Trompowsky-Angriff
d4 Nf6 c4 g6 Nc3 Bg7|Königsindische Verteidigung
d4 Nf6 c4 g6 Nc3 d5|Grünfeld-Verteidigung
d4 Nf6 c4 e6 Nc3 Bb4|Nimzowitsch-Indische Verteidigung
d4 Nf6 c4 e6 Nf3 b6|Damenindische Verteidigung
d4 Nf6 c4 e6 g3|Katalanische Eröffnung
d4 Nf6 c4 c5 d5|Benoni-Verteidigung
d4 Nf6 c4 c5 d5 b5|Wolga-Gambit
d4 Nf6 c4 e5|Budapester Gambit
d4 c5|Benoni-Verteidigung
d4 f5|Holländische Verteidigung
d4 e5|Englund-Gambit
c4|Englische Eröffnung
Nf3|Réti-Eröffnung
f4|Bird-Eröffnung
b3|Larsen-Eröffnung
b4|Orang-Utan-Eröffnung
g3|Königsfianchetto
g4|Grob-Angriff
Nc3|Van-Geet-Eröffnung
e3|Van-’t-Kruijs-Eröffnung
d3|Mieses-Eröffnung`.split('\n').map(l => l.split('|'));
  // Vergleich über die Stellung (ohne En-passant-Feld und Zähler), damit Zugumstellungen erkannt werden
  const key = fen => fen.split(' ').slice(0, 3).join(' ');
  let book = null;
  function loadBook() {
    book = new Map();
    for (const [line, name] of LINES) {
      const t = new Chess();
      for (const s of line.split(' ')) if (!t.move(s)) throw new Error('Eröffnungsliste: ' + line);
      book.set(key(t.fen()), name);
    }
    return book;
  }
  /* fens: Stellungen der Partie ab der Grundstellung. Die letzte bekannte Stellung der ersten 7 Züge zählt. */
  function opening(fens, custom) {
    if (custom) return 'Eigene Startstellung';
    const b = book || loadBook();
    let name = 'Seltene Eröffnung';
    for (const f of fens.slice(1, 15)) name = b.get(key(f)) || name;
    return name;
  }

  const grob = g => g.ph.reduce((s, p) => s + p[2], 0);
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

  function sum(L) {
    const r = { n: L.length, S: 0, R: 0, N: 0, grob: 0, th: {}, thG: {}, mf: 0, mm: 0, g: 0, u: 0, win: 0, winS: 0, ph: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] };
    for (const x of L) {
      if (r[x.r] != null && 'SRN'.includes(x.r)) r[x.r]++;
      r.grob += grob(x);
      for (const [t, c] of Object.entries(x.th)) { r.th[t] = (r.th[t] || 0) + c; r.thG[t] = (r.thG[t] || 0) + 1 }
      r.mf += x.mf; r.mm += x.mm; r.g += x.g; r.u += x.u;
      if (x.win) { r.win++; if (x.r === 'S') r.winS++ }
      x.ph.forEach((p, i) => p.forEach((v, j) => { r.ph[i][j] += v }));
    }
    r.acc = mean(L.filter(x => x.a != null).map(x => x.a));
    r.gpp = L.length ? r.grob / L.length : null;
    return r;
  }
  /* Phase mit der höchsten Fehlerquote. Nur bei genug Zügen (20 je Phase) und deutlichem Abstand (20 %), sonst -1. */
  function weakest(ph) {
    const q = ph.map((p, i) => ({ i, q: p[0] >= 20 ? p[2] / p[0] : null })).filter(x => x.q != null).sort((a, b) => b.q - a.q);
    return q.length > 1 && q[0].q > 0 && q[0].q >= q[1].q * 1.2 ? q[0].i : -1;
  }
  /* Häufigste Fehlerart. „stellung“ ist ein Sammeltopf und zählt nur, wenn es sonst nichts gibt. */
  function lever(th) {
    const e = Object.entries(th).sort((a, b) => b[1] - a[1]);
    const t = e.find(([k]) => k !== 'stellung') || e[0];
    return t && t[1] >= 2 ? t[0] : null;
  }
  function openings(L, color) {
    const m = new Map();
    for (const x of L) if (x.c === color) { if (!m.has(x.op)) m.set(x.op, []); m.get(x.op).push(x) }
    return [...m].map(([name, G]) => ({ name, ...sum(G), v10: mean(G.filter(x => x.v10 != null).map(x => x.v10)) })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }
  window.ZLSTAT = { opening, sum, weakest, lever, openings, grob };
})();
