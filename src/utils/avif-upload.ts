// Some system pickers return an empty MIME type for files ending in .jpg.avif.
export function imageUploadType(file: File): string {
  if (/\.avif$/i.test(file.name) && (!file.type || file.type === 'application/octet-stream')) return 'image/avif';
  return file.type;
}

export function normalizeImageType(file: File): File {
  const type = imageUploadType(file);
  return type === file.type ? file : new File([file], file.name, { type, lastModified: file.lastModified });
}

// AI and logo services verify decoded image content. Export a real raster with matching MIME and suffix.
export async function convertAvif(file: File, maxPixels?: number): Promise<File> {
  const image = await createImageBitmap(file).catch(() => { throw new Error('无法解码 AVIF 图片，请检查文件或更新浏览器'); });
  try {
    if (maxPixels && image.width * image.height > maxPixels) throw new Error('图片不能超过 2000 万像素');
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器无法转换 AVIF 图片');
    context.drawImage(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      value => value ? resolve(value) : reject(new Error('AVIF 图片转换失败')), 'image/webp', 0.94
    ));
    const suffix = blob.type === 'image/webp' ? '.webp' : '.png';
    return new File([blob], file.name.replace(/(?:\.jpe?g)?\.avif$/i, '') + suffix, { type: blob.type, lastModified: file.lastModified });
  } finally {
    image.close();
  }
}
