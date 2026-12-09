/**
 * Reset completo via CLI. Mesma lógica do trigger "formatação geral".
 * Uso: npx tsx scripts/reset-all.ts
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { resetAll } from "../lib/admin/reset";

(async () => {
  console.log("⚠️  RESET TOTAL — apaga DB + Discord. Continuando em 3s...");
  await new Promise((r) => setTimeout(r, 3000));
  const report = await resetAll();
  console.log(`\n✅ Reset completo.`);
  console.log(`  • ${report.tablesCleared.length} tabelas zeradas: ${report.tablesCleared.join(", ")}`);
  console.log(`  • ${report.discordMessagesDeleted} msg apagadas no Discord`);
  if (report.errors.length > 0) {
    console.log(`  ⚠️ erros:\n    - ${report.errors.join("\n    - ")}`);
  }
  process.exit(0);
})();
