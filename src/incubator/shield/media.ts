import { type Assets, ShieldError } from "./client";

export type ImageFormat = "png" | "jpg" | "jpeg";

export type Media =
  | { kind: "image"; format: ImageFormat; base64: string }
  | { kind: "pdf"; base64: string };

/** Which media a caller lets the shield screen; text is always screened, media only when switched on. */
export type MediaOptions = { images?: boolean; pdfs?: boolean };

export type ScreenInput = string | Media;

const IMAGE_REFERENCE = "screened-image";

// 2026-12-03: TypeSafe takes 280–1568 px per side and at most 2,458,624 pixels, and never resizes. https://docs.typesafe.ai/images.md
const MIN_SIDE = 280;
const MAX_SIDE = 1568;
const MAX_PIXELS = 2_458_624;

type Size = { width: number; height: number };

const fits = ({ width, height }: Size) =>
  Math.min(width, height) >= MIN_SIDE &&
  Math.max(width, height) <= MAX_SIDE &&
  width * height <= MAX_PIXELS;

/** The size TypeSafe accepts closest to the original, keeping its aspect ratio; null when it fits already or never can. */
export function fittedSize(original: Size): Size | null {
  if (fits(original)) return null;
  const { width, height } = original;
  const shrink = Math.min(
    MAX_SIDE / Math.max(width, height),
    Math.sqrt(MAX_PIXELS / (width * height)),
    1
  );
  const scale = Math.max(shrink, MIN_SIDE / Math.min(width, height));
  const size = { width: Math.round(width * scale), height: Math.round(height * scale) };

  return fits(size) ? size : null;
}

/** Shrink (or grow) an image to the sizes TypeSafe takes, in its own format. */
async function fitted(image: Extract<Media, { kind: "image" }>): Promise<string> {
  const source = new Bun.Image(Buffer.from(image.base64, "base64"));
  const size = fittedSize(await source.metadata());
  if (!size) return image.base64;
  const resized = source.resize(size.width, size.height);

  return Buffer.from(
    await (image.format === "png" ? resized.png() : resized.jpeg()).bytes()
  ).toString("base64");
}

export function mediaAllowed(input: ScreenInput, media: MediaOptions = {}): boolean {
  if (typeof input === "string") return true;

  return input.kind === "image" ? media.images === true : media.pdfs === true;
}

/** The state's content value and the assets it references. */
export async function contentOf(
  input: ScreenInput,
  media: MediaOptions = {}
): Promise<{ content: string; assets?: Assets }> {
  if (typeof input === "string") return { content: input };

  if (!mediaAllowed(input, media))
    throw new ShieldError(
      `${input.kind} screening is off: enable it in the media option`
    );

  if (input.kind === "pdf")
    throw new ShieldError("TypeSafe takes no PDF input yet, only PNG and JPEG images");

  return {
    content: IMAGE_REFERENCE,
    assets: {
      [IMAGE_REFERENCE]: {
        type: "image",
        format: input.format,
        data_base64: await fitted(input),
      },
    },
  };
}
