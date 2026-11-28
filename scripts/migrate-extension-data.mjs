import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { readExtensionLogState } from './read-leveldb-log.mjs';

const database = path.join(os.homedir(), 'Library/Application Support/app.checko.desktop/checko.sqlite3');
const store = path.join(os.homedir(), 'Library/Application Support/Google/Chrome/Default/Local Extension Settings/ccmhjpedgamhbhfdijlimchnmgomdbia');
const count = Number(execFileSync('/usr/bin/sqlite3', ['-readonly', database, 'SELECT COUNT(*) FROM subscriptions'], { encoding: 'utf8' }).trim());
if (count) throw new Error('桌面端已有订阅，停止自动迁移以避免覆盖');
const source = readExtensionLogState(store);
const oldMeta = execFileSync('/usr/bin/sqlite3', ['-readonly', database, "SELECT value FROM preferences WHERE key='watcherState'"], { encoding: 'utf8' }).trim();
const meta = { ...(oldMeta ? JSON.parse(oldMeta) : {}), schemaVersion: 1, contentRangeDays: source.contentRangeDays || 60,
  refreshIntervalHours: source.refreshIntervalHours || 6, lastRefreshAt: source.lastRefreshAt || null,
  migrationNotice: `已从插件恢复 ${source.accounts.length} 个真实订阅账号，请在桌面端登录微博后刷新。` };
const quote = value => `'${String(value).replaceAll("'", "''")}'`;
const statements = source.accounts.map(account => `INSERT INTO subscriptions(uid,data) VALUES (${quote(account.uid)},${quote(JSON.stringify({ ...account, collectionVersion: 0 }))});`);
const uids = new Set(source.accounts.map(account => String(account.uid)));
const posts = source.posts.filter(post => uids.has(String(post.accountUid)));
for (const post of posts) statements.push(`INSERT OR REPLACE INTO collected_posts(id,account_uid,data) VALUES (${quote(post.id)},${quote(post.accountUid)},${quote(JSON.stringify(post))});`);
statements.push(`UPDATE preferences SET value=${quote(JSON.stringify(meta))} WHERE key='watcherState';`);
const result = spawnSync('/usr/bin/sqlite3', [database], { input: `BEGIN IMMEDIATE;${statements.join('\n')}COMMIT;`, encoding: 'utf8' });
if (result.status !== 0) throw new Error(result.stderr || '迁移失败');
console.log(`Recovered ${source.accounts.length} subscriptions and ${posts.length} posts; original database preserved.`);
