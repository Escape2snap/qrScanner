/*
 * 扫码工坊 —— 装配层。
 *
 * 这里只做三件事：取元素、绑事件、把摄像头帧喂给解码器。具体实现分散在：
 *   js/formats.js  码制过滤预设（纯数据）
 *   js/engine.js   ZXing 读取封装
 *   js/camera.js   摄像头与抓帧
 *   js/view.js     界面渲染
 */

import { FORMAT_FILTERS, FILTERS } from "./js/formats.js";
import { decode, isAvailable, DECODE } from "./js/engine.js";
import { createCamera, listCameras } from "./js/camera.js";
import { createView, isLink } from "./js/view.js";

var $ = function (id) { return document.getElementById(id); };

var el = {
  video: $("video"), viewfinder: $("viewfinder"), note: $("note"),
  camState: $("cam-state"), stat: $("stat"),
  statusDot: $("status-dot"), statusText: $("status-text"),
  toggle: $("toggle"), toggleLabel: $("toggle-label"), toggleIcon: $("toggle-icon"),
  device: $("device"), torch: $("torch"),
  deviceHint: $("device-hint"),
  filter: $("filter"), filterDesc: $("filter-desc"),
  filterCount: $("filter-count"),
  continuous: $("continuous"), multi: $("multi"), beep: $("beep"),
  result: $("result"), resultMeta: $("result-meta"), resultTags: $("result-tags"),
  resultFormat: $("result-format"), resultSymbology: $("result-symbology"),
  copy: $("copy"), open: $("open"), clear: $("clear"), history: $("history"),
  historyEmpty: $("history-empty"), historyCount: $("history-count")
};

var view = createView(el);
var camera = createCamera(el.video);

/* 抓帧画布：不在 DOM 里，纯中间产物 */
var canvas = document.createElement("canvas");
var ctx = canvas.getContext("2d", { willReadFrequently: true });

var DECODE_INTERVAL_MS = 150;
var DEDUP_MS = 2500;

var scanning = false;
var decoding = false;
var lastDecodeAt = 0;
var lastText = "";
var lastTextAt = 0;
var frames = 0;
var hits = 0;
var history = [];
var audio = null;

/* ================= 提示音 ================= */
/* AudioContext 必须在用户手势里创建，所以第一次点「开始扫描」时才建 */
function unlockAudio() {
  if (audio) return;
  try {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audio = new Ctx();
  } catch (e) { audio = null; }
}

function beep() {
  if (!el.beep.checked || !audio) return;
  try {
    var osc = audio.createOscillator();
    var gain = audio.createGain();
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.type = "sine";
    osc.frequency.value = 1046;
    gain.gain.setValueAtTime(0.07, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.13);
    osc.start();
    osc.stop(audio.currentTime + 0.14);
  } catch (e) {}
}

/* 开始 / 停止共用一套按钮状态，避免直接改 textContent 把图标一起冲掉 */
function setToggleState(on) {
  el.toggleLabel.textContent = on ? "停止扫描" : "开始扫描";
  el.toggleIcon.setAttribute("href", on ? "#i-pause" : "#i-play");
  el.toggle.setAttribute("aria-pressed", String(on));
  el.toggle.dataset.state = on ? "scanning" : "idle";
}

/* 窄屏是单列：参数卡在前、取景器在后。开始扫描后把取景器滚进视野，
   否则用户要在“扫描中”状态下自己往下找画面。 */
function revealViewfinder() {
  if (!window.matchMedia("(max-width: 64rem)").matches) return;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.viewfinder.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
}

/* ================= 界面初始化 ================= */
function buildFilters() {
  FORMAT_FILTERS.forEach(function (f) {
    var option = document.createElement("option");
    option.value = f.id;
    option.textContent = f.label;
    el.filter.appendChild(option);
  });
  el.filterCount.textContent = FORMAT_FILTERS.length + " 组";
  el.filterDesc.textContent = FILTERS.all.desc;
}

function buildDevices(devices, currentId) {
  el.device.innerHTML = "";
  if (!devices.length) {
    el.deviceHint.textContent = "无可用设备";
    var none = document.createElement("option");
    none.textContent = "未检测到摄像头";
    none.value = "";
    el.device.appendChild(none);
    el.device.disabled = true;
    return;
  }
  el.device.disabled = false;
  el.deviceHint.textContent = "后置优先";
  devices.forEach(function (d, i) {
    var option = document.createElement("option");
    option.value = d.deviceId;
    option.textContent = d.label || ("摄像头 " + (i + 1));
    el.device.appendChild(option);
  });
  if (currentId) el.device.value = currentId;
}

/* ================= 扫描循环 ================= */
function readOptions() {
  var filter = FILTERS[el.filter.value] || FILTERS.all;
  var options = {
    tryHarder: true,
    /*
     * 对矩阵码做形态学闭运算去噪，治「颗粒噪声把模块吃掉」的情况。
     * 官方默认 false 且标着 experimental。
     *
     * 开着的理由只是代价低（约 1ms，只影响二维码，一维码不受影响），
     * 不是因为它有稳定收益：早期一次测试里它救回过一张加噪的 Data Matrix，
     * 但换实现路径复现时收益没再出现（±100 / ±140 噪声下开关都能读出）。
     * 别指望它解决严重的图像退化。
     */
    tryDenoise: true,
    maxNumberOfSymbols: el.multi.checked ? 8 : 1
  };
  if (filter.formats.length) options.formats = filter.formats;
  return options;
}

function remember(item) {
  var now = new Date();
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  var entry = {
    text: item.text,
    format: item.format,
    symbology: item.symbology,
    clock: pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds())
  };
  history.unshift(entry);
  if (history.length > 50) history.length = 50;
  view.renderHistory(history, function (picked) { view.showResult(picked); });
  return entry;
}

function handleResults(results) {
  var fresh = results.filter(function (r) { return r && r.text; });
  if (!fresh.length) return;

  var now = performance.now();
  var primary = fresh[0];

  /* 同一个码会连续命中几十帧，加冷却免得刷屏 */
  if (primary.text === lastText && now - lastTextAt < DEDUP_MS) return;
  lastText = primary.text;
  lastTextAt = now;

  hits += 1;
  /* remember 返回历史条目，主结果直接复用它。
     之前这里又单独调了一次 remember(primary)，导致每命中一次历史多出一条重复。 */
  var entries = fresh.map(remember);
  view.showResult(entries[0]);
  view.stat(frames + " 帧 / " + hits + " 次命中");
  beep();

  /* 非连续模式：扫到一次就停 */
  if (!el.continuous.checked) stopScan("已扫到内容");
}

function tick() {
  if (!scanning || decoding) return;
  var now = performance.now();
  if (now - lastDecodeAt < DECODE_INTERVAL_MS) return;
  lastDecodeAt = now;

  var imageData = camera.grab(canvas, ctx);
  if (!imageData) return;

  frames += 1;
  decoding = true;
  decode(imageData, readOptions())
    .then(function (out) {
      if (out.status === DECODE.OK) handleResults(out.results);
      else if (out.status === DECODE.UNAVAILABLE) stopScan("解码引擎未加载");
    })
    .catch(function () { /* 单帧失败直接丢掉，下一帧继续 */ })
    .then(function () {
      decoding = false;
      if (frames % 10 === 0) view.stat(frames + " 帧 / " + hits + " 次命中");
    });
}

function loop() {
  if (!scanning) return;
  tick();
  if (el.video.requestVideoFrameCallback) {
    el.video.requestVideoFrameCallback(loop);
  } else {
    setTimeout(loop, 100);
  }
}

/* ================= 启动 / 停止 ================= */
async function startScan() {
  if (!isAvailable()) {
    view.camState("不可用", "error");
    view.note("解码引擎未加载：vendor/zxing-wasm/reader.js 加载失败。", true);
    revealViewfinder();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    view.camState("不可用", "error");
    view.note(
      "这个环境拿不到摄像头。\n\n" +
      "浏览器只在安全上下文（HTTPS 或 localhost）下提供 getUserMedia，" +
      "用 http:// 加域名或 IP 访问时它根本不存在。",
      true
    );
    revealViewfinder();
    return;
  }

  unlockAudio();
  el.toggle.disabled = true;
  el.toggle.classList.add("is-busy");
  view.note("正在启动摄像头…");
  view.camState("启动中", "starting");

  try {
    var chosen = el.device.value;
    var track = await camera.start(chosen ? { deviceId: chosen } : { facing: "environment" });

    var front = /front|user|facetime/i.test(track.label || "");
    view.mirrored(front);

    scanning = true;
    decoding = false;
    frames = 0;
    lastText = "";
    view.showVideo(true);
    view.camState("扫描中", "scanning");
    view.stat("0 帧 / 0 次命中");
    setToggleState(true);
    revealViewfinder();

    el.torch.disabled = !camera.supportsTorch();
    if (el.torch.disabled) el.torch.checked = false;

    /* 先开扫。设备列表只是补充信息；enumerateDevices 在部分环境会挂住，
       不能让它挡住扫描循环和“停止”按钮。 */
    loop();

    /* 拿到权限后 label 才有内容，这时再列一次设备 */
    listCameras().then(function (devices) {
      buildDevices(devices, camera.deviceId());
    }).catch(function () { /* 列表失败不影响扫描 */ });
  } catch (err) {
    scanning = false;
    decoding = false;
    camera.stop();
    setToggleState(false);
    view.showVideo(false);
    view.camState("出错", "error");
    var name = err && err.name ? err.name : "";
    var message = err && err.message ? err.message : String(err);
    if (name === "NotAllowedError") {
      view.note("摄像头权限被拒绝。\n\n在浏览器地址栏的权限设置里允许后重试。", true);
    } else if (name === "NotFoundError" || name === "OverconstrainedError") {
      view.note("找不到可用的摄像头。\n\n换一个设备，或者检查摄像头是否被其他程序占用。", true);
    } else {
      view.note("启动失败：" + name + "\n" + message, true);
    }
    revealViewfinder();
  } finally {
    el.toggle.disabled = false;
    el.toggle.classList.remove("is-busy");
  }
}

function stopScan(reason) {
  scanning = false;
  decoding = false;
  camera.stop();
  el.torch.disabled = true;
  el.torch.checked = false;
  setToggleState(false);
  view.showVideo(false);
  view.camState("未启动", "off");
  view.note(reason || "点「开始扫描」并允许摄像头权限");
}

function toggleScan() {
  if (scanning) stopScan();
  else startScan();
}

/* ================= 交互绑定 ================= */
el.toggle.addEventListener("click", toggleScan);

/* Match the Esc UI starter pattern: the primary action is reachable from the
   keyboard without adding a second visible control. */
document.addEventListener("keydown", function (event) {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    if (!el.toggle.disabled) el.toggle.click();
  }
});

el.device.addEventListener("change", function () {
  if (scanning) startScan();
});

el.torch.addEventListener("change", async function () {
  var ok = await camera.setTorch(el.torch.checked);
  if (!ok) el.torch.checked = false;
});

el.filter.addEventListener("change", function () {
  var filter = FILTERS[el.filter.value];
  if (filter) el.filterDesc.textContent = filter.desc;
  lastText = "";
  lastTextAt = 0;
});

el.copy.addEventListener("click", function () {
  var text = el.result.textContent;
  if (!text || !navigator.clipboard) return view.flash(el.copy, "浏览器不支持");
  navigator.clipboard.writeText(text)
    .then(function () { view.flash(el.copy, "已复制"); })
    .catch(function () { view.flash(el.copy, "复制失败"); });
});

el.open.addEventListener("click", function () {
  var text = el.result.textContent;
  if (!isLink(text)) return;
  window.open(text, "_blank", "noopener");
});

el.clear.addEventListener("click", function () {
  history = [];
  view.renderHistory(history, function () {});
  view.clearResult();
  frames = 0;
  hits = 0;
  lastText = "";
  view.stat("0 帧 / 0 次命中");
});

/* 切到后台就停流：iOS 上后台继续跑会中断，回来还得重启 */
document.addEventListener("visibilitychange", function () {
  if (document.hidden && scanning) stopScan("已切到后台，扫描停止");
});

window.addEventListener("pagehide", function () {
  if (scanning) camera.stop();
});

/* ================= 启动 ================= */
buildFilters();
view.clearResult();
view.renderHistory(history, function (picked) { view.showResult(picked); });

/* 没授权时也能列出设备，只是 label 为空 */
listCameras().then(function (devices) { buildDevices(devices, ""); }).catch(function () {
  buildDevices([], "");
});

if (!window.isSecureContext) {
  view.camState("不可用", "error");
  view.note(
    "当前不是安全上下文，摄像头不可用。\n\n" +
    "请通过 HTTPS 或 localhost 访问。",
    true
  );
} else if (!isAvailable()) {
  view.camState("不可用", "error");
  view.note("解码引擎未加载：vendor/zxing-wasm/reader.js 加载失败。", true);
}
