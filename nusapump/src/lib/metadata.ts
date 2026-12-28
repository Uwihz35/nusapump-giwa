export type TokenMetadata = {
  name?: string;
  symbol?: string;
  description?: string;
  image?: string;
};

export function encodeMetadataUri(metadata: TokenMetadata): string {
  return `data:application/json,${encodeURIComponent(JSON.stringify(metadata))}`;
}

export function parseMetadataUri(uri: string | null | undefined): TokenMetadata {
  if (!uri) return {};
  try {
    if (uri.startsWith("data:application/json,")) {
      const payload = uri.slice("data:application/json,".length);
      return JSON.parse(decodeURIComponent(payload)) as TokenMetadata;
    }
    if (uri.startsWith("data:application/json;base64,")) {
      const payload = uri.slice("data:application/json;base64,".length);
      return JSON.parse(atob(payload)) as TokenMetadata;
    }
  } catch {
    return {};
  }
  return {};
}

export async function resolveMetadata(uri: string | null | undefined): Promise<TokenMetadata> {
  const inline = parseMetadataUri(uri);
  if (inline.name || inline.symbol || inline.image) return inline;
  if (!uri || (!uri.startsWith("https://") && !uri.startsWith("http://"))) return inline;
  try {
    const response = await fetch(uri, { signal: AbortSignal.timeout(6_000) });
    if (!response.ok) return inline;
    const json = (await response.json()) as TokenMetadata;
    return json ?? inline;
  } catch {
    return inline;
  }
}
