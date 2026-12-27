// 凤凰网移动端首页（https://i.ifeng.com/）· 页面内嵌内容清理：只保留正常新闻
// 运行时脚本名（Loon）：ifeng-page-ads.js  版本：v7（20261227）
//
// 依据（2026-12-27 实测，无头浏览器抓取 https://i.ifeng.com/）：
//   1) 首页 HTML 内嵌 `var allData = {...}`（整页内容数据，客户端 React 据此水合渲染）。
//   2) 广告/推广内容：
//      - 数组条目 `hasAdIcon: true`：带「广告」角标的电商推广卡（mall.ifeng.com 商品，
//        slidePicGoods / headLinesGoods / slidePic / headLinesAllFeedData 内）；
//      - 数组条目 `articleTag === "翻阅小说"` 或 url 指向 `yc.ifeng.com/book/`：翻阅小说导流卡；
//      - 非新闻模块：
//          * 书架 bookrack（悬浮书架入口，wap.yc.ifeng.com/account/bookshelf）
//          * 小说频道 novel*（novelMd / novelSlide / novelFeed / novelAd 及 NovelRecommendFeed）
//          * 有声书 fm*（fmMd "有声" / fmSlide / fmRecommendFeed / fmAd，跳 ting.fread.com）
//          * 梧桐汇/凰家尚品 wutong*（wutongMd / wutongSlide / wutongRecommendFeed / wutongAd，
//            电商模块 hasAdIcon:true）与 goods 数组（headLinesGoods / slidePicGoods）
//          * APP 推荐 appRecommend（凤凰新闻客户端下载）
//          * 顶部频道导航中的非新闻入口：小说（iyc.ifeng.com）、有声（ting.fread.com）、
//            尚品（mall.ifeng.com）
//      - 广告位配置 *Ad 与 adHead/adBody：清空以阻止内嵌广告 SDK 拉取广告（网络层 [Rule]
//        仍拦截广告域名，隐藏样式继续兜底 [c] 占位）。
//   3) 正常新闻数据（headLines/news/finance/ent/mil/sport/video/tech/society... 各频道
//      信息流、焦点图 slidePic、hotRankData、original*、localStationData 等）全部保留。
//   4) 首页底部推荐区块（2026-12-27 10:55 用户要求「去掉独家原创及更下方的信息流」）：
//      页面尾部的 `section.index_block_UhdjO` 三个区块——「独家原创」「财经信源」「科技精选」
//      （每个约 1,100px 高，下方各带 `section.index_viewMore_y9x6T`「查看更多」按钮），
//      以及底部残留空壳 `section.index_appRecommend_ZlTCA`「应用推荐」（appRecommend 清空后仅剩标题）。
//      用样式整块隐藏，不动上方各新闻频道与页脚。
// 处理：
//   - 从 `var allData = ` 后按括号配对取出 JSON，递归删除数组中广告条目，并清空上述非新闻模块；
//   - 在 </head> 前注入隐藏样式：广告占位 [c]、底部 APP 导流浮层、非新闻模块的 section 类名；
//   - 非目标 HTML、无 allData、解析失败或无需改动时一律原样放行。

(function () {
  try {
    var html = $response.body;
    if (typeof html !== "string" || html.length < 1024) { $done({}); return; }
    if (html.indexOf("var allData = ") === -1) { $done({}); return; }

    var changed = false;

    function findJsonEnd(src, start) {
      var depth = 0, inStr = false, esc = false;
      for (var i = start; i < src.length; i++) {
        var c = src.charAt(i);
        if (inStr) {
          if (esc) esc = false;
          else if (c === "\\") esc = true;
          else if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') inStr = true;
        else if (c === "{" || c === "[") depth++;
        else if (c === "}" || c === "]") { depth--; if (depth === 0) return i + 1; }
      }
      return -1;
    }

    function isAdItem(it) {
      if (!it || typeof it !== "object" || Array.isArray(it)) return false;
      if (it.hasAdIcon === true) return true;
      if (it.articleTag === "翻阅小说") return true;
      var url = typeof it.url === "string" ? it.url : "";
      if (/\/\/[a-z0-9.-]*yc\.ifeng\.com\/book\//i.test(url)) return true;
      return false;
    }

    var marker = "var allData = ";
    var mi = html.indexOf(marker);
    var start = mi + marker.length;
    while (start < html.length && /\s/.test(html.charAt(start))) start++;
    if (start < html.length && html.charAt(start) === "{") {
      var end = findJsonEnd(html, start);
      if (end !== -1) {
        var obj = null;
        try { obj = JSON.parse(html.slice(start, end)); } catch (e) { obj = null; }
        if (obj && typeof obj === "object") {
          var touched = false;

          // 1) 递归删除数组中的广告条目（角标推广卡 + 翻阅小说导流卡）
          var strip = function (node) {
            if (Array.isArray(node)) {
              var out = [];
              for (var i = 0; i < node.length; i++) {
                var it = node[i];
                if (isAdItem(it)) { touched = true; continue; }
                out.push(strip(it));
              }
              return out;
            }
            if (node && typeof node === "object") {
              var keys = Object.keys(node);
              for (var j = 0; j < keys.length; j++) node[keys[j]] = strip(node[keys[j]]);
              return node;
            }
            return node;
          };
          try { obj = strip(obj); } catch (e) { /* noop */ }

          // 2) 清空非新闻模块（小说 / 有声 / 书架 / 梧桐汇凰家尚品 / APP 推荐）
          var NULL_KEYS = ["bookrack", "fmMd", "fmSlide", "novelMd", "novelSlide", "wutongMd", "wutongSlide"];
          for (var n = 0; n < NULL_KEYS.length; n++) {
            var nk = NULL_KEYS[n];
            if (obj[nk] !== null && obj[nk] !== undefined) { obj[nk] = null; touched = true; }
          }
          var EMPTY_LIST_KEYS = [
            "fmRecommendFeed", "novelFeed", "headLinesNovelRecommendFeed", "entNovelRecommendFeed",
            "newsNovelRecommendFeed", "slidePicNovel", "wutongRecommendFeed",
            "headLinesGoods", "slidePicGoods", "appRecommend", "autoFourPic"
          ];
          for (var l = 0; l < EMPTY_LIST_KEYS.length; l++) {
            var lk = EMPTY_LIST_KEYS[l];
            if (!(Array.isArray(obj[lk]) && obj[lk].length === 0)) { obj[lk] = []; touched = true; }
          }

          // 3) 顶栏/模块子导航移除非新闻入口：频道导航（小说/有声/尚品）与模块 subTit（客户端下载/汽车服务）
          var SUB_REMOVE = { "客户端": 1, "客户端下载": 1, "团车": 1, "选车": 1, "降价": 1 };
          var cleanSubs = function (node) {
            if (Array.isArray(node)) {
              for (var i = 0; i < node.length; i++) cleanSubs(node[i]);
              return;
            }
            if (node && typeof node === "object") {
              if (Array.isArray(node.subTit)) {
                var kept = [];
                for (var i = 0; i < node.subTit.length; i++) {
                  var st = node.subTit[i];
                  if (st && typeof st.title === "string" && SUB_REMOVE[st.title]) { touched = true; continue; }
                  kept.push(st);
                }
                node.subTit = kept;
              }
              var keys = Object.keys(node);
              for (var j = 0; j < keys.length; j++) cleanSubs(node[keys[j]]);
            }
          };
          cleanSubs(obj);
          if (Array.isArray(obj.navigation)) {
            var navOut = [];
            for (var v = 0; v < obj.navigation.length; v++) {
              var nav = obj.navigation[v];
              var title = nav && typeof nav.title === "string" ? nav.title : "";
              if (title === "小说" || title === "有声" || title === "尚品") { touched = true; continue; }
              navOut.push(nav);
            }
            obj.navigation = navOut;
          }

          // 4) 清空广告位配置（adHead / adBody / 所有 *Ad），广告 SDK 不再拉取
          var keys = Object.keys(obj);
          for (var k = 0; k < keys.length; k++) {
            var key = keys[k];
            if (/^(adHead|adBody|.*Ad)$/.test(key) && obj[key] !== "" && typeof obj[key] === "string") {
              obj[key] = "";
              touched = true;
            }
          }

          if (touched) {
            var jsonText = JSON.stringify(obj).replace(/<\//g, "<\\/");
            html = html.slice(0, start) + jsonText + html.slice(end);
            changed = true;
          }
        }
      }
    }

    // 5) 注入隐藏样式：广告占位 [c]、底部 APP 导流浮层、非新闻模块容器、底部推荐区块与查看更多
    var STYLE_ID = "ifeng-remove-ads";
    if (html.indexOf('id="' + STYLE_ID + '"') === -1) {
      var style = '<style id="' + STYLE_ID + '">' +
        '[c]{display:none!important}' +
        '[class*="index_pageBottomBrand"],[class*="index_pageBottomBox"],[class*="index_fixSlide"]{display:none!important}' +
        '[class*="index_novel_"],[class*="index_fm_"],[class*="index_wutong_"],[class*="index_bookrack"]{display:none!important}' +
        // 首页底部：独家原创 / 财经信源 / 科技精选 三个推荐区块 + 各自「查看更多」+ 残留「应用推荐」空壳
        'section[class*="index_block_"],section[class*="index_viewMore_"],section[class*="index_appRecommend_"]{display:none!important}' +
        "</style>";
      var headEnd = html.indexOf("</head>");
      if (headEnd !== -1) {
        html = html.slice(0, headEnd) + style + html.slice(headEnd);
        changed = true;
      }
    }

    if (!changed) { $done({}); return; }
    $done({ body: html });
  } catch (err) {
    $done({});
  }
})();
