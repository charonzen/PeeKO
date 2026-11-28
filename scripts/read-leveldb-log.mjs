import fs from 'node:fs';
import path from 'node:path';

function crc32c(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0x82f63b78 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function logRecords(buffer) {
  const records = [];
  let fragments = [];
  for (let offset = 0; offset + 7 <= buffer.length;) {
    const blockEnd = Math.min((Math.floor(offset / 32768) + 1) * 32768, buffer.length);
    if (blockEnd - offset < 7) { offset = blockEnd; continue; }
    const length = buffer.readUInt16LE(offset + 4);
    const type = buffer[offset + 6];
    if (!type || offset + 7 + length > blockEnd) { offset = blockEnd; fragments = []; continue; }
    const data = buffer.subarray(offset + 7, offset + 7 + length);
    const crc = crc32c(buffer.subarray(offset + 6, offset + 7 + length));
    const masked = (((crc >>> 15) | (crc << 17)) + 0xa282ead8) >>> 0;
    if (masked !== buffer.readUInt32LE(offset)) throw new Error('LevelDB 日志校验失败，未导入数据');
    if (type === 1) { records.push(data); fragments = []; }
    else if (type === 2) fragments = [data];
    else if (type === 3 && fragments.length) fragments.push(data);
    else if (type === 4 && fragments.length) { fragments.push(data); records.push(Buffer.concat(fragments)); fragments = []; }
    offset += 7 + length;
  }
  return records;
}

export function readExtensionLogState(directory) {
  const values = new Map();
  for (const file of fs.readdirSync(directory).filter(file => /^\d+\.log$/.test(file))) {
    for (const record of logRecords(fs.readFileSync(path.join(directory, file)))) {
      if (record.length < 12) continue;
      const sequence = record.readBigUInt64LE(0);
      const count = record.readUInt32LE(8);
      let offset = 12;
      const length = () => {
        let value = 0, factor = 1;
        for (let i = 0; i < 5 && offset < record.length; i++) {
          const byte = record[offset++]; value += (byte & 127) * factor;
          if (byte < 128) return value;
          factor *= 128;
        }
        throw new Error('LevelDB 长度编码无效');
      };
      const field = () => { const size = length(); if (offset + size > record.length) throw new Error('LevelDB 记录不完整'); const value = record.subarray(offset, offset + size).toString('utf8'); offset += size; return value; };
      for (let i = 0; i < count; i++) {
        const tag = record[offset++];
        if (tag !== 0 && tag !== 1) throw new Error('LevelDB 记录类型无效');
        const key = field();
        const value = tag === 1 ? field() : null;
        const version = sequence + BigInt(i);
        if (!values.has(key) || values.get(key).version < version) values.set(key, { value, version });
      }
    }
  }
  const result = {};
  // Never copy browser authentication state or cookies into the desktop session.
  for (const key of ['accounts', 'posts', 'contentRangeDays', 'refreshIntervalHours', 'lastRefreshAt']) {
    const value = values.get(key)?.value;
    if (value !== undefined && value !== null) result[key] = JSON.parse(value);
  }
  if (!Array.isArray(result.accounts) || !Array.isArray(result.posts)) throw new Error('当前日志没有完整订阅快照，请使用插件导出数据，不能猜测账号来源');
  return result;
}
