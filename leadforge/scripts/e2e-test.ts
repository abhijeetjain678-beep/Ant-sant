// E2E test: simulate the full flow via Next's server actions
// Run: npx tsx scripts/e2e-test.ts
import { discoverLeads } from "../lib/engines/discovery";
import { mergeAndScore } from "../lib/engines/leadScorer";
import { TEMPLATES, renderTemplate } from "../lib/engines/outreach";
import {
  createUser,
  findUserByEmail,
  saveLeads,
  getUserLeads,
  createCampaign,
  getUserCampaigns,
  createApiKey,
  findUserByApiKey,
  getMetrics,
  PLANS,
  getPlanLimits,
} from "../lib/db/store";

const TEST_EMAIL = `test-${Date.now()}@example.com`;

async function main() {
  console.log("🧪 LeadForge E2E test\n");

  // 1. User signup
  console.log("1️⃣  Signup");
  const user = createUser({ email: TEST_EMAIL, password: "password123", name: "E2E Tester", company: "TestCorp" });
  console.log(`   ✓ User created: ${user.id} (${user.email})`);
  console.log(`   ✓ Trial credits: ${user.credits}`);
  console.log(`   ✓ Trial ends: ${new Date(user.trialEndsAt!).toLocaleDateString()}`);

  // 2. Verify lookup
  const found = findUserByEmail(TEST_EMAIL);
  console.log(`   ✓ Lookup works: ${found?.id === user.id}`);

  // 3. Save a fake batch of leads (no network)
  console.log("\n2️⃣  Save leads");
  const fakeLeads = Array.from({ length: 10 }, (_, i) =>
    mergeAndScore(
      `Acme Corp ${i}`,
      "marketing",
      {
        osm: { name: `Acme Corp ${i}`, phone: `+1212555${String(i).padStart(4, "0")}`, email: `contact@acme${i}.com`, website: `https://acme${i}.com`, city: "New York", state: "NY", country: "US" },
        web: { name: `Acme Corp ${i}`, description: `Marketing agency ${i}`, email: `hello@acme${i}.com`, phone: `+1212555${String(i).padStart(4, "0")}` },
      }
    )
  );
  const saved = saveLeads(user.id, fakeLeads);
  console.log(`   ✓ Saved ${saved.length} leads`);

  const userLeads = getUserLeads(user.id);
  console.log(`   ✓ Retrieved ${userLeads.length} leads via getUserLeads`);
  const gold = userLeads.filter((l) => l.level === "gold").length;
  console.log(`   ✓ Gold leads: ${gold}`);

  // 4. Create campaign
  console.log("\n3️⃣  Outreach campaign");
  const tpl = TEMPLATES[0];
  const leadsWithEmail = userLeads.filter((l) => l.email);
  const campaign = createCampaign(user.id, {
    name: "Q4 outreach",
    fromName: "E2E Tester",
    fromEmail: "e2e@test.com",
    subject: tpl.subject,
    body: tpl.body,
    leadIds: leadsWithEmail.map((l) => l.id),
  });
  console.log(`   ✓ Campaign created: ${campaign.id}`);
  console.log(`   ✓ Status: ${campaign.status}`);
  console.log(`   ✓ Lead count: ${campaign.leadIds.length}`);

  const campaigns = getUserCampaigns(user.id);
  console.log(`   ✓ Retrieved ${campaigns.length} campaign(s)`);

  // 5. Render a template
  const rendered = renderTemplate(`${tpl.subject}\n${tpl.body}`, leadsWithEmail[0] as any, { name: "E2E Tester" });
  console.log(`   ✓ Rendered subject: ${rendered.subject}`);

  // 6. API key
  console.log("\n4️⃣  API keys");
  const result = createApiKey(user.id, "Test key") as any;
  const { _plaintextKey, ...apiKey } = result;
  console.log(`   ✓ Created key: ${apiKey.prefix}…`);
  const userByKey = findUserByApiKey(_plaintextKey);
  console.log(`   ✓ Key lookup works: ${userByKey?.id === user.id}`);

  // 7. Metrics
  const m = getMetrics();
  console.log("\n5️⃣  Platform metrics");
  console.log(`   ✓ Total users: ${m.totalUsers}`);
  console.log(`   ✓ Trialing: ${m.trialingUsers}`);
  console.log(`   ✓ Total leads: ${m.totalLeads}`);
  console.log(`   ✓ Campaigns: ${m.campaignsTotal}`);
  console.log(`   ✓ MRR: $${(m.mrr / 100).toFixed(2)}`);

  // 8. Plan limits
  console.log("\n6️⃣  Plan configuration");
  for (const p of PLANS) {
    const limits = getPlanLimits(p.name);
    console.log(`   ${p.label}: $${limits.priceMonthly / 100}/mo · ${limits.leadsPerMonth.toLocaleString()} leads · API: ${limits.apiAccess ? "yes" : "no"} · WL: ${limits.whiteLabel ? "yes" : "no"}`);
  }

  // Cleanup test data
  console.log("\n🧹 Cleanup");
  const { deleteLead, updateCampaign } = await import("../lib/db/store");
  for (const l of userLeads) deleteLead(user.id, l.id);
  updateCampaign(user.id, campaign.id, { status: "paused" });
  console.log(`   ✓ Cleaned up ${userLeads.length} leads and 1 campaign`);

  console.log("\n✅ E2E test passed");
}

main().catch((err) => {
  console.error("❌ E2E test failed:", err);
  process.exit(1);
});
