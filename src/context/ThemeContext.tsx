import React, { createContext, useContext, useEffect, useState } from 'react';
import type { SurfaceMaterial } from '../types';
import { setNativeAppIconThemeSafe } from '../utils/widgetSync';

export interface ThemeDefinition {
  id: string;
  name: string;
  category: 'soft' | 'aesthetic' | 'minimalist' | 'dark';
  description: string;
  colors: string[]; // [canvas, primary, secondary, highlight/accent]
}

export const PRESET_THEMES: ThemeDefinition[] = [
  // 1. Soft & Cozy (Earthy, Lavender, Peach, Warm tones)
  {
    id: 'espresso-terracotta',
    name: 'Espresso & Tangerine',
    category: 'soft',
    description: 'Flagship Warm Espresso: Rich chocolate cocoa, radiant tangerine terracotta, golden ochre, and warm linen.',
    colors: ['#160f0d', '#f26a36', '#e5a42f', '#fdf3e5'],
  },
  {
    id: 'lavender-mist',
    name: 'Lavender Mist & Lilac',
    category: 'soft',
    description: 'Adorable evening serenity: Twilight violet slate, pastel lilac bloom, soft rose, and lavender milk.',
    colors: ['#13101c', '#c084fc', '#f472b6', '#faf5ff'],
  },
  {
    id: 'peach-cashmere',
    name: 'Peach Cashmere & Truffle',
    category: 'soft',
    description: 'Cozy cashmere warmth: Roasted almond truffle, sweet peach apricot, honey amber, and cream.',
    colors: ['#17110e', '#fb923c', '#f59e0b', '#fff7ed'],
  },
  {
    id: 'pistachio-cream',
    name: 'Pistachio Leaf & Cream',
    category: 'soft',
    description: 'Subtle botanical comfort: Pistachio leaf green, dusty blush rose, soft ivory cream, and deep moss canvas.',
    colors: ['#131910', '#c6d77b', '#c17685', '#fffff6'],
  },
  {
    id: 'forest-rose',
    name: 'Forest Moss & Dusty Rose',
    category: 'soft',
    description: 'Woodland tranquility: Deep emerald moss, spring lime green, dusty mauve rose, and ivory frost.',
    colors: ['#0c130f', '#7da04a', '#d6798c', '#f7f9f6'],
  },
  {
    id: 'kyoto-matcha',
    name: 'Kyoto Matcha & Bamboo',
    category: 'soft',
    description: 'Zen botanical garden: Dark evergreen canvas, fresh wasabi matcha, Kyoto gold, and warm tea foam.',
    colors: ['#0a110c', '#84cc16', '#eab308', '#f7fee7'],
  },
  {
    id: 'amber-dune',
    name: 'Amber Dune & Sahara Gold',
    category: 'soft',
    description: 'Sunset desert breeze: Twilight sand dunes, molten liquid gold, terracotta copper, and sunlit linen.',
    colors: ['#120e0a', '#f59e0b', '#ea580c', '#fef3c7'],
  },
  {
    id: 'oat-clay',
    name: 'Oatmeal & Terracotta Clay',
    category: 'soft',
    description: 'Cozy hearth & ceramic warmth: Roasted oat canvas, warm terracotta raw clay, toasted sesame, and almond cream.',
    colors: ['#151210', '#e07a5f', '#d4a373', '#fefae0'],
  },
  {
    id: 'honey-bergamot',
    name: 'Honey Wood & Bergamot',
    category: 'soft',
    description: 'Cabin candlelight warmth: Deep teak timber canvas, golden amber honey, warm cedar wood, and candlelight cream.',
    colors: ['#13100b', '#e59819', '#b07d4b', '#fdf6e2'],
  },
  {
    id: 'cinnamon-pecan',
    name: 'Cinnamon Bark & Roasted Pecan',
    category: 'soft',
    description: 'Autumn hearthside comfort: Dark cocoa wood canvas, warm Ceylon cinnamon bark, roasted pecan, and vanilla milk.',
    colors: ['#140e0c', '#c86446', '#b58363', '#faf2eb'],
  },
  {
    id: 'smoked-eucalyptus',
    name: 'Smoked Eucalyptus & Sage',
    category: 'soft',
    description: 'Botanical steam tranquility: Dark evergreen shadow canvas, silvery smoked eucalyptus, soft sage, and fresh linen.',
    colors: ['#0c120f', '#739e82', '#9eb39c', '#f3f7f4'],
  },

  // 2. Aesthetic & Pastel (Adorable, Sakura, Sweet Mint, Cotton Clouds)
  {
    id: 'cherry-blossom',
    name: 'Cherry Blossom & Sakura Noir',
    category: 'aesthetic',
    description: 'Tokyo spring aesthetic: Noir plum canvas, delicate sakura petal pink, blossom rose, and cherry cream.',
    colors: ['#150d14', '#f472b6', '#fb7185', '#fff1f2'],
  },
  {
    id: 'matcha-latte',
    name: 'Matcha Latte & Sweet Foam',
    category: 'aesthetic',
    description: 'Cafe delight: Soothing pastel sweet mint, creamy butter vanilla froth, fresh jade, and silky milk.',
    colors: ['#0f1713', '#4ade80', '#facc15', '#f0fdf4'],
  },
  {
    id: 'cloud-nine',
    name: 'Cloud Nine & Cotton Candy',
    category: 'aesthetic',
    description: 'Dreamy sky pastel: Twilight azure slate, gentle periwinkle, cotton lilac candy, and cloud milk.',
    colors: ['#0d131f', '#60a5fa', '#c084fc', '#eff6ff'],
  },

  // 3. Minimalist & Architectural (Scandinavian, Studio, Titanium)
  {
    id: 'nordic-frost',
    name: 'Nordic Frost & Platinum',
    category: 'minimalist',
    description: 'Arctic architecture: Glacier titanium slate, arctic sky blue, glacier indigo, and crisp platinum typography.',
    colors: ['#0b0f14', '#38bdf8', '#818cf8', '#f1f5f9'],
  },
  {
    id: 'sage-studio',
    name: 'Sage Studio & Danish Pine',
    category: 'minimalist',
    description: 'Modern Nordic studio: Danish pine canvas, muted architectural sage, clean slate, and pure frost.',
    colors: ['#0d1411', '#86efac', '#94a3b8', '#f0fdf4'],
  },
  {
    id: 'monochrome-pure',
    name: 'Monochrome Pure & Titanium',
    category: 'minimalist',
    description: 'Pure executive minimalism: Deep titanium obsidian, graphite titanium accents, zinc mist, and soft ivory typography.',
    colors: ['#0b0b0e', '#686873', '#8f8f99', '#f4f4f5'],
  },
  {
    id: 'warm-sandstone',
    name: 'Warm Sandstone & Alabaster',
    category: 'minimalist',
    description: 'Natural stone tranquility: Architectural charcoal stone, warm desert sandstone, silt, and alabaster linen.',
    colors: ['#141210', '#d4b996', '#a89078', '#faf7f2'],
  },
  {
    id: 'wabi-sabi',
    name: 'Wabi-Sabi Charcoal & Rice Paper',
    category: 'minimalist',
    description: 'Japanese artisan minimalism: Raw sumi charcoal canvas, warm stone graphite accents, river pebble, and soft porcelain.',
    colors: ['#121211', '#6d675e', '#8c867d', '#f5f3ef'],
  },
  {
    id: 'copenhagen-slate',
    name: 'Copenhagen Slate & Raw Linen',
    category: 'minimalist',
    description: 'Danish architectural purity: Dark graphite fjord canvas, cool misty slate fog, raw flax linen, and Scandinavian snow.',
    colors: ['#0f1115', '#94a3b8', '#cbd5e1', '#f8fafc'],
  },
  {
    id: 'bauhaus-umber',
    name: 'Bauhaus Raw Umber & Zinc',
    category: 'minimalist',
    description: 'Weimar studio drafting desk: Basalt iron canvas, raw burnt earth umber, brushed industrial zinc, and studio vellum.',
    colors: ['#121110', '#b58463', '#9ca3af', '#f5f5f4'],
  },

  // 4. Dark & OLED (True blacks, Deep ocean, Cyber violet, Velvet wine)
  {
    id: 'obsidian-pure',
    name: 'Obsidian Pure OLED',
    category: 'dark',
    description: 'Pitch black #070709 OLED canvas, vivid electric blue, coral rose, and surgical razor-sharp contrast.',
    colors: ['#070709', '#3b82f6', '#f43f5e', '#f4f4f5'],
  },
  {
    id: 'velvet-burgundy',
    name: 'Velvet Wine & Dusty Rose',
    category: 'dark',
    description: 'Rich evening luxury: Deep mahogany wine noir, dusty rose mauve, delicate blush pink, and ivory light.',
    colors: ['#12080a', '#c17685', '#f2cece', '#fffff6'],
  },
  {
    id: 'tokyo-neon',
    name: 'Tokyo Cyber Amethyst',
    category: 'dark',
    description: 'Cyber midnight black, radiant electric violet, neon cyan accents, and crisp silver luminescence.',
    colors: ['#090a10', '#a855f7', '#06b6d4', '#f8fafc'],
  },
  {
    id: 'midnight-ocean',
    name: 'Midnight Ocean & Marine Cyan',
    category: 'dark',
    description: 'Abyssal deep sea navy: Oceanic void, bioluminescent marine cyan, sky azure, and pure foam.',
    colors: ['#080e18', '#22d3ee', '#38bdf8', '#f0fdfa'],
  },
  // New curated palettes
  {
    id: 'sunset-coral',
    name: 'Sunset Coral & Plum',
    category: 'soft',
    description: 'Warm twilight plum canvas, muted terracotta coral, soft gold, and blush ivory.',
    colors: ['#140d10', '#c9433a', '#fbbf24', '#fff5f5'],
  },
  {
    id: 'matcha-espresso',
    name: 'Matcha Espresso & Oat',
    category: 'soft',
    description: 'Earthy dark roast canvas, deep olive matcha, toasted oat latte, and warm parchment.',
    colors: ['#11130e', '#556f2d', '#c99870', '#f7f6ee'],
  },
  {
    id: 'rosewood-gold',
    name: 'Rosewood & Champagne',
    category: 'aesthetic',
    description: 'Refined dusk rosewood, velvet berry mauve, soft champagne gold, and pearl white.',
    colors: ['#140c0f', '#a84760', '#e8c48b', '#fdf6f7'],
  },
  {
    id: 'arctic-violet',
    name: 'Arctic Violet & Ice',
    category: 'aesthetic',
    description: 'Deep indigo twilight, electric iris violet, glacial sky blue, and frost white.',
    colors: ['#0d0f1a', '#5254d9', '#38bdf8', '#f4f6ff'],
  },
  {
    id: 'graphite-cobalt',
    name: 'Graphite & Electric Cobalt',
    category: 'minimalist',
    description: 'Swiss graphite slate, precision studio cobalt, cool steel, and crisp white.',
    colors: ['#0c0d11', '#2f60cc', '#94a3b8', '#f3f6fb'],
  },
  {
    id: 'crimson-noir',
    name: 'Crimson Noir & Ember',
    category: 'dark',
    description: 'Deep pitch obsidian, architectural crimson red, ember orange, and pure white.',
    colors: ['#090608', '#c82323', '#f97316', '#fafafa'],
  },
];

export const ALL_THEMES: ThemeDefinition[] = PRESET_THEMES;

export const THEME_ICON_MAP: Record<string, string> = {
  'espresso-terracotta': 'espresso',
  'peach-cashmere': 'espresso',
  'oat-clay': 'espresso',
  'honey-bergamot': 'gold',
  'cinnamon-pecan': 'espresso',
  'amber-dune': 'gold',
  'kyoto-matcha': 'emerald',
  'pistachio-cream': 'emerald',
  'forest-rose': 'emerald',
  'matcha-latte': 'emerald',
  'matcha-espresso': 'emerald',
  'smoked-eucalyptus': 'emerald',
  'sage-studio': 'emerald',
  'lavender-mist': 'lavender',
  'tokyo-neon': 'lavender',
  'arctic-violet': 'lavender',
  'cherry-blossom': 'sakura',
  'velvet-burgundy': 'sakura',
  'rosewood-gold': 'sakura',
  'nordic-frost': 'ocean',
  'cloud-nine': 'ocean',
  'midnight-ocean': 'ocean',
  'obsidian-pure': 'cobalt',
  'graphite-cobalt': 'cobalt',
  'monochrome-pure': 'mono',
  'wabi-sabi': 'mono',
  'copenhagen-slate': 'mono',
  'warm-sandstone': 'sand',
  'bauhaus-umber': 'sand',
  'sunset-coral': 'crimson',
  'crimson-noir': 'crimson',
};

export function getAndroidIconKeyForTheme(themeId: string): string {
  return THEME_ICON_MAP[themeId] || 'espresso';
}

interface ThemeContextType {
  theme: string;
  setTheme: (themeId: string) => void;
  surfaceMaterial: SurfaceMaterial;
  setSurfaceMaterial: (mat: SurfaceMaterial) => void;
  themes: ThemeDefinition[];
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const PREFERENCE_STORAGE_KEY = 'taskify_theme_preference';
const CANVAS_STORAGE_KEY = 'taskify_theme_canvas';
const ACCENT_STORAGE_KEY = 'taskify_theme_accent';
const SURFACE_STORAGE_KEY = 'taskify_surface_material';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const surfaceMaterial: SurfaceMaterial = 'classic-solid';

  const [theme, setThemeState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(PREFERENCE_STORAGE_KEY);
      if (saved && ALL_THEMES.some((t) => t.id === saved)) {
        return saved;
      }
    }
    return 'espresso-terracotta';
  });

  const applyThemeToDOM = (themeId: string) => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-theme', themeId);
    const themeObj = ALL_THEMES.find((t) => t.id === themeId);
    const canvasColor = themeObj?.colors[0] || '#160f0d';
    const accentColor = themeObj?.colors[1] || '#f26a36';
    document.documentElement.style.backgroundColor = canvasColor;
    if (document.body) {
      document.body.style.backgroundColor = canvasColor;
    }
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.content = canvasColor;
    }
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(CANVAS_STORAGE_KEY, canvasColor);
        localStorage.setItem(ACCENT_STORAGE_KEY, accentColor);
      } catch {
        // Ignore storage quotas / disabled storage
      }
    }
    void setNativeAppIconThemeSafe(getAndroidIconKeyForTheme(themeId));
  };

  const applySurfaceToDOM = () => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-surface', 'classic-solid');
  };

  const setTheme = (newTheme: string) => {
    applyThemeToDOM(newTheme);
    setThemeState(newTheme);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(PREFERENCE_STORAGE_KEY, newTheme);
      } catch {
        // Ignore storage quotas / disabled storage
      }
    }
  };

  const setSurfaceMaterial = (_newMat: SurfaceMaterial) => {
    applySurfaceToDOM();
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(SURFACE_STORAGE_KEY);
      } catch {
        // Ignore storage quotas / disabled storage
      }
    }
  };

  useEffect(() => {
    applyThemeToDOM(theme);
    applySurfaceToDOM();
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(SURFACE_STORAGE_KEY);
      } catch {
        // Ignore storage quotas / disabled storage
      }
    }
  }, [theme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        surfaceMaterial,
        setSurfaceMaterial,
        themes: PRESET_THEMES,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
