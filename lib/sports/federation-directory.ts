export function isValidDateOnly(value: string | null): boolean {
 if(value===null)return true;
 if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(value))return false;
 const [y,m,d]=value.split("-").map(Number);
 const date=new Date(Date.UTC(y,m-1,d));
 return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d;
}
export function normalizeOfficialWebsiteUrl(value: unknown): string | null | undefined {
 if(value===null||value===undefined)return null;
 if(typeof value!=="string")return undefined;
 const raw=value.trim(); if(!raw)return null; if(raw.length>2048)return undefined;
 try { const url=new URL(raw); if(url.protocol!=="https:"||!url.hostname.includes(".")||url.username||url.password)return undefined; return url.toString(); }
 catch { return undefined; }
}
