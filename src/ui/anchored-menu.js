import { anchoredPosition, anchoredSpacing } from './anchored-position.js';
import { enterMenu } from './menu-motion.js';

export function showAnchoredMenu(menu, trigger, { align = 'end', constrainHeight = false, heightLimit = '' } = {}) {
  const doc = menu.ownerDocument;
  const view = doc.defaultView;
  if (heightLimit) menu.style.removeProperty(heightLimit);
  doc.body.append(menu);
  const spacing = anchoredSpacing(view.getComputedStyle?.(menu));
  const { left, top, availableHeight } = anchoredPosition(trigger.getBoundingClientRect(), menu, view, spacing, {
    preferAbove:false, align, constrainHeight,
  });
  Object.assign(menu.style, { left:`${left}px`, top:`${top}px` });
  if (heightLimit) menu.style.setProperty(heightLimit, `${availableHeight}px`);
  else if (constrainHeight) menu.style.maxHeight = `${availableHeight}px`;
  enterMenu(menu, trigger, { align });
}
