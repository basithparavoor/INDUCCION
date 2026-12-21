/* Custom Date Picker, Radial Time Picker & Floating Select Portal Engine */

declare global {
  interface Window {
    festosOpenDatePicker?: (inputEl: HTMLInputElement) => void;
    festosOpenTimePicker?: (inputEl: HTMLInputElement) => void;
    festosClosePickers?: () => void;
    festosEnhanceSelects?: (root?: ParentNode) => void;
    festosEnhanceSingleSelect?: (selectEl: HTMLSelectElement) => void;
    __festosPickersBound?: boolean;
  }
}

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

const CHEVRON_SVG = `<svg class="festos-custom-select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
const CHECK_SVG = `<svg class="festos-select-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
const CLOCK_SVG = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;

let activeBackdrop: HTMLElement | null = null;
let activeMenuSelect: HTMLSelectElement | null = null;
let activeMenuTrigger: HTMLElement | null = null;
let nativeInputSetter: ((v: string) => void) | undefined;
let nativeSelectSetter: ((v: string) => void) | undefined;
let selectSetterPatched = false;
let bodyObserver: MutationObserver | null = null;
const enhancedSelects = new Set<HTMLSelectElement>();

const selectMetaMap = new WeakMap<
  HTMLSelectElement,
  {
    trigger: HTMLButtonElement;
    labelEl: HTMLSpanElement;
    observer: MutationObserver;
  }
>();

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function setNativeInputValue(inputEl: HTMLInputElement, value: string) {
  if (!nativeInputSetter) {
    nativeInputSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set;
  }
  if (nativeInputSetter) {
    nativeInputSetter.call(inputEl, value);
  } else {
    inputEl.value = value;
  }
  inputEl.dispatchEvent(new Event("input", { bubbles: true }));
  inputEl.dispatchEvent(new Event("change", { bubbles: true }));
}

function setNativeSelectValue(selectEl: HTMLSelectElement, value: string) {
  if (nativeSelectSetter) {
    nativeSelectSetter.call(selectEl, value);
  } else {
    selectEl.value = value;
  }
  selectEl.dispatchEvent(new Event("input", { bubbles: true }));
  selectEl.dispatchEvent(new Event("change", { bubbles: true }));
}

export function closePickers() {
  if (activeBackdrop) {
    activeBackdrop.remove();
    activeBackdrop = null;
  }
}

/* ============================================================================
 * 1. CUSTOM DATE PICKER
 * ========================================================================== */
export function openDatePicker(inputEl: HTMLInputElement) {
  closePickers();
  closeFloatingSelectMenu();

  const now = new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth();
  const todayDay = now.getDate();

  let selYear = todayYear;
  let selMonth = todayMonth;
  let selDay = todayDay;

  const raw = (inputEl.value || "").trim();
  const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]) - 1;
    const d = Number(match[3]);
    if (!Number.isNaN(y) && m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      selYear = y;
      selMonth = m;
      selDay = d;
    }
  }

  const minDateStr = (inputEl.min || "").trim();
  const maxDateStr = (inputEl.max || "").trim();
  const minYear = /^\d{4}-\d{2}-\d{2}$/.test(minDateStr)
    ? Number(minDateStr.slice(0, 4))
    : todayYear - 12;
  const maxYear = /^\d{4}-\d{2}-\d{2}$/.test(maxDateStr)
    ? Number(maxDateStr.slice(0, 4))
    : todayYear + 12;

  let viewYear = Math.min(Math.max(selYear, minYear), maxYear);
  let viewMonth = selMonth;
  let openPopover: "month" | "year" | null = null;

  const backdrop = document.createElement("div");
  backdrop.className = "festos-picker-backdrop";
  activeBackdrop = backdrop;

  const card = document.createElement("div");
  card.className = "festos-datepicker-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Select Date");
  backdrop.appendChild(card);

  const festosConfirmDate = () => {
    const formatted = `${selYear}-${pad2(selMonth + 1)}-${pad2(selDay)}`;
    setNativeInputValue(inputEl, formatted);
    closePickers();
  };

  const render = () => {
    card.innerHTML = "";

    // Header
    const header = document.createElement("div");
    header.className = "festos-dp-header";

    const left = document.createElement("div");
    const title = document.createElement("div");
    title.className = "festos-dp-title";
    title.textContent = "Select Date";
    left.appendChild(title);

    const nav = document.createElement("div");
    nav.className = "festos-dp-nav";

    const monthBtn = document.createElement("button");
    monthBtn.type = "button";
    monthBtn.className = `festos-dp-pill-btn ${openPopover === "month" ? "active" : ""}`;
    monthBtn.innerHTML = `${MONTHS_SHORT[viewMonth]} <span style="font-size:10px;opacity:.7">▾</span>`;
    monthBtn.onclick = (e) => {
      e.stopPropagation();
      openPopover = openPopover === "month" ? null : "month";
      render();
    };

    const yearBtn = document.createElement("button");
    yearBtn.type = "button";
    yearBtn.className = `festos-dp-pill-btn ${openPopover === "year" ? "active" : ""}`;
    yearBtn.innerHTML = `${viewYear} <span style="font-size:10px;opacity:.7">▾</span>`;
    yearBtn.onclick = (e) => {
      e.stopPropagation();
      openPopover = openPopover === "year" ? null : "year";
      render();
    };

    nav.appendChild(monthBtn);
    nav.appendChild(yearBtn);

    if (openPopover) {
      const pop = document.createElement("div");
      pop.className = "festos-dp-popover";
      if (openPopover === "month") {
        MONTHS_SHORT.forEach((mName, idx) => {
          const item = document.createElement("button");
          item.type = "button";
          item.className = `festos-dp-popover-item ${idx === viewMonth ? "selected" : ""}`;
          item.textContent = mName;
          item.onclick = (e) => {
            e.stopPropagation();
            viewMonth = idx;
            openPopover = null;
            render();
          };
          pop.appendChild(item);
        });
      } else {
        for (let y = minYear; y <= maxYear; y++) {
          const item = document.createElement("button");
          item.type = "button";
          item.className = `festos-dp-popover-item ${y === viewYear ? "selected" : ""}`;
          item.textContent = String(y);
          item.onclick = (e) => {
            e.stopPropagation();
            viewYear = y;
            openPopover = null;
            render();
          };
          pop.appendChild(item);
        }
      }
      nav.appendChild(pop);
    }

    left.appendChild(nav);

    // 3D Calendar Badge
    const badge = document.createElement("div");
    badge.className = "festos-dp-badge";
    const bMonth = document.createElement("div");
    bMonth.className = "festos-dp-badge-month";
    bMonth.textContent = MONTHS_SHORT[selMonth];
    const bDay = document.createElement("div");
    bDay.className = "festos-dp-badge-day";
    bDay.textContent = pad2(selDay);
    badge.appendChild(bMonth);
    badge.appendChild(bDay);

    header.appendChild(left);
    header.appendChild(badge);
    card.appendChild(header);

    // Weekdays
    const wkRow = document.createElement("div");
    wkRow.className = "festos-dp-weekdays";
    WEEKDAYS.forEach((w, idx) => {
      const el = document.createElement("div");
      el.className = `festos-dp-weekday ${idx === 0 ? "is-sun" : ""}`;
      el.textContent = w;
      wkRow.appendChild(el);
    });
    card.appendChild(wkRow);

    // 7-Column Calendar Grid (42 cells)
    const grid = document.createElement("div");
    grid.className = "festos-dp-grid";

    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    for (let cell = 0; cell < 42; cell++) {
      let cYear = viewYear;
      let cMonth = viewMonth;
      let cDay: number;
      let isOther = false;

      if (cell < firstWeekday) {
        isOther = true;
        cDay = prevMonthDays - (firstWeekday - 1 - cell);
        if (viewMonth === 0) {
          cMonth = 11;
          cYear = viewYear - 1;
        } else {
          cMonth = viewMonth - 1;
        }
      } else if (cell >= firstWeekday + daysInMonth) {
        isOther = true;
        cDay = cell - (firstWeekday + daysInMonth) + 1;
        if (viewMonth === 11) {
          cMonth = 0;
          cYear = viewYear + 1;
        } else {
          cMonth = viewMonth + 1;
        }
      } else {
        cDay = cell - firstWeekday + 1;
      }

      const cellIso = `${cYear}-${pad2(cMonth + 1)}-${pad2(cDay)}`;
      const isOutOfRange =
        (Boolean(minDateStr) && cellIso < minDateStr) ||
        (Boolean(maxDateStr) && cellIso > maxDateStr);
      const isSelected = cYear === selYear && cMonth === selMonth && cDay === selDay;
      const isToday = cYear === todayYear && cMonth === todayMonth && cDay === todayDay;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = isOutOfRange;
      btn.className = [
        "festos-dp-day",
        isOther ? "other-month" : "",
        isSelected ? "selected" : "",
        isToday ? "today" : "",
        isOutOfRange ? "opacity-30 pointer-events-none" : "",
      ]
        .filter(Boolean)
        .join(" ");
      btn.textContent = String(cDay);

      btn.onclick = () => {
        if (isOutOfRange) return;
        openPopover = null;
        selYear = cYear;
        selMonth = cMonth;
        selDay = cDay;
        if (isOther) {
          viewYear = cYear;
          viewMonth = cMonth;
        }
        render();
      };

      btn.ondblclick = () => {
        if (isOutOfRange) return;
        selYear = cYear;
        selMonth = cMonth;
        selDay = cDay;
        festosConfirmDate();
      };

      grid.appendChild(btn);
    }
    card.appendChild(grid);

    // Footer actions
    const footer = document.createElement("div");
    footer.className = "festos-picker-actions";

    const leftBtns = document.createElement("div");
    leftBtns.style.display = "flex";
    leftBtns.style.gap = "4px";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "festos-picker-btn festos-picker-btn-ghost";
    clearBtn.textContent = "Clear";
    clearBtn.onclick = () => {
      setNativeInputValue(inputEl, "");
      closePickers();
    };

    const todayBtn = document.createElement("button");
    todayBtn.type = "button";
    todayBtn.className = "festos-picker-btn festos-picker-btn-ghost";
    todayBtn.textContent = "Today";
    todayBtn.onclick = () => {
      selYear = todayYear;
      selMonth = todayMonth;
      selDay = todayDay;
      viewYear = todayYear;
      viewMonth = todayMonth;
      openPopover = null;
      render();
    };

    leftBtns.appendChild(clearBtn);
    leftBtns.appendChild(todayBtn);

    const rightBtns = document.createElement("div");
    rightBtns.style.display = "flex";
    rightBtns.style.gap = "6px";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "festos-picker-btn festos-picker-btn-ghost";
    cancelBtn.textContent = "Cancel";
    cancelBtn.onclick = closePickers;

    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "festos-picker-btn festos-picker-btn-primary";
    okBtn.textContent = "Apply";
    okBtn.onclick = festosConfirmDate;

    rightBtns.appendChild(cancelBtn);
    rightBtns.appendChild(okBtn);

    footer.appendChild(leftBtns);
    footer.appendChild(rightBtns);
    card.appendChild(footer);
  };

  card.addEventListener("click", () => {
    if (openPopover) {
      openPopover = null;
      render();
    }
  });

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closePickers();
  });

  document.body.appendChild(backdrop);
  render();
}

/* ============================================================================
 * 2. CUSTOM TIME PICKER
 * ========================================================================== */
function parseInitialTime(raw: string): { hour12: number; minute: number; ampm: "AM" | "PM" } {
  const val = (raw || "").trim();
  if (!val) return { hour12: 11, minute: 45, ampm: "PM" };

  const m12 = val.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m12) {
    let h = Math.max(1, Math.min(12, Number(m12[1])));
    const min = Math.max(0, Math.min(59, Number(m12[2])));
    const ap = m12[3].toUpperCase() === "AM" ? "AM" : "PM";
    return { hour12: h, minute: min, ampm: ap };
  }

  const m24 = val.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const h24 = Number(m24[1]);
    const min = Math.max(0, Math.min(59, Number(m24[2])));
    const ap: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
    let h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    return { hour12: h12, minute: min, ampm: ap };
  }

  return { hour12: 11, minute: 45, ampm: "PM" };
}

export function openTimePicker(inputEl: HTMLInputElement) {
  closePickers();
  closeFloatingSelectMenu();

  const parsed = parseInitialTime(inputEl.value);
  let hour12 = parsed.hour12;
  let minute = parsed.minute;
  let ampm: "AM" | "PM" = parsed.ampm;
  let mode: "hour" | "minute" = "hour";
  let isDragging = false;
  let advanceTimer: number | null = null;

  const backdrop = document.createElement("div");
  backdrop.className = "festos-picker-backdrop";
  activeBackdrop = backdrop;

  const card = document.createElement("div");
  card.className = "festos-timepicker-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Select Time");
  backdrop.appendChild(card);

  const confirmTime = () => {
    let h24 = hour12 % 12;
    if (ampm === "PM") h24 += 12;
    const out = `${pad2(h24)}:${pad2(minute)}`;
    setNativeInputValue(inputEl, out);
    closePickers();
  };

  let clockWrapEl: HTMLDivElement | null = null;

  const festosUpdateClockByCoords = (clientX: number, clientY: number) => {
    if (!clockWrapEl) return;
    const rect = clockWrapEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;

    if (mode === "hour") {
      let h = Math.round(deg / 30);
      if (h === 0 || h === 12) h = 12;
      hour12 = h;
    } else {
      let m = Math.round(deg / 6) % 60;
      minute = m;
    }
    render();
  };

  const scheduleHourAdvance = () => {
    if (mode !== "hour") return;
    if (advanceTimer) window.clearTimeout(advanceTimer);
    advanceTimer = window.setTimeout(() => {
      mode = "minute";
      render();
    }, 190);
  };

  const festosStartClockDrag = (clientX: number, clientY: number) => {
    isDragging = true;
    festosUpdateClockByCoords(clientX, clientY);
  };

  const onWindowMove = (e: MouseEvent | TouchEvent) => {
    if (!isDragging) return;
    const pt = "touches" in e ? e.touches[0] : e;
    if (pt) festosUpdateClockByCoords(pt.clientX, pt.clientY);
  };

  const onWindowEnd = () => {
    if (!isDragging) return;
    isDragging = false;
    if (mode === "hour") scheduleHourAdvance();
  };

  window.addEventListener("mousemove", onWindowMove);
  window.addEventListener("touchmove", onWindowMove, { passive: true });
  window.addEventListener("mouseup", onWindowEnd);
  window.addEventListener("touchend", onWindowEnd);

  const cleanupAndClose = () => {
    if (advanceTimer) window.clearTimeout(advanceTimer);
    window.removeEventListener("mousemove", onWindowMove);
    window.removeEventListener("touchmove", onWindowMove);
    window.removeEventListener("mouseup", onWindowEnd);
    window.removeEventListener("touchend", onWindowEnd);
    closePickers();
  };

  const render = () => {
    card.innerHTML = "";

    const title = document.createElement("div");
    title.className = "festos-dp-title";
    title.style.marginBottom = "10px";
    title.textContent = "Select Time";
    card.appendChild(title);

    // Header
    const header = document.createElement("div");
    header.className = "festos-tp-header";

    const digital = document.createElement("div");
    digital.className = "festos-tp-digital";

    const hBtn = document.createElement("button");
    hBtn.type = "button";
    hBtn.className = `festos-tp-digit-btn ${mode === "hour" ? "active" : ""}`;
    hBtn.textContent = pad2(hour12);
    hBtn.onclick = () => {
      mode = "hour";
      render();
    };

    const colon = document.createElement("span");
    colon.className = "festos-tp-colon";
    colon.textContent = ":";

    const mBtn = document.createElement("button");
    mBtn.type = "button";
    mBtn.className = `festos-tp-digit-btn ${mode === "minute" ? "active" : ""}`;
    mBtn.textContent = pad2(minute);
    mBtn.onclick = () => {
      mode = "minute";
      render();
    };

    const ampmBox = document.createElement("div");
    ampmBox.className = "festos-tp-ampm-box";

    (["AM", "PM"] as const).forEach((ap) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `festos-tp-ampm-btn ${ampm === ap ? "active" : ""}`;
      btn.textContent = ap;
      btn.onclick = () => {
        ampm = ap;
        render();
      };
      ampmBox.appendChild(btn);
    });

    digital.appendChild(hBtn);
    digital.appendChild(colon);
    digital.appendChild(mBtn);
    digital.appendChild(ampmBox);

    const badge = document.createElement("div");
    badge.className = "festos-tp-badge";
    badge.innerHTML = CLOCK_SVG;

    header.appendChild(digital);
    header.appendChild(badge);
    card.appendChild(header);

    // Radial Dial (210x210px)
    const clock = document.createElement("div");
    clock.className = "festos-tp-clock-wrap";
    clockWrapEl = clock;

    const center = document.createElement("div");
    center.className = "festos-tp-clock-center";
    clock.appendChild(center);

    const angleDeg = mode === "hour" ? (hour12 % 12) * 30 : minute * 6;
    const hand = document.createElement("div");
    hand.className = "festos-tp-clock-hand";
    hand.style.transform = `translate(-50%, -100%) rotate(${angleDeg}deg)`;
    const knob = document.createElement("div");
    knob.className = "festos-tp-hand-knob";
    hand.appendChild(knob);
    clock.appendChild(hand);

    const radius = 82;
    const cx = 105;
    const cy = 105;

    for (let i = 0; i < 12; i++) {
      const displayNum = mode === "hour" ? (i === 0 ? 12 : i) : i * 5;
      const rad = ((i * 30 - 90) * Math.PI) / 180;
      const x = cx + radius * Math.cos(rad);
      const y = cy + radius * Math.sin(rad);

      const isActive =
        mode === "hour" ? hour12 === displayNum : minute === displayNum;

      const numEl = document.createElement("div");
      numEl.className = `festos-tp-clock-num ${isActive ? "active" : ""}`;
      numEl.style.left = `${x}px`;
      numEl.style.top = `${y}px`;
      numEl.textContent = mode === "hour" ? String(displayNum) : pad2(displayNum);
      clock.appendChild(numEl);
    }

    clock.addEventListener("mousedown", (e) => {
      e.preventDefault();
      festosStartClockDrag(e.clientX, e.clientY);
    });
    clock.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches[0]) {
          festosStartClockDrag(e.touches[0].clientX, e.touches[0].clientY);
        }
      },
      { passive: true }
    );

    card.appendChild(clock);

    // Footer Actions
    const footer = document.createElement("div");
    footer.className = "festos-picker-actions";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "festos-picker-btn festos-picker-btn-ghost";
    clearBtn.textContent = "Clear";
    clearBtn.onclick = () => {
      setNativeInputValue(inputEl, "");
      cleanupAndClose();
    };

    const rightBtns = document.createElement("div");
    rightBtns.style.display = "flex";
    rightBtns.style.gap = "6px";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "festos-picker-btn festos-picker-btn-ghost";
    cancelBtn.textContent = "Cancel";
    cancelBtn.onclick = cleanupAndClose;

    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "festos-picker-btn festos-picker-btn-primary";
    okBtn.textContent = "Apply";
    okBtn.onclick = () => {
      confirmTime();
      cleanupAndClose();
    };

    rightBtns.appendChild(cancelBtn);
    rightBtns.appendChild(okBtn);
    footer.appendChild(clearBtn);
    footer.appendChild(rightBtns);
    card.appendChild(footer);
  };

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) cleanupAndClose();
  });

  document.body.appendChild(backdrop);
  render();
}

/* ============================================================================
 * 3. CUSTOM FLOATING SELECT PORTAL
 * ========================================================================== */
function getOrCreateFloatingMenu(): HTMLDivElement {
  let menu = document.getElementById("festosFloatingSelectMenu") as HTMLDivElement | null;
  if (!menu) {
    menu = document.createElement("div");
    menu.id = "festosFloatingSelectMenu";
    menu.setAttribute("role", "listbox");
    menu.style.display = "none";
    document.body.appendChild(menu);
  }
  return menu;
}

function closeFloatingSelectMenu() {
  const menu = document.getElementById("festosFloatingSelectMenu") as HTMLDivElement | null;
  if (menu) menu.style.display = "none";
  if (activeMenuTrigger) {
    activeMenuTrigger.setAttribute("aria-expanded", "false");
  }
  activeMenuSelect = null;
  activeMenuTrigger = null;
}

function syncTriggerLabel(selectEl: HTMLSelectElement) {
  const meta = selectMetaMap.get(selectEl);
  if (!meta) return;

  const selectedOption = selectEl.options[selectEl.selectedIndex] || null;
  const text = selectedOption ? selectedOption.textContent?.trim() || "" : "";
  const isPlaceholder = !selectedOption || selectedOption.value === "";

  meta.labelEl.textContent = text || "Select…";
  meta.labelEl.classList.toggle("is-placeholder", isPlaceholder);

  if (selectEl.disabled) {
    meta.trigger.setAttribute("aria-disabled", "true");
  } else {
    meta.trigger.removeAttribute("aria-disabled");
  }

  if (activeMenuSelect === selectEl) {
    populateFloatingMenu(selectEl, meta.trigger);
  }
}

function positionFloatingMenu(menu: HTMLDivElement, trigger: HTMLElement) {
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isMobile = vw <= 768;

  if (isMobile) {
    menu.style.width = "calc(100vw - 24px)";
    menu.style.left = "12px";
    const spaceBelow = vh - rect.bottom;
    const flipUp = spaceBelow < 210 && rect.top > spaceBelow;
    const menuHeight = Math.min(280, menu.scrollHeight || 240);
    const top = flipUp
      ? Math.max(12, rect.top - menuHeight - 6)
      : Math.min(vh - menuHeight - 12, rect.bottom + 6);
    menu.style.top = `${top}px`;
  } else {
    const width = Math.max(180, rect.width);
    const clampedLeft = Math.max(12, Math.min(rect.left, vw - width - 12));
    const spaceBelow = vh - rect.bottom;
    const flipUp = spaceBelow < 240 && rect.top > spaceBelow;
    const menuHeight = Math.min(280, menu.scrollHeight || 240);
    const top = flipUp
      ? Math.max(12, rect.top - menuHeight - 6)
      : Math.min(vh - menuHeight - 12, rect.bottom + 6);
    menu.style.width = `${width}px`;
    menu.style.left = `${clampedLeft}px`;
    menu.style.top = `${top}px`;
  }
}

function populateFloatingMenu(selectEl: HTMLSelectElement, trigger: HTMLElement) {
  const menu = getOrCreateFloatingMenu();
  menu.innerHTML = "";

  let touchStartY = 0;
  let touchMoved = false;

  const appendOption = (opt: HTMLOptionElement) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `festos-select-option ${opt.selected ? "selected" : ""}`;
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", opt.selected ? "true" : "false");
    btn.disabled = opt.disabled;

    const span = document.createElement("span");
    span.textContent = opt.textContent || "";
    btn.appendChild(span);

    if (opt.selected) {
      const checkWrap = document.createElement("span");
      checkWrap.innerHTML = CHECK_SVG;
      btn.appendChild(checkWrap.firstElementChild as Element);
    }

    const choose = () => {
      if (opt.disabled) return;
      setNativeSelectValue(selectEl, opt.value);
      syncTriggerLabel(selectEl);
      closeFloatingSelectMenu();
      trigger.focus();
    };

    btn.addEventListener("touchstart", (e) => {
      touchMoved = false;
      touchStartY = e.touches[0]?.clientY || 0;
    }, { passive: true });

    btn.addEventListener("touchmove", (e) => {
      const dy = Math.abs((e.touches[0]?.clientY || 0) - touchStartY);
      if (dy > 8) touchMoved = true;
    }, { passive: true });

    btn.addEventListener("touchend", (e) => {
      if (touchMoved) return;
      e.preventDefault();
      choose();
    });

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      choose();
    });

    menu.appendChild(btn);
  };

  Array.from(selectEl.children).forEach((child) => {
    if (child.tagName === "OPTGROUP") {
      const grp = document.createElement("div");
      grp.className = "festos-select-optgroup";
      grp.textContent = (child as HTMLOptGroupElement).label || "";
      menu.appendChild(grp);
      Array.from(child.children).forEach((opt) => {
        if (opt.tagName === "OPTION") appendOption(opt as HTMLOptionElement);
      });
    } else if (child.tagName === "OPTION") {
      appendOption(child as HTMLOptionElement);
    }
  });

  menu.style.display = "block";
  positionFloatingMenu(menu, trigger);
}

function openFloatingSelectMenu(selectEl: HTMLSelectElement, trigger: HTMLElement) {
  if (selectEl.disabled) return;
  if (activeMenuSelect === selectEl) {
    closeFloatingSelectMenu();
    return;
  }
  closeFloatingSelectMenu();
  activeMenuSelect = selectEl;
  activeMenuTrigger = trigger;
  trigger.setAttribute("aria-expanded", "true");
  populateFloatingMenu(selectEl, trigger);
}

function patchSelectPrototype() {
  if (selectSetterPatched) return;
  selectSetterPatched = true;
  const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  if (!desc || !desc.set || !desc.get) return;

  nativeSelectSetter = desc.set;
  const originalGet = desc.get;

  Object.defineProperty(HTMLSelectElement.prototype, "value", {
    configurable: true,
    enumerable: desc.enumerable,
    get() {
      return originalGet.call(this);
    },
    set(val: string) {
      nativeSelectSetter!.call(this, val);
      syncTriggerLabel(this);
    },
  });
}

export function enhanceSingleSelect(selectEl: HTMLSelectElement) {
  if (
    selectEl.dataset.festosEnhanced === "true" ||
    selectEl.classList.contains("no-custom-select") ||
    selectEl.multiple
  ) {
    return;
  }

  patchSelectPrototype();
  selectEl.dataset.festosEnhanced = "true";

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "festos-custom-select-trigger";
  if (selectEl.id) {
    trigger.id = `festos-for-${selectEl.id}`;
  }
  selectEl.classList.forEach((cls) => {
    trigger.classList.add(`festos-from-${cls}`);
    if (cls === "input") trigger.classList.add("input");
  });

  trigger.setAttribute("role", "combobox");
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("tabindex", "0");

  const labelEl = document.createElement("span");
  labelEl.className = "festos-custom-select-label";
  trigger.appendChild(labelEl);

  const chevWrap = document.createElement("span");
  chevWrap.innerHTML = CHEVRON_SVG;
  trigger.appendChild(chevWrap.firstElementChild as Element);

  selectEl.insertAdjacentElement("afterend", trigger);

  const observer = new MutationObserver(() => {
    syncTriggerLabel(selectEl);
  });
  observer.observe(selectEl, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });

  selectMetaMap.set(selectEl, { trigger, labelEl, observer });
  enhancedSelects.add(selectEl);
  syncTriggerLabel(selectEl);

  selectEl.addEventListener("change", () => syncTriggerLabel(selectEl));

  trigger.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openFloatingSelectMenu(selectEl, trigger);
  });

  trigger.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
      e.preventDefault();
      openFloatingSelectMenu(selectEl, trigger);
    } else if (e.key === "Escape") {
      closeFloatingSelectMenu();
    }
  });
}

export function enhanceAllSelects(root: ParentNode = document) {
  root.querySelectorAll("select").forEach((el) => {
    enhanceSingleSelect(el as HTMLSelectElement);
  });
}

/* ============================================================================
 * 4. GLOBAL BINDINGS & INITIALIZER
 * ========================================================================== */
export function bindInputsToCustomPickers() {
  if (typeof window === "undefined") return;

  window.festosOpenDatePicker = openDatePicker;
  window.festosOpenTimePicker = openTimePicker;
  window.festosClosePickers = () => {
    closePickers();
    closeFloatingSelectMenu();
  };
  window.festosEnhanceSelects = enhanceAllSelects;
  window.festosEnhanceSingleSelect = enhanceSingleSelect;

  if (!window.__festosPickersBound) {
    window.__festosPickersBound = true;

    const isDateInput = (el: EventTarget | null): el is HTMLInputElement =>
      el instanceof HTMLInputElement &&
      (el.type === "date" || el.classList.contains("custom-datepicker-trigger"));

    const isTimeInput = (el: EventTarget | null): el is HTMLInputElement =>
      el instanceof HTMLInputElement &&
      (el.type === "time" || el.classList.contains("custom-timepicker-trigger"));

    // Suppress mobile native keyboard / native picker on focusin
    document.addEventListener(
      "focusin",
      (e) => {
        if (isDateInput(e.target) || isTimeInput(e.target)) {
          (e.target as HTMLInputElement).blur();
        }
      },
      true
    );

    // Prevent native picker on mousedown/click and open custom modal
    document.addEventListener(
      "mousedown",
      (e) => {
        if (isDateInput(e.target) || isTimeInput(e.target)) {
          e.preventDefault();
        }
      },
      true
    );

    document.addEventListener(
      "click",
      (e) => {
        if (isDateInput(e.target)) {
          e.preventDefault();
          e.stopPropagation();
          openDatePicker(e.target);
          return;
        }
        if (isTimeInput(e.target)) {
          e.preventDefault();
          e.stopPropagation();
          openTimePicker(e.target);
          return;
        }

        const menu = document.getElementById("festosFloatingSelectMenu");
        if (
          activeMenuSelect &&
          menu &&
          !menu.contains(e.target as Node) &&
          activeMenuTrigger &&
          !activeMenuTrigger.contains(e.target as Node)
        ) {
          closeFloatingSelectMenu();
        }
      },
      true
    );

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closePickers();
        closeFloatingSelectMenu();
      }
    });

    // Touch outside dismiss with 8px drag threshold so mobile scroll doesn't close menu
    let docTouchX = 0;
    let docTouchY = 0;
    let docTouchMoved = false;
    document.addEventListener(
      "touchstart",
      (e) => {
        docTouchMoved = false;
        docTouchX = e.touches[0]?.clientX || 0;
        docTouchY = e.touches[0]?.clientY || 0;
      },
      { passive: true }
    );
    document.addEventListener(
      "touchmove",
      (e) => {
        const dx = Math.abs((e.touches[0]?.clientX || 0) - docTouchX);
        const dy = Math.abs((e.touches[0]?.clientY || 0) - docTouchY);
        if (dx > 8 || dy > 8) docTouchMoved = true;
      },
      { passive: true }
    );
    document.addEventListener(
      "touchend",
      (e) => {
        if (docTouchMoved) return;
        const menu = document.getElementById("festosFloatingSelectMenu");
        if (
          activeMenuSelect &&
          menu &&
          !menu.contains(e.target as Node) &&
          activeMenuTrigger &&
          !activeMenuTrigger.contains(e.target as Node)
        ) {
          closeFloatingSelectMenu();
        }
      },
      { passive: true }
    );

    window.addEventListener("resize", () => {
      if (activeMenuSelect && activeMenuTrigger) {
        const menu = getOrCreateFloatingMenu();
        if (menu.style.display === "block") {
          positionFloatingMenu(menu, activeMenuTrigger);
        }
      }
    });

    if (document.body) {
      bodyObserver = new MutationObserver(() => {
        enhancedSelects.forEach((sel) => {
          if (!sel.isConnected) {
            const meta = selectMetaMap.get(sel);
            meta?.observer.disconnect();
            meta?.trigger.remove();
            if (activeMenuSelect === sel) closeFloatingSelectMenu();
            enhancedSelects.delete(sel);
          }
        });
        enhanceAllSelects(document.body);
      });
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  enhanceAllSelects(document);
}
