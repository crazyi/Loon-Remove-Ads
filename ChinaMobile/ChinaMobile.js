// 中国移动 App 去广告脚本（Loon）
// 适用接口：client.app.coc.10086.cn/biz-orange/...，响应体为 x-pen:14 的 AES-128-CBC 加密 JSON
// 流程：解密 -> 删除广告字段 -> 按原格式重加密 -> 用请求头 x-nonce 重算响应头 r-token
// 协议细节（密钥/IV/r-token 公式）已用本机抓包（2026-12-25，App 12.5.9）验证

var AES_KEY = "RYV0hCV1lV25KYVJ";
var AES_IV = "VjFSQ1ZtVkQxRTlQ";

// 首页（getTopAreaList）整块删除的营销/广告区，20241010002 已在抓包中确认是「聚合类+单品」导购区
var HOME_AD_AREA_IDS = {
  "20250923002": 1, "20260529002": 1, "20260508002": 1, "20241010002": 1,
  "20251125008": 1, "20250609002": 1, "20250929002": 1, "20241115002": 1,
  "20241213006": 1, "20241115004": 1, "20241119002": 1
};

// 「我的」页（getMyPageNew）始终隐藏的营销位
var MY_ALWAYS_HIDE_AREAS = {
  "20230721012": 1, "20240206004": 1, "20230908006": 1,
  "20260610006": 1, "20250219002": 1, "20230721034": 1
};

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function getHeader(headers, wanted) {
  if (!headers) return undefined;
  wanted = wanted.toLowerCase();
  for (var name in headers) {
    if (hasOwn(headers, name) && name.toLowerCase() === wanted) return headers[name];
  }
  return undefined;
}

function setHeader(headers, wanted, value) {
  var lower = wanted.toLowerCase();
  for (var name in headers) {
    if (hasOwn(headers, name) && name.toLowerCase() === lower) {
      headers[name] = value;
      return;
    }
  }
  headers[wanted] = value;
}

function deleteHeader(headers, wanted) {
  var lower = wanted.toLowerCase();
  for (var name in headers) {
    if (hasOwn(headers, name) && name.toLowerCase() === lower) delete headers[name];
  }
}

function clearArray(obj, key) {
  if (obj && Array.isArray(obj[key]) && obj[key].length) {
    obj[key] = [];
    return true;
  }
  return false;
}

function clearObject(obj, key) {
  if (obj && obj[key] && typeof obj[key] === "object" && !Array.isArray(obj[key]) && Object.keys(obj[key]).length) {
    obj[key] = {};
    return true;
  }
  return false;
}

function isBannerArea(area) {
  if (!area) return false;
  if (area.areaType === "banner") return true;
  return /轮播|横幅|走马灯/.test(String(area.areaName || ""));
}

// 爱购/权益商城 H5（rightsmarket-h5-canvas）布局 JSON：明文 JSON，无 x-pen 加密
// 删除 AI 灵犀（Rights-LingxiComp）与悬浮广告（Rights-FloatComp）组件实例，组件不注册即不渲染
var RIGHTS_LAYOUT_RE = /^https?:\/\/res\.coc\.10086\.cn\/res\/cdn\/coc1\/fixedPath\/production\.rightsmarket-h5-canvas\.online\.layout\.[^\/?#]+\.json(?:[?#]|$)/i;

// 启动弹窗 / 抽屉 / 浮窗（multipleInterfaces/aggregationData）
function filterAggregationData(payload) {
  var b = payload.rspBody;
  if (!b || typeof b !== "object") return false;
  var changed = false;

  changed = clearArray(b, "popUpList") || changed;
  changed = clearObject(b, "cardPopup") || changed;
  changed = clearObject(b, "cardReminderPopup") || changed;
  changed = clearObject(b, "clipboardPop") || changed;
  changed = clearObject(b, "iopBirthdayPopup") || changed;
  changed = clearObject(b, "iopBridalGiftPopup") || changed;

  if (b.cardAdvers && typeof b.cardAdvers === "object") {
    changed = clearArray(b.cardAdvers, "dataList") || changed;
  }

  if (b.drawerOpens && Array.isArray(b.drawerOpens)) {
    var kept = b.drawerOpens.filter(function (item) {
      var subject = String((item && item.vSubject) || "");
      return subject.indexOf("关怀") >= 0 || subject.indexOf("英文") >= 0;
    });
    if (kept.length !== b.drawerOpens.length) {
      b.drawerOpens = kept;
      changed = true;
    }
  }

  if (b.suspensionAdver && typeof b.suspensionAdver === "object") {
    changed = clearArray(b.suspensionAdver, "floatingWindow") || changed;
    if (Array.isArray(b.suspensionAdver.pageList)) {
      var pages = b.suspensionAdver.pageList.filter(function (item) {
        var name = String((item && item.activityName) || "");
        return name.indexOf("5元话费") < 0 && name.indexOf("签到") < 0;
      });
      if (pages.length !== b.suspensionAdver.pageList.length) {
        b.suspensionAdver.pageList = pages;
        changed = true;
      }
    }
  }

  if (b.provinceCodeChanage && Array.isArray(b.provinceCodeChanage.areaList)) {
    b.provinceCodeChanage.areaList.forEach(function (area) {
      (area && Array.isArray(area.moduleList) ? area.moduleList : []).forEach(function (mod) {
        if (mod && Array.isArray(mod.adverList)) {
          var list = mod.adverList.filter(function (item) {
            return JSON.stringify(item).indexOf("签到") < 0;
          });
          if (list.length !== mod.adverList.length) {
            mod.adverList = list;
            changed = true;
          }
        }
      });
    });
  }
  return changed;
}

// 首页瀑布流（homePage/getTopAreaList）
function filterHomePage(payload) {
  var b = payload.rspBody;
  if (!b || !Array.isArray(b.areaList)) return false;
  var changed = false;

  var before = b.areaList.length;
  b.areaList = b.areaList.filter(function (area) {
    if (!area) return false;
    if (isBannerArea(area)) return false;
    if (HOME_AD_AREA_IDS[String(area.areaId)]) return false;
    return true;
  });
  if (b.areaList.length !== before) changed = true;

  b.areaList.forEach(function (area) {
    var id = String(area.areaId || "");
    var mods = area.moduleList;
    if (!Array.isArray(mods)) return;

    if (id === "20250829002") {
      var n1 = mods.length;
      area.moduleList = mods.filter(function (m) {
        return !m || m.moduleId !== "XBYYW01";
      });
      if (area.moduleList.length !== n1) changed = true;
      mods = area.moduleList;
    }

    if (id === "20250916002") {
      var n2 = mods.length;
      area.moduleList = mods.filter(function (m) {
        return !m || !/^XBYYW/.test(String(m.moduleId || ""));
      });
      if (area.moduleList.length !== n2) changed = true;
      mods = area.moduleList;
    }

    mods.forEach(function (m) {
      if (!m) return;
      if (id === "20250829008" && m.moduleId === "XBZB01" && Array.isArray(m.adverList)) {
        m.adverList.forEach(function (ad) {
          if (!ad) return;
          if (ad.cornerIsShow !== "0" || ad.vCornerMarkShow !== "0" || ad.vCornerMark !== "") {
            ad.cornerIsShow = "0";
            ad.vCornerMarkShow = "0";
            ad.vCornerMark = "";
            changed = true;
          }
        });
      }
      if (id === "20250829004" && m.moduleId === "XBAN01" && Array.isArray(m.adverList)) {
        var list = m.adverList.filter(function (ad) {
          return !/礼包|优惠|推广|活动/.test(JSON.stringify(ad));
        });
        if (list.length !== m.adverList.length) {
          m.adverList = list;
          changed = true;
        }
      }
    });
  });

  if (b.lastPageNo == 1 || (b.areaList.length === 0 && Number(b.lastPageNo) > 1 && b.lastPage !== true)) {
    if (b.lastPage !== true) {
      b.lastPage = true;
      changed = true;
    }
  }
  return changed;
}

// 「我的」页（myPageNew/getMyPageNew）
function filterMyPage(payload) {
  var b = payload.rspBody;
  if (!b || typeof b !== "object") return false;
  var changed = false;

  if (Array.isArray(b.areaList)) {
    var before = b.areaList.length;
    b.areaList = b.areaList.filter(function (area) {
      if (!area) return false;
      if (isBannerArea(area)) return false;
      if (MY_ALWAYS_HIDE_AREAS[String(area.areaId)]) return false;
      return true;
    });
    if (b.areaList.length !== before) changed = true;
  }

  if (Array.isArray(b.cubeList)) {
    b.cubeList.forEach(function (cube) {
      if (cube && String(cube.areaId) === "20260610008" && cube.isShow !== "0") {
        cube.isShow = "0";
        changed = true;
      }
    });
  }
  return changed;
}

// 「我的」页热卖套包营销瀑布流（mypage/getMyPageWaterFall，抓包确认 tabName=热卖套包，内容为套餐推广）
function filterMyPageWaterFall(payload) {
  var r = payload.rspBody;
  var changed = false;
  var tabs = Array.isArray(r) ? r : (r ? [r] : []);
  tabs.forEach(function (tab) {
    if (tab && typeof tab === "object") {
      changed = clearArray(tab, "marketingWaterFallESVoList") || changed;
    }
  });
  return changed;
}

// 标题栏广告图标（titleBar/getIcon）
function filterTitleIcon(payload) {
  var changed = false;
  function walk(node, depth) {
    if (depth > 8 || !node || typeof node !== "object") return;
    if (node.moduleId === "title_icon" && Array.isArray(node.adverList) && node.adverList.length) {
      node.adverList = [];
      changed = true;
    }
    for (var key in node) {
      if (hasOwn(node, key)) walk(node[key], depth + 1);
    }
  }
  walk(payload, 0);
  return changed;
}

// 搜索热词（searchWord/getSearchWordInfo）
function filterSearchWord(payload) {
  var b = payload.rspBody;
  return !!(b && clearArray(b, "searchWordList"));
}

// 营销 Toast（DH/toast/august/getToast）
function filterToast(payload) {
  var b = payload.rspBody;
  return !!(b && clearArray(b, "activity"));
}

// 启动初始化（DN/init/startInit）：开屏广告字段 startImgInfo / startImgurl / actionUrl
// 只删开屏素材字段，其余启动配置原样保留（整包 reject 会让客户端回退到本地缓存的开屏素材）
function filterStartInit(payload) {
  var b = payload && payload.rspBody;
  if (!b || typeof b !== "object") return false;
  var changed = false;
  ["startImgInfo", "startImgurl", "actionUrl"].forEach(function (key) {
    if (hasOwn(b, key)) {
      delete b[key];
      changed = true;
    }
  });
  return changed;
}

// 启动导航（DN/init/getNavigation）：删除 AI 灵犀悬浮球条目
// 抓包（302 / id 107814）确认：navigationList 中 lingxiFlag=1 的条目（navigationId=qw2305190519）
// 只带 lingxiPicture / lingxiPictureGlobal（AI灵犀头像）与 nativeFunc=3944，即首页左下角悬浮球
function filterNavigation(payload) {
  var b = payload && payload.rspBody;
  var svc = b && b.bnavigationService;
  if (!svc || !Array.isArray(svc.navigationList)) return false;
  var before = svc.navigationList.length;
  svc.navigationList = svc.navigationList.filter(function (item) {
    if (!item || typeof item !== "object") return false;
    if (String(item.lingxiFlag || "") === "1") return false;
    if (String(item.navigationId || "") === "qw2305190519") return false;
    return true;
  });
  return svc.navigationList.length !== before;
}

// 爱购/权益商城 H5 布局 JSON：移除 AI 灵犀与悬浮广告组件实例
function filterRightsLayout(payload) {
  if (!payload || !Array.isArray(payload.instanceList)) return false;
  var changed = false;
  payload.instanceList.forEach(function (row, index) {
    if (!Array.isArray(row)) return;
    var filtered = row.filter(function (item) {
      if (!item || typeof item !== "object") return true;
      var holder = item.instance && typeof item.instance === "object" ? item.instance : item;
      var moduleId = String(holder.moduleId || "");
      return !/LingxiComp|FloatComp/.test(moduleId);
    });
    if (filtered.length !== row.length) {
      payload.instanceList[index] = filtered;
      changed = true;
    }
  });
  return changed;
}

/* ------------------------- 编解码与加密 ------------------------- */

var BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var BASE64_MAP = (function () {
  var map = [];
  for (var i = 0; i < 64; i++) map[BASE64.charCodeAt(i)] = i;
  return map;
})();

function base64Decode(text) {
  text = String(text).replace(/\s+/g, "");
  var length = text.length;
  if (!length || length % 4 !== 0) throw new Error("base64");
  var bytes = [];
  for (var i = 0; i < length; i += 4) {
    var c0 = BASE64_MAP[text.charCodeAt(i)];
    var c1 = BASE64_MAP[text.charCodeAt(i + 1)];
    var code2 = text.charCodeAt(i + 2);
    var code3 = text.charCodeAt(i + 3);
    var c2 = code2 === 61 ? 0 : BASE64_MAP[code2];
    var c3 = code3 === 61 ? 0 : BASE64_MAP[code3];
    if (c0 === undefined || c1 === undefined || c2 === undefined || c3 === undefined) throw new Error("base64");
    var value = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes.push((value >>> 16) & 0xff);
    if (code2 !== 61) bytes.push((value >>> 8) & 0xff);
    if (code3 !== 61) bytes.push(value & 0xff);
  }
  return bytes;
}

function base64Encode(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var a = bytes[i];
    var b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    var c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    var value = (a << 16) | (b << 8) | c;
    out += BASE64.charAt((value >>> 18) & 0x3f);
    out += BASE64.charAt((value >>> 12) & 0x3f);
    out += i + 1 < bytes.length ? BASE64.charAt((value >>> 6) & 0x3f) : "=";
    out += i + 2 < bytes.length ? BASE64.charAt(value & 0x3f) : "=";
  }
  return out;
}

function utf8Encode(text) {
  var bytes = [];
  for (var i = 0; i < text.length; i++) {
    var code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      var low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

function utf8Decode(bytes) {
  var text = "";
  for (var i = 0; i < bytes.length;) {
    var first = bytes[i++];
    var code;
    if (first < 0x80) {
      code = first;
    } else if ((first & 0xe0) === 0xc0) {
      code = ((first & 0x1f) << 6) | (bytes[i++] & 0x3f);
    } else if ((first & 0xf0) === 0xe0) {
      code = ((first & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
    } else {
      code = ((first & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
    }
    if (code <= 0xffff) {
      text += String.fromCharCode(code);
    } else {
      code -= 0x10000;
      text += String.fromCharCode(0xd800 | (code >> 10), 0xdc00 | (code & 0x3ff));
    }
  }
  return text;
}

function aesCbcDecrypt(bytes, key, iv) {
  return $crypto.aes.decrypt(new Uint8Array(bytes), {
    mode: "cbc",
    key: new Uint8Array(key),
    iv: new Uint8Array(iv),
    padding: "pkcs7"
  });
}

function aesCbcEncrypt(bytes, key, iv) {
  return $crypto.aes.encrypt(new Uint8Array(bytes), {
    mode: "cbc",
    key: new Uint8Array(key),
    iv: new Uint8Array(iv),
    padding: "pkcs7"
  }).ciphertext;
}

// 纯 JS MD5（Loon 运行时没有内置 MD5，用于重算 r-token）
function md5(text) {
  var bytes = utf8Encode(text);
  var bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  var low = bitLength >>> 0;
  var high = Math.floor(bitLength / 0x100000000) >>> 0;
  for (var i = 0; i < 4; i++) bytes.push((low >>> (8 * i)) & 0xff);
  for (i = 0; i < 4; i++) bytes.push((high >>> (8 * i)) & 0xff);

  var shifts = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  var constants = [];
  for (i = 0; i < 64; i++) constants[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

  var a0 = 0x67452301;
  var b0 = 0xefcdab89;
  var c0 = 0x98badcfe;
  var d0 = 0x10325476;

  for (var offset = 0; offset < bytes.length; offset += 64) {
    var words = new Array(16);
    for (i = 0; i < 16; i++) {
      var at = offset + i * 4;
      words[i] = (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
    }
    var a = a0, b = b0, c = c0, d = d0;
    for (i = 0; i < 64; i++) {
      var f, g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      var oldD = d;
      d = c;
      c = b;
      var sum = (a + (f >>> 0) + constants[i] + words[g]) >>> 0;
      b = (b + (((sum << shifts[i]) | (sum >>> (32 - shifts[i]))) >>> 0)) >>> 0;
      a = oldD;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  function leHex(value) {
    var s = "";
    for (var j = 0; j < 4; j++) s += ("0" + ((value >>> (j * 8)) & 0xff).toString(16)).slice(-2);
    return s;
  }
  return leHex(a0) + leHex(b0) + leHex(c0) + leHex(d0);
}

/* ------------------------------- 入口 ------------------------------- */

(function () {
  var url = ($request && $request.url) || "";
  var isRightsLayout = RIGHTS_LAYOUT_RE.test(url);
  // 请求阶段（request 脚本，无 $response）：剥离爱购布局请求的缓存校验头，
  // 强制服务器返回完整 200 响应，让响应脚本能改写（304 时拿不到 body，灵犀/悬浮组件去不掉）
  if (typeof $response === "undefined" || !$response) {
    if (isRightsLayout) {
      var reqHeaders = ($request && $request.headers) || {};
      var outHeaders = {};
      for (var reqName in reqHeaders) {
        if (!hasOwn(reqHeaders, reqName)) continue;
        var reqLower = reqName.toLowerCase();
        if (reqLower === "if-none-match" || reqLower === "if-modified-since") continue;
        outHeaders[reqName] = reqHeaders[reqName];
      }
      $done({ headers: outHeaders });
      return;
    }
    $done({});
    return;
  }
  var headers = $response.headers || null;
  var responseBody = $response.body;
  if (!headers || !responseBody) {
    $done({});
    return;
  }
  if (!isRightsLayout && String(getHeader(headers, "x-pen")) !== "14") {
    $done({});
    return;
  }

  // 仅在响应没有被压缩时，才按 content-length 截断（明文布局 JSON 若为 gzip/br，
  // content-length 是压缩后长度，比解压后正文小得多，截断会破坏 JSON 导致解析失败、脚本空转）
  var contentEncoding = String(getHeader(headers, "content-encoding") || "").toLowerCase();
  var declaredLength = parseInt(getHeader(headers, "content-length"), 10);
  if (!contentEncoding && declaredLength > 0 && declaredLength < responseBody.length) {
    responseBody = responseBody.slice(0, declaredLength);
  }

  var payload;
  var changed = false;
  if (isRightsLayout) {
    try {
      payload = JSON.parse(responseBody);
    } catch (e) {
      $done({});
      return;
    }
    changed = filterRightsLayout(payload);
    if (!changed || !payload || typeof payload !== "object") {
      $done({});
      return;
    }
    var layoutBody = JSON.stringify(payload);
    var layoutHeaders = {};
    for (var layoutName in headers) {
      if (hasOwn(headers, layoutName)) layoutHeaders[layoutName] = headers[layoutName];
    }
    deleteHeader(layoutHeaders, "content-length");
    // 原响应为 gzip/br，改成明文 JSON 后必须同时去掉 content-encoding
    deleteHeader(layoutHeaders, "content-encoding");
    $done({ body: layoutBody, headers: layoutHeaders });
    return;
  }

  var cipherText = responseBody.replace(/\s+/g, "");

  try {
    payload = JSON.parse(utf8Decode(aesCbcDecrypt(base64Decode(cipherText), utf8Encode(AES_KEY), utf8Encode(AES_IV))));
  } catch (e) {
    $done({});
    return;
  }
  if (!payload || typeof payload !== "object") {
    $done({});
    return;
  }
  if (/\/DN\/init\/startInit(?:\?|$)/.test(url)) {
    changed = filterStartInit(payload);
  } else if (/\/DN\/init\/getNavigation(?:\?|$)/.test(url)) {
    changed = filterNavigation(payload);
  } else if (/\/DN\/multipleInterfaces\/aggregationData(?:\?|$)/.test(url)) {
    changed = filterAggregationData(payload);
  } else if (/\/DN\/homePage\/getTopAreaList(?:\?|$)/.test(url)) {
    changed = filterHomePage(payload);
  } else if (/\/DN\/myPageNew\/getMyPageNew(?:\?|$)/.test(url)) {
    changed = filterMyPage(payload);
  } else if (/\/DN\/mypage\/getMyPageWaterFall(?:\?|$)/.test(url)) {
    changed = filterMyPageWaterFall(payload);
  } else if (/\/DN\/titleBar\/getIcon(?:\?|$)/.test(url)) {
    changed = filterTitleIcon(payload);
  } else if (/\/DN\/searchWord\/getSearchWordInfo(?:\?|$)/.test(url)) {
    changed = filterSearchWord(payload);
  } else if (/\/DH\/toast\/august\/getToast(?:\?|$)/.test(url)) {
    changed = filterToast(payload);
  }

  if (!changed) {
    $done({});
    return;
  }

  var newBody;
  try {
    newBody = base64Encode(aesCbcEncrypt(utf8Encode(JSON.stringify(payload)), utf8Encode(AES_KEY), utf8Encode(AES_IV)));
  } catch (e) {
    $done({});
    return;
  }

  var outHeaders = {};
  for (var name in headers) {
    if (hasOwn(headers, name)) outHeaders[name] = headers[name];
  }
  var nonce = getHeader(($request && $request.headers) || {}, "x-nonce");
  if (nonce !== undefined && nonce !== null && nonce !== "") {
    setHeader(outHeaders, "r-token", md5(String(nonce) + "+" + newBody));
  }
  deleteHeader(outHeaders, "content-length");
  $done({ body: newBody, headers: outHeaders });
})();
