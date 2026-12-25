// Bind authorization to this user, request, version, code and spending settings.
export async function seal(publicKey,key,player,{version,request,model,calls,budget,source}) {
  const bytes=new TextEncoder()
  const digest=await crypto.subtle.digest('SHA-256',bytes.encode(source))
  const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
  const label=bytes.encode(JSON.stringify([player,version,request,model,calls,budget,hash]))
  const rsa=await crypto.subtle.importKey('spki',Uint8Array.from(atob(publicKey),c=>c.charCodeAt(0)),
    {name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt'])
  const encrypted=await crypto.subtle.encrypt({name:'RSA-OAEP',label},rsa,bytes.encode(key))
  return btoa(String.fromCharCode(...new Uint8Array(encrypted)))
}
