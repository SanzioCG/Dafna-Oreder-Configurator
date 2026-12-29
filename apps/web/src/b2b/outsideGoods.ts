import { catalogExtension, type CustomGoods } from '@dafna/engine';
import type { GoodsLine } from './request';
import { sitePicture } from './siteGoods';

/** where the office writes the name, the photo and the price of a thing that is not in 1C */
export const OUTSIDE_URL = '/manager#tovarlar';

/** ADR-058: what the office added on "Tashqi tovarlar" and still offers, whatever the collection */
export const outsideGoods = (): CustomGoods[] =>
  (catalogExtension().goods ?? []).filter((g) => g.visible);

/** the line's entry in the catalogue, a hidden one too */
export const outsideOf = (l: GoodsLine): CustomGoods | undefined =>
  l.outside ? catalogExtension().goods?.find((g) => g.id === l.outside) : undefined;

/** a bought-in thing's picture as the offer keeps it: the shop's file name, or an address */
export const imageOf = (l: GoodsLine): string => l.site?.image || outsideOf(l)?.photoUrl || '';

export const isAddress = (image: string) => /^(https?|data):/.test(image);
/** where the browser finds it */
export const pictureUrl = (image: string, width: 256 | 828) =>
  isAddress(image) ? image : sitePicture(image, width);
