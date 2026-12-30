// 百度贴吧 · 左侧抽屉「社区工具」推广入口清理（/c/f/sidebar/home）
// 运行时脚本名（Loon）：tieba-sidebar-tools.js
//
// 依据（2026-12-30 实测，贴吧 23.0.1.0，抓包 capture 321，请求 id 553198）：
//   POST https://tiebac.baidu.com/c/f/sidebar/home
//   tools.yunying_tools_list 为运营投放位，仅含「度小满钱包」（外链 xindai.duxiaoman.com）；
//   tools.show_tools_list / tools.all_tools_list 中混有商业与内容导流入口：
//     小卖部步行街、度小满钱包、贴贝商城、装扮中心、短故事、书架。
// 处理：删除 yunying_tools_list，并按标题从各分组过滤上述入口；
//       保留「我的关注」「我的贴子」「我的收藏」「浏览历史」「语音频道」「创建吧」「隐私设置」「印记中心」等正常功能。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var data = JSON.parse(raw);
    if (!data || typeof data !== "object") { $done({}); return; }

    var tools = data.tools;
    if (!tools || typeof tools !== "object") { $done({}); return; }

    var BLOCK_TITLES = {
      "小卖部步行街": true,
      "度小满钱包": true,
      "贴贝商城": true,
      "装扮中心": true,
      "短故事": true,
      "书架": true
    };

    var changed = false;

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
          return group && typeof group === "object" && Array.isArray(group.tools_list) && group.tools_list.length > 0;
        });
      if (tools.show_tools_list.length !== before) changed = true;
    }

    if (Array.isArray(tools.all_tools_list)) {
      tools.all_tools_list = filterList(tools.all_tools_list);
    }

    if (!changed) { $done({}); return; }
    $done({ body: JSON.stringify(data) });
  } catch (err) {
    $done({});
  }
})();
