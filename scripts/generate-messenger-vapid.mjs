import { webcrypto } from "node:crypto";

const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const publicKey = new Uint8Array(await webcrypto.subtle.exportKey("raw", pair.publicKey));
const privateJwk = await webcrypto.subtle.exportKey("jwk", pair.privateKey);
const base64url = bytes => Buffer.from(bytes).toString("base64url");
console.log("VAPID_PUBLIC_KEY=" + base64url(publicKey));
console.log("VAPID_PRIVATE_KEY=" + JSON.stringify(privateJwk));
console.log("VAPID_SUBJECT=mailto:supertechai.254@gmail.com");
console.log("\nStore VAPID_PRIVATE_KEY as a Worker secret. Store the public key and subject as Worker variables or secrets. Never commit the private JWK.");
