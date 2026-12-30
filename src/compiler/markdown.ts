import { parseMetadataYaml } from "./yaml";

export function parseComponentMarkdown(bytes: Buffer, location: string) {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    throw Error(`BOM is not permitted in canonical frontmatter: ${location}`);
  }

  let text;

  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw Error(`Invalid UTF-8: ${location}`);
  }

  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);

  if (!match) {
    throw Error(`Frontmatter must start on line 1: ${location}`);
  }

  return {
    metadata: parseMetadataYaml(match[1], location),
    body: Buffer.from(
      bytes.subarray(Buffer.byteLength(text.slice(0, match[0].length), "utf8")),
    ),
  };
}
