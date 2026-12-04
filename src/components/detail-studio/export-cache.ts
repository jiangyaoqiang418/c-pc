// Bump the renderer version when changes affect exported pixels.
export async function pageFingerprint(page: Api.DetailStudio.Page): Promise<string> {
  const { exportAsset: _asset, id: _id, sourceScreen: _screen, ...visual } = page;
  const input = { ...visual, nodes: visual.nodes.map(({ id: _nodeId, locked: _locked, ...node }) => node) };
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('detail-render-v1:' + JSON.stringify(input)));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

export function fullPageImage(page: Api.DetailStudio.Page): string | undefined {
  const node = page.nodes[0];
  if (page.nodes.length !== 1 || node.type !== 'image' || !node.src ||
      node.x !== 0 || node.y !== 0 || node.width !== page.width || node.height !== page.height ||
      node.rotation || node.edgeFade || node.cropX || node.cropY ||
      (node.cropWidth !== undefined && node.cropWidth !== 1) ||
      (node.cropHeight !== undefined && node.cropHeight !== 1)) return;
  return node.src;
}

// Do not reuse transparent or differently proportioned originals: that would lose
// the canvas background or change its dimensions in rich-text consumers.
export async function canReuseOriginal(src: string, page: Api.DetailStudio.Page): Promise<boolean> {
  const image = new Image(); image.crossOrigin = 'anonymous'; image.src = src;
  await image.decode();
  if (Math.abs(image.naturalWidth / image.naturalHeight - page.width / page.height) > 0.0001) return false;
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  try {
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return false;
    return true;
  } finally { canvas.width = canvas.height = 0; }
}
