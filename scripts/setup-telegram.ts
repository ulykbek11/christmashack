import { readFileSync } from "node:fs";
import { setupTelegram } from "../server/telegram-setup.js";

function loadEnvFile() {
  try {
    const text = readFileSync(".env", "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq < 1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    // Environment may already be exported.
  }
}

loadEnvFile();

const result = await setupTelegram();
console.log(`Webhook установлен для @${result.username}`);
console.log(result.webhook);
