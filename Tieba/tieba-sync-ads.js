// 百度贴吧 · 悬浮挂件广告清理（/c/s/sync）
// 运行时脚本名（Loon）：tieba-sync-ads.js
//
// 依据（2026-12-27 实测，贴吧 23.0.1.0，抓包 capture 314，请求 id 249719）：
//   POST https://tiebac.baidu.com/c/s/sync
//   响应为 JSON，其中 floating_icon 字段承载"悬浮挂件"配置：
//     floating_icon.pb = {
//       activity_id: "991",
//       url: "https://xindai.duxiaoman.com/xpage/userguide/operation.html#/?CH=guanming&fr=...",
//       icon_url: "https://tieba-ares.cdn.bcebos.com/mis/2026-6/...png",
//       display_ad_icon: "1", float_type: "static", ... }
//     → 该 icon_url 下载确认正是帖子详情页右侧「50元 现金红包」悬浮图（140×140）。
//     floating_icon.easter_egg = { jump_link: "https://aisite.wejianzhan.com/...", icon_url: ... }
//     → 同为外链广告的悬浮挂件位。
// 处理：清空 floating_icon 下各悬浮广告位（保留空对象骨架，兼容客户端读取），
//       不改动 sync 中的其它开关和配置。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var data = JSON.parse(raw);
    if (!data || typeof data !== "object") { $done({}); return; }

    var fi = data.floating_icon;
    if (!fi || typeof fi !== "object") { $done({}); return; }

    var CONTENT_FIELDS = ["url", "icon_url", "jump_link", "jump_scheme", "deeplink", "scheme", "package_name"];
    var changed = false;

    Object.keys(fi).forEach(function (k) {
      var slot = fi[k];
      if (!slot || typeof slot !== "object") return;
      if (k === "homepage") {
        if (typeof slot.url === "string" && slot.url.length > 0) {
          slot.url = "";
          changed = true;
        }
        return;
      }
      var hasContent = false;
      for (var i = 0; i < CONTENT_FIELDS.length; i++) {
        var v = slot[CONTENT_FIELDS[i]];
        if (typeof v === "string" && v.length > 0) { hasContent = true; break; }
      }
      if (hasContent) {
        fi[k] = {};
        changed = true;
      }
    });

    if (!changed) { $done({}); return; }
    $done({ body: JSON.stringify(data) });
  } catch (err) {
    $done({});
  }
})();
