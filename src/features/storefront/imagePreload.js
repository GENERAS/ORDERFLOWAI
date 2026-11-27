const preloadedUrls = new Set();

export function preloadStorefrontImages(urls, { priority = false } = {}) {
  if (typeof document === 'undefined') return;

  for (const url of urls) {
    if (!url || preloadedUrls.has(url)) continue;
    preloadedUrls.add(url);

    if (priority) {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'image';
      link.href = url;
      link.setAttribute('fetchpriority', 'high');
      document.head.appendChild(link);
      continue;
    }

    const image = new Image();
    image.decoding = 'async';
    image.src = url;
  }
}
