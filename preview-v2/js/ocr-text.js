    // ---------- SMART OCR & MARKDOWN RECIPE PARSER ----------
    function cleanMarkdownLine(line) {
      let l = line.trim();
      if (!l) return '';
      // Drop pure image markdown lines or horizontal rules
      if (/^!\[.*?\]\(.*?\)$/.test(l) || /^[-*_]{3,}$/.test(l)) return '';
      // Convert [Text](url) -> " Text" (preserving space if glued to previous word like Cup[Butter])
      l = l.replace(/(\S)\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]+\)/g, '$1 $2');
      l = l.replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]+\)/g, '$1');
      // Strip markdown headings, bold/italic, checkboxes, bullets
      l = l.replace(/^#{1,6}\s+/, '');
      l = l.replace(/\*\*|__/g, '');
      l = stripLeadingMarkers(l);
      return l.replace(/\s{2,}/g, ' ').trim();
    }

    function isUiNoiseLine(l) {
      if (!l) return true;
      if (/^===\s*Sheet\s*\d+\s*===$/i.test(l)) return true;
      if (/^(?:URL Source|Markdown Content|Published Time|Warning):/i.test(l)) return true;
      if (/\bfrom\s+\d+\s+votes\b/i.test(l)) return true;
      if (/^(?:\d+%){2,}$/.test(l.replace(/\s+/g, ''))) return true;
      if (/^(?:\d+x\s*){2,}$/i.test(l)) return true;
      if (/^(?:print|pin|share|save|jump to recipe|rate this recipe|cook mode|prevent your screen|us customary|metric|toggle|subscribe|advertisement)/i.test(l)) return true;
      // Drop pure OCR symbol/garbage lines with too few letters
      const letters = (l.match(/[a-zA-Z]/g) || []).length;
      if (l.length >= 4 && letters < 2) return true;
      if (isGibberishOcrLine(l)) return true;
      return false;
    }

    function isGibberishOcrLine(l) {
      const s = l.trim();
      if (!s) return true;
      // High ratio of non-alphanumeric punctuation/brackets/pipes
      const weirdChars = (s.match(/[|\[\]{}<>=~^_`@#$%*]/g) || []).length;
      if (weirdChars >= 2) return true;
      const words = s.split(/\s+/).filter(Boolean);
      if (words.length >= 3) {
        const shortOrWeird = words.filter(w => {
          const clean = w.replace(/[^a-zA-Z]/g, '');
          if (clean.length <= 2 && !/^(in|on|to|of|or|at|by|up|as|is|it|if|no|so|do|go|oz|lb|g|ml|l|qt|pt)$/i.test(clean)) return true;
          if (clean.length >= 3 && !/[aeiouy]/i.test(clean)) return true;
          return false;
        }).length;
        if (shortOrWeird / words.length >= 0.55) return true;
      }
      // Single isolated 1-2 letter fragments mixed with numbers like "4 / Fe [A < AN 4 Ay 3 aes"
      if (/\b[a-zA-Z]\s+[a-zA-Z]\s+[a-zA-Z]\b/.test(s)) return true;
      return false;
    }

    function looksLikeInstructionLine(l) {
      const s = l.trim();
      if (/\b(?:tip|note)\s*[:.]/i.test(s)) return true;
      if (/\b(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|degrees?|°[fc])\b/i.test(s)) return true;
      if (/\b(?:preheat|heat|cook|bake|roast|boil|simmer|saute|sauté|fry|sear|whisk|stir|toss|mix|fold|combine|chop|dice|slice|mince|drain|rinse|season|serve|garnish|transfer|remove|place|arrange|spread|pour|drizzle|finish|pat\s+dry|set\s+aside|meanwhile|until\s+(?:golden|tender|done|cooked|bubbly))\b/i.test(s)) {
        // Only treat as step if it's a phrase/sentence, not e.g. "1 cup chopped onion" or "2 tbsp olive oil"
        const hasIngUnit = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?|[⅛¼⅓⅜½⅝⅔¾⅞])\s*(?:cups?|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|cloves?|cans?|sprigs?|bunches?|pinch(?:es)?|packets?)\b/i.test(s);
        if (!hasIngUnit) return true;
      }
      if (/^(?:step\s*\d+|\d+[\.)]\s+[A-Z])/i.test(s)) return true;
      if (s.includes('. ') && s.length > 35) return true;
      return false;
    }

    function looksLikeIngredientLine(l) {
      const s = l.trim();
      if (!s || s.length > 100) return false;
      if (isGibberishOcrLine(s) || looksLikeInstructionLine(s)) return false;
      // Quantity + unit or quantity + short food noun (e.g. "2 large eggs", "1/2 cup milk")
      const startsWithQty = /^(\d+\s+\d+\/\d+|\d+\s*[⅛¼⅓⅜½⅝⅔¾⅞]|\d+\/\d+|\d+(?:\.\d+)?|[⅛¼⅓⅜½⅝⅔¾⅞])\b/.test(s);
      if (!startsWithQty) return false;
      // Reject numbered step headers like "5 TOSS PASTA 6 FINISH & SERVE" or "15 :20 minutes"
      if (/^\d+\s*[:\-–]\s*\d+/.test(s)) return false;
      const upperWords = (s.match(/\b[A-Z]{2,}\b/g) || []).length;
      if (upperWords >= 2) return false;
      // Must contain at least one real lowercase/titlecase word >= 3 letters with a vowel
      if (!/\b[A-Za-z][a-z]{2,}\b/.test(s)) return false;
      return true;
    }

    function parseOcrRecipeText(rawText) {
      const rawLines = rawText.split(/\r?\n/);
      let title = '';
      let imageUrl = '';
      const lines = [];

      for (const raw of rawLines) {
        if (!imageUrl) {
          const imgMatches = [...raw.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/gi)];
          for (const m of imgMatches) {
            const alt = (m[1] || '').toLowerCase();
            const url = m[2];
            if (!/\.(svg|gif)(\?|$)/i.test(url) && !/(logo|icon|avatar|gravatar|badge|emoji|pixel|spinner|pinterest|facebook|twitter|share|button|ad[-_]|banner)/i.test(url + ' ' + alt)) {
              imageUrl = url;
              break;
            }
          }
        }
        if (!title && /^Title:\s*/i.test(raw.trim())) {
          title = raw.trim().replace(/^Title:\s*/i, '').replace(/\s*[|\-–—]\s*[^|\-–—]+$/, '').trim();
          continue;
        }
        const cleaned = cleanMarkdownLine(raw).replace(/[|~]{2,}/g, ' ').replace(/\s{2,}/g, ' ').trim();
        if (cleaned && !isUiNoiseLine(cleaned)) {
          lines.push(cleaned);
        }
      }

      if (!lines.length && !title) return {};
      if (!title) {
        const candidate = lines.find(l => {
          const s = l.replace(/^recipe[:\-]\s*/i, '').trim();
          if (s.length < 4 || s.length > 65) return false;
          if (!/^[A-Z]/.test(s)) return false;
          if (/[\[\]{}<>|]/.test(s)) return false;
          if (looksLikeInstructionLine(s) || looksLikeIngredientLine(s)) return false;
          const words = s.split(/\s+/);
          if (words.length < 2 || words.length > 10) return false;
          return true;
        });
        if (candidate) title = candidate.replace(/^recipe[:\-]\s*/i, '').trim();
      }

      let servings = 4;
      let prep = 15;
      let cook = 25;

      const full = rawText;
      const servMatch = full.match(/(?:serves|servings|yield|makes)\s*[:\-]?\s*(\d+)/i);
      if (servMatch) servings = Math.max(1, parseInt(servMatch[1], 10));

      const prepMatch = full.match(/prep(?:\s*time)?\s*[:\-]?\s*(\d+)\s*(?:min|m)/i);
      if (prepMatch) prep = parseInt(prepMatch[1], 10);

      const cookMatch = full.match(/(?:cook|bake)(?:\s*time)?\s*[:\-]?\s*(\d+)\s*(?:min|m)/i);
      if (cookMatch) cook = parseInt(cookMatch[1], 10);

      const hasExplicitIngHeading = lines.some(l => /^ingredients\b[:\s]*$/i.test(l) || /^ingredients\s*\(/i.test(l));
      const ingredients = [];
      const steps = [];
      let mode = hasExplicitIngHeading ? 'skip' : 'auto';

      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (/^ingredients\b[:\s]*$/i.test(l) || /^ingredients\s*\(/i.test(l)) { mode = 'ing'; continue; }
        if (/^(?:instructions|directions|method|steps|preparation)\b[:\s]*$/i.test(l)) { mode = 'step'; continue; }
        if (/^(?:notes|nutrition|equipment|video|comments|leave a comment|tried this recipe|related)\b[:\s]*$/i.test(l)) {
          if (mode === 'ing' || mode === 'step') mode = 'done';
          continue;
        }
        if (/^(?:serves|servings|yield|prep\s*time|cook\s*time|total\s*time)/i.test(l)) continue;
        if (mode === 'skip' || mode === 'done') continue;

        if (mode === 'ing') {
          if (looksLikeInstructionLine(l)) {
            mode = 'step';
            const cleanStep = l.replace(/^(?:step\s*)?\d+[\.)]\s*/i, '');
            if (cleanStep.length > 4) steps.push(cleanStep);
          } else if (l.length > 1 && l.length < 140) {
            ingredients.push(l);
          }
        } else if (mode === 'step') {
          const cleanStep = l.replace(/^(?:step\s*)?\d+[\.)]\s*/i, '');
          if (cleanStep.length > 4) steps.push(cleanStep);
        } else {
          if (looksLikeIngredientLine(l)) {
            ingredients.push(l);
          } else if (looksLikeInstructionLine(l) || l.length > 22) {
            steps.push(l.replace(/^(?:step\s*)?\d+[\.)]\s*/i, ''));
          }
        }
      }

      return { title, servings, prep, cook, ingredients, steps, imageUrl };
    }


