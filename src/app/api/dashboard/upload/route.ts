import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { checkRateLimit } from "@/lib/rate-limit";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_SIZE_BYTES = 2 * 1024 * 1024; // 2MB

function matchesImageMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 24) return false;
  if (mime === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
      && buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9;
  }
  if (mime === "image/png") {
    return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      && buf.subarray(-8).equals(Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]));
  }
  if (mime === "image/webp") {
    return (
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP" &&
      buf.readUInt32LE(4) === buf.length - 8
    );
  }
  return false;
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { supabase, business } = ctx;
  const rateLimit = await checkRateLimit(`business-uploads:${business.id}`, 20, 60 * 60_000);
  if (rateLimit === "limited") return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "Retry-After": "3600" } });
  if (rateLimit === "unavailable") return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60" } });

  const declaredLength = request.headers.get("content-length");
  // Content-Length is optional for some HTTP/2/streaming clients. When
  // supplied, reject oversized requests before parsing; file.size is checked
  // again after multipart parsing and the platform also caps request bodies.
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) {
      return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
    }
    if (length > MAX_SIZE_BYTES + 64 * 1024) {
      return NextResponse.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
    }
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  const requestedFolder = formData?.get("folder");
  const folder = requestedFolder === "logos" || requestedFolder === "covers" ? requestedFolder : "staff-avatars";

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  if (!ALLOWED_MIME_TYPES.has(file.type) || file.size === 0 || file.size > MAX_SIZE_BYTES) {
    return NextResponse.json({ error: "INVALID_FILE" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!matchesImageMagicBytes(buffer, file.type)) {
    return NextResponse.json({ error: "INVALID_FILE" }, { status: 400 });
  }

  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${business.id}/${folder}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage
    .from("salon-assets")
    .upload(path, buffer, { contentType: file.type, upsert: false });

  if (error) {
    return NextResponse.json({ error: "UPLOAD_FAILED" }, { status: 500 });
  }

  const { data: publicUrlData } = supabase.storage
    .from("salon-assets")
    .getPublicUrl(path);

  return NextResponse.json({ url: publicUrlData.publicUrl }, { status: 201 });
}
