import { readFile, writeFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceConfig = path.join(root, 'wrangler.toml');
const temporaryConfig = path.join(root, '.wrangler.deploy.toml');
const databaseId = process.env.D1_DATABASE_ID;

if (typeof databaseId !== 'string' || databaseId.length === 0 || databaseId.trim().length === 0) {
  console.error('缺少环境变量 D1_DATABASE_ID。请在 Cloudflare Workers Builds 环境变量中填写 startpage 数据库的完整 Database ID。');
  process.exit(1);
}
if (/[\r\n]/.test(databaseId)) {
  console.error('D1_DATABASE_ID 不能包含换行符，请重新复制完整的数据库 ID。');
  process.exit(1);
}

function runWrangler(args) {
  return new Promise((resolve, reject) => {
    const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const child = spawn(command, ['wrangler', ...args, '--config', temporaryConfig], {
      cwd: root,
      env: process.env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(signal ? `Wrangler 被信号 ${signal} 终止` : `Wrangler 执行失败，退出代码 ${code}`));
    });
  });
}

try {
  let config = await readFile(sourceConfig, 'utf8');
  if (!/^name\s*=\s*"hello-world"\s*$/m.test(config)) {
    throw new Error('wrangler.toml 中的 Worker name 必须设置为 hello-world。');
  }
  if (!/^database_name\s*=\s*"startpage"\s*$/m.test(config)) {
    throw new Error('wrangler.toml 中的 D1 database_name 必须设置为 startpage。');
  }
  if (!/^database_id\s*=\s*"[^"]*"\s*$/m.test(config)) {
    throw new Error('wrangler.toml 中找不到有效的 database_id 配置行。');
  }

  // JSON.stringify produces a correctly quoted TOML basic string for the supplied value.
  config = config.replace(/^database_id\s*=\s*"[^"]*"\s*$/m, `database_id = ${JSON.stringify(databaseId)}`);
  await writeFile(temporaryConfig, config, { encoding: 'utf8', mode: 0o600 });

  console.log('已读取 D1_DATABASE_ID，并生成临时 Wrangler 配置。');
  console.log('正在将 migrations 应用到远程 D1 数据库 startpage…');
  await runWrangler(['d1', 'migrations', 'apply', 'startpage', '--remote']);

  if (!process.argv.includes('--migrations-only')) {
    console.log('数据库迁移完成，正在部署 Worker hello-world…');
    await runWrangler(['deploy']);
    console.log('部署完成。');
  } else {
    console.log('数据库迁移完成。');
  }
} catch (error) {
  console.error(`部署失败：${error.message}`);
  process.exitCode = 1;
} finally {
  await rm(temporaryConfig, { force: true }).catch(() => {});
}
