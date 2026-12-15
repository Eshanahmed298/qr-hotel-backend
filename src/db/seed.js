import { hashPin } from '../utils/pin.js';

export const DEFAULT_PIN = '1234';
export const PAY_METHODS = ['Cash at table', 'Card at table', 'Pay at counter'];

const dish = (id, cat, name, desc, price, veg, tag = '') => ({
  id: `m${id}`,
  cat,
  name,
  desc,
  price,
  veg,
  tag,
  avail: true,
  image: '',
});

/** Data for a brand new database. Called again by "Reset demo data". */
export function createSeed() {
  return {
    meta: { seq: 1000 },
    settings: {
      name: 'Dastarkhwan',
      tables: 12,
      tax: 5,
      publicUrl: '',
      requireApproval: true,
      cats: ['Starters', 'Mains', 'Breads', 'Drinks', 'Desserts'],
      pinHash: hashPin(DEFAULT_PIN),
    },
    menu: [
      dish(1, 'Starters', 'Chicken Malai Boti', 'Six pieces of creamy, charcoal-grilled chicken with mint chutney', 890, false, 'Popular'),
      dish(2, 'Starters', 'Seekh Kabab', 'Four spiced beef mince skewers, served with raita', 790, false),
      dish(3, 'Starters', 'Samosa Chaat', 'Crushed samosa, chickpeas, yoghurt and tamarind', 320, true),
      dish(4, 'Starters', 'Aloo Tikki', 'Two crisp potato patties with green chutney', 280, true),
      dish(5, 'Mains', 'Chicken Karahi (half)', 'Tomato, ginger and green chilli, cooked in the wok. Serves 2', 1650, false, 'Popular'),
      dish(6, 'Mains', 'Mutton Karahi (half)', 'Slow-cooked on the bone with black pepper. Serves 2', 2450, false, 'Spicy'),
      dish(7, 'Mains', 'Chicken Biryani', 'Basmati rice layered with masala chicken and fried onion', 650, false),
      dish(8, 'Mains', 'Beef Nihari', 'Overnight stew, served with ginger and lemon', 1150, false, "Chef's pick"),
      dish(9, 'Mains', 'Daal Mash', 'Urad lentils with a garlic tarka', 550, true),
      dish(10, 'Mains', 'Palak Paneer', 'Spinach and paneer cooked with cumin and cream', 750, true),
      dish(11, 'Breads', 'Plain Naan', 'Fresh from the tandoor', 60, true),
      dish(12, 'Breads', 'Garlic Naan', 'Brushed with garlic butter', 120, true),
      dish(13, 'Breads', 'Tandoori Roti', 'Whole wheat', 40, true),
      dish(14, 'Breads', 'Lachha Paratha', 'Flaky and layered', 100, true),
      dish(15, 'Drinks', 'Sweet Lassi', 'Thick yoghurt drink, chilled', 280, true),
      dish(16, 'Drinks', 'Mint Margarita', 'Mint, lemon and soda', 320, true),
      dish(17, 'Drinks', 'Doodh Patti Chai', 'Strong milk tea, brewed on the stove', 180, true),
      dish(18, 'Drinks', 'Soft drink (345 ml)', 'Cola, lemon-lime or orange', 150, true),
      dish(19, 'Desserts', 'Gulab Jamun', 'Two warm milk dumplings in syrup', 250, true),
      dish(20, 'Desserts', 'Kheer', 'Slow-cooked rice pudding with cardamom and pistachio', 300, true, 'Popular'),
      dish(21, 'Desserts', 'Gajar Halwa', 'Carrot halwa with khoya and almonds', 400, true),
    ],
    orders: [],
    calls: [],
  };
}
