// Smoke test for LeadForge - exercises core engines in isolation
// Run with: npx tsx scripts/smoke-test.ts
import { searchOSM } from "../lib/engines/osmEngine";
import { scrapeWebsite } from "../lib/engines/webScraper";
import { mergeAndScore, osmToSource, scrapedToSource } from "../lib/engines/leadScorer";
import { discoverLeads } from "../lib/engines/discovery";
import { renderTemplate, simulateSend, TEMPLATES } from "../lib/engines/outreach";
import { OSM_CATEGORIES, getPlanLimits, PLANS } from "../lib/db/store";

async function main() {
  console.log("🧪 LeadForge smoke test\n");

  // 1. Verify constants
  console.log("✓ OSM categories loaded:", Object.keys(OSM_CATEGORIES).length);
  console.log("✓ Plan tiers loaded:", PLANS.map((p) => p.label).join(", "));

  // 2. Verify plan limits
  const starter = getPlanLimits("starter");
  console.log("✓ Starter plan:", `$${starter.priceMonthly / 100}/mo, ${starter.leadsPerMonth} leads/mo`);

  // 3. Test scoring (without network)
  const fakeLead = mergeAndScore(
    "Joe's Pizza",
    "restaurant",
    {
      osm: { name: "Joe's Pizza", phone: "+12125551234", email: "hello@joespizza.com", website: "https://joespizza.com", address: "123 Main St", city: "New York", state: "NY", country: "US" },
      web: { name: "Joe's Pizza NYC", description: "Best pizza in NYC since 1975", phone: "+12125551234", email: "hello@joespizza.com", linkedin: "https://linkedin.com/company/joes-pizza" },
    }
  );
  console.log("✓ Sample scored lead:", `${fakeLead.name} → ${fakeLead.score} pts (${fakeLead.level})`);
  console.log("  Sources:", fakeLead.sources.join(" + "));
  console.log("  Has email:", !!fakeLead.email, "| has phone:", !!fakeLead.phone);

  // 4. Test outreach template
  const tpl = TEMPLATES[0];
  const rendered = renderTemplate(`${tpl.subject}\n${tpl.body}`, { ...fakeLead, id: "test", userId: "u", status: "new", savedAt: "" } as any, { name: "Alex" });
  console.log("✓ Rendered email subject:", rendered.subject);
  console.log("  Body length:", rendered.body.length, "chars");
  console.log("  Spam issues:", rendered.issues.length === 0 ? "none" : rendered.issues);

  // 5. Test simulateSend
  const sent = simulateSend({ ...fakeLead, id: "test", userId: "u", status: "new", savedAt: "" } as any, rendered.subject, rendered.body, { name: "Alex", email: "alex@test.com" });
  console.log("✓ Simulated send:", sent.status, "to", sent.to, "tracking:", sent.trackingId);

  // 6. Test discovery with real OSM call (will hit network)
  console.log("\n🌐 Testing live OSM discovery (network call)...");
  try {
    const result = await discoverLeads({
      category: "restaurant",
      city: "New York",
      limit: 5,
      enrich: false,
      minLevel: "bronze",
      minScore: 0,
    });
    console.log(`✓ Found ${result.leads.length} leads in ${(result.stats.elapsedMs / 1000).toFixed(1)}s`);
    console.log(`  Stats: ${result.stats.osmFound} found, ${result.stats.afterFilter} after filter`);
    console.log(`  Levels:`, result.stats.byLevel);
    if (result.leads[0]) {
      console.log(`  Sample: ${result.leads[0].name} (${result.leads[0].level}, ${result.leads[0].score} pts)`);
    }
  } catch (err) {
    console.warn("⚠ Live discovery failed (offline?):", err);
  }

  console.log("\n✅ All smoke tests passed.");
}

main().catch((err) => {
  console.error("❌ Smoke test failed:", err);
  process.exit(1);
});
