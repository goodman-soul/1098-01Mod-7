/*
  pages/orders.js
  - 订单列表（localStorage）
  - 选项卡筛选 + 订单状态修改（DOM 动态更新示例）
*/

import { getOrders, saveOrders } from "../order-store.js";
import {
  createReturnRequest,
  getReturnsByOrder,
  getReturns,
  saveReturns,
  TYPE_LABELS,
  STATUS_LABELS
} from "../return-store.js";
import { toast } from "../app.js";

function fmtTime(ts) {
  const d = new Date(Number(ts) || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function money(n) {
  const v = Number(n) || 0;
  return `¥${v.toFixed(0)}`;
}

function isReturnProcessing(status) {
  return !["completed", "rejected"].includes(status);
}

function orderReturnStatusClass(status) {
  if (status === "completed") return "order-return-chip order-return-chip--ok";
  if (status === "wear_found") return "order-return-chip order-return-chip--warn";
  if (status === "rejected") return "order-return-chip order-return-chip--danger";
  return "order-return-chip order-return-chip--processing";
}

function renderReturnBadges(orderId) {
  const returns = getReturnsByOrder(orderId);
  if (returns.length === 0) return '<span class="muted" style="font-size:12px;">—</span>';

  return returns
    .map((r) => {
      const typeLabel = TYPE_LABELS[r.type] || r.type;
      const statusLabel = STATUS_LABELS[r.status] || r.status;
      const processing = isReturnProcessing(r.status);
      const chipClass = orderReturnStatusClass(r.status);
      return `
        <a class="${chipClass}" href="./returns.html" title="查看退换货进度">
          ${processing ? '<span class="order-return-chip__dot"></span>' : ""}
          <span>${escapeHTML(typeLabel)}</span>
          <span class="order-return-chip__status">${escapeHTML(statusLabel)}</span>
        </a>
      `;
    })
    .join("");
}

function readSuccessHint() {
  const sp = new URLSearchParams(window.location.search);
  const ok = sp.get("success") === "1";
  const id = sp.get("orderId");
  if (ok) toast("下单成功", id ? `订单号：${id}` : "订单已生成");
}

function initTabs() {
  const tabs = document.querySelector("[data-role='order-tabs']");
  if (!tabs) return;
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (!b) return;
    tabs.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    renderOrders(b.dataset.status || "all");
  });
}

function renderOrders(status = "all") {
  const wrap = document.querySelector("[data-role='orders-wrap']");
  if (!wrap) return;
  const orders = getOrders();
  const filtered = status === "all" ? orders : orders.filter((o) => o.status === status);

  if (filtered.length === 0) {
    wrap.innerHTML = `
      <div class="notice"><strong>暂无订单：</strong>请去"结算"页面提交订单（演示）。</div>
      <div style="margin-top:12px;">
        <button class="btn primary" type="button" data-action="create-demo-orders">创建演示数据</button>
      </div>
    `;
    return;
  }

  wrap.innerHTML = `
    <table class="table order-table">
      <thead>
        <tr>
          <th>订单号</th>
          <th>创建时间</th>
          <th>状态</th>
          <th>退换货进度</th>
          <th>应付</th>
          <th>收货信息</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        ${filtered
          .map((o) => {
            const returns = getReturnsByOrder(o.id);
            const hasProcessingReturn = returns.some((r) => isReturnProcessing(r.status));
            const hasWearReturn = returns.some((r) => r.status === "wear_found");
            const rowClass = hasProcessingReturn
              ? hasWearReturn
                ? "order-row--return-warn"
                : "order-row--return-processing"
              : "";
            return `
            <tr data-id="${escapeHTML(o.id)}" class="${rowClass}">
              <td>
                ${escapeHTML(o.id)}
                ${hasProcessingReturn ? `<span class="order-row-pulse" title="该订单有退换货正在处理中"></span>` : ""}
              </td>
              <td>${escapeHTML(fmtTime(o.createdAt))}</td>
              <td><span class="chip">${escapeHTML(o.status)}</span></td>
              <td>
                <div class="order-return-cell">
                  ${renderReturnBadges(o.id)}
                </div>
              </td>
              <td class="price">${money(o.payable)}</td>
              <td>${escapeHTML(o.receiver)} · ${escapeHTML(o.phone)}<br/><span style="color:rgba(255,255,255,0.62); font-size:13px;">${escapeHTML(o.address)}</span></td>
              <td>
                <button class="btn" type="button" data-action="finish">标记已完成</button>
                <button class="btn" type="button" data-action="apply-return" data-order-id="${escapeHTML(o.id)}" ${returns.length > 0 ? "disabled style=\"opacity:0.5;cursor:not-allowed;\"" : ""}>申请退换</button>
                <button class="btn danger" type="button" data-action="delete">删除</button>
              </td>
            </tr>
          `;
          })
          .join("")}
      </tbody>
    </table>
  `;
}

function onActions(e) {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;

  if (action === "create-demo-orders") {
    createDemoOrders();
    return;
  }

  const tr = btn.closest("tr");
  const id = tr?.dataset?.id;
  if (!id) return;

  if (action === "apply-return") {
    const orderId = btn.dataset.orderId || id;
    openReturnModal(orderId);
    return;
  }

  const orders = getOrders();
  const idx = orders.findIndex((o) => o.id === id);
  if (idx < 0) return;

  if (action === "finish") {
    orders[idx].status = "已完成";
    saveOrders(orders);
    toast("订单已完成", id);
    renderOrders(document.querySelector("[data-role='order-tabs'] .tab.active")?.dataset?.status || "all");
  }

  if (action === "delete") {
    const next = orders.filter((o) => o.id !== id);
    saveOrders(next);
    toast("订单已删除", id);
    renderOrders(document.querySelector("[data-role='order-tabs'] .tab.active")?.dataset?.status || "all");
  }
}

function createDemoOrders() {
  const now = Date.now();
  const demoOrders = [
    {
      id: "A_DEMO_001",
      createdAt: now - 600000,
      status: "待发货",
      payable: 299,
      receiver: "张三",
      phone: "13800138000",
      address: "上海市浦东新区示例路 100 号",
      items: []
    },
    {
      id: "A_DEMO_002",
      createdAt: now - 500000,
      status: "待发货",
      payable: 599,
      receiver: "李四",
      phone: "13900139000",
      address: "北京市朝阳区示例街 200 号",
      items: []
    },
    {
      id: "A_DEMO_003",
      createdAt: now - 400000,
      status: "已完成",
      payable: 1299,
      receiver: "王五",
      phone: "13700137000",
      address: "广州市天河区示例路 300 号",
      items: []
    },
    {
      id: "A_DEMO_004",
      createdAt: now - 300000,
      status: "已完成",
      payable: 459,
      receiver: "赵六",
      phone: "13600136000",
      address: "深圳市南山区示例大道 400 号",
      items: []
    },
    {
      id: "A_DEMO_005",
      createdAt: now - 200000,
      status: "待发货",
      payable: 199,
      receiver: "钱七",
      phone: "13500135000",
      address: "杭州市西湖区示例路 500 号",
      items: []
    }
  ];

  const existing = getOrders();
  const existingIds = new Set(existing.map((o) => o.id));
  const merged = [...demoOrders.filter((d) => !existingIds.has(d.id)), ...existing];
  saveOrders(merged);

  const demoReturns = [
    {
      id: `R${now - 550000}`,
      orderId: "A_DEMO_001",
      type: "return",
      reason: "尺码偏大，穿着不合适",
      status: "reviewing",
      createdAt: now - 550000,
      updatedAt: now - 550000,
      timeline: [
        { step: "review", status: "active", time: fmtTimeISO(now - 550000), note: "已提交申请，等待审核" },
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
      id: `R${now - 450000}`,
      orderId: "A_DEMO_002",
      type: "exchange",
      reason: "尺码偏小，需要换大一号",
      status: "shipping_back",
      createdAt: now - 450000,
      updatedAt: now - 400000,
      timeline: [
        { step: "review", status: "done", time: fmtTimeISO(now - 430000), note: "审核通过" },
        { step: "ship_back", status: "active", time: fmtTimeISO(now - 400000), note: "请将商品寄回仓库" },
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
      id: `R${now - 250000}`,
      orderId: "A_DEMO_004",
      type: "return",
      reason: "商品与描述不符",
      status: "wear_found",
      createdAt: now - 250000,
      updatedAt: now - 150000,
      timeline: [
        { step: "review", status: "done", time: fmtTimeISO(now - 230000), note: "审核通过" },
        { step: "ship_back", status: "done", time: fmtTimeISO(now - 200000), note: "商品已寄回" },
        { step: "inspect", status: "active", time: fmtTimeISO(now - 150000), note: "发现穿着痕迹，等待用户确认" },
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
    }
  ];

  const curReturns = getReturns();
  const curReturnIds = new Set(curReturns.map((r) => r.id));
  const mergedReturns = [...demoReturns.filter((d) => !curReturnIds.has(d.id)), ...curReturns];
  saveReturns(mergedReturns);

  toast("演示数据", "已创建 5 条订单和 3 条退换货记录");
  renderOrders(document.querySelector("[data-role='order-tabs'] .tab.active")?.dataset?.status || "all");
}

function fmtTimeISO(ts) {
  const d = new Date(Number(ts) || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function openReturnModal(orderId) {
  const existing = getReturnsByOrder(orderId);
  if (existing.length > 0) {
    toast("提示", `该订单已有退换申请，请前往退换货进度查看`);
    window.setTimeout(() => { window.location.href = "./returns.html"; }, 800);
    return;
  }

  removeReturnModal();

  const overlay = document.createElement("div");
  overlay.className = "return-modal-overlay";
  overlay.dataset.role = "return-modal-overlay";
  overlay.innerHTML = `
    <div class="return-modal">
      <div class="return-modal__header">
        <h3>申请退换 — 订单 ${escapeHTML(orderId)}</h3>
        <button class="return-modal__close" type="button" data-action="close-return-modal">&times;</button>
      </div>
      <div class="return-modal__body">
        <div class="field">
          <label>类型</label>
          <select data-role="return-type">
            <option value="return">退货退款</option>
            <option value="exchange">换尺码</option>
            <option value="accessory">补发配件</option>
          </select>
        </div>
        <div class="field" data-role="exchange-size-field" style="display:none;">
          <label>目标尺码</label>
          <input type="text" data-role="return-exchange-size" placeholder="如 XL、42 等" />
        </div>
        <div class="field" data-role="accessory-name-field" style="display:none;">
          <label>配件名称</label>
          <input type="text" data-role="return-accessory-name" placeholder="如 备用鞋带" />
        </div>
        <div class="field">
          <label>申请理由</label>
          <textarea data-role="return-reason" rows="3" placeholder="请描述退换原因..."></textarea>
        </div>
      </div>
      <div class="return-modal__footer">
        <button class="btn" type="button" data-action="close-return-modal">取消</button>
        <button class="btn primary" type="button" data-action="submit-return" data-order-id="${escapeHTML(orderId)}">提交申请</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) removeReturnModal();
    const closeBtn = e.target.closest("[data-action='close-return-modal']");
    if (closeBtn) removeReturnModal();
  });

  const typeSelect = overlay.querySelector("[data-role='return-type']");
  typeSelect?.addEventListener("change", () => {
    const v = typeSelect.value;
    const exField = overlay.querySelector("[data-role='exchange-size-field']");
    const acField = overlay.querySelector("[data-role='accessory-name-field']");
    if (exField) exField.style.display = v === "exchange" ? "" : "none";
    if (acField) acField.style.display = v === "accessory" ? "" : "none";
  });

  const submitBtn = overlay.querySelector("[data-action='submit-return']");
  submitBtn?.addEventListener("click", () => {
    const type = typeSelect?.value || "return";
    const reason = overlay.querySelector("[data-role='return-reason']")?.value?.trim() || "";
    const exchangeSize = overlay.querySelector("[data-role='return-exchange-size']")?.value?.trim() || "";
    const accessoryName = overlay.querySelector("[data-role='return-accessory-name']")?.value?.trim() || "";
    const oid = submitBtn.dataset.orderId;

    if (!reason) {
      toast("提示", "请填写申请理由");
      return;
    }

    if (type === "exchange" && !exchangeSize) {
      toast("提示", "请填写目标尺码");
      return;
    }

    if (type === "accessory" && !accessoryName) {
      toast("提示", "请填写需要补发的配件名称");
      return;
    }

    const rec = createReturnRequest({ orderId: oid, type, reason, exchangeSize, accessoryName });
    removeReturnModal();
    toast("申请已提交", `退换单号：${rec.id}`);
    window.setTimeout(() => {
      window.location.href = `./returns.html?created=1&returnId=${encodeURIComponent(rec.id)}`;
    }, 600);
  });
}

function removeReturnModal() {
  const overlay = document.querySelector("[data-role='return-modal-overlay']");
  if (overlay) overlay.remove();
}

function escapeHTML(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

readSuccessHint();
initTabs();
renderOrders("all");

document.addEventListener("click", onActions);

