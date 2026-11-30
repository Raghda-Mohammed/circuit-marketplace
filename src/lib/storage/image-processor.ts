import { getCloudflareContext } from "@opennextjs/cloudflare";

const MAX_INPUT_PIXELS = 24_000_000;

function imageStream(data: Buffer): ReadableStream<Uint8Array> {
  const bytes = new Uint8Array(data);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

function isAnimated(data: Buffer, format: string): boolean {
  if (format === "image/png" || format === "png") {
    let offset = 8;

    while (offset + 12 <= data.length) {
      const length = data.readUInt32BE(offset);
      const type = data.toString("ascii", offset + 4, offset + 8);

      if (type === "acTL") return true;
      if (length > data.length - offset - 12) break;

      offset += 12 + length;
    }
  }

  if (format === "image/webp" || format === "webp") {
    let offset = 12;

    while (offset + 8 <= data.length) {
      const type = data.toString("ascii", offset, offset + 4);
      const length = data.readUInt32LE(offset + 4);
      const payload = offset + 8;

      if (type === "ANIM") return true;
      if (
        type === "VP8X" &&
        length >= 1 &&
        payload < data.length &&
        (data[payload] & 0x02) !== 0
      ) {
        return true;
      }

      if (length > data.length - payload) break;
      offset = payload + length + (length % 2);
    }
  }

  return false;
}

export async function processImageWithCloudflare(
  data: Buffer,
): Promise<Buffer> {
  const images = getCloudflareContext().env.IMAGES;

  if (!images) {
    throw new Error("Cloudflare Images binding is unavailable.");
  }

  const info = await images.info(imageStream(data));
  const format = info.format.toLowerCase();

  if (
    !["image/jpeg", "image/png", "image/webp", "jpeg", "png", "webp"].includes(
      format,
    ) ||
    !("width" in info) ||
    !("height" in info) ||
    info.width < 32 ||
    info.height < 32 ||
    info.width * info.height > MAX_INPUT_PIXELS ||
    isAnimated(data, format)
  ) {
    throw new Error("Unsupported or invalid image.");
  }

  const transformed = await images
    .input(imageStream(data))
    .transform({
      width: 1500,
      height: 1500,
      fit: "scale-down",
    })
    .output({
      format: "image/webp",
      quality: 85,
      anim: false,
    });

  return Buffer.from(await new Response(transformed.image()).arrayBuffer());
}
