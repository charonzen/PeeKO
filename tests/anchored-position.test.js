import test from 'node:test';
import assert from 'node:assert/strict';
import { anchoredPosition } from '../src/ui/anchored-position.js';

const spacing = { gap:8, insetInline:16, insetBlock:8 };
const viewport = { innerWidth:720, innerHeight:620 };
const surface = { offsetWidth:200, offsetHeight:160 };

test('工具提示靠近顶部向下翻转，右侧留出统一间距', () => {
  const rect = { left:675, top:20, right:711, bottom:56, width:36 };
  assert.deepEqual(anchoredPosition(rect, surface, viewport, spacing), {
    left:504, top:64, availableHeight:548
  });
});

test('菜单靠近底部向上翻转，空间不足时可用高度限制滚动区域', () => {
  const rect = { left:22, top:440, right:58, bottom:476, width:36 };
  const options = { preferAbove:false, align:'end', constrainHeight:true };
  assert.deepEqual(anchoredPosition(rect, surface, viewport, spacing, options), {
    left:16, top:272, availableHeight:424
  });
  assert.deepEqual(anchoredPosition(rect, { ...surface, offsetHeight:500 }, viewport, spacing, options), {
    left:16, top:8, availableHeight:424
  });
});

test('侧向提示与按钮垂直居中，留在抽屉标题栏内', () => {
  const position = anchoredPosition(
    { left:900, top:12, right:936, bottom:48, width:36, height:36 },
    { offsetWidth:76, offsetHeight:32 },
    { innerWidth:960, innerHeight:720 },
    { gap:8, insetInline:16, insetBlock:8 },
    { side:'left' }
  );
  assert.deepEqual(position, { left:816, top:14 });
});
