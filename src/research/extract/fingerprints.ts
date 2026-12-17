/**
 * Technology fingerprints (own heuristics, MIT).
 *
 * Deliberately not derived from GPL datasets (e.g. webappanalyzer): embedding those
 * would force this whole application to GPL. Patterns are simple, documented signals
 * from public HTML/headers.
 */

export interface Fingerprint {
  name: string;
  category: string;
  /** Lower-case substrings that must appear in the haystack. */
  any: string[];
  /** Optional: only in a specific haystack ("html" | "headers" | "scripts"). */
  where?: "html" | "headers" | "scripts";
}

export const FINGERPRINTS: Fingerprint[] = [
  // frameworks / static site generators
  { name: "Next.js", category: "framework", any: ["_next/static", "__next_data__"] },
  { name: "Nuxt", category: "framework", any: ["_nuxt/"] },
  { name: "Gatsby", category: "framework", any: ["___gatsby"] },
  { name: "Astro", category: "framework", any: ["astro-island", "astro-"] },
  { name: "SvelteKit", category: "framework", any: ["sveltekit", "__sveltekit"] },
  { name: "Angular", category: "framework", any: ["ng-version"] },
  { name: "Vue.js", category: "framework", any: ["data-v-", "__vue__"] },
  { name: "React", category: "framework", any: ["data-reactroot", "react-dom"] },
  { name: "Hugo", category: "static site generator", any: ['content="hugo"', "hugo-"] },
  { name: "Jekyll", category: "static site generator", any: ["jekyll"] },
  { name: "Eleventy", category: "static site generator", any: ["eleventy"] },
  // CMS
  { name: "WordPress", category: "cms", any: ["wp-content", "wp-json", "wp-includes"] },
  { name: "Drupal", category: "cms", any: ["drupal", "sites/default/files"] },
  { name: "Joomla", category: "cms", any: ["/media/system/js/", "joomla"] },
  { name: "Ghost", category: "cms", any: ["ghost-", "content=\"ghost"] },
  { name: "Craft CMS", category: "cms", any: ["craftcms", "craft-csrf"] },
  { name: "TYPO3", category: "cms", any: ["typo3"] },
  { name: "Magento", category: "ecommerce", any: ["mage/", "magento"] },
  { name: "PrestaShop", category: "ecommerce", any: ["prestashop"] },
  // ecommerce
  { name: "Shopify", category: "ecommerce", any: ["cdn.shopify.com", "shopify"] },
  { name: "WooCommerce", category: "ecommerce", any: ["woocommerce"] },
  { name: "BigCommerce", category: "ecommerce", any: ["bigcommerce"] },
  { name: "LightSpeed", category: "ecommerce", any: ["lightspeed"] },
  { name: "Mollie", category: "payments", any: ["mollie"] },
  { name: "Stripe", category: "payments", any: ["js.stripe.com", "stripe"] },
  { name: "Adyen", category: "payments", any: ["adyen"] },
  { name: "PayPal", category: "payments", any: ["paypal"] },
  { name: "Klarna", category: "payments", any: ["klarna"] },
  // site builders
  { name: "Wix", category: "website builder", any: ["wix.com", "wixstatic", "wix-code"] },
  { name: "Squarespace", category: "website builder", any: ["squarespace"] },
  { name: "Webflow", category: "website builder", any: ["webflow", "data-wf-"] },
  { name: "Framer", category: "website builder", any: ["framer.com", "framer-"] },
  { name: "GoDaddy Website Builder", category: "website builder", any: ["godaddy"] },
  { name: "Jimdo", category: "website builder", any: ["jimdo"] },
  { name: "Weebly", category: "website builder", any: ["weebly"] },
  // analytics (also captured separately)
  { name: "Google Analytics (gtag)", category: "analytics", any: ["googletagmanager.com/gtag", "gtag/js"] },
  { name: "Google Tag Manager", category: "analytics", any: ["googletagmanager.com/gtm"] },
  { name: "Plausible", category: "analytics", any: ["plausible.io"] },
  { name: "Matomo", category: "analytics", any: ["matomo", "piwik"] },
  { name: "Microsoft Clarity", category: "analytics", any: ["clarity.ms"] },
  { name: "Hotjar", category: "analytics", any: ["hotjar"] },
  { name: "Fathom", category: "analytics", any: ["usefathom"] },
  { name: "Umami", category: "analytics", any: ["umami"] },
  // marketing / tracking
  { name: "Meta Pixel", category: "tracking", any: ["fbq(", "connect.facebook.net"] },
  { name: "LinkedIn Insight", category: "tracking", any: ["_linkedin_partner_id", "snap.licdn.com"] },
  { name: "Google Ads", category: "advertising", any: ["googlesyndication", "adsbygoogle", "googleadservices"] },
  { name: "TikTok Pixel", category: "tracking", any: ["analytics.tiktok.com"] },
  { name: "Mailchimp", category: "email marketing", any: ["mailchimp"] },
  { name: "Klaviyo", category: "email marketing", any: ["klaviyo"] },
  { name: "HubSpot", category: "crm/marketing", any: ["hubspot", "hs-scripts"] },
  { name: "ActiveCampaign", category: "email marketing", any: ["activecampaign"] },
  { name: "Cookiebot", category: "consent", any: ["cookiebot"] },
  { name: "OneTrust", category: "consent", any: ["onetrust"] },
  { name: "Complianz", category: "consent", any: ["complianz"] },
  // chat / support
  { name: "Intercom", category: "chat", any: ["intercom"] },
  { name: "Crisp", category: "chat", any: ["crisp.chat"] },
  { name: "Tawk.to", category: "chat", any: ["tawk.to"] },
  { name: "Drift", category: "chat", any: ["drift.com", "driftt.com"] },
  { name: "Zendesk", category: "support", any: ["zendesk"] },
  { name: "LiveChat", category: "chat", any: ["livechatinc"] },
  { name: "WhatsApp Widget", category: "chat", any: ["wa.me/", "api.whatsapp.com"] },
  // booking
  { name: "Calendly", category: "booking", any: ["calendly"] },
  { name: "Cal.com", category: "booking", any: ["cal.com"] },
  { name: "Acuity", category: "booking", any: ["acuityscheduling"] },
  { name: "Bookly", category: "booking", any: ["bookly"] },
  { name: "Salonized", category: "booking", any: ["salonized"] },
  // infrastructure
  { name: "Cloudflare", category: "cdn", any: ["cloudflare"], where: "headers" },
  { name: "Vercel", category: "hosting", any: ["vercel"], where: "headers" },
  { name: "Netlify", category: "hosting", any: ["netlify"], where: "headers" },
  { name: "AWS", category: "hosting", any: ["awselb", "amazonaws", "cloudfront"], where: "headers" },
  { name: "Google Cloud", category: "hosting", any: ["gws", "google"], where: "headers" },
  { name: "nginx", category: "web server", any: ["nginx"], where: "headers" },
  { name: "Apache", category: "web server", any: ["apache"], where: "headers" },
  { name: "LiteSpeed", category: "web server", any: ["litespeed"], where: "headers" },
  { name: "Microsoft IIS", category: "web server", any: ["microsoft-iis"], where: "headers" },
  { name: "PHP", category: "language", any: ["php"], where: "headers" },
  { name: "ASP.NET", category: "framework", any: ["asp.net"], where: "headers" },
];

export interface MatchInput {
  html: string;
  headers: Record<string, string>;
  scripts: string[];
}

/** Match fingerprints against page content. Returns unique technologies. */
export function matchFingerprints(input: MatchInput): { name: string; category: string }[] {
  const haystacks = {
    html: input.html.toLowerCase(),
    headers: Object.entries(input.headers).map(([k, v]) => `${k}: ${v}`).join("\n").toLowerCase(),
    scripts: input.scripts.join("\n").toLowerCase(),
  };
  const out = new Map<string, string>();
  for (const fp of FINGERPRINTS) {
    const hay = fp.where ? haystacks[fp.where] : `${haystacks.html}\n${haystacks.scripts}`;
    if (fp.any.some((needle) => hay.includes(needle))) out.set(fp.name, fp.category);
  }
  return [...out.entries()].map(([name, category]) => ({ name, category }));
}
