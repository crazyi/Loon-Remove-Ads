// 百度贴吧 · 左侧抽屉推广清理（/c/f/sidebar/home）
// 运行时脚本名（Loon）：tieba-sidebar-ads-v2.js
//
// 依据（2026-12-30 实测，贴吧 23.0.1.0，抓包 capture 321 / 323）：
//   POST https://tiebac.baidu.com/c/f/sidebar/home 响应为 JSON：
//     vip_banner                       → 「成为贴吧会员」开通横幅
//     task_list                        → 「连续签到有额外奖励」与「去美团刷视频赚20元」限时任务
//     aiapps                           → 「小应用」
//     game_center                      → 「游戏中心」
//     tools.yunying_tools_list         → 运营投放位「度小满钱包」
//     tools.show_tools_list / all_tools_list 中的商业与内容导流入口：
//       小卖部步行街、度小满钱包、贴贝商城、装扮中心、短故事、书架、印记中心
//     tools.show_tools_list 中的「社区资产」分组
// 处理：全部在单个脚本内完成，避免与 [Rewrite] 对同一响应体相互覆盖；
//       保留我的关注/我的贴子/我的收藏/浏览历史/语音频道/创建吧/隐私设置，
//       以及 like_forum_list 等全部正常字段。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var data = JSON.parse(raw);
    if (!data || typeof data !== "object") { $done({}); return; }

    var changed = false;
    var TOP_KEYS = ["vip_banner", "task_list", "aiapps", "game_center"];
    for (var i = 0; i < TOP_KEYS.length; i++) {
      if (Object.prototype.hasOwnProperty.call(data, TOP_KEYS[i])) {
        delete data[TOP_KEYS[i]];
        changed = true;
      }
    }

    var tools = data.tools;
    if (tools && typeof tools === "object") {
      var BLOCK_TITLES = {
        "小卖部步行街": true,
        "度小满钱包": true,
        "贴贝商城": true,
        "装扮中心": true,
        "短故事": true,
        "书架": true,
        "印记中心": true
      };

      if (Array.isArray(tools.yunying_tools_list) && tools.yunying_tools_list.length > 0) {
        delete tools.yunying_tools_list;
        changed = true;
      }

      function filterList(list) {
        if (!Array.isArray(list)) return list;
        var kept = list.filter(function (item) {
          return !(item && typeof item === "object" && BLOCK_TITLES[item.title]);
        });
        if (kept.length !== list.length) changed = true;
        return kept;
      }

      if (Array.isArray(tools.show_tools_list)) {
        var before = tools.show_tools_list.length;
        tools.show_tools_list = tools.show_tools_list
          .map(function (group) {
            if (group && typeof group === "object" && Array.isArray(group.tools_list)) {
              group.tools_list = filterList(group.tools_list);
            }
            return group;
          })
          .filter(function (group) {
            return group && typeof group === "object" &&
              group.class_name !== "社区资产" &&
              Array.isArray(group.tools_list) && group.tools_list.length > 0;
          });
        if (tools.show_tools_list.length !== before) changed = true;
      }

      if (Array.isArray(tools.all_tools_list)) {
        tools.all_tools_list = filterList(tools.all_tools_list);
      }
    }

    if (!changed) { $done({}); return; }
    $done({ body: JSON.stringify(data) });
  } catch (err) {
    $done({});
  }
})();
