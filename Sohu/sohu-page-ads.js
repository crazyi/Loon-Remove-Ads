// 手机搜狐网（m.sohu.com）· 页面内嵌广告数据清理与 APP 引导浮层隐藏
// 运行时脚本名（Loon）：sohu-page-ads.js
//
// 依据（2026-12-27 实测，抓包 capture 315，请求 id 255347 / 255435 / 255544）：
//   1) 首页 /limit/：<script id="WapHomeClientBootDataJSON" type="application/json"> 内嵌
//      PlateBlockAdData.<PlateBlock*>.ads[]（每项 { index, data: { resourceData: { adType, adData } } }）
//      与 FocusPicClientData.ads[]（焦点图广告），客户端 JS 据此把广告注入 [data-plate-ad-slot] 占位；
//      <script id="WapHomeRenderDataJSON"> 内各 CommonAd* / TopBar 组件的 param.adConfigs[] 是广告位配置。
//   2) 频道页（如 /z）：<script>window.blockRenderData = {...}</script> 内嵌
//      tpl-image-slider-wap.param.data.data[3] 为焦点图广告（resourceData.adType="SOHUZH"，
//      并已带 backupContent 兜底正常条目）；CommonAd-* 组件 param.data1/data2 为广告请求参数（响应由 odin 脚本清理）。
//   3) 文章页 /a/*：无内嵌广告条目；底部「打开 APP」悬浮条由页面 JS（cont-*.js 的 CallSohunews 组件）
//      挂载到 #CallAppContainer（.call-sohunews），狐友下载引导遮罩 .hy-guide-layer 由 backflow.js 动态插入，
//      首页「添加到桌面」引导挂在动态创建的 #addDeskGuide 节点。
//   4) 文章页长文折叠：「展开剩余 XX%」按钮由 #articleFoldBtn 内的 articleFoldBtn 组件渲染；
//      服务端把正文拆成 .display-content + .hidden-content.hide（图片 data-src 为加密串，由页面脚本解密懒加载），
//      点击 #artLookAll 后页面执行 c()：去掉 #articleContent .hide、initLastImgLazyload()、隐藏 .lookall-box；
//      同一段 <article> 内 .topics-recommend 是话题信息流入口（如「上海出租车司机考证场场爆满」→ /xtopic/...）。
//   5) 文章页底部「推荐阅读」：Vue 组件 ArtFeed 渲染，根节点 <div class="art-rec-news" data-spm="fd-d">，
//      内含 <header class="rec__head"><h2>推荐阅读</h2></header> 与 feed-list-new 列表；容器 id 小屏为
//      #artRecNews、大屏为 #recommendReadMedium（cont-*.js 模板 3953203 / 1310327），数据由 odin
//      /odin/api/a/blockdata 的 normal_recommendRead_* 列表（40 条）驱动、随滚动翻页。
//   6) 同类推荐/推广模块（2026-12-27 复查）：
//      - 「24小时热文」：#hotArticle24（.hot-article-24，数据 odin normalMedium24HotArticle，仅宽屏右侧栏）；
//      - 正文商业插片卡（售楼处电话 / 报名表单，来自 mp-plugin 的 commonInsert 组件 commonInsertJs）：
//        .art-poster-container、#cardBottom；
//      - 首页「房产」版块 #PlateBlockHouse：数据来自搜狐焦点广告接口 //adv-sv-show.focus.cn/be_fox_say3
//        （HomeIndex 中 initHouse），属楼盘推广位（[Rule] 同时 REJECT adv-sv-show.focus.cn）。
// 处理：
//   - 清空首页 boot 数据的广告条目（PlateBlockAdData.*.ads、FocusPicClientData.ads）与 adConfigs 配置；
//   - 频道页 blockRenderData 中的广告条目：有 backupContent 则替换为兜底正常内容，否则移除；
//   - 文章页去掉 .hidden-content 的 hide 类直出全文，隐藏折叠按钮并自动触发页面自身的展开逻辑
//     （复用其图片解密与懒加载），隐藏话题信息流 .topics-recommend 与推荐阅读 .art-rec-news；
//   - 隐藏同类推荐/推广模块：24 小时热文 #hotArticle24、正文商业插片 .art-poster-container /
//     #cardBottom、首页房产推广版块 #PlateBlockHouse；
//   - 在 </head> 前注入一段隐藏样式（#CallAppContainer / .call-sohunews / .hy-guide-layer /
//     .f[data-plate-ad-slot] / #addDeskGuide / #articleFoldBtn / .lookall-box / .topics-recommend /
//     .art-rec-news / #recommendReadMedium / #artRecNews / #hotArticle24 / #PlateBlockHouse /
//     .art-poster-container / #cardBottom），
//     不删除任何页面 DOM 或脚本，避免影响 Vue 水合与正常功能；
//   - 非 HTML、解析失败或无需改动时一律原样放行。

(function () {
  try {
    var html = $response.body;
    if (typeof html !== "string" || html.length < 16) { $done({}); return; }
    if (html.indexOf("<") === -1) { $done({}); return; }

    var changed = false;

    function isAdItem(it) {
      if (!it || typeof it !== "object" || Array.isArray(it)) return false;
      var rd = it.resourceData;
      if (rd && typeof rd === "object" && typeof rd.adType === "string" && rd.adType.length > 0) return true;
      return it.source === "pharaoh";
    }

    // 递归处理配置对象：清空 adConfigs；数组里的广告条目优先用 backupContent 兜底替换，否则移除
    function cleanConfig(obj) {
      var n = 0;
      function visit(node) {
        if (Array.isArray(node)) {
          for (var i = node.length - 1; i >= 0; i--) {
            var it = node[i];
            if (isAdItem(it)) {
              var bk = it.backupContent;
              if (bk && typeof bk === "object" && !Array.isArray(bk) && !isAdItem(bk)) node[i] = bk;
              else node.splice(i, 1);
              n++;
            } else {
              visit(it);
            }
          }
          return;
        }
        if (!node || typeof node !== "object") return;
        var keys = Object.keys(node);
        for (var j = 0; j < keys.length; j++) {
          var k = keys[j];
          var v = node[k];
          if (k === "adConfigs" && Array.isArray(v) && v.length > 0) { node[k] = []; n++; continue; }
          visit(v);
        }
      }
      visit(obj);
      return n;
    }

    function safeJsonText(obj) {
      return JSON.stringify(obj).replace(/<\//g, "<\\/");
    }

    function replaceJsonScript(src, id, mutate) {
      var re = new RegExp('(<script\\b[^>]*\\bid\\s*=\\s*["\']' + id + '["\'][^>]*>)([\\s\\S]*?)(<\\/script>)', "i");
      var m = re.exec(src);
      if (!m) return { html: src, changed: false };
      var obj;
      try { obj = JSON.parse(m[2]); } catch (e) { return { html: src, changed: false }; }
      if (!obj || typeof obj !== "object") return { html: src, changed: false };
      var n = 0;
      try { n = mutate(obj); } catch (e) { return { html: src, changed: false }; }
      if (!n) return { html: src, changed: false };
      var out = src.slice(0, m.index) + m[1] + safeJsonText(obj) + m[3] + src.slice(m.index + m[0].length);
      return { html: out, changed: true };
    }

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

    function replaceBlockRender(src, mutate) {
      var marker = "window.blockRenderData";
      var idx = src.indexOf(marker);
      if (idx === -1) return { html: src, changed: false };
      var eq = src.indexOf("=", idx + marker.length);
      if (eq === -1) return { html: src, changed: false };
      var start = -1;
      for (var i = eq + 1; i < src.length; i++) {
        var c = src.charAt(i);
        if (c === "{" || c === "[") { start = i; break; }
        if (c !== " " && c !== "\t" && c !== "\r" && c !== "\n") return { html: src, changed: false };
      }
      if (start === -1) return { html: src, changed: false };
      var end = findJsonEnd(src, start);
      if (end === -1) return { html: src, changed: false };
      var obj;
      try { obj = JSON.parse(src.slice(start, end)); } catch (e) { return { html: src, changed: false }; }
      var n = 0;
      try { n = mutate(obj); } catch (e) { return { html: src, changed: false }; }
      if (!n) return { html: src, changed: false };
      var out = src.slice(0, start) + safeJsonText(obj) + src.slice(end);
      return { html: out, changed: true };
    }

    // 1) 首页 boot 数据：清空 PlateBlockAdData.*.ads 与 FocusPicClientData.ads
    var r1 = replaceJsonScript(html, "WapHomeClientBootDataJSON", function (obj) {
      var n = 0;
      var blockAd = obj.PlateBlockAdData;
      if (blockAd && typeof blockAd === "object") {
        Object.keys(blockAd).forEach(function (k) {
          var plate = blockAd[k];
          if (plate && typeof plate === "object" && Array.isArray(plate.ads) && plate.ads.length > 0) {
            plate.ads = [];
            n++;
          }
        });
      }
      var focus = obj.FocusPicClientData;
      if (focus && typeof focus === "object" && Array.isArray(focus.ads) && focus.ads.length > 0) {
        focus.ads = [];
        n++;
      }
      return n;
    });
    html = r1.html;
    if (r1.changed) changed = true;

    // 2) 首页渲染配置：清空各广告组件的 adConfigs，清理可能内嵌的广告条目
    var r2 = replaceJsonScript(html, "WapHomeRenderDataJSON", cleanConfig);
    html = r2.html;
    if (r2.changed) changed = true;

    // 3) 频道页 blockRenderData：清理焦点图广告与广告位配置
    var r3 = replaceBlockRender(html, cleanConfig);
    html = r3.html;
    if (r3.changed) changed = true;

    // 4) 文章页长文折叠：服务端先去掉 hidden-content 的 hide 类直出全文（兜底）
    if (html.indexOf('class="hidden-content hide"') !== -1) {
      html = html.replace(/class="hidden-content hide"/g, 'class="hidden-content"');
      changed = true;
    }

    // 5) 注入隐藏样式：打开 APP 悬浮条 / 狐友引导遮罩 / 未填充的广告占位 / 添加到桌面引导 /
    //    文章页折叠按钮 / 话题信息流入口 / 推荐文章列表与推荐阅读模块 / 24 小时热文 /
    //    首页房产推广版块 / 正文商业插片卡
    var STYLE_ID = "sohu-remove-ads";
    if (html.indexOf('id="' + STYLE_ID + '"') === -1) {
      var style = '<style id="' + STYLE_ID + '">#CallAppContainer,.call-sohunews,.hy-guide-layer,.f[data-plate-ad-slot],#addDeskGuide,#articleFoldBtn,.lookall-box,.topics-recommend,.art-rec-news,#recommendReadMedium,#artRecNews,#hotArticle24,#PlateBlockHouse,.art-poster-container,#cardBottom{display:none!important}</style>';
      var headEnd = html.indexOf("</head>");
      if (headEnd !== -1) {
        html = html.slice(0, headEnd) + style + html.slice(headEnd);
        changed = true;
      }
    }

    // 6) 文章页：自动触发页面自身的展开逻辑（等价点击 #artLookAll），加载隐藏区加密图片并结束折叠；
    //    展开完成后页面脚本会给 .lookall-box 加 hide 类，据此停止。
    var AUTO_ID = "sohu-auto-unfold";
    if (html.indexOf('id="articleFoldBtn"') !== -1 && html.indexOf('id="' + AUTO_ID + '"') === -1) {
      var autoJs = '<script id="' + AUTO_ID + '">(function(){var n=0,t=setInterval(function(){var b=document.getElementById("artLookAll");if(b){if(b.classList.contains("hide")){clearInterval(t);return;}b.click();}if(++n>50){clearInterval(t);}},100);})();</script>';
      var bodyEnd = html.lastIndexOf("</body>");
      if (bodyEnd !== -1) {
        html = html.slice(0, bodyEnd) + autoJs + html.slice(bodyEnd);
        changed = true;
      }
    }

    if (!changed) { $done({}); return; }
    $done({ body: html });
  } catch (err) {
    $done({});
  }
})();
