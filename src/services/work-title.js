export const editionPattern = /特别篇|特別篇|特別編|番外|总集篇|總集篇|剧场版|劇場版|真人版|电影版|電影版|重制版|重製版|导演剪辑版|導演剪輯版/u;

export function workKey(title) {
  return String(title || '').normalize('NFKC').toLowerCase()
    .replace(/[\u200b-\u200f\ufeff]/gu, '')
    // Remove only recognized resource metadata; keep years, seasons and sequel numbers.
    .replace(/\[\s*(?:剧情|犯罪|悬疑|动作|喜剧|爱情|科幻|惊悚|恐怖|冒险|奇幻|律政|历史|战争|动画|家庭|纪录片)(?:\s*[/、,，]\s*(?:剧情|犯罪|悬疑|动作|喜剧|爱情|科幻|惊悚|恐怖|冒险|奇幻|律政|历史|战争|动画|家庭|纪录片))*\s*\]/gu, ' ')
    .replace(/(?:\s*(?:(?:(?:更新|更)\s*(?:至|到)?\s*)?第\s*\d+\s*(?:[-—~至到]\s*\d+)?\s*[集话話期]|(?:480|720|1080|2160)p|[248]k|内嵌|內嵌|内封|內封|外挂|外掛|中英双语字幕|中英雙語字幕|中英字幕|中文字幕|简繁字幕|简体字幕|繁体字幕|中字|双语字幕|雙語字幕|字幕|[\/|→←↗➜·]))+\s*$/gu, '')
    .replace(/\s*(?:[（(【\[]\s*)?(?:全\s*\d+\s*[集话話期]|(?:更新|更)\s*(?:至|到)?\s*(?:第\s*)?\d+\s*(?:[集话話期])?|已完结|已完結|完结|完結|全集)(?:\s*[)）】\]])?\s*$/u, '')
    .replace(/[\s·・:：,，.。!！?？\-—_《》「」『』()[\]（）]/gu, '')
    .trim();
}

export function seasonNumber(label) {
  if (!label) return undefined;
  if (/^\d+$/u.test(label)) return Number(label) || undefined;
  const digits = '零一二三四五六七八九';
  const digit = value => /^[两兩]$/u.test(value) ? 2 : value.length === 1 && digits.includes(value) ? digits.indexOf(value) : undefined;
  const [tens, ones] = label.split('十');
  if (ones === undefined) return digit(tens);
  const high = tens ? digit(tens) : 1;
  const low = ones ? digit(ones) : 0;
  return high === undefined || low === undefined ? undefined : high * 10 + low;
}
