const CryptoBox = {
  async idbOpen() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("gaghtia-keys", 1);

      request.onupgradeneeded = () => {
        const database = request.result;

        if (!database.objectStoreNames.contains("keys")) {
          database.createObjectStore("keys");
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  async idbGet(key) {
    const database = await this.idbOpen();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction("keys", "readonly");
      const request = transaction.objectStore("keys").get(key);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  async idbSet(key, value) {
    const database = await this.idbOpen();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction("keys", "readwrite");
      const request = transaction.objectStore("keys").put(value, key);

      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  },

  async generateIdentity() {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveKey"]
    );

    const publicKey = await crypto.subtle.exportKey("jwk", keyPair.publicKey);

    return {
      privateKey: keyPair.privateKey,
      publicKey
    };
  },

  async ensureIdentity(userId) {
    const saved = await this.idbGet(userId);

    if (saved && saved.privateKey instanceof CryptoKey && saved.publicKey) {
      return saved;
    }

    const identity = await this.generateIdentity();
    await this.idbSet(userId, identity);

    return identity;
  },

  async fingerprint(publicKeyJwk) {
    const sorted = {};

    Object.keys(publicKeyJwk)
      .sort()
      .forEach(key => {
        sorted[key] = publicKeyJwk[key];
      });

    const data = new TextEncoder().encode(JSON.stringify(sorted));
    const hash = await crypto.subtle.digest("SHA-256", data);

    const hex = Array.from(new Uint8Array(hash))
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join("");

    return hex.toUpperCase().match(/.{1,4}/g).join("-");
  },

  async importPublicKey(publicKeyJwk) {
    return crypto.subtle.importKey(
      "jwk",
      publicKeyJwk,
      { name: "ECDH", namedCurve: "P-256" },
      true,
      []
    );
  },

  async deriveAesKey(privateKey, peerPublicKeyJwk) {
    const peerPublicKey = await this.importPublicKey(peerPublicKeyJwk);

    return crypto.subtle.deriveKey(
      { name: "ECDH", public: peerPublicKey },
      privateKey,
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"]
    );
  },

  async createMessageKey() {
    return crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"]
    );
  },

  async wrapKey(privateKey, peerPublicKeyJwk, messageKey) {
    const wrappingKey = await this.deriveAesKey(privateKey, peerPublicKeyJwk);
    const rawMessageKey = await crypto.subtle.exportKey("raw", messageKey);
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const wrapped = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      wrappingKey,
      rawMessageKey
    );

    return {
      wrappedKey: this.b64(wrapped),
      iv: this.b64(iv)
    };
  },

  async unwrapKey(privateKey, peerPublicKeyJwk, wrappedKey, iv) {
    const wrappingKey = await this.deriveAesKey(privateKey, peerPublicKeyJwk);

    const rawMessageKey = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: this.unb64(iv) },
      wrappingKey,
      this.unb64(wrappedKey)
    );

    return crypto.subtle.importKey(
      "raw",
      rawMessageKey,
      { name: "AES-GCM" },
      true,
      ["encrypt", "decrypt"]
    );
  },

  async encryptMessage(senderPrivateKey, recipientPublicKeyJwk, text) {
    const messageKey = await this.createMessageKey();
    const encrypted = await this.encryptText(messageKey, text);

    const ephemeral = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveKey"]
    );

    const ephemeralPublicKey = await crypto.subtle.exportKey(
      "jwk",
      ephemeral.publicKey
    );

    const recipientWrapped = await this.wrapKey(
      ephemeral.privateKey,
      recipientPublicKeyJwk,
      messageKey
    );

    const senderWrapped = await this.wrapKey(
      senderPrivateKey,
      recipientPublicKeyJwk,
      messageKey
    );

    return {
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      ephemeralPublicKey,
      recipientWrappedKey: recipientWrapped.wrappedKey,
      recipientWrappedIv: recipientWrapped.iv,
      senderWrappedKey: senderWrapped.wrappedKey,
      senderWrappedIv: senderWrapped.iv,
      messageKey
    };
  },

  async decryptReceivedMessage(recipientPrivateKey, message) {
    const messageKey = await this.unwrapKey(
      recipientPrivateKey,
      message.ephemeral_public_key,
      message.recipient_wrapped_key,
      message.recipient_wrapped_iv
    );

    return this.decryptText(messageKey, message.ciphertext, message.iv);
  },

  async decryptOwnMessage(senderPrivateKey, recipientPublicKeyJwk, message) {
    const messageKey = await this.unwrapKey(
      senderPrivateKey,
      recipientPublicKeyJwk,
      message.sender_wrapped_key,
      message.sender_wrapped_iv
    );

    return this.decryptText(messageKey, message.ciphertext, message.iv);
  },

  b64(buffer) {
    return btoa(String.fromCharCode(...new Uint8Array(buffer)));
  },

  unb64(text) {
    return Uint8Array.from(atob(text), character => character.charCodeAt(0));
  },

  async encryptText(key, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(text)
    );

    return {
      ciphertext: this.b64(ciphertext),
      iv: this.b64(iv)
    };
  },

  async decryptText(key, ciphertext, iv) {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: this.unb64(iv) },
      key,
      this.unb64(ciphertext)
    );

    return new TextDecoder().decode(plaintext);
  },

  async importRsaPub(publicKeyJwk) {
    return crypto.subtle.importKey(
      "jwk",
      publicKeyJwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      true,
      ["encrypt"]
    );
  },

  async wrapForRsa(publicKey, messageKey) {
    const raw = await crypto.subtle.exportKey("raw", messageKey);

    const encrypted = await crypto.subtle.encrypt(
      { name: "RSA-OAEP" },
      publicKey,
      raw
    );

    return this.b64(encrypted);
  }
};
