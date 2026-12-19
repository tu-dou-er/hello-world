import { readFile, writeFile, unlink } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const databaseId = process.env.D1_DATABASE_ID?.trim();

if (!databaseId) {
  console.error("缺少环境变量 D1_DATABASE_ID。请在 Cloudflare Workers Builds 的环境变量中填写已创建的 D1 数据库 ID。");
  process.exit(1);
}

// Cloudflare D1 database IDs are 32-character hexadecimal strings.
if (!/^[a-f0-9]{32}$/i.test(databaseId)) {
  console.error("D1_DATABASE_ID 格式不正确，应为 Cloudflare D1 数据库详情页中的 32 位 ID。");
  process.exit(1);
}

const sourceConfig = "wrangler.toml";
const deployConfig = ".wrangler.deploy.toml";
const original = await readFile(sourceConfig, "utf8");

if (!original.includes("__D1_DATABASE_ID__")) {
  console.error(`在 ${sourceConfig} 中找不到 __D1_DATABASE_ID__ 配置占位符。`);
  process.exit(1);
}

await writeFile(deployConfig, original.replaceAll("__D1_DATABASE_ID__", databaseId), "utf8");
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

function run(args) {
  const result = spawnSync(npx, ["wrangler", "--config", deployConfig, ...args], {
    stdio: "inherit",
    env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
  return result.status === 0;
}

try {
  console.log("正在将数据库迁移应用到远程 D1…");
  if (run(["d1", "migrations", "apply", "youku-startpage", "--remote"])) {
    console.log("数据库迁移完成，正在部署 Worker…");
    run(["deploy"]);
  }
} finally {
  await unlink(deployConfig).catch(() => {});
}
