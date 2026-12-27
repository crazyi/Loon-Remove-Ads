// 凤凰网移动端首页（https://i.ifeng.com/）· 页面内嵌广告条目清理与浮层隐藏
// 运行时脚本名（Loon）：ifeng-page-ads.js
//
// 依据（2026-12-27 实测，无头浏览器抓取 https://i.ifeng.com/）：
//   1) 首页 HTML 内嵌 `var allData = {...}`（整页内容数据，客户端 React 据此水合渲染），
//      其中数组条目带 `hasAdIcon: true` 的是带「广告」角标的电商推广卡片
//      （slidePicGoods[0]、headLinesGoods[0..1]、slidePic[5]、headLinesAllFeedData[7,13]，
//       均为 mall.ifeng.com 推广商品，角标图 3677f2773fd79f12b079_size1_w56_h34.png）；
//      正常新闻条目不带该字段。
//   2) 广告位由页面内嵌广告管理 SDK（mobile_inice_v202.js / yhc.js / dayLimit.js 等）按
//      allData 中的 *Ad 配置（aids/adids 广告位 id）异步拉取后写入带 `c="<adid>"` 属性的
//      占位元素（SDK 执行 setAttribute("c", ad.ap)）；广告数据与素材依赖网络层已拦截的
//      广告域名（YHC 萤火虫随机子域 9fum/uww6/bm7c.ifeng.com、yhcplatform.com、
//      i.flive.ifeng.com；Baidu 联盟 pos.baidu.com、bdmap1.ifeng.com、baidustatic.com 等，
//      见插件 [Rule]）。
//   3) 页面底部固定「凤凰新闻 就做不同 立即打开」APP 导流浮层（index_fixSlide_* /
//      index_pageBottomBrand_* / index_pageBottomBox_*）非正文内容，按同类规则一并隐藏。
// 处理：
//   - 从 `var allData = ` 后按括号配对取出 JSON，递归删除数组中 hasAdIcon===true 的条目；
//   - 在 </head> 前注入隐藏样式：未填充/被拦截的广告占位 [c] 与底部 APP 导流浮层；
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

    // 1) 清理 allData 里的「广告」角标电商推广条目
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
          var removed = 0;
          var strip = function (node) {
            if (Array.isArray(node)) {
              var out = [];
              for (var i = 0; i < node.length; i++) {
                var it = node[i];
                if (it && typeof it === "object" && !Array.isArray(it) && it.hasAdIcon === true) { removed++; continue; }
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
          try { strip(obj); } catch (e) { removed = 0; }
          if (removed > 0) {
            var jsonText = JSON.stringify(obj).replace(/<\//g, "<\\/");
            html = html.slice(0, start) + jsonText + html.slice(end);
            changed = true;
          }
        }
      }
    }

    // 2) 注入隐藏样式：广告位占位 [c] 与底部 APP 导流浮层
    var STYLE_ID = "ifeng-remove-ads";
    if (html.indexOf('id="' + STYLE_ID + '"') === -1) {
      var style = '<style id="' + STYLE_ID + '">' +
        '[c]{display:none!important}' +
        '[class*="index_pageBottomBrand"],[class*="index_pageBottomBox"],[class*="index_fixSlide"]{display:none!important}' +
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
