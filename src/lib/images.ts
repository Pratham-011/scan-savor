/**
 * Right-sized menu photos.
 *
 * Cloudinary resizes on the fly, so the menu asks for an image close to the size it is shown at instead of
 * downloading the full photo. Images hosted anywhere else are returned unchanged.
 */
const CLOUDINARY_UPLOAD = /^https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//;

// A first path segment such as "w_400,c_fill" means the URL is already transformed.
const ALREADY_TRANSFORMED =
  /^(?:(?:a|ac|af|ar|b|bo|br|c|co|d|dl|dn|dpr|du|e|eo|f|fl|fn|g|h|if|l|o|pg|q|r|so|t|u|vc|w|x|y|z)_[^/,]+)(?:,[^/]+)?\//;

const withTransform = (url: string, transform: string): string => {
  const prefix = url.match(CLOUDINARY_UPLOAD)?.[0];
  if (!prefix) return url;
  const rest = url.slice(prefix.length);
  // Leave signed, already transformed and vector URLs alone.
  if (rest.startsWith('s--') || ALREADY_TRANSFORMED.test(rest) || /\.svg(?:$|[?#])/i.test(rest)) return url;
  return `${prefix}${transform}/${rest}`;
};

/** Square crop for a box of `cssSize` px, sharp on 3x phone screens. */
export const thumbUrl = (url: string, cssSize: number): string => {
  const px = cssSize * 3;
  return withTransform(url, `c_fill,w_${px},h_${px},q_auto,f_auto`);
};

/** Keeps the photo's shape and never upscales it: for the details panel and full-screen view. */
export const fitUrl = (url: string, maxWidth: number): string =>
  withTransform(url, `c_limit,w_${maxWidth},q_auto,f_auto`);
