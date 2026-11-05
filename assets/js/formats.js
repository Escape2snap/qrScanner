/*
 * 码制过滤预设。
 *
 * formats 为空数组表示不过滤（识别全部）。
 * 其余用的是 zxing-wasm 的「元格式」名（AllMatrix / AllLinear / ...），
 * 传一个就能匹配一整组，不用逐个列。
 */

export var FORMAT_FILTERS = [
  { id: "all", label: "全部码制", formats: [],
    desc: "不过滤，识别引擎支持的全部码制。" },
  { id: "qr", label: "仅二维码", formats: ["QRCode"],
    desc: "QR Code 及其变体：Model 1/2、Micro QR、rMQR。" },
  { id: "matrix", label: "二维 / 矩阵码", formats: ["AllMatrix"],
    desc: "所有矩阵码：QR、Data Matrix、Aztec、PDF417、MaxiCode。" },
  { id: "linear", label: "一维条码", formats: ["AllLinear"],
    desc: "所有线性条码：EAN、UPC、Code 39/93/128、ITF、Codabar 等。" },
  { id: "retail", label: "零售商品码", formats: ["AllRetail"],
    desc: "EAN-13/8、UPC-A/E、GS1 DataBar 全系列。" },
  { id: "industrial", label: "工业条码", formats: ["AllIndustrial"],
    desc: "Code 39/93/128、ITF、Codabar、Telepen 等。" }
];

export var FILTERS = {};
FORMAT_FILTERS.forEach(function (f) { FILTERS[f.id] = f; });
