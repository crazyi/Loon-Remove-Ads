// 百度贴吧 · 悬浮挂件广告清理 + 隐藏个性化推荐关闭提示（/c/s/sync）
// 运行时脚本名（Loon）：tieba-sync-ads-v2.js
//
// 依据（2026-12-27 / 2026-12-30 实测，贴吧 23.0.1.0，capture 314 / 323，请求 id 249719 / 23421）：
//   POST https://tiebac.baidu.com/c/s/sync
//   1) floating_icon 字段承载"悬浮挂件"配置：
//        floating_icon.pb = { activity_id: "991", url: "https://xindai.duxiaoman.com/...",
//                             icon_url: "https://tieba-ares.cdn.bcebos.com/mis/2026-6/...png", ... }
//        → 该 icon_url 下载确认正是帖子详情页右侧「50元 现金红包」悬浮图（140×140）。
//        floating_icon.easter_egg = { jump_link: "https://aisite.wejianzhan.com/...", ... }
//      处理：清空 floating_icon 下各悬浮广告位（保留空对象骨架，兼容客户端读取）。
//   2) personalized_rec_switch = "0" 对应启动界面「个性化内容推荐已关闭 / 去打开」客户端原生提示条。
//      处理：删除该键，测试客户端是否不再绘制提示条（不主动把开关改为 "1"）。
//      不改动 sync 中的其它开关和配置。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var data = JSON.parse(raw);
    if (!data || typeof data !== "object") { $done({}); return; }

    var changed = false;

    if (Object.prototype.hasOwnProperty.call(data, "personalized_rec_switch")) {
      delete data.personalized_rec_switch;
      changed = true;
    }

    var fi = data.floating_icon;
    if (fi && typeof fi === "object") {
      var CONTENT_FIELDS = ["url", "icon_url", "jump_link", "jump_scheme", "deeplink", "scheme", "package_name"];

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
    }

    if (!changed) { $done({}); return; }
    $done({ body: JSON.stringify(data) });
  } catch (err) {
    $done({});
  }
})();
