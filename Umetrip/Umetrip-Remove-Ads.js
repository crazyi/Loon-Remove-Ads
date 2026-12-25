// 航旅纵横去广告 —— 开屏广告响应清理
// 触发：sns.umetrip.com/gateway/api/umetrip/native 的 response（requires_body=true）
// 证据：抓包 290 / id=41111、41145，响应内含「开屏页」与 "ADVERT"、
//       "webCardUrl":"https://oss.umetrip.com/fs/advert/polite/..."，整包为纯开屏广告配置。
// 处理：仅当确认为纯开屏广告响应时返回空 protobuf（status 200，空 body），App 直接跳过开屏；
//       其余响应 $done({}) 原样放行，不触碰业务接口。
// 注意：真机 http-response(body) 脚本中 $response.body 为二进制对象（capture preview 中为 string），
//       需先用 TextDecoder 解码，否则条件不命中。

var raw = $response.body;
var body = "";
if (typeof raw === "string") {
  body = raw;
} else if (raw && typeof raw.length === "number") {
  body = new TextDecoder("utf-8").decode(new Uint8Array(raw));
}

if (
  body.indexOf("\u5f00\u5c4f\u9875") !== -1 &&
  (body.indexOf("ADVERT") !== -1 || body.indexOf("advert_") !== -1)
) {
  // 真机引擎会忽略空字符串 body，且含 NUL 的 body 会被截断为空；
  // 返回 NUL-free 的最小合法 protobuf：顶层 field 5 (rpid) = "0"，字节 2A 01 30。
  $done({ status: 200, body: "\u002a\u0001\u0030" });
} else {
  $done({});
}
