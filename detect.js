// Sem IA - AI Image Flagger: metadata signature detection (shared by the service worker and Node tests).
(function (root) {
  const LIMIT = 512 * 1024;

  function latin1(bytes) {
    let s = "";
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CH, bytes.length)));
    }
    return s;
  }
  function utf8(bytes) {
    try { return new TextDecoder("utf-8", { fatal: false }).decode(bytes); } catch (e) { return latin1(bytes); }
  }
  async function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") return "";
    for (const fmt of ["deflate", "deflate-raw"]) {
      try {
        const ds = new DecompressionStream(fmt);
        const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
        return latin1(new Uint8Array(buf));
      } catch (e) { /* try next */ }
    }
    return "";
  }

  // Collect metadata text regions. Falls back to the whole buffer for unknown formats.
  async function collectMetadata(bytes) {
    const parts = [];
    const isPng = bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const isJpg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8;
    const isWebp = bytes.length > 12 && latin1(bytes.subarray(0, 4)) === "RIFF" && latin1(bytes.subarray(8, 12)) === "WEBP";
    const pngText = []; // {key, value}

    if (isPng) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let p = 8;
      while (p + 8 <= bytes.length) {
        const len = dv.getUint32(p);
        const type = latin1(bytes.subarray(p + 4, p + 8));
        const start = p + 8;
        const end = Math.min(start + len, bytes.length);
        const data = bytes.subarray(start, end);
        if (type === "tEXt") {
          const s = latin1(data); const z = s.indexOf("\0");
          if (z >= 0) pngText.push({ key: s.slice(0, z), value: s.slice(z + 1) });
          parts.push(s.replace(/\0/g, " "));
        } else if (type === "zTXt") {
          const s = latin1(data); const z = s.indexOf("\0");
          const key = z >= 0 ? s.slice(0, z) : s;
          const val = z >= 0 ? await inflate(data.subarray(z + 2)) : "";
          pngText.push({ key, value: val });
          parts.push(key + " " + val);
        } else if (type === "iTXt") {
          const s = latin1(data); const z = s.indexOf("\0");
          const key = z >= 0 ? s.slice(0, z) : s;
          let val = "";
          if (z >= 0) {
            const flag = data[z + 1];
            let q = z + 3; // skip flag + method
            for (let n = 0; n < 2; n++) { const nz = latin1(data.subarray(q)).indexOf("\0"); if (nz < 0) { q = data.length; break; } q += nz + 1; }
            const body = data.subarray(q);
            val = flag === 1 ? await inflate(body) : utf8(body);
          }
          pngText.push({ key, value: val });
          parts.push(key + " " + val);
        } else if (type === "eXIf" || type === "caBX" || type === "iCCP") {
          parts.push(latin1(data));
          if (type === "iCCP") parts.push(await inflate(data.subarray(latin1(data).indexOf("\0") + 2)));
        }
        if (type === "IDAT" || type === "IEND") break;
        p = end + 4;
        if (end < start + len) break; // truncated
      }
      return { text: parts.join("\n"), pngText, format: "png" };
    }

    if (isJpg) {
      let p = 2;
      while (p + 4 <= bytes.length) {
        if (bytes[p] !== 0xff) { p++; continue; }
        const m = bytes[p + 1];
        if (m === 0xff) { p++; continue; }
        if (m === 0xda || m === 0xd9) break; // start of scan / end
        if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
        const len = (bytes[p + 2] << 8) | bytes[p + 3];
        const data = bytes.subarray(p + 4, Math.min(p + 2 + len, bytes.length));
        if ((m >= 0xe0 && m <= 0xef) || m === 0xfe) parts.push(latin1(data)); // APPn + COM
        p += 2 + len;
      }
      return { text: parts.join("\n"), pngText, format: "jpeg" };
    }

    if (isWebp) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let p = 12;
      while (p + 8 <= bytes.length) {
        const type = latin1(bytes.subarray(p, p + 4));
        const len = dv.getUint32(p + 4, true);
        const data = bytes.subarray(p + 8, Math.min(p + 8 + len, bytes.length));
        if (type === "EXIF" || type === "XMP " || type === "C2PA") parts.push(latin1(data));
        p += 8 + len + (len & 1);
      }
      return { text: parts.join("\n"), pngText, format: "webp" };
    }

    return { text: latin1(bytes), pngText, format: "other" };
  }

  const GENERATORS = [
    [/midjourney/i, "Midjourney"],
    [/dall[\-\u00b7\u2022\s]?e\b/i, "DALL-E"],
    [/openai/i, "OpenAI"],
    [/stable[\s\-_]?diffusion/i, "Stable Diffusion"],
    [/novelai/i, "NovelAI"],
    [/adobe\s*firefly|firefly/i, "Adobe Firefly"],
    [/google\s*imagen|\bimagen\s*\d/i, "Imagen"],
    [/made with google ai/i, "Made with Google AI"],
    [/synthid/i, "SynthID"],
    [/comfyui/i, "ComfyUI"],
    [/invokeai/i, "InvokeAI"],
    [/automatic1111|stable-diffusion-webui/i, "Stable Diffusion WebUI"],
    [/leonardo[\s.]?ai/i, "Leonardo AI"],
    [/ideogram/i, "Ideogram"],
    [/grok|flux\.1/i, null], // ignored below (kept out on purpose)
  ].filter((g) => g[1]);

  async function detectAI(input) {
    let bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length > LIMIT) bytes = bytes.subarray(0, LIMIT);
    const reasons = [];
    const { text, pngText } = await collectMetadata(bytes);
    const whole = latin1(bytes);

    // C2PA / JUMBF: a manifest alone is not proof of AI (cameras also sign photos),
    // so only flag it when it declares generative origin or names a known generator.
    const hasJumb = whole.includes("jumb") && whole.includes("c2pa");
    if (hasJumb && /c2pa\.ai_generative|trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia/i.test(whole)) {
      reasons.push("C2PA manifest declares AI generation");
    }
    // Include C2PA boxes (e.g. JPEG APP11) that the metadata scan already captured.

    // XMP / IPTC DigitalSourceType
    if (/DigitalSourceType[^]{0,80}?(compositeWithTrainedAlgorithmicMedia|trainedAlgorithmicMedia|compositeSynthetic|algorithmicMedia)/i.test(text)) {
      reasons.push("XMP DigitalSourceType: trainedAlgorithmicMedia");
    }

    // PNG text chunks
    for (const { key, value } of pngText) {
      const k = key.trim().toLowerCase();
      if (k === "parameters" && /(steps|sampler|seed|cfg scale|model)/i.test(value)) reasons.push("PNG parameters chunk (Stable Diffusion)");
      else if (k === "parameters") reasons.push("PNG parameters chunk (Stable Diffusion)");
      else if (k === "prompt" && /class_type|inputs|sampler/i.test(value)) reasons.push("PNG prompt chunk (ComfyUI)");
      else if (k === "workflow" && /nodes|class_type|links/i.test(value)) reasons.push("PNG workflow chunk (ComfyUI)");
      else if (key.trim() === "Dream" || k === "sd-metadata") reasons.push("PNG " + key.trim() + " chunk (InvokeAI)");
      else if (k === "software" && /novelai/i.test(value)) reasons.push("PNG Software: NovelAI");
      else if (k === "comment" && /novelai/i.test(value)) reasons.push("PNG Comment: NovelAI");
      else if (k === "description" && /novelai/i.test(value)) reasons.push("PNG Description: NovelAI");
    }

    // EXIF/XMP generator strings in metadata
    for (const [re, name] of GENERATORS) {
      if (re.test(text)) { reasons.push("Metadata mentions " + name); break; }
    }

    const uniq = [...new Set(reasons)];
    return { ai: uniq.length > 0, reasons: uniq };
  }

  root.SemIADetect = { detectAI, LIMIT };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SemIADetect;
})(typeof globalThis !== "undefined" ? globalThis : self);
