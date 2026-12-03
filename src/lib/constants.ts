import type { PaymentMethod } from "../types";

export const SITE_NAME = "Odhay BD";
export const SITE_TAGLINE = "Bangladesh's Book Universe";

export const FREE_SHIPPING_THRESHOLD = 0;
export const FLAT_SHIPPING = 60;
export const DHAKA_SHIPPING = 60;
export const OUTSIDE_DHAKA_CITY_SHIPPING = 120;
export const OUTSIDE_DHAKA_SHIPPING = 180;
export const OUTSIDE_SHIPPING = OUTSIDE_DHAKA_SHIPPING;

export const DHAKA_CITY_AREAS = [
  "Badda", "Banani", "Cantonment", "Gulshan", "Khilkhet", "Vatara",
  "Bimanbandar (Airport)", "Dakshinkhan", "Turag", "Uttara East", "Uttara West", "Uttarkhan",
  "Darus Salam", "Kafrul", "Mirpur Model", "Pallabi", "Rupnagar", "Shah Ali", "Vasantek (Bhashantek)",
  "Adabar", "Hatirjheel", "Mohammadpur", "Sher-e-Bangla Nagar", "Tejgaon", "Tejgaon Industrial Area",
  "Dhanmondi", "Hazaribagh", "Kalabagan", "New Market", "Ramna", "Shahbagh",
  "Bangsal", "Chawkbazar", "Kamrangirchar", "Kotwali", "Lalbagh",
  "Khilgaon", "Motijheel", "Mugda", "Paltan", "Rampura", "Sabujbagh", "Shahjahanpur",
  "Demra", "Gendaria", "Jatrabari", "Kadamtali", "Shyampur", "Sutrapur", "Wari",
] as const;

export function getDeliveryShippingFee(district: string, area: string) {
  const normalizedDistrict = district.trim().toLowerCase();
  if (normalizedDistrict !== "dhaka") return OUTSIDE_DHAKA_SHIPPING;

  const normalizedArea = area.toLowerCase().replace(/[^a-z0-9- ]/g, " ").replace(/\s+/g, " ").trim();
  const isDhakaCity = DHAKA_CITY_AREAS.some((knownArea) =>
    normalizedArea === knownArea.toLowerCase().replace(/[^a-z0-9- ]/g, " ").replace(/\s+/g, " ").trim()
  );

  return isDhakaCity ? DHAKA_SHIPPING : OUTSIDE_DHAKA_CITY_SHIPPING;
}

export const DISTRICTS = [
  "Dhaka", "Chattogram", "Cumilla", "Gazipur", "Narayanganj", "Sylhet", "Rajshahi", "Khulna",
  "Barishal", "Rangpur", "Mymensingh", "Bandarban", "Barguna", "Bhola", "Bogra", "Brahmanbaria",
  "Chandpur", "Chapainawabganj", "Chuadanga", "Cox's Bazar", "Dinajpur", "Faridpur", "Feni",
  "Gaibandha", "Gopalganj", "Habiganj", "Jamalpur", "Jashore", "Jhalokathi", "Jhenaidah",
  "Joypurhat", "Khagrachhari", "Kishoreganj", "Kurigram", "Kushtia", "Lakshmipur", "Lalmonirhat",
  "Madaripur", "Magura", "Manikganj", "Maulvibazar", "Meherpur", "Munshiganj", "Naogaon",
  "Narail", "Narsingdi", "Natore", "Netrokona", "Nilphamari", "Noakhali", "Pabna",
  "Panchagarh", "Patuakhali", "Pirojpur", "Rajbari", "Rangamati", "Satkhira", "Shariatpur",
  "Sherpur", "Sirajganj", "Sunamganj", "Tangail", "Thakurgaon",
];

export const PAYMENT_METHODS: {
  id: PaymentMethod;
  label: string;
  hint: string;
}[] = [
  {
    id: "cod",
    label: "Cash on Delivery",
    hint: "Pay when you receive",
  },
  { id: "bkash", label: "bKash", hint: "Mobile wallet" },
  { id: "nagad", label: "Nagad", hint: "Mobile wallet" },
  { id: "rocket", label: "Rocket", hint: "Mobile wallet" },
  {
    id: "sslcommerz",
    label: "SSLCommerz",
    hint: "Cards & banking",
  },
  {
    id: "stripe",
    label: "Stripe",
    hint: "International cards",
  },
];

export const SORT_OPTIONS: { value: string; label: string }[] =
  [
    { value: "popularity", label: "Popularity" },
    { value: "newest", label: "Newest" },
    { value: "price_asc", label: "Price: Low to High" },
    { value: "price_desc", label: "Price: High to Low" },
    { value: "rating", label: "Top Rated" },
  ];

export const NAV_LINKS = [
  { label: "Home", to: "/" },
  { label: "All Books", to: "/books" },
  { label: "Bestsellers", to: "/books?flag=bestseller" },
  { label: "New Arrivals", to: "/books?flag=new" },
  { label: "Authors", to: "/authors" },
  { label: "Publishers", to: "/publishers" },
  { label: "Blog", to: "/blog" },
];