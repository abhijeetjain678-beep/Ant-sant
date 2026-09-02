/**
 * Client-safe constants. No server-only deps.
 */
export const OSM_CATEGORIES = {
  restaurant: "Restaurants & Cafes",
  cafe: "Cafes & Coffee Shops",
  hotel: "Hotels & Lodging",
  bar: "Bars & Pubs",
  pharmacy: "Pharmacies",
  hospital: "Hospitals & Clinics",
  doctors: "Medical Practices",
  dentist: "Dental Clinics",
  lawyer: "Law Firms",
  accountant: "Accounting Firms",
  real_estate: "Real Estate Agencies",
  insurance: "Insurance Agencies",
  bank: "Banks & Credit Unions",
  "it-services": "IT & Software",
  marketing: "Marketing Agencies",
  consulting: "Consulting Firms",
  construction: "Construction Companies",
  electrician: "Electricians",
  plumber: "Plumbers",
  hvac: "HVAC Services",
  roofing: "Roofing Contractors",
  landscaping: "Landscaping Services",
  auto_repair: "Auto Repair Shops",
  beauty: "Beauty Salons",
  gym: "Gyms & Fitness",
  school: "Schools & Education",
  veterinary: "Veterinary Clinics",
  logistics: "Logistics & Freight",
  manufacturing: "Manufacturers",
  retail: "Retail Stores",
} as const;

export type OSMCategory = keyof typeof OSM_CATEGORIES;
