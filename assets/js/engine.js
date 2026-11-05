/*
 * ZXing-C++ WebAssembly 读取封装。
 *
 * 和生成端（qrGenerator）用的是同一个库的不同子包：那边是 writer，
 * 这边是 reader。wasm 默认从 jsDelivr CDN 取，必须覆盖 locateFile 才能自托管，
 * 否则断网 / 内网 / 有 CSP 的环境直接白屏。
 */

var WASM_FILE = "vendor/zxing-wasm/zxing_reader.wasm";

var ZXing = typeof window === "undefined" ? undefined : window.ZXingWASM;

export var DECODE = {
  OK: "ok",
  EMPTY: "empty",
  UNAVAILABLE: "unavailable"
};

var prepared = false;

function prepare() {
  if (prepared || !ZXing || !ZXing.prepareZXingModule) return;
  ZXing.prepareZXingModule({
    overrides: {
      locateFile: function (path, prefix) {
        if (path.slice(-5) === ".wasm") {
          return new URL(WASM_FILE, document.baseURI).href;
        }
        return prefix + path;
      }
    }
  });
  prepared = true;
}

export function isAvailable() { return Boolean(ZXing); }

/*
 * 解一帧。返回 results 数组，每项有 text / format / symbology。
 * 注意 readBarcodes 传 ImageData 比传 <video> 快得多 —— 视频元素过去会被
 * 内部先截帧再转 ImageData，等于白跑一遍。
 */
export async function decode(imageData, options) {
  if (!ZXing) return { status: DECODE.UNAVAILABLE };
  prepare();

  var results = await ZXing.readBarcodes(imageData, options);
  if (!results || results.length === 0) return { status: DECODE.EMPTY };
  return { status: DECODE.OK, results: results };
}
