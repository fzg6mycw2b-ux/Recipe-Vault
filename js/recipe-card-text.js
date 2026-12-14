    // Website imports must use recipe-card content, never the general OCR prose parser.
    function isWebSectionHeading(raw, names) {
      const line = String(raw).trim().replace(/^#{1,6}\s+/, '').replace(/^\*{1,2}|\*{1,2}$/g, '').trim();
      return names.test(line);
    }

    function parseWebRecipeText(rawText) {
      const lines = String(rawText || '').split(/\r?\n/);
      const ingHeading = /^(?:recipe\s+)?ingredients\s*:?\s*(?:\[[^\]]+\])?$/i;
      const stepHeading = /^(?:recipe\s+)?(?:instructions|directions|method|preparation|steps)\s*:?\s*$/i;
      const endHeading = /^(?:recipe\s+)?(?:notes|nutrition(?: facts| information)?|equipment|video|comments?|leave a (?:comment|reply|review)|reviews?|related recipes?|recommended recipes?|frequently asked questions|faqs?|tips|storage|did you make this recipe|tried this recipe|more recipes|you may also like)\b/i;
      const candidates = [];
      for (let start = 0; start < lines.length; start++) {
        if (!isWebSectionHeading(lines[start], ingHeading)) continue;
        let instructionStart = -1;
        const ingredients = [];
        let invalid = false;
        for (let i = start + 1; i < lines.length && i <= start + 120; i++) {
          const raw = lines[i].trim().replace(/^[▢□☐☑✓]\s*/, '- ');
          if (isWebSectionHeading(raw, stepHeading)) { instructionStart = i; break; }
          if (isWebSectionHeading(raw, ingHeading) || isWebSectionHeading(raw, endHeading)) break;
          if (!raw || /^[-*_]{3,}$|^!\[|^(?:\d+x\s*)+$/i.test(raw)) continue;
          const line = cleanMarkdownLine(raw);
          if (!line || /^(?:us customary|metric|scale|cook mode|prevent your screen|print|pin|save|share)\b/i.test(line)) continue;
          // Ignore subsection labels, but reject article paragraphs within the ingredient section.
          if (/^#{1,6}\s/.test(raw) || /:$/.test(line)) continue;
          const marked = /^(?:[-*•+]\s+|[☐☑✓▢]\s*)/.test(raw);
          if (!marked && parseIngredientLine(line).qty === null && !/^(?:salt|pepper|oil|water|cooking spray|fresh|optional|to taste)\b/i.test(line)) { invalid = true; break; }
          if (line.length > 200 || /[.!?]\s+\p{Lu}/u.test(line)) { invalid = true; break; }
          ingredients.push(line);
        }
        if (invalid || instructionStart < 0 || !ingredients.length) continue;
        const steps = [];
        let numbered = false;
        for (let i = instructionStart + 1; i < lines.length && i <= instructionStart + 180; i++) {
          const raw = lines[i].trim();
          if (!raw || /^[-*_]{3,}$|^!\[/.test(raw)) continue;
          if (isWebSectionHeading(raw, endHeading) || isWebSectionHeading(raw, ingHeading) || /^(?:share|print|pin|save|subscribe|rate this recipe|jump to recipe|cook mode)\b/i.test(cleanMarkdownLine(raw))) break;
          const marked = /^(?:\d+[.)]\s+|step\s+\d+\s*[:.)-]\s*|[-*•+]\s+)/i.test(raw);
          if (/^#{1,6}\s/.test(raw)) { if (steps.length) break; continue; }
          const line = cleanMarkdownLine(raw).replace(/^(?:step\s*)?\d+[.):]\s*/i, '').trim();
          if (!line) continue;
          if (!marked && !/^(?:preheat|heat|cook|bake|roast|boil|simmer|saut[eé]|fry|sear|whisk|stir|toss|mix|fold|combine|chop|dice|slice|mince|drain|rinse|season|serve|garnish|transfer|remove|place|arrange|spread|pour|drizzle|finish|pat|set|meanwhile|add|bring|let|allow|cover|reduce|increase|melt|grease|line|in\s+(?:a|the)|using\s+|repeat|divide|sprinkle|beat|blend|process|refrigerate|chill|rest|cut|prepare|wash|peel|return|turn|check|taste|top|brush|spray|roll|shape|scoop|once|when|while|after|before|if|the\s+(?:mixture|sauce|pasta|dough|oven|pan)|continue|slowly|gradually|gently)\b/i.test(line)) break;
          if (isWebCommentary(line)) break;
          if (line.length > 1600) { invalid = true; break; }
          if (!marked && numbered && steps.length) steps[steps.length - 1] += ' ' + line;
          else steps.push(line);
          if (marked) numbered = true;
        }
        if (!invalid && steps.length) {
          const header = lines.slice(Math.max(0,start-18),start).join('\n');
          const titleMatch = String(rawText).match(/^Title:\s*(.+)$/im);
          const title = titleMatch ? titleMatch[1].trim() : '';
          const yieldMatch = header.match(/(?:serves|servings|yield|makes)\s*[:\-]?\s*(\d+)/i);
          const prepMatch = header.match(/prep(?:\s*time)?\s*[:\-]?\s*(\d+)\s*min/i);
          const cookMatch = header.match(/cook(?:\s*time)?\s*[:\-]?\s*(\d+)\s*min/i);
          const imageMatch = header.match(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/i);
          candidates.push({title, servings:yieldMatch?Number(yieldMatch[1]):null, prep:prepMatch?Number(prepMatch[1]):null, cook:cookMatch?Number(cookMatch[1]):null, ingredients, steps, imageUrl:imageMatch?imageMatch[1]:''});
        }
      }
      // A unique complete ingredient/instruction pair is required; don't guess between recipes.
      return candidates.length === 1 ? candidates[0] : null;
    }

    function isWebCommentary(line) {
      return /^(?:there is (?:absolutely )?nothing i|i (?:love|like|recommend|prefer|always|usually|have|am|was|think|hope|mix in)|you(?:'re|’re| are) going to (?:find|love)|there are \d+ (?:hub|speed|attachment)|(?:this|the) (?:post|article) (?:is|contains)|(?:thank|thanks) (?:you|to)|let me know|if you (?:love|enjoy|liked) this recipe|as an amazon associate|this (?:recipe|post) (?:was|is) sponsored|click (?:here|the link)|follow me|sign up|leave a (?:comment|review))/i.test(String(line).trim()) || /\b(?:affiliate links?|sponsored by|hub powered attachments|stand mixer features|tilt.head design|amazon associate)\b/i.test(line);
    }

    function hasValidWebRecipe(data) {
      return !!(data && Array.isArray(data.ingredients) && data.ingredients.length > 0 &&
        data.ingredients.every(x => typeof x === 'string' && x.trim() && x.length <= 300) &&
        Array.isArray(data.steps) && data.steps.length > 0 &&
        data.steps.every(x => typeof x === 'string' && x.trim() && x.length <= 3000 && !isWebCommentary(x)));
    }

