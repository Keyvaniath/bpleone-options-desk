(() => {
  // Broken assets: images that failed to load, and same-origin resources (scripts, stylesheets, data files) that came
  // back 4xx/5xx. Cross-origin responses report status 0 without a Timing-Allow-Origin header, so they are skipped.
  const out = { badImages: [], badResources: [] };
  document.querySelectorAll('img').forEach(img => {
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) out.badImages.push(img.getAttribute('src').slice(0, 120));
  });
  performance.getEntriesByType('resource').forEach(e => {
    const st = e.responseStatus;
    if (typeof st === 'number' && st >= 400) out.badResources.push(st + ' ' + e.name.replace(location.origin, '').slice(0, 140));
  });
  out.n = out.badImages.length + out.badResources.length;
  return out;
})()
