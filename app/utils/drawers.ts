// Bump this when DRAWERS changes to reset stored data
export const DRAWERS_VERSION = 2

// Food-related Noto emoji icons
export const AVAILABLE_ICONS = [
  // Bread & Bakery
  'i-noto-bread',
  'i-noto-baguette-bread',
  'i-noto-croissant',
  'i-noto-flatbread',
  'i-noto-pretzel',
  // Main dishes
  'i-noto-spaghetti',
  'i-noto-meat-on-bone',
  'i-noto-cut-of-meat',
  'i-noto-poultry-leg',
  'i-noto-hamburger',
  'i-noto-pizza',
  'i-noto-hot-dog',
  'i-noto-taco',
  'i-noto-burrito',
  // Seafood
  'i-noto-fish',
  'i-noto-sushi',
  'i-noto-fried-shrimp',
  // Vegetables & Salads
  'i-noto-green-salad',
  'i-noto-leafy-green',
  'i-noto-broccoli',
  'i-noto-garlic',
  'i-noto-onion',
  'i-noto-potato',
  'i-noto-hot-pepper',
  'i-noto-olive',
  // Fruits
  'i-noto-tomato',
  'i-noto-lemon',
  'i-noto-avocado',
  // Cheese & Dairy
  'i-noto-cheese-wedge',
  'i-noto-butter',
  'i-noto-egg',
  // Desserts
  'i-noto-birthday-cake',
  'i-noto-shortcake',
  'i-noto-pie',
  'i-noto-custard',
  'i-noto-ice-cream',
  // Other
  'i-noto-cooking',
  'i-noto-pot-of-food',
  'i-noto-shallow-pan-of-food',
  'i-noto-fork-and-knife',
  'i-noto-salt',
] as const

export const DRAWERS = [
  { name: 'Foccacia', icon: 'i-noto-flatbread', items: ['Foccacia Bread', 'Whipped Butter', 'Lovange'] },
  { name: 'Olive', icon: 'i-noto-olive', items: [] },
  { name: 'Canned Fish', icon: 'i-noto-fish', items: ['Ali Oli', 'Cut Lemons', 'Vaccum Jalapeños'] },
  { name: 'Tuna Tartar', icon: 'i-noto-sushi', items: ['Cut Tuna', 'Cut Tomatoes Cherry', 'Tuna Dressing'] },
  { name: 'Beef Tartar', icon: 'i-noto-cut-of-meat', items: ['Cut Beef', 'Mushrooms for tartar', 'dashi mayo', 'Panki'] },
  { name: 'Grilled Leeks', icon: 'i-noto-leafy-green', items: ['Cut leeks', 'Grill Leeks', 'Vinnagrete', 'Boil Eggs', 'Cut Anchovies', 'Croutons', 'Cut Tarragon', 'Prepare Parsley'] },
  { name: 'Pasta Bolognese', icon: 'i-noto-spaghetti', items: ['Bolognese Sauce', 'Brown Butter', 'Cut Vesterhavcst'] },
  { name: 'Padrons', icon: 'i-noto-hot-pepper', items: ['Spear Padrons', 'Garlic Oil'] },
  { name: 'Burrata', icon: 'i-noto-cheese-wedge', items: [] },
  { name: 'Patatas Bravas', icon: 'i-noto-potato', items: ['Do potatoes', 'Bravas Sauce', 'Ali Oli', 'Put Bravas Sauce in small bags', 'Put Ali Oli in small bags'] },
  { name: 'Roasted Pumpkin', icon: 'i-noto-shallow-pan-of-food', items: ['Roast Pumkin', 'Cut Cheese for Pumpkin', 'Yoghurt', 'Pumpkin Pure', 'Cryspy Kale', 'Pomergranate'] },
  { name: 'Pasta al Tartufo', icon: 'i-noto-cooking', items: ['Al Tartufo Sauce', 'Mushrooms for pasta', 'Truffle Butter', 'Cut Parmesan Cheese'] },
  { name: 'Cheese Plata', icon: 'i-noto-cheese-wedge', items: ['Figs', 'Cut 3 Cheeses', 'Crakers'] },
  { name: 'Tiramisú', icon: 'i-noto-shortcake', items: ['Make Tiramisú'] },
]; 

export interface PrepItem { name: string, checked: boolean, linkedToOrder?: boolean }
export interface PrepDrawer { name: string, icon?: string, items: PrepItem[] }
export interface PrepList { id?: string, createdAt: number, version?: number, drawers: PrepDrawer[] }
