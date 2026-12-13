export function api(url:string) {
  return (path:string,body?:object,token?:string)=>fetch(url+path,{
    method:body?'POST':'GET',body:body && JSON.stringify(body),
    headers:token?{authorization:'Bearer '+token}:{}
  })
}
