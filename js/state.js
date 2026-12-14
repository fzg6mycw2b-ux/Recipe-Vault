    // ---------- STARTER RECIPES ----------
    const STARTER_RECIPES = [
      {
        id: 'starter-cookies',
        title: 'Classic Brown-Butter Chocolate Chip Cookies',
        category: 'Baking',
        servings: 24,
        prepTime: 20,
        cookTime: 12,
        favorite: true,
        isSample: true,
        hasScannedSheet: false,
        tags: ['cookies', 'dessert', 'baking', 'chocolate'],
        image: './assets/starter-cookies.jpg',
        ingredients: [
          '1 cup unsalted butter',
          '1 cup packed dark brown sugar',
          '1/2 cup granulated sugar',
          '2 large eggs',
          '2 tsp pure vanilla extract',
          '2 1/4 cups all-purpose flour',
          '1 tsp baking soda',
          '3/4 tsp kosher salt',
          '2 cups semisweet chocolate chips',
          '1/2 tsp flaky sea salt for topping'
        ],
        steps: [
          'Melt the butter in a light-colored saucepan over medium heat, swirling occasionally for 5 minutes until golden brown and nutty. Pour into a large bowl to cool slightly.',
          'Whisk brown sugar and granulated sugar into the warm butter until smooth, then beat in the eggs and vanilla extract.',
          'Fold in the flour, baking soda, and kosher salt until just combined, then stir in the chocolate chips.',
          'Chill the dough for 30 minutes while preheating the oven to 350°F and lining two baking sheets with parchment.',
          'Scoop 2-tablespoon mounds onto the sheets and bake for 11 minutes until edges are golden and centers look soft. Sprinkle with flaky sea salt.'
        ],
        notes: 'For extra-thick bakery cookies, chill the dough overnight before baking.'
      },
      {
        id: 'starter-chicken',
        title: 'Garlic Herb Skillet Roasted Chicken Thighs',
        category: 'Mains',
        servings: 4,
        prepTime: 10,
        cookTime: 35,
        favorite: false,
        isSample: true,
        hasScannedSheet: false,
        tags: ['dinner', 'chicken', 'one-pan', 'gluten-free'],
        image: './assets/starter-chicken.jpg',
        ingredients: [
          '2 lbs bone-in skin-on chicken thighs',
          '2 tbsp olive oil',
          '2 tbsp unsalted butter',
          '6 cloves garlic, smashed',
          '3 sprigs fresh rosemary',
          '1 lemon, halved',
          '1 1/2 tsp kosher salt',
          '1/2 tsp freshly cracked black pepper'
        ],
        steps: [
          'Preheat oven to 425°F. Pat chicken thighs completely dry and season generously with kosher salt and black pepper.',
          'Heat olive oil in a large cast-iron skillet over medium-high heat. Place chicken skin-side down and sear undisturbed for 7 minutes until crisp and golden.',
          'Flip the chicken, add butter, smashed garlic, rosemary sprigs, and lemon halves cut-side down to the skillet.',
          'Transfer the skillet to the oven and roast for 22 minutes until internal temperature reaches 165°F.',
          'Spoon the pan juices over the chicken and serve with the caramelized lemon halves.'
        ],
        notes: 'Works great with baby potatoes tossed into the skillet right before roasting.'
      },
      {
        id: 'starter-pasta',
        title: 'Creamy Lemon Ricotta & Basil Spaghetti',
        category: 'Mains',
        servings: 4,
        prepTime: 10,
        cookTime: 15,
        favorite: true,
        isSample: true,
        hasScannedSheet: false,
        tags: ['pasta', 'vegetarian', 'quick', 'weeknight'],
        image: './assets/starter-pasta.jpg',
        ingredients: [
          '1 lb spaghetti',
          '1 cup whole-milk ricotta cheese',
          '3/4 cup freshly grated parmesan cheese',
          '1 large lemon, zested and juiced',
          '2 tbsp extra-virgin olive oil',
          '1/2 tsp crushed red pepper flakes',
          '1/2 cup fresh basil leaves, torn',
          '1 tsp kosher salt'
        ],
        steps: [
          'Bring a large pot of salted water to a boil and cook spaghetti for 9 minutes until al dente. Reserve 1 cup of starchy pasta water before draining.',
          'In a large serving bowl, whisk together ricotta, parmesan, lemon zest, lemon juice, olive oil, salt, and red pepper flakes.',
          'Toss the hot drained pasta into the ricotta mixture along with 1/2 cup of hot pasta water until glossy and creamy.',
          'Top with torn fresh basil leaves, extra parmesan, and cracked black pepper.'
        ],
        notes: 'Add pasta water a splash at a time so the sauce coats every strand without thinning out.'
      }
    ];

    const STORAGE_KEY = 'recipe_vault_v2_recipes';
    const SHOPPING_KEY = 'recipe_vault_v2_shopping';
    const GEMINI_KEY_STORAGE = 'recipe_vault_v2_gemini_key';
    const DEFAULT_SYNC_DB_URL = ''; // Optional: paste your Firebase RTDB URL here before deploying to GitHub Pages
    const SYNC_DB_KEY = 'recipe_vault_v2_sync_db';
    const SYNC_VAULT_KEY = 'recipe_vault_v2_sync_vault';
    const SYNC_SHOPPING_KEY = 'recipe_vault_v2_sync_shopping';
    const SYNC_TOMBSTONES_KEY = 'recipe_vault_v2_tombstones';
    const CATEGORIES = ['All', 'Mains', 'Baking', 'Breakfast', 'Sides', 'Desserts', 'Drinks', 'Favorites'];

    // ---------- STATE ----------
    let state = {
      recipes: [],
      shopping: [],
      search: '',
      category: 'All',
      sort: 'newest',
      activeRecipeId: null,
      targetServings: 4,
      useFractions: true,
      useMetric: false,
      checkedIngredients: {},
      checkedSteps: {},
      instructionMode: 'overview',
      showCompletedSteps: false,
      expandedUpcomingGroups: {},
      editingId: null,
      uploadedCoverData: '',
      uploadedPhotoData: '',
      uploadedSheetPhotos: [],
      lightboxImages: [],
      lightboxIndex: 0,
      importedSourceUrl: '',
      wakeLock: null,
      timerSecondsLeft: 0,
      timerInitialSeconds: 0,
      timerDeadline: 0,
      timerRunning: false,
      timerInterval: null,
      tombstones: {},
      sync: {
        dbUrl: DEFAULT_SYNC_DB_URL,
        vaultId: '',
        syncShopping: true,
        status: 'local',
        lastSyncedAt: null,
        error: '',
        isSyncing: false,
        pollTimer: null
      }
    };

