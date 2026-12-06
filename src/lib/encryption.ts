/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Native Web Crypto API wrappers for secure End-to-End Encryption (E2EE)

/**
 * Encodes an ArrayBuffer as a base64 string.
 */
export function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Decodes a base64 string into an ArrayBuffer.
 */
export function base64ToBuffer(base64: string): ArrayBuffer {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Generates an asymmetric RSA-OAEP 2048-bit keypair for E2EE.
 */
export async function generateAsymmetricKeyPair(): Promise<CryptoKeyPair> {
  return await window.crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true, // extractable
    ["encrypt", "decrypt"]
  );
}

/**
 * Exports a public key to an exchangeable JWK (JSON Web Key) string.
 */
export async function exportPublicKey(key: CryptoKey): Promise<string> {
  const jwk = await window.crypto.subtle.exportKey("jwk", key);
  return JSON.stringify(jwk);
}

/**
 * Exports a private key to an exchangeable JWK string.
 */
export async function exportPrivateKey(key: CryptoKey): Promise<string> {
  const jwk = await window.crypto.subtle.exportKey("jwk", key);
  return JSON.stringify(jwk);
}

/**
 * Imports a public key from JWK string.
 */
export async function importPublicKey(jwkStr: string): Promise<CryptoKey> {
  const jwk = JSON.parse(jwkStr);
  return await window.crypto.subtle.importKey(
    "jwk",
    jwk,
    {
      name: "RSA-OAEP",
      hash: "SHA-256",
    },
    true,
    ["encrypt"]
  );
}

/**
 * Imports a private key from JWK string.
 */
export async function importPrivateKey(jwkStr: string): Promise<CryptoKey> {
  const jwk = JSON.parse(jwkStr);
  return await window.crypto.subtle.importKey(
    "jwk",
    jwk,
    {
      name: "RSA-OAEP",
      hash: "SHA-256",
    },
    true,
    ["decrypt"]
  );
}

/**
 * Derives a cryptographic key from a user password/pin and salt using PBKDF2.
 */
async function derivePassphraseKey(passphrase: string, saltBuffer: ArrayBuffer): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  return await window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBuffer,
      iterations: 100000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Encrypts a private key JWK string with a passphrase so it can be backed up.
 * Returns { encryptedPrivateKeyBase64, saltBase64 }
 */
export async function encryptPrivateKeyWithPassphrase(
  privateKeyJwk: string,
  passphrase: string
): Promise<{ encrypted: string; salt: string }> {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const derivedKey = await derivePassphraseKey(passphrase, salt.buffer);

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoder = new TextEncoder();
  const encryptedRaw = await window.crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv,
    },
    derivedKey,
    encoder.encode(privateKeyJwk)
  );

  // Combine IV and Ciphertext for transport/storage
  const combined = new Uint8Array(iv.length + encryptedRaw.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encryptedRaw), iv.length);

  return {
    encrypted: bufferToBase64(combined.buffer),
    salt: bufferToBase64(salt.buffer),
  };
}

/**
 * Decrypts a backed-up private key JWK string using a passphrase.
 */
export async function decryptPrivateKeyWithPassphrase(
  encryptedBase64: string,
  saltBase64: string,
  passphrase: string
): Promise<string> {
  const salt = base64ToBuffer(saltBase64);
  const combined = new Uint8Array(base64ToBuffer(encryptedBase64));

  // Extract IV (first 12 bytes) and ciphertext
  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);

  const derivedKey = await derivePassphraseKey(passphrase, salt);

  try {
    const decryptedRaw = await window.crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv,
      },
      derivedKey,
      ciphertext.buffer
    );

    const decoder = new TextDecoder();
    return decoder.decode(decryptedRaw);
  } catch (err) {
    throw new Error("Incorrect backup passphrase. Decryption failed.");
  }
}

/**
 * Encrypts content symmetrically and encrypts the key for each participant.
 */
export async function encryptMessage(
  plainContent: string,
  recipientPublicKeys: { [uid: string]: string }
): Promise<{
  encryptedContent: string;
  iv: string;
  recipientKeys: { [uid: string]: string };
}> {
  // 1. Generate random AES-GCM session key
  const aesKey = await window.crypto.subtle.generateKey(
    {
      name: "AES-GCM",
      length: 256,
    },
    true,
    ["encrypt", "decrypt"]
  );

  // 2. Export AES key to raw bytes
  const rawAesKey = await window.crypto.subtle.exportKey("raw", aesKey);

  // 3. Encrypt the raw AES key for each participant using their RSA-OAEP public key
  const recipientKeys: { [uid: string]: string } = {};
  for (const [uid, publicKeyJwk] of Object.entries(recipientPublicKeys)) {
    try {
      const pubKey = await importPublicKey(publicKeyJwk);
      const encryptedSessionKey = await window.crypto.subtle.encrypt(
        {
          name: "RSA-OAEP",
        },
        pubKey,
        rawAesKey
      );
      recipientKeys[uid] = bufferToBase64(encryptedSessionKey);
    } catch (e) {
      console.error(`Failed to encrypt session key for user ${uid}:`, e);
    }
  }

  // 4. Encrypt the message content with AESkey
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoder = new TextEncoder();
  const encryptedContentRaw = await window.crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv,
    },
    aesKey,
    encoder.encode(plainContent)
  );

  return {
    encryptedContent: bufferToBase64(encryptedContentRaw),
    iv: bufferToBase64(iv.buffer),
    recipientKeys,
  };
}

/**
 * Decrypts a message using the user's private key.
 */
export async function decryptMessage(
  encryptedContent: string,
  ivBase64: string,
  encryptedSessionKeyBase64: string,
  privateKey: CryptoKey
): Promise<string> {
  try {
    // 1. Decrypt raw AES key using own RSA private key
    const encryptedRawSessionKey = base64ToBuffer(encryptedSessionKeyBase64);
    const rawAesKey = await window.crypto.subtle.decrypt(
      {
        name: "RSA-OAEP",
      },
      privateKey,
      encryptedRawSessionKey
    );

    // 2. Import raw AES key back into Crypto
    const aesKey = await window.crypto.subtle.importKey(
      "raw",
      rawAesKey,
      {
        name: "AES-GCM",
        length: 256,
      },
      false,
      ["decrypt"]
    );

    // 3. Decrypt ciphertext using imported AES key
    const iv = base64ToBuffer(ivBase64);
    const ciphertext = base64ToBuffer(encryptedContent);

    const decryptedRaw = await window.crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(iv),
      },
      aesKey,
      ciphertext
    );

    const decoder = new TextDecoder();
    return decoder.decode(decryptedRaw);
  } catch (err) {
    console.error("Failed to decrypt message:", err);
    return "🔓 [Decryption Error: Key mismatch or tampered data]";
  }
}
