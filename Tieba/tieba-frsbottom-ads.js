// 百度贴吧 · 吧内首页顶部模块清理（frs/frsBottom）
// 运行时脚本名（Loon）：tieba-frsbottom-ads.js
//
// 依据（2026-12-27 实测，贴吧 23.0.1.0，请求 id 238851 / 238850）：
//   POST https://tiebac.baidu.com/c/f/frs/frsBottom
//   响应为 JSON（Content-Type: application/x-javascript; charset=utf-8），关键结构：
//     area_data[]                 —— 吧首页顶部卡片区
//       ├ area_type=forum-bang-card        → 吧内「板块」条（含「更多板块」）
//       ├ area_type=core-card              → card_type=forum-shop（本吧小卖部）
//       ├ area_type=activity-card          → 吧友许愿树
//       └ area_type=chat-channel-card      → 吧群聊（保留）
//     card_activity
//       ├ small_card[]                     → 度小满「240天SVIP限时领」跳转 xindai.duxiaoman.com
//       └ area_data[]（aiapps-card）        → 「吧友许愿树」小应用卡
//     frs_bottom.frs_activity.activity_list → 吧友许愿树（底部活动）
//     activityhead.head_imgs[]              → 吧首页顶部「活动浮层」头图（1260×707 活动banner）
//   处理：删除上述广告/推广模块，保留群聊、吧资料、配色等正常数据；异常一律原样放行。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var data = JSON.parse(raw);
    if (!data || typeof data !== "object") { $done({}); return; }

    var BLOCK_AREA = { "forum-bang-card": 1, "activity-card": 1, "aiapps-card": 1 };
    var BLOCK_CARD = { "forum-shop": 1, "forum-bang-card": 1, "activity-card": 1, "aiapps-card": 1 };

    function isBlockedCard(c) {
      return !!(c && BLOCK_CARD[c.card_type]);
    }

    var changed = false;

    function cleanAreaList(list) {
      var out = [], removed = false;
      for (var i = 0; i < list.length; i++) {
        var area = list[i];
        if (!area || typeof area !== "object") { out.push(area); continue; }
        if (BLOCK_AREA[area.area_type]) { removed = true; continue; }
        if (Array.isArray(area.card_data)) {
          var cards = [], cardRemoved = false;
          for (var j = 0; j < area.card_data.length; j++) {
            var c = area.card_data[j];
            if (isBlockedCard(c)) { cardRemoved = true; continue; }
            cards.push(c);
          }
          if (cardRemoved) {
            removed = true;
            if (cards.length === 0) continue;
            area.card_data = cards;
          }
        }
        out.push(area);
      }
      return { list: out, removed: removed };
    }

    // 1) 顶部卡片区：板块（更多板块）/ 小卖部 / 许愿树
    if (Array.isArray(data.area_data)) {
      var r1 = cleanAreaList(data.area_data);
      if (r1.removed) { data.area_data = r1.list; changed = true; }
    }

    // 2) 卡片活动：度小满 small_card + 许愿树 aiapps-card
    if (data.card_activity && typeof data.card_activity === "object") {
      var ca = data.card_activity;
      if (Array.isArray(ca.small_card) && ca.small_card.length > 0) {
        ca.small_card = [];
        changed = true;
      }
      if (Array.isArray(ca.area_data)) {
        var r2 = cleanAreaList(ca.area_data);
        if (r2.removed) { ca.area_data = r2.list; changed = true; }
      }
    }

    // 3) 底部活动：许愿树
    if (data.frs_bottom && data.frs_bottom.frs_activity) {
      var act = data.frs_bottom.frs_activity;
      if (Array.isArray(act.activity_list) && act.activity_list.length > 0) {
        act.activity_list = [];
        changed = true;
      }
    }

    // 4) 顶部活动浮层头图：activityhead
    if (data.activityhead && typeof data.activityhead === "object" &&
        Array.isArray(data.activityhead.head_imgs) && data.activityhead.head_imgs.length > 0) {
      delete data.activityhead;
      changed = true;
    }

    if (!changed) { $done({}); return; }
    $done({ body: JSON.stringify(data) });
  } catch (err) {
    $done({});
  }
})();
