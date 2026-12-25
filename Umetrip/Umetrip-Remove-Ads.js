// 航旅纵横去广告 —— 开屏广告响应清理
// 触发：sns.umetrip.com/gateway/api/umetrip/native 的 response（requires_body=true）
// 证据：抓包 290 / id=41111、41145，响应内含「开屏页」与 "ADVERT"、
//       "webCardUrl":"https://oss.umetrip.com/fs/advert/polite/..."，整包为纯开屏广告配置。
// 处理：仅当确认为纯开屏广告响应时返回空 protobuf（status 200，空 body），App 直接跳过开屏；
//       其余响应 $done({}) 原样放行，不触碰业务接口。

var body = $response.body;
if (
  typeof body === "string" &&
  body.indexOf("\u5f00\u5c4f\u9875") !== -1 &&
  (body.indexOf("ADVERT") !== -1 || body.indexOf("advert_") !== -1)
) {
  $done({ status: 200, body: "" });
} else {
  $done({});
}
