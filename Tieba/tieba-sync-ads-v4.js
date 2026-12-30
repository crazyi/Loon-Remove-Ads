// 百度贴吧 · 悬浮挂件广告清理 + 隐藏个性化推荐关闭提示 + 移除首页顶部「有料」「直播」tab（/c/s/sync）
// 运行时脚本名（Loon）：tieba-sync-ads-v4.js
//
// 依据（2026-12-27 / 2026-12-30 实测，贴吧 23.0.1.0，capture 314 / 323 / 324，请求 id 249719 / 27594 / 29992）：
//   POST https://tiebac.baidu.com/c/s/sync
//   1) floating_icon 字段承载"悬浮挂件"配置：
//        floating_icon.pb = { activity_id: "982", url: "https://xindai.duxiaoman.com/...",
//                             icon_url: "https://tieba-ares.cdn.bcebos.com/mis/2026-6/...png", ... }
//        → 该 icon_url 下载确认正是帖子详情页右侧「50元 现金红包」悬浮图（140×140）。
//        floating_icon.easter_egg = { jump_link: "https://aisite.wejianzhan.com/...", ... }
//      处理：清空 floating_icon 下各悬浮广告位（保留空对象骨架，兼容客户端读取）。
//   2) personalized_rec_switch = "0" 对应启动界面「个性化内容推荐已关闭 / 去打开」客户端原生提示条。
//      处理：删除该键，使提示条消失且不主动开启个性化推荐。
//   3) index_tab_info / new_index_tab_info 中 tab_name="有料"(tab_code="material") 与
//      tab_name="直播"(tab_code="live") 为首页顶部导航 tab；top_level_navi / new_top_level_navi
//      含同名导航图标配置。处理：按 tab_name / tab_code 精确移除这两项，保留其它 tab。
//   4) v4：客户端可能以 sync 的 config_version（32 位 hex）作为本地 tab 缓存键；
//      仅在发生改写时把末位 hex 递增一位，保持格式不变，促使客户端放弃旧 tab 缓存。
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

    var TAB_BLOCK = { "有料": true, "直播": true, "material": true, "live": true };
    var TAB_LISTS = ["index_tab_info", "new_index_tab_info"];
    for (var i = 0; i < TAB_LISTS.length; i++) {
      var list = data[TAB_LISTS[i]];
      if (Array.isArray(list)) {
        var kept = list.filter(function (tab) {
          return !(tab && typeof tab === "object" &&
            (TAB_BLOCK[tab.tab_name] || TAB_BLOCK[tab.tab_code]));
        });
        if (kept.length !== list.length) {
          data[TAB_LISTS[i]] = kept;
          changed = true;
        }
      }
    }

    var NAVIS = ["top_level_navi", "new_top_level_navi"];
    for (var j = 0; j < NAVIS.length; j++) {
      var nav = data[NAVIS[j]];
      if (nav && typeof nav === "object") {
        if (Object.prototype.hasOwnProperty.call(nav, "有料")) { delete nav["有料"]; changed = true; }
        if (Object.prototype.hasOwnProperty.call(nav, "直播")) { delete nav["直播"]; changed = true; }
      }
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
        for (var m = 0; m < CONTENT_FIELDS.length; m++) {
          var v = slot[CONTENT_FIELDS[m]];
          if (typeof v === "string" && v.length > 0) { hasContent = true; break; }
        }
        if (hasContent) {
          fi[k] = {};
          changed = true;
        }
      });
    }

    if (!changed) { $done({}); return; }

    if (typeof data.config_version === "string" && /^[0-9a-fA-F]{32}$/.test(data.config_version)) {
      var HEX = "0123456789abcdef";
      var idx = HEX.indexOf(data.config_version.charAt(31).toLowerCase());
      data.config_version = data.config_version.slice(0, 31) + HEX[(idx + 1) % 16];
    }

    $done({ body: JSON.stringify(data) });
  } catch (err) {
    $done({});
  }
})();
