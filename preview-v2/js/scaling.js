    // ---------- FRACTION & UNIT SCALING ENGINE ----------
    const UNICODE_FRACS = {
      '⅛': 0.125, '¼': 0.25, '⅓': 1 / 3, '⅜': 0.375,
      '½': 0.5, '⅝': 0.625, '⅔': 2 / 3, '¾': 0.75, '⅞': 0.875,
      '⅙': 1 / 6, '⅚': 5 / 6, '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8
    };

    const NICE_FRACTIONS = [
      [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.375, '⅜'],
      [0.5, '½'], [0.625, '⅝'], [2 / 3, '⅔'], [0.75, '¾'], [0.875, '⅞'],
      [1 / 6, '⅙'], [5 / 6, '⅚'], [0.2, '⅕'], [0.4, '⅖'], [0.6, '⅗'], [0.8, '⅘']
    ];

    function parseNumberToken(tok) {
      const s = String(tok || '').trim();
      const unicode = s.match(/^(\d+)?\s*([⅛¼⅓⅜½⅝⅔¾⅞⅙⅚⅕⅖⅗⅘])$/);
      if (unicode) return Number(unicode[1] || 0) + UNICODE_FRACS[unicode[2]];
      const frac = s.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
      if (frac) return Number(frac[3]) === 0 ? NaN :
        Number(frac[1] || 0) + Number(frac[2]) / Number(frac[3]);
      return /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(s) ? Number(s) : NaN;
    }

    function stripLeadingMarkers(line) {
      let l = String(line || '').trim();
      let prev;
      do {
        prev = l;
        l = l.replace(/^[-•*+]\s*\[[xX\s]?\]\s*/, '');
        l = l.replace(/^\[[xX\s]?\]\s*/, '');
        l = l.replace(/^[▢☐☑✓•*-]\s+/, '');
        l = l.replace(/^[▢☐☑✓]+\s*/, '');
      } while (l !== prev);
      return l.trim();
    }

    function parseIngredientLine(line) {
      const trimmed = stripLeadingMarkers(line);
      const unparsed = { raw: trimmed, qty: null, qtyMax: null, unit: '', rest: trimmed };
      if (!trimmed) return unparsed;
      const token = String.raw`(?:\d+\s+\d+\s*\/\s*\d+|\d*\s*[⅛¼⅓⅜½⅝⅔¾⅞⅙⅚⅕⅖⅗⅘]|\d+\s*\/\s*\d+|\d+(?:\.\d+)?|\.\d+)`;
      const match = trimmed.match(new RegExp('^(' + token + ')(?:\\s*(?:-|–|—|\\bto\\b)\\s*(' + token + '))?\\s*(.*)$', 'i'));
      if (!match) return unparsed;
      const qty = parseNumberToken(match[1]);
      const qtyMax = match[2] ? parseNumberToken(match[2]) : null;
      if (!Number.isFinite(qty) || (qtyMax !== null && !Number.isFinite(qtyMax))) return unparsed;
      const afterQty = match[3] || '';
      // Preserve unrecognized compound measurements instead of silently mis-scaling them.
      if (/^(?:\/|\d|[⅛¼⅓⅜½⅝⅔¾⅞⅙⅚⅕⅖⅗⅘]|[-–—]\s*\d)/.test(afterQty)) return unparsed;
      const unitRegex = /^(fluid\s+ounces?|fl\.?\s*oz\.?|cups?|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|kilograms?|mg|ml|milliliters?|l|liters?|quarts?|qts?|pints?|pts?|cloves?|sprigs?|cans?|pinch(?:es)?|dash(?:es)?|large|medium|small)\b\.?\s*(.*)$/i;
      const uMatch = afterQty.match(unitRegex);
      return { raw: trimmed, qty, qtyMax, unit: uMatch ? uMatch[1] : '', rest: uMatch ? uMatch[2] : afterQty };
    }

    function decimalQuantity(val) {
      if (val === 0) return '0';
      if (Math.abs(val) < 0.01) return String(Number(val.toPrecision(2)));
      return String(Number(val.toFixed(Math.abs(val) < 1 ? 3 : 2)));
    }

    function formatQuantity(val, useFractions) {
      if (val === null || !Number.isFinite(val)) return '';
      if (!useFractions) return decimalQuantity(val);
      const whole = Math.floor(val);
      const frac = val - whole;
      if (Math.abs(frac) < 1e-7 || Math.abs(1 - frac) < 1e-7) return String(Math.round(val));
      let best = null;
      let minDiff = 0.008;
      for (const [fVal, sym] of NICE_FRACTIONS) {
        const diff = Math.abs(frac - fVal);
        if (diff < minDiff) { minDiff = diff; best = sym; }
      }
      return best ? (whole > 0 ? whole + ' ' + best : best) : decimalQuantity(val);
    }

    function convertToMetric(qty, unit) {
      const u = (unit || '').toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
      if (!u) return { qty, unit };
      if (/^cups?$/.test(u)) return { qty: qty * 240, unit: 'ml' };
      if (/^(tbsps?|tablespoons?)$/.test(u)) return { qty: qty * 15, unit: 'ml' };
      if (/^(tsps?|teaspoons?)$/.test(u)) return { qty: qty * 5, unit: 'ml' };
      if (/^(fl\s*oz|fluid ounces?)$/.test(u)) return { qty: qty * 29.5735, unit: 'ml' };
      if (/^(oz|ounces?)$/.test(u)) return { qty: qty * 28.3495, unit: 'g' };
      if (/^(lbs?|pounds?)$/.test(u)) return { qty: qty * 453.59237, unit: 'g' };
      if (/^(quarts?|qts?)$/.test(u)) return { qty: qty * 946.353, unit: 'ml' };
      if (/^(pints?|pts?)$/.test(u)) return { qty: qty * 473.176, unit: 'ml' };
      if (/^(g|grams?)$/.test(u)) return { qty, unit: 'g' };
      if (/^(kg|kilograms?)$/.test(u)) return { qty, unit: 'kg' };
      if (/^(ml|milliliters?)$/.test(u)) return { qty, unit: 'ml' };
      if (/^(l|liters?)$/.test(u)) return { qty, unit: 'l' };
      return { qty, unit };
    }

    function formatScaledIngredient(line, ratio, useFractions, useMetric) {
      const parsed = parseIngredientLine(line);
      if (parsed.qty === null || !Number.isFinite(ratio) || ratio <= 0) return { qtyText: '', bodyText: parsed.raw };
      let q1 = parsed.qty * ratio;
      let q2 = parsed.qtyMax === null ? null : parsed.qtyMax * ratio;
      let unit = parsed.unit;
      if (useMetric && unit) {
        const c1 = convertToMetric(q1, unit);
        const c2 = q2 === null ? null : convertToMetric(q2, unit);
        q1 = c1.qty;
        q2 = c2 ? c2.qty : null;
        unit = c1.unit;
        if (unit === 'g' && Math.min(q1, q2 === null ? q1 : q2) >= 1000) {
          q1 /= 1000;
          if (q2 !== null) q2 /= 1000;
          unit = 'kg';
        }
      }
      const fmt = q => {
        if (useMetric && /^(ml|g|kg|l|mg)$/.test(unit)) {
          if ((unit === 'ml' || unit === 'g') && q >= 10) return String(Math.round(q));
          return decimalQuantity(q);
        }
        return formatQuantity(q, useFractions);
      };
      const qtyText = q2 === null ? fmt(q1) : fmt(q1) + '–' + fmt(q2);
      // Keep count units readable when the serving multiplier changes.
      const plurals = { cup:'cups', tbsp:'tbsps', tablespoon:'tablespoons', tsp:'tsps', teaspoon:'teaspoons', ounce:'ounces', pound:'pounds', quart:'quarts', pint:'pints', clove:'cloves', sprig:'sprigs', can:'cans', pinch:'pinches', dash:'dashes' };
      const key = unit.toLowerCase();
      const singular = Object.keys(plurals).find(k => k === key || plurals[k] === key);
      if (singular) unit = q2 === null && Math.abs(q1 - 1) < 1e-8 ? singular : plurals[singular];
      return { qtyText, bodyText: [unit, parsed.rest].filter(Boolean).join(' ') };
    }

