/**
 * Every square photo (product cards, category tiles, store previews, the product gallery, avatars) gets its square
 * shape from its own `aspect-ratio`, with `height: auto`. Never `height: 100%` (`size-full`, `h-full`) of a square box:
 * Safari 17 (still on many iPhones and Macs) then sizes CSS grid rows wrongly once the loading placeholders are
 * replaced, and the next row or section is drawn on top of the photos. photo.test.ts keeps it that way.
 */
export const SQUARE_PHOTO = "block aspect-square h-auto w-full object-cover";
