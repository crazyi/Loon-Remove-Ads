// 百度贴吧 · 「我的」页去推广（/c/u/user/profile）
// 运行时脚本名（Loon）：tieba-profile-ads-v2.js
//
// 依据（2026-12-30 抓包，贴吧 23.0.1.0，capture 324，请求 id 32775 / 34182）：
//   POST https://tiebac.baidu.com/c/u/user/profile（JSON，原始响应约 31,960 B）
//   v1 实测：删除 vip_banner 后会员横幅文字消失，但客户端仍保留固定高度容器，留下白底空框。
//   v2 调整：
//     1) vip_banner 改为「透明占位对象」：保留键与对象结构，清空所有文案/跳转，
//        所有图片字段替换为仓库内的 120×120 全透明 PNG，vip_status 置 0，
//        使容器背景与图标均不可见（观察客户端是否进一步收起高度）。
//     2) 删除顶层 duxiaoman / duxiaoman_entry / namoaixud_entry / finance_tab（度小满营销配置）。
//     3) zone_info 仅保留 type = common_func / auxiliary_func 分区（去掉 commerce 度小满卡、
//        banner 限时送 SVIP 横幅、game 游戏专区）。
//     4) common_func 内删除 common_func_other 与 common_func_other_new
//        （兑换商城 / 做任务赚贴贝 / 印记中心 / 我的等级等卡片区），
//        仅保留 common_func_noraml（我的收藏 / 我的点赞 / 浏览历史 / 装扮中心 / 小应用）。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var data = JSON.parse(raw);
    if (!data || typeof data !== "object") { $done({}); return; }

    var changed = false;
    var TRANSPARENT = "https://raw.githubusercontent.com/crazyi/Loon-Remove-Ads/main/Tieba/transparent.png";

    if (Object.prototype.hasOwnProperty.call(data, "vip_banner")) {
      data.vip_banner = {
        title: "",
        sub_title: "",
        sub_title_list: [],
        bubble: "",
        button_lable: "",
        button_url: "",
        url: "",
        vip_status: 0,
        topic_mode: 0,
        ios_banner_background: TRANSPARENT,
        background_day: TRANSPARENT,
        background_night: TRANSPARENT,
        banner_pic: TRANSPARENT,
        vip_icon: TRANSPARENT,
        ios_banner_emoji: TRANSPARENT,
        button_pic: TRANSPARENT,
        theme_color_info: {}
      };
      changed = true;
    }

    var DROP_KEYS = ["duxiaoman", "duxiaoman_entry", "namoaixud_entry", "finance_tab"];
    for (var i = 0; i < DROP_KEYS.length; i++) {
      var k = DROP_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(data, k)) {
        delete data[k];
        changed = true;
      }
    }

    var KEEP_ZONES = { "common_func": true, "auxiliary_func": true };
    if (Array.isArray(data.zone_info)) {
      var keptZones = data.zone_info.filter(function (z) {
        return !!(z && KEEP_ZONES[z.type]);
      });
      if (keptZones.length !== data.zone_info.length) {
        data.zone_info = keptZones;
        changed = true;
      }
    }

    if (Array.isArray(data.zone_info)) {
      for (var j = 0; j < data.zone_info.length; j++) {
        var z = data.zone_info[j];
        if (z && z.type === "common_func" && z.common_func && typeof z.common_func === "object") {
          var cf = z.common_func;
          if (Object.prototype.hasOwnProperty.call(cf, "common_func_other")) {
            delete cf.common_func_other;
            changed = true;
          }
          if (Object.prototype.hasOwnProperty.call(cf, "common_func_other_new")) {
            delete cf.common_func_other_new;
            changed = true;
          }
        }
      }
    }

    if (!changed) { $done({}); return; }
    $done({ body: JSON.stringify(data) });
  } catch (err) {
    $done({});
  }
})();
