// An access code selects exactly one encrypted script. Codes stay in this tab.
export async function unlock(value) {
 const code = String(value).trim();
 if (!globalThis.crypto?.subtle) throw new Error("Для входа нужен браузер с HTTPS");
 if (!/^[a-zA-Z0-9_-]{24}$/.test(code)) throw new Error("Проверьте код роли");
 const encoder = new TextEncoder();
 const raw = encoder.encode(code);
 const hash = new Uint8Array(await crypto.subtle.digest("SHA-256",raw));
 const id = Array.from(hash.slice(0,16), b => b.toString(16).padStart(2,"0")).join("");
 const response = await fetch(new URL("./packs/"+id+".bin",import.meta.url), {cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
 if (!response.ok) throw new Error("Проверьте код роли");
 const pack = new Uint8Array(await response.arrayBuffer());
 const secret = await crypto.subtle.importKey("raw",raw,"PBKDF2",false,["deriveKey"]);
 const key = await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:pack.slice(0,16)},secret,{name:"AES-GCM",length:256},false,["decrypt"]);
 const bytes = await crypto.subtle.decrypt({name:"AES-GCM",iv:pack.slice(16,28)},key,pack.slice(28));
 return JSON.parse(new TextDecoder().decode(bytes));
}