import { AlignmentType } from "docx";

export interface DocxReferenceItem {
  authors?: string[];
  year?: number | null;
  title?: string;
  journal?: string;
  doi?: string;
  url?: string;
}

export type LogoFetcher = (
  url?: string | null
) => Promise<{ data: ArrayBuffer; type: "png" | "jpg" } | null>;

export interface BuildDocxOptions {
  fetchLogo?: LogoFetcher;
}

export type DocxAlign = (typeof AlignmentType)[keyof typeof AlignmentType];

const CM_TO_TWIP = 567;

export function cmToTwip(cm: number): number {
  return Math.round(cm * CM_TO_TWIP);
}

export function ptToHalfPt(pt: number): number {
  return Math.round(pt * 2);
}

export function spacingToLineValue(spacing: number): number {
  return Math.round(spacing * 240);
}

export async function fetchLogoBuffer(
  url?: string | null
): Promise<{ data: ArrayBuffer; type: "png" | "jpg" } | null> {
  if (!url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const contentType = (
      response.headers.get("content-type") || ""
    ).toLowerCase();
    const data = await response.arrayBuffer();
    const bytes = new Uint8Array(data.slice(0, 4));
    const isPng =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47;
    const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (
      !isPng &&
      !isJpg &&
      !contentType.includes("image/png") &&
      !contentType.includes("image/jpeg") &&
      !contentType.includes("image/jpg")
    ) {
      return null;
    }
    const type: "png" | "jpg" =
      isJpg ||
      (!isPng && (contentType.includes("jpeg") || contentType.includes("jpg")))
        ? "jpg"
        : "png";
    return { data, type };
  } catch {
    return null;
  }
}

export function alignOf(
  align: string | undefined,
  fallback: DocxAlign
): DocxAlign {
  if (align === "center") return AlignmentType.CENTER;
  if (align === "right") return AlignmentType.RIGHT;
  if (align === "left") return AlignmentType.LEFT;
  if (align === "justify") return AlignmentType.JUSTIFIED;
  return fallback;
}

export function landscapePageSize(
  landscape: boolean,
  width: number,
  height: number
): { width: number; height: number } {
  return landscape ? { width: height, height: width } : { width, height };
}
