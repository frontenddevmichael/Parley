const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function importKey(rawKeyBase64: string): Promise<CryptoKey> {
  const raw = fromBase64(rawKeyBase64);
  if (raw.length !== 32) {
    throw new Error("ENCRYPTION_KEY must be 32 bytes, base64 encoded");
  }
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export type EncryptedPayload = { ciphertext: string; iv: string };

export async function encrypt(plaintext: string, keyBase64?: string): Promise<EncryptedPayload> {
  const keyValue = keyBase64 ?? process.env.ENCRYPTION_KEY;
  if (!keyValue) throw new Error("ENCRYPTION_KEY is not set");
  const key = await importKey(keyValue);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(plaintext));
  return { ciphertext: toBase64(new Uint8Array(encrypted)), iv: toBase64(iv) };
}

export async function decrypt(payload: EncryptedPayload, keyBase64?: string): Promise<string> {
  const keyValue = keyBase64 ?? process.env.ENCRYPTION_KEY;
  if (!keyValue) throw new Error("ENCRYPTION_KEY is not set");
  const key = await importKey(keyValue);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(payload.iv) },
    key,
    fromBase64(payload.ciphertext),
  );
  return decoder.decode(decrypted);
}
