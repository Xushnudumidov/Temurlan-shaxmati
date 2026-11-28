/**
 * Interactive Self-Teaching System (Temuriy Akademiya)
 * Each lesson puts a custom position on the board and validates the learner's move!
 */
(function (global) {
  const E = global.TamerlaneEngine;

  function makeState(pieces, turn = "w") {
    const board = {};
    for (const [r, c, color, type, promo] of pieces) {
      board[E.sqKey(r, c)] = promo ? { color, type, promo } : { color, type };
    }
    return {
      board,
      turn,
      moveNumber: 1,
      halfMoveClock: 0,
      captured: { w: [], b: [] },
      lastMove: null,
      status: "playing",
      winner: null,
    };
  }

  const LESSONS = [
    {
      id: "camel_leap",
      icon: "🐪",
      titles: {
        uz: "1. Tuya (Camel) sakrashi — (3+1)",
        en: "1. The Camel's Extended Leap — (3+1)",
        ru: "1. Прыжок Верблюда — (3+1)",
        tr: "1. Deve'nin Uzun Atlayışı — (3+1)",
      },
      prompts: {
        uz: "Tuya (c1) 3 katak bir tomonga va 1 katak yon tomonga sakraydi. Tuyani bosib, d4 dagi qora Ruhnini oling!",
        en: "The Camel leaps 3 squares orthogonally + 1 perpendicular. Select the Camel on c1 and capture the Black Rook on d4!",
        ru: "Верблюд прыгает на 3 клетки по прямой и 1 вбок. Поставьте Верблюда с c1 на d4 и возьмите ладью!",
        tr: "Deve 3 kare düz + 1 kare yana atlar. c1'deki Deveyi seçip d4'teki siyah Kaleyi alın!",
      },
      buildState: () =>
        makeState([
          [0, 5, "w", "K"],
          [9, 5, "b", "K"],
          [0, 2, "w", "C"], // c1
          [3, 3, "b", "R"], // d4 (dr=+3, dc=+1)
        ]),
      validateMove: (m) => m.fromR === 0 && m.fromC === 2 && m.toR === 3 && m.toC === 3,
    },
    {
      id: "elephant_war_engine",
      icon: "🐘",
      titles: {
        uz: "2. Fil va Dabbaba (Aniq 2 katak sakrash)",
        en: "2. Elephant & War Engine (2-Square Jumps)",
        ru: "2. Слон и Даббаба (Прыжок через клетку)",
        tr: "2. Fil ve Dabbabe (2 Kare Atlayış)",
      },
      prompts: {
        uz: "Fil (e3) ustida piyoda bo'lsa ham diagonal 2 katak sakray oladi! Fil bilan g5 dagi raqib Zirafasini oling.",
        en: "The Elephant (e3) jumps exactly 2 squares diagonally, leaping over blockers! Capture the Giraffe on g5.",
        ru: "Слон (e3) прыгает ровно на 2 клетки по диагонали через любые фигуры! Возьмите Жирафа на g5.",
        tr: "Fil (e3) aradaki taşların üzerinden çapraz tam 2 kare atlar! g5'teki Zürafayı alın.",
      },
      buildState: () =>
        makeState([
          [0, 5, "w", "K"],
          [9, 5, "b", "K"],
          [2, 4, "w", "E"], // e3
          [3, 5, "w", "P"], // f4 blocker
          [4, 6, "b", "G"], // g5 target
        ]),
      validateMove: (m) => m.fromR === 2 && m.fromC === 4 && m.toR === 4 && m.toC === 6,
    },
    {
      id: "giraffe_ray",
      icon: "🦒",
      titles: {
        uz: "3. Zirafa (Giraffe) — Eng noyob Timuriy dona",
        en: "3. The Giraffe — Timurid Signature Piece",
        ru: "3. Жираф — Уникальная фигура Тимуридов",
        tr: "3. Zürafa — Timurlu Satrancının İncisi",
      },
      prompts: {
        uz: "Zirafa (d2) avval 1 katak diagonal (masalan e3 ga), so'ng tashqariga kamida 3 katak to'g'ri yuradi! e6 dagi raqib Otini oling.",
        en: "The Giraffe moves 1 square diagonally (e3), then 3+ squares orthogonally outward! Capture the Knight on e6.",
        ru: "Жираф (d2) делает 1 шаг по диагонали (на e3), а затем от 3 клеток прямо! Возьмите коня на e6.",
        tr: "Zürafa 1 kare çapraz (e3) ve ardından en az 3 kare dışa düz gider! e6'daki Atı alın.",
      },
      buildState: () =>
        makeState([
          [0, 5, "w", "K"],
          [9, 5, "b", "K"],
          [1, 3, "w", "G"], // d2
          [5, 4, "b", "N"], // e6 (d2 -> e3 diag -> e4, e5, e6 = 3 steps!)
        ]),
      validateMove: (m) => m.fromR === 1 && m.fromC === 3 && m.toR === 5 && m.toC === 4,
    },
    {
      id: "picket_slide",
      icon: "⚔️",
      titles: {
        uz: "4. Qo'riqchi (Picket) — Uzoq diagonal",
        en: "4. Picket (Talia) — Long Diagonal",
        ru: "4. Стражник — Длинная диагональ",
        tr: "4. Gözcü — Uzun Çapraz",
      },
      prompts: {
        uz: "Qo'riqchi diagonal yuradi, lekin 1 katakda to'xtay olmaydi (kamida 2 katak). c2 dan g6 dagi Ruhnini oling!",
        en: "The Picket slides diagonally at least 2 squares (cannot stop on 1). Capture the Rook on g6 from c2!",
        ru: "Стражник скользит по диагонали минимум на 2 клетки. Возьмите ладью на g6 с c2!",
        tr: "Gözcü çapraz en az 2 kare kayar (1 kare duramaz). c2'den g6'daki Kaleyi alın!",
      },
      buildState: () =>
        makeState([
          [0, 5, "w", "K"],
          [9, 5, "b", "K"],
          [1, 2, "w", "T"], // c2
          [5, 6, "b", "R"], // g6
        ]),
      validateMove: (m) => m.fromR === 1 && m.fromC === 2 && m.toR === 5 && m.toC === 6,
    },
    {
      id: "citadel_haven",
      icon: "🏰",
      titles: {
        uz: "5. Qal'a (Hisn) Qoidasi — Shoh najoti",
        en: "5. The Citadel Rule — King's Safe Haven",
        ru: "5. Правило Цитадели — Спасение Шаха",
        tr: "5. Kale (Hisn) Kuralı — Şahın Sığınağı",
      },
      prompts: {
        uz: "Oq Shoh a9 katagida turibdi, qoralar esa ko'proq donaga ega! Shohni chapdagi Qal'a (Hisn-B) ga kiritib o'yinni durang bilan qutqaring!",
        en: "Black is ahead in material, but White's King is on a9! Enter the Citadel (Hisn-B) to the left of a9 to force a Draw!",
        ru: "Чёрные ведут в материале, но Белый Шах на a9! Войдите в Цитадель (Hisn-B) слева от a9, чтобы спасти партию ничьей!",
        tr: "Siyah önde ama Beyaz Şah a9'da! Soldaki Kaleye (Hisn-B) girerek oyunu berabere kurtarın!",
      },
      buildState: () =>
        makeState([
          [8, 0, "w", "K"], // a9
          [9, 5, "b", "K"],
          [7, 4, "b", "R"],
          [7, 6, "b", "R"],
        ]),
      validateMove: (m) => m.fromR === 8 && m.fromC === 0 && m.toR === 8 && m.toC === -1,
    },
    {
      id: "tactical_mate",
      icon: "👑",
      titles: {
        uz: "6. Amaliy Taktika — Shoh-Mot (1 yurishda)",
        en: "6. Tactical Puzzle — Checkmate in 1",
        ru: "6. Тактика — Мат в 1 ход",
        tr: "6. Taktik Bulmaca — 1 Hamlede Mat",
      },
      prompts: {
        uz: "Qora Shoh j10 da qamalib qolgan. k2 dagi oq Ruhnini k10 ga olib borib Shoh-Mot e'lon qiling!",
        en: "Black's King is trapped on j10. Move the White Rook from k2 to k10 to deliver Checkmate!",
        ru: "Чёрный Шах зажат на j10. Поставьте белую ладью с k2 на k10 и объявите мат!",
        tr: "Siyah Şah j10'da sıkıştı. k2'deki beyaz Kaleyi k10'a oynayarak Şah-Mat yapın!",
      },
      buildState: () =>
        makeState([
          [0, 5, "w", "K"],
          [9, 9, "b", "K"], // j10
          [8, 8, "b", "P"], // i9
          [8, 9, "b", "P"], // j9
          [1, 10, "w", "R"], // k2
          [7, 8, "w", "R"], // i8 cuts off escape
        ]),
      validateMove: (m) => m.fromR === 1 && m.fromC === 10 && m.toR === 9 && m.toC === 10,
    },
  ];

  global.TamerlaneAcademy = { LESSONS };
})(window);
