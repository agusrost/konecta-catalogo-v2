// Genera el hash para ADMIN_PASSWORD_HASH (mismo formato que src/lib/crypto.ts).
// Uso: node scripts/hash-password.mjs   (te pide la contraseña sin mostrarla en archivos)
import { webcrypto as crypto } from 'node:crypto';
import readline from 'node:readline';
const pass = process.env.PASS ?? await new Promise((r) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question('Contraseña: ', (a) => { rl.close(); r(a); });
});
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
const b64 = (b) => Buffer.from(b).toString('base64');
console.log(`pbkdf2$100000$${b64(salt)}$${b64(bits)}`);
