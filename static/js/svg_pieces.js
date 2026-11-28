/**
 * Custom Timurid SVG Chess Pieces for all 12 piece types (White Ivory/Gold & Black Obsidian/Gold)
 */
(function (global) {
  function getColors(color) {
    if (color === "w") {
      return {
        fill: "#f7ecd5",
        fill2: "#e3cca0",
        stroke: "#5b3b18",
        accent: "#d49b35",
      };
    }
    return {
      fill: "#26232a",
      fill2: "#151318",
      stroke: "#d9a94e",
      accent: "#e35b4f",
    };
  }

  function renderPieceSVG(type, color) {
    const c = getColors(color);
    let inner = "";

    switch (type) {
      case "K":
        inner = `
          <path d="M12 36h24l2-4H10l2 4z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M11 32l-3-14 8 6 8-12 8 12 8-6-3 14z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <circle cx="24" cy="9" r="3" fill="${c.accent}" stroke="${c.stroke}" stroke-width="1.5"/>
          <circle cx="15" cy="18" r="2" fill="${c.accent}"/>
          <circle cx="33" cy="18" r="2" fill="${c.accent}"/>
        `;
        break;
      case "Z":
        inner = `
          <path d="M13 36h22l1-4H12l1 4z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M13 32l-1-12 6 5 6-10 6 10 6-5-1 12z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/>
          <polygon points="24,10 26,14 24,18 22,14" fill="${c.accent}"/>
        `;
        break;
      case "V":
        inner = `
          <path d="M14 36h20l1-4H13l1 4z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M16 32c0-9 3-15 8-19 5 4 8 10 8 19z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M24 10v22M17 24h14" stroke="${c.accent}" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="24" cy="10" r="2.6" fill="${c.accent}" stroke="${c.stroke}" stroke-width="1.4"/>
        `;
        break;
      case "F":
        inner = `
          <path d="M14 36h20l1-4H13l1 4z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M15 32l3-15 6 4 6-4 3 15z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M16 14l16 14M32 14L16 28" stroke="${c.accent}" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="24" cy="13" r="3" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.6"/>
        `;
        break;
      case "R":
        inner = `
          <path d="M12 36h24v-4H12z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M15 32V17h-3v-6h5v3h4v-3h6v3h4v-3h5v6h-3v15z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <rect x="21" y="21" width="6" height="8" rx="3" fill="${c.accent}" stroke="${c.stroke}" stroke-width="1.2"/>
        `;
        break;
      case "N":
        inner = `
          <path d="M12 36h24l-2-4H14z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M16 32c0-7 4-11 6-14-3-1-6 1-8 2-1-4 3-9 8-10l2-3 4 3c6 2 9 8 8 16-1 3-3 5-5 6z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <circle cx="21" cy="15" r="1.7" fill="${c.accent}"/>
        `;
        break;
      case "C":
        // Camel (twin-humped)
        inner = `
          <path d="M11 36h26l-1-3H12z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M14 33v-8c0-3 2-5 4-4 2 1 3 0 4-3 1-3 4-3 5 0 1 2 3 2 4-1 1-4 3-7 6-7 2 0 3 2 2 4-2 2-3 4-3 8v11h-4v-7h-4v7h-4v-7h-6v7z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.9" stroke-linejoin="round"/>
          <circle cx="35" cy="12" r="1.3" fill="${c.accent}"/>
        `;
        break;
      case "E":
        // Elephant
        inner = `
          <path d="M12 36h24l-1-3H13z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M14 33V20c0-6 5-10 11-10 5 0 9 3 10 8 1 4-1 8-4 8-2 0-2-2-1-4-1 4-2 7-2 11h-4v-6h-5v6z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M32 23c3 1 4 4 2 6" fill="none" stroke="${c.accent}" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="29" cy="16" r="1.6" fill="${c.accent}"/>
        `;
        break;
      case "D":
        // War Engine / Dabbaba
        inner = `
          <rect x="11" y="29" width="26" height="6" rx="2" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M13 29l3-12h16l3 12z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M24 9v10M18 13h12" stroke="${c.accent}" stroke-width="3" stroke-linecap="round"/>
          <circle cx="16" cy="35" r="3" fill="${c.accent}" stroke="${c.stroke}" stroke-width="1.5"/>
          <circle cx="32" cy="35" r="3" fill="${c.accent}" stroke="${c.stroke}" stroke-width="1.5"/>
        `;
        break;
      case "T":
        // Picket / Talia (crossed spears & shield)
        inner = `
          <path d="M14 36h20l1-4H13l1 4z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M13 10l22 22M35 10L13 32" stroke="${c.stroke}" stroke-width="2.6" stroke-linecap="round"/>
          <polygon points="13,10 18,11 14,15" fill="${c.accent}"/>
          <polygon points="35,10 30,11 34,15" fill="${c.accent}"/>
          <path d="M24 14l7 4v7c0 4-3 7-7 8-4-1-7-4-7-8v-7z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/>
          <circle cx="24" cy="23" r="2.5" fill="${c.accent}"/>
        `;
        break;
      case "G":
        // Giraffe
        inner = `
          <path d="M13 36h22l-1-3H14z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M16 33v-9c0-2 2-4 6-4l5-10-2-2 4-1 3 3-3 12c2 1 3 4 3 11h-4v-6h-7v6z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.9" stroke-linejoin="round"/>
          <circle cx="22" cy="24" r="1.5" fill="${c.accent}"/>
          <circle cx="27" cy="22" r="1.5" fill="${c.accent}"/>
          <circle cx="29" cy="14" r="1.3" fill="${c.accent}"/>
        `;
        break;
      case "P":
      default:
        inner = `
          <path d="M15 36h18l-1-4H16z" fill="${c.fill2}" stroke="${c.stroke}" stroke-width="2"/>
          <path d="M18 32c1-6 3-10 6-12 3 2 5 6 6 12z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/>
          <circle cx="24" cy="15" r="5" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/>
          <circle cx="24" cy="15" r="1.6" fill="${c.accent}"/>
        `;
        break;
    }

    return `<svg viewBox="0 0 48 48" class="piece-svg" aria-hidden="true">${inner}</svg>`;
  }

  global.TamerlanePieces = { renderPieceSVG };
})(window);
