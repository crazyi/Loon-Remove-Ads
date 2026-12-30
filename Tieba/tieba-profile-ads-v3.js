// 百度贴吧 · 「我的」页去推广（/c/u/user/profile）v3
//
// 基于 v2（中间卡片区已实测生效）：
//   - zone_info 仅保留 common_func / auxiliary_func（去掉 commerce 度小满、banner 限时送、game 游戏专区）
//   - common_func 仅保留 common_func_noraml（我的收藏 / 我的点赞 / 浏览历史 / 装扮中心 / 小应用）
//   - 删除度小满相关顶层营销键
//   - vip_banner 顶部会员横幅：客户端删键或透明占位后仍保留容器高度，
//     v3 将背景图换成 1170×1（与原图同宽、1px 高的全透明图）测试能否把图片比例高度压到 0。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var data = JSON.parse(raw);
    if (!data || typeof data !== "object") { $done({}); return; }

    var changed = false;
    var THIN = "https://raw.githubusercontent.com/crazyi/Loon-Remove-Ads/main/Tieba/transparent-thin.png";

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
        topic_mode: 1,
        ios_banner_background: THIN,
        background_day: THIN,
        background_night: THIN,
        banner_pic: THIN,
        vip_icon: THIN,
        ios_banner_emoji: THIN,
        button_pic: THIN,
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
