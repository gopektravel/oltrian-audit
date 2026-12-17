/**
 * Instance branding and product names.
 *
 * Fork OLTRIAN AUDIT for your own consultancy: change the values here (and the
 * palette tokens in src/app/globals.css) and the whole app follows. Nothing else
 * hardcodes the brand.
 */

export const brand = {
  company: "OLTRIAN",
  product: "AUDIT",
  wordmark: "OLTRIAN AUDIT",
  tagline: "Give away the intelligence · charge for the execution",
  description:
    "An autonomous AI business consultant: research, five specialist assessments, financial intelligence and one interactive strategy report.",
  website: "https://oltrian.com",
  contactEmail: "audit@oltrian.com",
  /** Specialist names shown throughout the report. */
  specialists: {
    ollie: { name: "Ollie", job: "Automation & management" },
    web: { name: "Web", job: "Websites & e-commerce" },
    spark: { name: "Spark", job: "Marketing & visibility" },
    scout: { name: "Scout", job: "Lead generation" },
    echo: { name: "Echo", job: "Customer communication" },
  },
} as const;

export type Brand = typeof brand;
