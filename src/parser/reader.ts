import { defaultExtractContent } from "./default"
import { extractPdfText } from "@/libs/pdf"

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d] // "%PDF-"

const isPdf = (response: Response, data: ArrayBuffer) => {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? ""
  if (contentType.includes("application/pdf")) {
    return true
  }
  const start = new Uint8Array(data, 0, Math.min(data.byteLength, PDF_SIGNATURE.length))
  return PDF_SIGNATURE.every((byte, i) => start[i] === byte)
}

export const extractReadabilityContent = async (
  url: string,
  isFinalUrlAllowed?: (finalUrl: string) => boolean
) => {
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      "Accept-Encoding": "gzip, deflate, br",
      Connection: "keep-alive",
      "Upgrade-Insecure-Requests": "1",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "none",
      "Sec-Fetch-User": "?1",
      "Cache-Control": "max-age=0"
    }
  })
  if (isFinalUrlAllowed && !isFinalUrlAllowed(response.url)) {
    throw new Error(`Redirect not allowed for ${url}`)
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}`)
  }

  const data = await response.arrayBuffer()
  if (isPdf(response, data)) {
    return extractPdfText(data)
  }

  // Same UTF-8 decoding that response.text() does.
  const html = new TextDecoder().decode(data)
  return defaultExtractContent(html, url)
}
