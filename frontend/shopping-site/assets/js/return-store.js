/*
  return-store.js
  退换货数据模型（localStorage）
  - 支持退货、换尺码、补发配件三种类型
  - 流程步骤：审核 → 寄回 → 仓库质检 → 退款/重发
  - 仓库质检可标记"穿着痕迹"并附图
*/

import { readJSON, writeJSON } from "./store.js";

const RETURN_KEY = "aurora_returns_v1";

const STEP_KEYS = ["review", "ship_back", "inspect", "resolve"];

const TYPE_LABELS = {
  return: "退货退款",
  exchange: "换尺码",
  accessory: "补发配件"
};

const STATUS_LABELS = {
  reviewing: "审核中",
  shipping_back: "待寄回",
  inspecting: "仓库质检中",
  wear_found: "发现穿着痕迹",
  refunding: "退款中",
  reshipping: "重发中",
  completed: "已完成",
  rejected: "已驳回"
};

function normalize(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((r) => ({
      id: String(r?.id || ""),
      orderId: String(r?.orderId || ""),
      type: ["return", "exchange", "accessory"].includes(r?.type) ? r.type : "return",
      reason: String(r?.reason || ""),
      status: String(r?.status || "reviewing"),
      createdAt: Number(r?.createdAt || Date.now()),
      updatedAt: Number(r?.updatedAt || Date.now()),
      timeline: normalizeTimeline(r?.timeline),
      wearPhotos: Array.isArray(r?.wearPhotos) ? r.wearPhotos : [],
      wearNote: String(r?.wearNote || ""),
      appealText: String(r?.appealText || ""),
      appealSubmitted: Boolean(r?.appealSubmitted),
      exchangeSize: String(r?.exchangeSize || ""),
      accessoryName: String(r?.accessoryName || "")
    }))
    .filter((r) => r.id);
}

function normalizeTimeline(tl) {
  if (!Array.isArray(tl)) return buildDefaultTimeline();
  if (tl.length === 4 && tl.every((t) => t && t.step)) return tl;
  return buildDefaultTimeline();
}

function buildDefaultTimeline() {
  return STEP_KEYS.map((step) => ({
    step,
    status: step === "review" ? "active" : "pending",
    time: "",
    note: ""
  }));
}

export function getReturns() {
  return normalize(readJSON(RETURN_KEY, []));
}

export function saveReturns(list) {
  writeJSON(RETURN_KEY, normalize(list));
}

export function createReturnRequest({ orderId, type, reason, exchangeSize, accessoryName }) {
  if (!orderId) throw new Error("缺少订单号");
  if (!reason?.trim()) throw new Error("请填写申请理由");
  if (type === "exchange" && !exchangeSize?.trim()) throw new Error("请填写目标尺码");
  if (type === "accessory" && !accessoryName?.trim()) throw new Error("请填写需要补发的配件名称");

  const returns = getReturns();
  const now = Date.now();
  const id = `R${now}`;
  const rec = {
    id,
    orderId: String(orderId || ""),
    type: type || "return",
    reason: String(reason || ""),
    status: "reviewing",
    createdAt: now,
    updatedAt: now,
    timeline: [
      { step: "review", status: "active", time: fmtISO(now), note: "已提交申请，等待审核" },
      { step: "ship_back", status: "pending", time: "", note: "" },
      { step: "inspect", status: "pending", time: "", note: "" },
      { step: "resolve", status: "pending", time: "", note: "" }
    ],
    wearPhotos: [],
    wearNote: "",
    appealText: "",
    appealSubmitted: false,
    exchangeSize: String(exchangeSize || ""),
    accessoryName: String(accessoryName || "")
  };
  saveReturns([rec, ...returns]);
  return rec;
}

export function advanceReturn(id) {
  const returns = getReturns();
  const idx = returns.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const rec = returns[idx];
  const now = Date.now();

  const activeIdx = rec.timeline.findIndex((t) => t.status === "active");
  if (activeIdx < 0) return rec;

  rec.timeline[activeIdx].status = "done";
  rec.timeline[activeIdx].time = rec.timeline[activeIdx].time || fmtISO(now);

  if (activeIdx + 1 < rec.timeline.length) {
    rec.timeline[activeIdx + 1].status = "active";
    rec.timeline[activeIdx + 1].time = fmtISO(now);

    const nextStep = rec.timeline[activeIdx + 1].step;
    if (nextStep === "ship_back") {
      rec.status = "shipping_back";
      rec.timeline[activeIdx + 1].note = "请将商品寄回仓库";
    } else if (nextStep === "inspect") {
      rec.status = "inspecting";
      rec.timeline[activeIdx + 1].note = "仓库正在质检";
    } else if (nextStep === "resolve") {
      rec.status = rec.type === "return" ? "refunding" : "reshipping";
      rec.timeline[activeIdx + 1].note =
        rec.type === "return" ? "退款处理中" : rec.type === "exchange" ? "换码重发中" : "配件补发中";
    }
  } else {
    rec.status = "completed";
    rec.timeline[activeIdx].note = rec.timeline[activeIdx].note || "已完成";
  }

  rec.updatedAt = now;
  saveReturns(returns);
  return rec;
}

export function markWearFound(id, photos, note) {
  const returns = getReturns();
  const idx = returns.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const rec = returns[idx];
  rec.status = "wear_found";
  rec.wearPhotos = Array.isArray(photos) ? photos : [];
  rec.wearNote = String(note || "");
  rec.updatedAt = Date.now();

  const inspectStep = rec.timeline.find((t) => t.step === "inspect");
  if (inspectStep) {
    inspectStep.note = "发现穿着痕迹，等待用户确认";
  }

  saveReturns(returns);
  return rec;
}

export function submitAppeal(id, text) {
  const returns = getReturns();
  const idx = returns.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const rec = returns[idx];
  rec.appealText = String(text || "");
  rec.appealSubmitted = true;
  rec.status = "inspecting";
  rec.updatedAt = Date.now();

  const inspectStep = rec.timeline.find((t) => t.step === "inspect");
  if (inspectStep) {
    inspectStep.note = "用户已申诉，仓库重新核验中";
  }

  saveReturns(returns);
  return rec;
}

export function deleteReturn(id) {
  const returns = getReturns().filter((r) => r.id !== id);
  saveReturns(returns);
}

export function getReturnsByOrder(orderId) {
  return getReturns().filter((r) => r.orderId === orderId);
}

export { TYPE_LABELS, STATUS_LABELS, STEP_KEYS };

function fmtISO(ts) {
  const d = new Date(Number(ts) || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
