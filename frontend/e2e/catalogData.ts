// Catalog data for the end-to-end tests, shaped like the API's answers (openapi.yaml ProductCard, HomePage), with the
// demo photos the website really serves (/images/products/*.webp), so screenshots show the real thing.

const id = (n: number) => `0193c0de-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** The option of a one-option product (what its card adds to the cart). */
export const variantIdOf = (n: number) => `0193c0de-0000-7000-9000-${String(n).padStart(12, "0")}`;
type Badges = { deal?: boolean; bestseller?: boolean; new?: boolean };

export function card(n: number, title: string, store: [name: string, slug: string], photo: string, price: number, compareAt: number | null, rating: [number, number], extra: { badges?: Badges; freeDelivery?: boolean; inStock?: boolean; saleEndsAt?: string | null; severalOptions?: boolean } = {}) {
  return {
    id: id(n),
    slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    title,
    store: { name: store[0], slug: store[1] },
    image: { url: `/images/products/${photo}.webp`, alt: title },
    priceCentavos: price * 100,
    compareAtCentavos: compareAt === null ? null : compareAt * 100,
    savingsPercent: compareAt ? Math.round((1 - price / compareAt) * 100) : 0,
    saleEndsAt: extra.saleEndsAt ?? null,
    ratingAvg: rating[0],
    ratingCount: rating[1],
    soldCount: 100,
    inStock: extra.inStock ?? true,
    stockLeft: null,
    freeDelivery: extra.freeDelivery ?? price >= 999,
    badges: { deal: compareAt !== null, bestseller: false, new: false, ...extra.badges },
    onlyVariantId: extra.severalOptions ? null : variantIdOf(n)
  };
}

const SOUND: [string, string] = ["SoundCraft Audio", "soundcraft-audio"];
const NOVA: [string, string] = ["Nova Wearables", "nova-wearables"];
const PEAK: [string, string] = ["Peak Outdoors", "peak-outdoors"];
const HEARTH: [string, string] = ["Hearth & Home", "hearth-home"];
const GLOW: [string, string] = ["Glow Lab", "glow-lab"];
const NORTH: [string, string] = ["Northbound Goods", "northbound-goods"];
const SOL: [string, string] = ["Sol & Co.", "sol-co"];

/** "Today's deals" ends 8h 42m 19s after this moment (tests fix the clock there). */
export const NOW = new Date("2026-12-05T02:00:00.000Z");
export const DEALS_END = new Date(NOW.getTime() + (8 * 3600 + 42 * 60 + 19) * 1000).toISOString();

export const DEALS = [
  card(1, "AuraSound Pro Wireless Noise-Cancelling Headphones", SOUND, "headphones", 7499, 9999, [4.7, 2341], { saleEndsAt: DEALS_END, severalOptions: true }),
  card(2, "Pulse Fit Smartwatch Series 5 · 41mm Sage Band", NOVA, "smartwatch", 6499, 8999, [4.6, 1128]),
  card(3, "Stride Air Knit Running Shoes, Lightweight", PEAK, "sneakers", 3399, 4699, [4.8, 3902]),
  card(4, "Clay & Linen Ceramic Table Lamp", HEARTH, "table-lamp", 2699, 3599, [4.5, 412]),
  card(5, "Glow Lab Vitamin C Brightening Serum 30ml", GLOW, "serum", 899, 1199, [4.7, 5210]),
  card(6, "Rose Veil Eau de Parfum 50ml", GLOW, "perfume", 2399, 3199, [4.6, 1034])
];

export const BEST_SELLERS = [
  card(11, "Trailmate Full-Grain Leather Backpack 20L", NORTH, "backpack", 4499, null, [4.8, 876], { badges: { bestseller: true } }),
  card(12, "Brewline Ceramic Pour-Over Coffee Set", HEARTH, "pour-over-set", 1899, null, [4.9, 2015], { badges: { bestseller: true } }),
  card(13, "Riviera Polarized Tortoise Sunglasses", SOL, "sunglasses", 2199, null, [4.6, 654]),
  card(14, "Boom Mini Waterproof Portable Speaker", SOUND, "speaker", 2499, 2999, [4.7, 3377]),
  card(15, "Hydra Steel Insulated Bottle 750ml", PEAK, "water-bottle", 1099, null, [4.8, 6120], { badges: { new: true } }),
  card(16, "Flow Grip Yoga Mat + Cork Block Set", PEAK, "yoga-mat", 2099, 2799, [4.8, 2288]),
  card(17, "Low-Stock Lens Cloth", SOL, "sunglasses", 199, null, [0, 0], { inStock: false })
];

const preview = (c: ReturnType<typeof card>) => ({ productId: c.id, title: c.title, image: c.image });
export const TOP_STORES = [
  { slug: "soundcraft-audio", name: "SoundCraft Audio", logoUrl: null, mainCategory: { slug: "electronics", name: "Electronics" }, rating: { avg: 4.9, count: 4100 }, positivePercent: 98, followerCount: 12400, previews: [DEALS[0]!, BEST_SELLERS[3]!, DEALS[1]!].map(preview) },
  { slug: "peak-outdoors", name: "Peak Outdoors", logoUrl: null, mainCategory: { slug: "sports-fitness", name: "Sports & Fitness" }, rating: { avg: 4.8, count: 3900 }, positivePercent: 97, followerCount: 9800, previews: [DEALS[2]!, BEST_SELLERS[5]!, BEST_SELLERS[4]!].map(preview) },
  { slug: "hearth-home", name: "Hearth & Home", logoUrl: null, mainCategory: { slug: "home-kitchen", name: "Home & Kitchen" }, rating: { avg: 4.9, count: 2400 }, positivePercent: 99, followerCount: 6300, previews: [DEALS[3]!, BEST_SELLERS[1]!, BEST_SELLERS[0]!].map(preview) },
  { slug: "glow-lab", name: "Glow Lab", logoUrl: null, mainCategory: { slug: "beauty", name: "Beauty" }, rating: { avg: 4.8, count: 6200 }, positivePercent: 98, followerCount: 21000, previews: [DEALS[4]!, DEALS[5]!, BEST_SELLERS[2]!].map(preview) }
];

export const HOME = {
  categories: [
    ["electronics", "Electronics"],
    ["fashion", "Fashion"],
    ["bags-travel", "Bags & Travel"],
    ["home-kitchen", "Home & Kitchen"],
    ["beauty", "Beauty"],
    ["sports-fitness", "Sports & Fitness"]
  ].map(([slug, name]) => ({ slug, name, productCount: 10 })),
  todaysDeals: { endsAt: DEALS_END, items: DEALS },
  bestSellers: BEST_SELLERS,
  topStores: TOP_STORES
};

/** The 14 demo photos the data points to, and Home's hero. */
export const PHOTOS = ["backpack", "headphones", "headphones-detail", "headphones-lifestyle", "perfume", "pour-over-set", "serum", "smartwatch", "sneakers", "speaker", "sunglasses", "table-lamp", "water-bottle", "yoga-mat"];
