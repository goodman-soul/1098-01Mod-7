/*
  pages/returns.js
  - 退换货进度列表
  - 进度条步骤展示
  - 穿着痕迹照片 + 申诉入口
  - 演示：推进步骤、标记穿着痕迹
  - 一眼看出处理中的订单（左侧边框 + 脉冲圆点）
*/

import {
  getReturns,
  saveReturns,
  advanceReturn,
  markWearFound,
  submitAppeal,
  deleteReturn,
  TYPE_LABELS,
  STATUS_LABELS,
  STEP_KEYS
} from "../return-store.js";
import { toast } from "../app.js";

const STEP_LABELS = {
  review: "审核",
  ship_back: "寄回",
  inspect: "仓库质检",
  resolve: "退款/重发"
};

const STEP_ICONS = {
  review: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" stroke="currentColor" stroke-width="1.6"/><rect x="9" y="3" width="6" height="4" rx="1" stroke="currentColor" stroke-width="1.6"/><path d="M9 12h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M9 16h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  ship_back: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3 9h14l-2 8H8L3 9Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M3 9 2 5H0" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="20" r="1" fill="currentColor"/><circle cx="15" cy="20" r="1" fill="currentColor"/></svg>`,
  inspect: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z" stroke="currentColor" stroke-width="1.6"/><path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M7 10l2 2 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  resolve: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z" stroke="currentColor" stroke-width="1.6"/><path d="M8 12l3 3 5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
};

function esc(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtTime(ts) {
  const d = new Date(Number(ts) || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isProcessing(rec) {
  return !["completed", "rejected"].includes(rec.status);
}

function statusChipClass(status) {
  if (status === "completed") return "return-chip return-chip--ok";
  if (status === "wear_found") return "return-chip return-chip--warn";
  if (status === "rejected") return "return-chip return-chip--danger";
  return "return-chip return-chip--processing";
}

function renderSummary(returns) {
  const processing = returns.filter(isProcessing).length;
  const wearFound = returns.filter((r) => r.status === "wear_found").length;
  const completed = returns.filter((r) => r.status === "completed").length;

  return `
    <div class="return-summary">
      <div class="return-summary__item return-summary__item--processing">
        <strong>${processing}</strong> 处理中
      </div>
      <div class="return-summary__item return-summary__item--wear">
        <strong>${wearFound}</strong> 穿着痕迹
      </div>
      <div class="return-summary__item return-summary__item--done">
        <strong>${completed}</strong> 已完成
      </div>
    </div>
  `;
}

function renderProgressSteps(timeline) {
  return `
    <div class="return-progress">
      ${timeline
        .map((t, i) => {
          const isLast = i === timeline.length - 1;
          return `
            <div class="return-step return-step--${t.status}">
              <div class="return-step__icon">${STEP_ICONS[t.step] || ""}</div>
              <div class="return-step__dot return-step__dot--${t.status}"></div>
              <div class="return-step__body">
                <div class="return-step__label">${STEP_LABELS[t.step] || t.step}</div>
                ${t.time ? `<div class="return-step__time">${esc(t.time)}</div>` : ""}
                ${t.note ? `<div class="return-step__note">${esc(t.note)}</div>` : ""}
              </div>
            </div>
            ${!isLast ? `<div class="return-step__line return-step__line--${t.status === "done" ? "done" : "pending"}"></div>` : ""}
          `;
        })
        .join("")}
    </div>
  `;
}

function renderWearSection(rec) {
  if (rec.status !== "wear_found" && !(rec.wearPhotos.length > 0 && rec.status === "inspecting")) return "";

  const photosHtml = rec.wearPhotos.length
    ? `<div class="return-wear-photos">
        ${rec.wearPhotos.map((p, idx) => `<div class="return-wear-photo" data-role="wear-photo" data-src="${esc(p)}" data-idx="${idx}" title="点击查看大图"><img src="${esc(p)}" alt="穿着痕迹照片" loading="lazy" /></div>`).join("")}
      </div>`
    : `<div class="return-wear-placeholder">仓库尚未上传照片（演示）</div>`;

  const appealHtml = rec.appealSubmitted
    ? `<div class="return-appeal return-appeal--submitted">
        <div class="return-appeal__title">申诉已提交</div>
        <div class="return-appeal__text">${esc(rec.appealText)}</div>
        <div class="return-appeal__hint">仓库将重新核验，请留意进度更新</div>
      </div>`
    : `<div class="return-appeal" data-role="appeal-section" data-id="${esc(rec.id)}">
        <div class="return-appeal__title">对穿着痕迹有异议？</div>
        <div class="return-appeal__desc">如认为判定有误，可提交申诉说明，仓库将重新核验。</div>
        <textarea class="return-appeal__input" data-role="appeal-input" placeholder="请描述您的申诉理由..." rows="3"></textarea>
        <button class="btn primary" type="button" data-action="submit-appeal" data-id="${esc(rec.id)}">提交申诉</button>
      </div>`;

  return `
    <div class="return-wear-card">
      <div class="return-wear-header">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 9v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="16" r="1" fill="currentColor"/><path d="M10.3 3a1.8 1.8 0 0 1 3.4 0 6.2 6.2 0 0 1 5 3.4 1.8 1.8 0 0 1 1.8 3.2 6.2 6.2 0 0 1 0 6.8 1.8 1.8 0 0 1-1.8 3.2 6.2 6.2 0 0 1-5 3.4 1.8 1.8 0 0 1-3.4 0 6.2 6.2 0 0 1-5-3.4 1.8 1.8 0 0 1-1.8-3.2 6.2 6.2 0 0 1 0-6.8A1.8 1.8 0 0 1 5.3 6.4a6.2 6.2 0 0 1 5-3.4Z" stroke="currentColor" stroke-width="1.6"/></svg>
        <span>发现穿着痕迹</span>
        ${rec.wearPhotos.length ? `<span class="return-wear-count">${rec.wearPhotos.length} 张照片</span>` : ""}
      </div>
      ${rec.wearNote ? `<div class="return-wear-note">${esc(rec.wearNote)}</div>` : ""}
      ${photosHtml}
      ${appealHtml}
    </div>
  `;
}

function renderReturnCard(rec) {
  const typeLabel = TYPE_LABELS[rec.type] || rec.type;
  const statusLabel = STATUS_LABELS[rec.status] || rec.status;
  const processing = isProcessing(rec);

  let extraInfo = "";
  if (rec.type === "exchange" && rec.exchangeSize) {
    extraInfo = `<span class="return-detail-chip">目标尺码：${esc(rec.exchangeSize)}</span>`;
  } else if (rec.type === "accessory" && rec.accessoryName) {
    extraInfo = `<span class="return-detail-chip">配件：${esc(rec.accessoryName)}</span>`;
  }

  const currentStepIdx = rec.timeline.findIndex((t) => t.status === "active");
  const currentStepLabel = currentStepIdx >= 0 ? STEP_LABELS[rec.timeline[currentStepIdx].step] : "";

  return `
    <div class="return-card${processing ? " return-card--processing" : ""}" data-id="${esc(rec.id)}">
      <div class="return-card__head">
        <div class="return-card__head-left">
          <span class="return-chip return-chip--type">${esc(typeLabel)}</span>
          <span class="${statusChipClass(rec.status)}">${esc(statusLabel)}</span>
          ${extraInfo}
          ${processing && currentStepLabel ? `<span class="return-detail-chip">当前：${esc(currentStepLabel)}</span>` : ""}
        </div>
        <div class="return-card__head-right">
          <span class="return-card__id">${esc(rec.id)}</span>
          <span class="return-card__time">${esc(fmtTime(rec.createdAt))}</span>
        </div>
      </div>

      <div class="return-card__meta">
        <span>关联订单：${esc(rec.orderId)}</span>
        ${rec.reason ? `<span class="return-card__reason">申请理由：${esc(rec.reason)}</span>` : ""}
      </div>

      ${renderProgressSteps(rec.timeline)}

      ${renderWearSection(rec)}

      <div class="return-card__actions">
        ${processing ? `<button class="btn primary" type="button" data-action="advance" data-id="${esc(rec.id)}">推进到下一步（演示）</button>` : ""}
        ${processing && rec.status === "inspecting" ? `<button class="btn" type="button" data-action="mark-wear" data-id="${esc(rec.id)}">标记穿着痕迹（演示）</button>` : ""}
        <button class="btn danger" type="button" data-action="delete" data-id="${esc(rec.id)}">删除</button>
      </div>
    </div>
  `;
}

function renderReturns(status = "all") {
  const wrap = document.querySelector("[data-role='returns-wrap']");
  if (!wrap) return;
  const returns = getReturns();
  let filtered;
  if (status === "all") {
    filtered = returns;
  } else if (status === "processing") {
    filtered = returns.filter(isProcessing);
  } else if (status === "completed") {
    filtered = returns.filter((r) => r.status === "completed");
  } else if (status === "wear_found") {
    filtered = returns.filter((r) => r.status === "wear_found" || (r.wearPhotos.length > 0 && r.status === "inspecting"));
  } else {
    filtered = returns.filter((r) => r.status === status);
  }

  if (filtered.length === 0) {
    wrap.innerHTML = `
      <div class="notice" style="margin-top:8px;">
        <strong>暂无退换货记录</strong>：可在"订单中心"点击"申请退换"提交申请。
      </div>
      <div style="margin-top:12px;">
        <a class="btn primary" href="./orders.html">前往订单中心</a>
        <button class="btn" type="button" data-action="create-demo">创建演示数据</button>
      </div>
    `;
    return;
  }

  wrap.innerHTML = `
    ${renderSummary(returns)}
    <div class="return-list">
      ${filtered.map(renderReturnCard).join("")}
    </div>
  `;
}

function initTabs() {
  const tabs = document.querySelector("[data-role='return-tabs']");
  if (!tabs) return;
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (!b) return;
    tabs.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    renderReturns(b.dataset.status || "all");
  });
}

function createDemoDataSync() {
  const now = Date.now();

  const demoReturns = [
    {
      id: `R${now - 500000}`,
      orderId: "A_DEMO_001",
      type: "return",
      reason: "尺码偏大，穿着不合适",
      status: "reviewing",
      createdAt: now - 500000,
      updatedAt: now - 500000,
      timeline: [
        { step: "review", status: "active", time: fmtISO(now - 500000), note: "已提交申请，等待审核" },
        { step: "ship_back", status: "pending", time: "", note: "" },
        { step: "inspect", status: "pending", time: "", note: "" },
        { step: "resolve", status: "pending", time: "", note: "" }
      ],
      wearPhotos: [],
      wearNote: "",
      appealText: "",
      appealSubmitted: false,
      exchangeSize: "",
      accessoryName: ""
    },
    {
      id: `R${now - 400000}`,
      orderId: "A_DEMO_002",
      type: "exchange",
      reason: "尺码偏小，需要换大一号",
      status: "shipping_back",
      createdAt: now - 400000,
      updatedAt: now - 350000,
      timeline: [
        { step: "review", status: "done", time: fmtISO(now - 380000), note: "审核通过" },
        { step: "ship_back", status: "active", time: fmtISO(now - 350000), note: "请将商品寄回仓库" },
        { step: "inspect", status: "pending", time: "", note: "" },
        { step: "resolve", status: "pending", time: "", note: "" }
      ],
      wearPhotos: [],
      wearNote: "",
      appealText: "",
      appealSubmitted: false,
      exchangeSize: "XL",
      accessoryName: ""
    },
    {
      id: `R${now - 300000}`,
      orderId: "A_DEMO_003",
      type: "accessory",
      reason: "缺少备用鞋带",
      status: "inspecting",
      createdAt: now - 300000,
      updatedAt: now - 200000,
      timeline: [
        { step: "review", status: "done", time: fmtISO(now - 280000), note: "审核通过" },
        { step: "ship_back", status: "done", time: fmtISO(now - 250000), note: "商品已寄回" },
        { step: "inspect", status: "active", time: fmtISO(now - 200000), note: "仓库正在质检" },
        { step: "resolve", status: "pending", time: "", note: "" }
      ],
      wearPhotos: [],
      wearNote: "",
      appealText: "",
      appealSubmitted: false,
      exchangeSize: "",
      accessoryName: "备用鞋带"
    },
    {
      id: `R${now - 200000}`,
      orderId: "A_DEMO_004",
      type: "return",
      reason: "商品与描述不符",
      status: "wear_found",
      createdAt: now - 200000,
      updatedAt: now - 100000,
      timeline: [
        { step: "review", status: "done", time: fmtISO(now - 180000), note: "审核通过" },
        { step: "ship_back", status: "done", time: fmtISO(now - 150000), note: "商品已寄回" },
        { step: "inspect", status: "active", time: fmtISO(now - 100000), note: "发现穿着痕迹，等待用户确认" },
        { step: "resolve", status: "pending", time: "", note: "" }
      ],
      wearPhotos: [
        "https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=worn+shoe+sole+with+visible+wear+marks+and+scratches+close+up+product+inspection+photo&image_size=square",
        "https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=shoe+interior+showing+foot+imprint+and+creases+quality+inspection+evidence&image_size=square"
      ],
      wearNote: "鞋底有明显穿着磨损痕迹，鞋面有折痕",
      appealText: "",
      appealSubmitted: false,
      exchangeSize: "",
      accessoryName: ""
    },
    {
      id: `R${now - 100000}`,
      orderId: "A_DEMO_005",
      type: "return",
      reason: "七天无理由退货",
      status: "completed",
      createdAt: now - 100000,
      updatedAt: now - 50000,
      timeline: [
        { step: "review", status: "done", time: fmtISO(now - 90000), note: "审核通过" },
        { step: "ship_back", status: "done", time: fmtISO(now - 80000), note: "商品已寄回" },
        { step: "inspect", status: "done", time: fmtISO(now - 70000), note: "质检通过" },
        { step: "resolve", status: "done", time: fmtISO(now - 50000), note: "退款已完成" }
      ],
      wearPhotos: [],
      wearNote: "",
      appealText: "",
      appealSubmitted: false,
      exchangeSize: "",
      accessoryName: ""
    }
  ];

  const existing = getReturns();
  const existingIds = new Set(existing.map((r) => r.id));
  const merged = [...demoReturns.filter((d) => !existingIds.has(d.id)), ...existing];
  saveReturns(merged);

  toast("演示数据", "已创建 5 条退换货记录");
  refreshList();
}

function handleAction(e) {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;

  if (action === "advance" && id) {
    advanceReturn(id);
    toast("步骤推进", `退换单 ${id} 已推进到下一步`);
    refreshList();
  }

  if (action === "mark-wear" && id) {
    markWearFound(id, [
      "https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=worn+sneaker+toe+area+with+scuff+marks+and+creases+warehouse+inspection+photo&image_size=square",
      "https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=sneaker+outsole+showing+ground+wear+pattern+quality+control+closeup&image_size=square"
    ], "质检发现穿着痕迹：鞋头有磨损，鞋底有使用痕迹");
    toast("穿着痕迹", `退换单 ${id} 已标记穿着痕迹`);
    refreshList();
  }

  if (action === "delete" && id) {
    deleteReturn(id);
    toast("已删除", `退换单 ${id} 已删除`);
    refreshList();
  }

  if (action === "submit-appeal") {
    const section = btn.closest("[data-role='appeal-section']");
    const input = section?.querySelector("[data-role='appeal-input']");
    const text = input?.value?.trim();
    if (!text) {
      toast("申诉提示", "请填写申诉理由");
      return;
    }
    submitAppeal(id, text);
    toast("申诉已提交", "仓库将重新核验");
    refreshList();
  }

  if (action === "create-demo") {
    createDemoDataSync();
  }
}

let onKeyDown = null;

function openPhotoPreview(src, allPhotos, currentIdx) {
  const photos = Array.isArray(allPhotos) && allPhotos.length > 0 ? allPhotos : [src];
  const idx = Number(currentIdx) || 0;

  removePhotoPreview();

  const overlay = document.createElement("div");
  overlay.className = "photo-preview-overlay";
  overlay.dataset.role = "photo-preview-overlay";
  overlay.innerHTML = `
    <button class="photo-preview__close" type="button" data-action="close-photo-preview" aria-label="关闭">✕</button>
    <button class="photo-preview__nav photo-preview__nav--prev" type="button" data-action="prev-photo" aria-label="上一张">‹</button>
    <button class="photo-preview__nav photo-preview__nav--next" type="button" data-action="next-photo" aria-label="下一张">›</button>
    <div class="photo-preview__img-wrap">
      <img class="photo-preview__img" src="${esc(src)}" alt="穿着痕迹照片" />
    </div>
    <div class="photo-preview__counter">${idx + 1} / ${photos.length}</div>
  `;
  overlay.dataset.photos = JSON.stringify(photos);
  overlay.dataset.currentIdx = String(idx);
  document.body.appendChild(overlay);

  onKeyDown = (e) => {
    if (e.key === "Escape") removePhotoPreview();
    if (e.key === "ArrowLeft") navigatePhoto(-1);
    if (e.key === "ArrowRight") navigatePhoto(1);
  };
  document.addEventListener("keydown", onKeyDown);
}

function removePhotoPreview() {
  const existing = document.querySelector("[data-role='photo-preview-overlay']");
  if (existing) existing.remove();
  if (onKeyDown) {
    document.removeEventListener("keydown", onKeyDown);
    onKeyDown = null;
  }
}

function navigatePhoto(delta) {
  const overlay = document.querySelector("[data-role='photo-preview-overlay']");
  if (!overlay) return;
  const photos = JSON.parse(overlay.dataset.photos || "[]");
  let idx = Number(overlay.dataset.currentIdx || 0);
  idx = (idx + delta + photos.length) % photos.length;
  overlay.dataset.currentIdx = String(idx);
  const img = overlay.querySelector(".photo-preview__img");
  const counter = overlay.querySelector(".photo-preview__counter");
  if (img) img.src = photos[idx];
  if (counter) counter.textContent = `${idx + 1} / ${photos.length}`;
}

function handlePhotoClick(e) {
  const photoEl = e.target.closest("[data-role='wear-photo']");
  if (!photoEl) return;
  e.preventDefault();
  e.stopPropagation();
  const src = photoEl.dataset.src;
  const idx = Number(photoEl.dataset.idx);
  const card = photoEl.closest(".return-wear-card");
  const allPhotos = card ? Array.from(card.querySelectorAll("[data-role='wear-photo']")).map((p) => p.dataset.src) : [src];
  openPhotoPreview(src, allPhotos, idx);
}

function handlePreviewActions(e) {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const overlay = document.querySelector("[data-role='photo-preview-overlay']");
  if (!overlay) return;
  e.preventDefault();
  e.stopPropagation();
  const action = btn.dataset.action;
  if (action === "close-photo-preview") {
    removePhotoPreview();
  }
  if (action === "prev-photo") {
    navigatePhoto(-1);
  }
  if (action === "next-photo") {
    navigatePhoto(1);
  }
}

function refreshList() {
  const tabs = document.querySelector("[data-role='return-tabs'] .tab.active");
  const status = tabs?.dataset?.status || "all";
  renderReturns(status);
}

function fmtISO(ts) {
  const d = new Date(Number(ts) || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const sp = new URLSearchParams(window.location.search);
if (sp.get("created") === "1") {
  const rid = sp.get("returnId");
  toast("申请已提交", rid ? `退换单号：${rid}` : "请等待审核");
}

initTabs();
renderReturns("all");

document.addEventListener("click", handleAction);
document.addEventListener("click", handlePhotoClick);
document.addEventListener("click", handlePreviewActions);
