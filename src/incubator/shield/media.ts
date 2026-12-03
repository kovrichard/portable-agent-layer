import { type Assets, ShieldError } from "./client";

export type ImageFormat = "png" | "jpg" | "jpeg";

export type Media =
  | { kind: "image"; format: ImageFormat; base64: string }
  | { kind: "pdf"; base64: string };

/** Which media a caller lets the shield screen; text is always screened, media only when switched on. */
export type MediaOptions = { images?: boolean; pdfs?: boolean };

export type ScreenInput = string | Media;

const IMAGE_REFERENCE = "screened-image";

export function mediaAllowed(input: ScreenInput, media: MediaOptions = {}): boolean {
  if (typeof input === "string") return true;

  return input.kind === "image" ? media.images === true : media.pdfs === true;
}

/** The state's content value and the assets it references. */
export function contentOf(
  input: ScreenInput,
  media: MediaOptions = {}
): { content: string; assets?: Assets } {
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
        data_base64: input.base64,
      },
    },
  };
}
