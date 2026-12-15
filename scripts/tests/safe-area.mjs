// Simulated iPhone insets for WebKit runs: env() is 0 in a desktop browser, so the
// app's own override variables (--u2-sat / --u2-sab) and the nav's resting place are
// set instead. Returns the nav's top so a caller can prove the inset really applied.
export async function insets(page, top, bottom) {
  await page.addStyleTag({ content: `html.u2{--u2-sat:${top}px;--u2-sab:${bottom}px} nav.modes{bottom:calc(var(--s2, 8px) + ${bottom}px) !important}` });
  await page.evaluate(() => window.VxShell && VxShell.measure());
  await page.waitForTimeout(250);
  return page.evaluate(() => Math.round(document.querySelector('nav.modes').getBoundingClientRect().top));
}
