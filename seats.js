/* ==========================================================
   FIND YOUR TABLE (PUBLIC - no guest token)
   Loads the seating list and lets anyone search by name.

   Expects:  GET <SEATING_API_URL>
   Returns:  [ { "name": "Juan Dela Cruz", "table": "5" }, ... ]
             (also accepts { "guests": [...] } and the alternate field
              names listed in normalizeRow below)
   Only names and tables should be returned - never contact numbers.
========================================================== */

const SEATING_API_URL = "https://script.google.com/macros/s/AKfycbyjR_OLRkaZCFR2xfvaspEMc3d8IlTDyoVDPznABBNe7t_cWVxBth4-_gv8QjV5tVPOkA/exec";

const els = {
    form: document.getElementById("searchForm"),
    input: document.getElementById("seatSearch"),
    clear: document.getElementById("clearBtn"),
    results: document.getElementById("seatResults"),
    browse: document.getElementById("browse"),
    toggle: document.getElementById("browseToggle"),
    toggleLabel: document.getElementById("browseLabel"),
    directory: document.getElementById("directory"),
    tokens: document.getElementById("tokens"),
    panel: document.getElementById("tablePanel")
};

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let guests = [];            // { name, display, table }
let tables = new Map();     // table -> [guest, ...]
let openTable = "";         // table currently shown in the panel
let lastSignature = "";     // avoids re-rendering identical results while typing
let hadResults = false;     // used to animate only when cards first appear

/* ----------------------------------------------------------
   HELPERS
---------------------------------------------------------- */

function escapeHTML(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// Case and accent insensitive (so "Jose" finds "José")
function norm(str) {
    return String(str ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

// "TEEJEI DE CELIS" -> "Teejei De Celis". Names that already have lowercase letters are left alone.
function displayName(name) {
    if (/[a-z]/.test(name)) return name;
    return name
        .toLowerCase()
        .replace(/(^|[\s\-'(.])([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

function normalizeRow(r) {
    const name = String(r.name ?? r.guest_name ?? r.guest ?? "").trim();
    return {
        name,
        display: displayName(name),
        table: String(r.table ?? r.table_no ?? r.table_number ?? r.tableNo ?? "").trim(),
        seat: String(r.seat ?? r.seat_no ?? r.seat_number ?? r.seatNo ?? "").trim()
    };
}

function compareTables(a, b) {
    return a.localeCompare(b, undefined, {numeric: true, sensitivity: "base"});
}

const isNumeric = (t) => /^\d+$/.test(t);

function tableHeading(t) {
    return isNumeric(t) ? `Table ${t}` : t;
}

function matchesQuery(guest, words) {
    const n = norm(guest.name);
    return words.every(w => n.includes(w));
}

function currentWords() {
    const q = norm(els.input.value);
    return q ? q.split(" ") : [];
}

function plural(n, one, many) {
    return `${n} ${n === 1 ? one : many}`;
}

/* ----------------------------------------------------------
   RESULTS: PLACE CARDS
---------------------------------------------------------- */

// Round table with 8 chairs (decorative, takes the text colour of its parent)
const TABLE_ICON = `<svg class="table-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="12" cy="12" r="4.6"/>
    <circle cx="12" cy="3.6" r="1.9"/><circle cx="18" cy="6" r="1.9"/>
    <circle cx="20.4" cy="12" r="1.9"/><circle cx="18" cy="18" r="1.9"/>
    <circle cx="12" cy="20.4" r="1.9"/><circle cx="6" cy="18" r="1.9"/>
    <circle cx="3.6" cy="12" r="1.9"/><circle cx="6" cy="6" r="1.9"/>
</svg>`;

function sealHTML(table) {
    if (!table) {
        return `<div class="seal is-word"><span class="seal-no">To be<br>assigned</span></div>`;
    }

    if (isNumeric(table)) {
        return `
            <div class="seal">
                ${TABLE_ICON}
                <span class="sr-only">Table</span>
                <span class="seal-no">${escapeHTML(table)}</span>
            </div>`;
    }

    return `<div class="seal is-word">${TABLE_ICON}<span class="seal-no">${escapeHTML(table)}</span></div>`;
}

function setStatus(html, extraClass = "") {
    els.results.innerHTML = `<div class="status ${extraClass}">${html}</div>`;
}

function renderResults() {

    const words = currentWords();
    els.clear.hidden = !els.input.value;

    // Nothing typed yet
    if (!words.length) {
        lastSignature = "";
        hadResults = false;
        setStatus(`Search among ${guests.length} guests to see where you're seated.`);
        markMyTables([]);
        return;
    }

    const matches = guests
        .filter(g => matchesQuery(g, words))
        .sort((a, b) => a.display.localeCompare(b.display))
        .slice(0, 30);

    markMyTables(matches.map(m => m.table));

    // No match
    if (!matches.length) {
        const sig = "none:" + words.join(" ");
        if (sig === lastSignature) return;
        lastSignature = sig;
        hadResults = false;

        setStatus(`
            No guest found for <strong>${escapeHTML(els.input.value.trim())}</strong>.<br>
            Try your first or last name, or ask an usher to help.`);
        return;
    }

    // Skip if the visible cards would be identical
    const signature = matches.map(m => m.name + "|" + m.table).join(";");
    if (signature === lastSignature) return;
    lastSignature = signature;

    const animate = !hadResults && !reducedMotion;
    hadResults = true;

    els.results.innerHTML = `
        <div class="card-list ${animate ? "is-entering" : ""}">
            ${matches.map(g => `
                <article class="place-card">
                    <div>
                        <p class="place-name">${escapeHTML(g.display)}</p>
                        ${g.table ? `
                            <div class="place-actions">
                                <button type="button" class="place-link map-link"
                                        data-table="${escapeHTML(g.table)}"
                                        data-name="${escapeHTML(g.display)}"
                                        data-seat="${escapeHTML(g.seat)}">
                                    ${PIN_ICON}Show on floor plan
                                </button>
                                <button type="button" class="place-link" data-table="${escapeHTML(g.table)}">
                                    See who's at your table
                                </button>
                            </div>` : ""}
                    </div>
                    ${sealHTML(g.table)}
                </article>
            `).join("")}
        </div>`;
}

/* ----------------------------------------------------------
   BROWSE: ROUND TABLES + GUEST LIST
---------------------------------------------------------- */

function buildTables() {

    tables = new Map();

    guests.forEach(g => {
        if (!g.table) return;
        if (!tables.has(g.table)) tables.set(g.table, []);
        tables.get(g.table).push(g);
    });

    const keys = [...tables.keys()].sort(compareTables);

    els.tokens.innerHTML = keys.map(key => {
        const count = tables.get(key).length;
        const seatCount = Math.min(Math.max(count, 1), 12);
        const seats = Array.from({length: seatCount}, (_, i) =>
            `<i class="seat" style="--a:${(360 / seatCount) * i}deg"></i>`).join("");
        return `
            <li>
                <button type="button" class="token" data-table="${escapeHTML(key)}" aria-pressed="false"
                        aria-label="${escapeHTML(tableHeading(key))}, ${plural(count, "guest", "guests")}">
                    <span class="token-ring" aria-hidden="true">
                        ${seats}
                        <span class="token-disc">${TABLE_ICON}</span>
                    </span>
                    <span class="token-name" title="${escapeHTML(tableHeading(key))}">${escapeHTML(tableHeading(key))}</span>
                    <span class="token-count">${plural(count, "guest", "guests")}</span>
                </button>
            </li>`;
    }).join("");

    renderPanel();
}

function renderPanel(animate = false) {

    if (!openTable || !tables.has(openTable)) {
        els.panel.classList.remove("is-entering");
        els.panel.hidden = !tables.size;
        els.panel.innerHTML = tables.size
            ? `<p class="panel-empty">Choose a table to see who is seated there.</p>`
            : `<p class="panel-empty">Tables have not been assigned yet.</p>`;
        return;
    }

    const words = currentWords();
    const list = tables.get(openTable)
        .slice()
        .sort((a, b) => a.display.localeCompare(b.display));

    els.panel.hidden = false;
    const initials = (n) => {
        const parts = n.replace(/[^\p{L}\s]/gu, "").trim().split(/\s+/).filter(Boolean);
        return ((parts[0]?.[0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
    };

    els.panel.innerHTML = `
        <div class="panel-head">
            <span class="panel-badge">${TABLE_ICON}</span>
            <div>
                <h2>${escapeHTML(tableHeading(openTable))}</h2>
                <p class="panel-count">${plural(list.length, "guest", "guests")} seated here</p>
            </div>
            <button type="button" class="panel-close" id="panelClose" aria-label="Close table list">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
            </button>
        </div>
        <ul class="guest-list">
            ${list.map((g, i) => `
                <li style="--i:${i}" class="${words.length && matchesQuery(g, words) ? "hit" : ""}">
                    <span class="avatar" aria-hidden="true">${escapeHTML(initials(g.display))}</span>
                    <span class="guest-name">${escapeHTML(g.display)}</span>
                </li>
            `).join("")}
        </ul>`;

    const closeBtn = document.getElementById("panelClose");
    if (closeBtn) {
        closeBtn.addEventListener("click", () => {
            openTable = "";
            markPressed();
            renderPanel();
        });
    }

    // Replay the entrance only when a table is chosen, not while typing
    els.panel.classList.remove("is-entering");

    if (animate && !reducedMotion) {
        void els.panel.offsetWidth;   // restart the animation
        els.panel.classList.add("is-entering");
    }
}

function markPressed() {
    els.tokens.querySelectorAll(".token").forEach(btn => {
        btn.setAttribute("aria-pressed", String(btn.dataset.table === openTable));
    });
}

// Gold ring on the tables that match the current search
function markMyTables(tableList) {
    const mine = new Set(tableList.filter(Boolean));
    els.tokens.querySelectorAll(".token").forEach(btn => {
        btn.classList.toggle("mine", mine.has(btn.dataset.table));
    });
}

function setDirectoryOpen(open) {
    els.directory.hidden = !open;
    els.toggle.setAttribute("aria-expanded", String(open));
    els.toggleLabel.textContent = open ? "Hide all tables" : "Browse all tables";
}

/* ----------------------------------------------------------
   FLOOR PLAN: animated route from the entrance to your table

   All positions are PERCENTAGES of the floor plan (0-100).

   Option A (works now): leave image empty. A top view is drawn
   automatically from the table list.

   Option B (your own venue image):
     image:  "image/floorplan.png"
     aspect: image width / image height (e.g. 1600 / 1200 = 1.333)
     tables: { "1": {x: 22, y: 30}, "2": {x: 40, y: 30}, ... }
     entrance: where guests walk in
   Tables listed in `tables` override the automatic layout, so you
   can also mix: auto layout plus a few manual corrections.
---------------------------------------------------------- */

const FLOORPLAN = {
    image: "",                       // e.g. "image/floorplan.png"
    aspect: 0.8,                     // width / height of the plan
    entrance: {x: 50, y: 94},
    stage: {x: 50, y: 8, w: 46, h: 8, label: "Couple's table"},   // auto layout only; set to null to hide
    tableRadius: 3.4,                // only used with your own image (% of width)
    tables: {}                       // { "1": {x: 22, y: 30}, ... }
};

const PIN_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>`;

function fpGeometry() {

    const W = 1000;
    const H = W / FLOORPLAN.aspect;
    const keys = [...tables.keys()].sort(compareTables);
    const pos = new Map();
    let r = (FLOORPLAN.tableRadius / 100) * W;

    if (!FLOORPLAN.image) {
        const n = Math.max(keys.length, 1);
        let cols = Math.ceil(Math.sqrt(n * 0.9));
        if (cols % 2) cols++;                 // even: keeps the centre aisle free for the entrance path
        cols = Math.max(2, cols);
        const rows = Math.ceil(n / cols);
        const cw = (76 / cols) * W / 100;
        const ch = (58 / rows) * H / 100;
        r = Math.min(cw, ch) * 0.26;

        keys.forEach((k, i) => {
            const c = i % cols;
            const rw = Math.floor(i / cols);
            pos.set(k, {
                x: (12 + (c + 0.5) * 76 / cols) * W / 100,
                y: (22 + (rw + 0.5) * 58 / rows) * H / 100
            });
        });
    }

    Object.entries(FLOORPLAN.tables).forEach(([k, p]) => {
        pos.set(String(k), {x: p.x * W / 100, y: p.y * H / 100});
    });

    return {
        W, H, r, pos,
        ex: FLOORPLAN.entrance.x * W / 100,
        ey: FLOORPLAN.entrance.y * H / 100
    };
}

function fpTableSVG(g, pt, key, isTarget, seat) {

    const count = Math.min(Math.max((tables.get(key) || []).length, isTarget ? Number(seat) || 0 : 0, 1), 16);
    const R = g.r * 1.32;
    const sr = g.r * 0.16;
    const mine = isTarget ? Number(seat) : 0;

    const seats = Array.from({length: count}, (_, i) => {
        const a = (i / count) * Math.PI * 2 - Math.PI / 2;
        const me = mine === i + 1;
        return `<circle class="s${me ? " me" : ""}" cx="${(pt.x + R * Math.cos(a)).toFixed(1)}" cy="${(pt.y + R * Math.sin(a)).toFixed(1)}" r="${(me ? sr * 1.6 : sr).toFixed(1)}"/>`;
    }).join("");

    const fs = key.length > 3 ? g.r * 0.36 : g.r * 0.62;

    return `<g class="fp-table${isTarget ? " is-target" : ""}">
        ${seats}
        <circle class="t" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${g.r.toFixed(1)}"/>
        <text x="${pt.x.toFixed(1)}" y="${pt.y.toFixed(1)}" font-size="${fs.toFixed(1)}">${escapeHTML(key)}</text>
    </g>`;
}

function fpSVG(g, table, seat) {

    const p = g.pos.get(table);
    const parts = [];

    // stage / couple's table (automatic layout only)
    if (!FLOORPLAN.image && FLOORPLAN.stage) {
        const s = FLOORPLAN.stage;
        const w = s.w * g.W / 100;
        const h = s.h * g.H / 100;
        const x = s.x * g.W / 100 - w / 2;
        const y = s.y * g.H / 100 - h / 2;
        parts.push(`<rect class="fp-stage-rect" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="14"/>
            <text class="fp-label" x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2).toFixed(1)}">${escapeHTML(s.label || "")}</text>`);
    }

    // every table, dimmed except the target (automatic layout only)
    if (!FLOORPLAN.image) {
        g.pos.forEach((pt, key) => {
            if (key !== table) parts.push(fpTableSVG(g, pt, key, false, ""));
        });
    }

    // entrance marker
    const startY = g.ey - 26;
    parts.push(`<g class="fp-entrance" transform="translate(${g.ex.toFixed(1)} ${g.ey.toFixed(1)})">
        <rect x="-88" y="-26" width="176" height="52" rx="26"/>
        <text x="0" y="1">Entrance</text>
    </g>`);

    if (p) {
        // route: up the aisle, along the row, then into the table
        const aisleY = Math.min(p.y + g.r * 1.95, startY - 20);
        const endY = p.y + g.r * 1.55;
        const d = `M${g.ex.toFixed(1)} ${startY.toFixed(1)} L${g.ex.toFixed(1)} ${aisleY.toFixed(1)} L${p.x.toFixed(1)} ${aisleY.toFixed(1)} L${p.x.toFixed(1)} ${endY.toFixed(1)}`;

        parts.push(`<path class="fp-path" pathLength="1" d="${d}"/>`);

        if (FLOORPLAN.image) {
            parts.push(`<circle class="fp-ring" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(g.r * 1.2).toFixed(1)}"/>
                <circle class="fp-ring r2" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(g.r * 1.2).toFixed(1)}"/>
                <circle class="fp-pin" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(g.r * 0.7).toFixed(1)}"/>`);
        } else {
            parts.push(`<circle class="fp-ring" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(g.r * 1.5).toFixed(1)}"/>
                <circle class="fp-ring r2" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(g.r * 1.5).toFixed(1)}"/>`);
            parts.push(fpTableSVG(g, p, table, true, seat));
        }

        if (!reducedMotion) {
            parts.push(`<circle class="fp-dot" r="15" cx="0" cy="0">
                <animateMotion dur="1.8s" begin="0.3s" fill="freeze" calcMode="linear" path="${d}"/>
            </circle>`);
        }
    }

    return parts.join("");
}

function openFloorPlan({table, name, seat}) {

    const trigger = document.activeElement;
    const g = fpGeometry();
    const p = g.pos.get(table);
    let zoom = 1;

    const overlay = document.createElement("div");
    overlay.className = "fp-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Floor plan");

    overlay.innerHTML = `
        <div class="fp-sheet">
            <div class="fp-head">
                <div>
                    <p class="fp-guest">${escapeHTML(name || "Your table")}</p>
                    <p class="fp-sub">${escapeHTML(tableHeading(table))}${seat ? " &middot; Seat " + escapeHTML(seat) : ""}</p>
                </div>
                <button type="button" class="fp-close" aria-label="Close floor plan">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
                </button>
            </div>
            <div class="fp-scroll">
                <div class="fp-stage" style="aspect-ratio:${FLOORPLAN.aspect}">
                    ${FLOORPLAN.image ? `<img class="fp-img" src="${escapeHTML(FLOORPLAN.image)}" alt="Venue floor plan">` : ""}
                    <svg class="fp-svg" viewBox="0 0 ${g.W} ${g.H.toFixed(1)}" role="img"
                         aria-label="Route from the entrance to ${escapeHTML(tableHeading(table))}"></svg>
                </div>
            </div>
            ${p ? "" : `<p class="fp-note">This table has not been placed on the floor plan yet. Please ask an usher to guide you.</p>`}
            <div class="fp-foot">
                <button type="button" class="fp-btn" data-act="out" aria-label="Zoom out">&minus;</button>
                <button type="button" class="fp-btn" data-act="in" aria-label="Zoom in">+</button>
                <button type="button" class="fp-btn" data-act="replay">Replay</button>
            </div>
        </div>`;

    const stage = overlay.querySelector(".fp-stage");
    const scroll = overlay.querySelector(".fp-scroll");
    const svg = overlay.querySelector(".fp-svg");

    function draw() {
        svg.innerHTML = fpSVG(g, table, seat);
    }

    function centerOnTable() {
        if (!p) return;
        requestAnimationFrame(() => {
            scroll.scrollLeft = (p.x / g.W) * stage.clientWidth - scroll.clientWidth / 2;
            scroll.scrollTop = (p.y / g.H) * stage.clientHeight - scroll.clientHeight / 2;
        });
    }

    function setZoom(z) {
        zoom = Math.min(3, Math.max(1, z));
        stage.style.width = (zoom * 100) + "%";
        centerOnTable();
    }

    function close() {
        document.removeEventListener("keydown", onKey);
        document.body.style.overflow = "";
        overlay.remove();
        if (trigger && trigger.focus) trigger.focus({preventScroll: true});
    }

    function onKey(e) {
        if (e.key === "Escape") close();
    }

    overlay.addEventListener("click", (e) => {
        if (e.target === overlay || e.target.closest(".fp-close")) {
            close();
            return;
        }

        const act = e.target.closest("[data-act]");
        if (!act) return;

        if (act.dataset.act === "in") setZoom(zoom + 0.5);
        if (act.dataset.act === "out") setZoom(zoom - 0.5);
        if (act.dataset.act === "replay") draw();
    });

    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    document.body.appendChild(overlay);

    draw();
    overlay.querySelector(".fp-close").focus({preventScroll: true});
}

function selectTable(key, {scroll = false} = {}) {
    openTable = key;
    setDirectoryOpen(true);
    markPressed();
    renderPanel(true);

    if (scroll) {
        els.panel.scrollIntoView({
            behavior: reducedMotion ? "auto" : "smooth",
            block: "start"
        });
    }
}

/* ----------------------------------------------------------
   EVENTS
---------------------------------------------------------- */

els.input.addEventListener("input", () => {
    renderResults();

    if (!els.directory.hidden) {
        renderPanel();
    }
});

els.input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        els.input.value = "";
        renderResults();
    }
});

// Enter on a phone keyboard: close the keyboard so the result is fully visible
els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    els.input.blur();
});

els.clear.addEventListener("click", () => {
    els.input.value = "";
    renderResults();

    if (!els.directory.hidden) {
        renderPanel();
    }

    els.input.focus();
});

els.toggle.addEventListener("click", () => {
    setDirectoryOpen(els.directory.hidden);
});

els.tokens.addEventListener("click", (e) => {
    const btn = e.target.closest(".token");
    if (!btn) return;

    // tapping the open table again closes its list
    if (btn.dataset.table === openTable) {
        openTable = "";
        markPressed();
        renderPanel();
        return;
    }

    selectTable(btn.dataset.table, {scroll: true});
});

els.results.addEventListener("click", (e) => {
    const map = e.target.closest(".map-link");
    if (map) {
        openFloorPlan({
            table: map.dataset.table,
            name: map.dataset.name,
            seat: map.dataset.seat
        });
        return;
    }

    const link = e.target.closest(".place-link");
    if (link) {
        selectTable(link.dataset.table, {scroll: true});
    }
});

/* ----------------------------------------------------------
   INIT
---------------------------------------------------------- */

const CACHE_KEY = "seatingListV1";

function readCache() {
    try {
        const raw = localStorage.getItem(CACHE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function writeCache(rows) {
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(rows));
    } catch (e) { /* storage full or blocked: the page still works */ }
}

// Accepts the API response and returns the raw rows (throws on an Apps Script error)
function extractRows(data) {
    if (data && data.status === "error") {
        throw new Error(data.message || "Seating API error");
    }
    return Array.isArray(data) ? data : (data && data.guests) || [];
}

function parseRows(rows) {
    return rows.map(normalizeRow).filter(g => g.name);
}

function applyGuests(list, {focus = false} = {}) {
    guests = list;
    buildTables();

    els.input.disabled = false;
    els.browse.hidden = false;

    lastSignature = "";   // force a redraw with the new data
    renderResults();

    if (focus) els.input.focus({preventScroll: true});
}

async function init() {

    // 1) Show the saved list instantly (repeat visitors search right away)
    const cachedRows = readCache();
    let showingCache = false;

    if (cachedRows) {
        try {
            const list = parseRows(cachedRows);
            if (list.length) {
                applyGuests(list, {focus: true});
                showingCache = true;
            }
        } catch (e) { /* bad cache: fall through to a normal load */ }
    }

    if (!showingCache) {
        setStatus("Loading the guest list...", "is-loading");
    }

    // 2) Fetch the latest list once per page load, then update the cache
    try {
        const res = await fetch(SEATING_API_URL);
        const data = await res.json();
        const rows = extractRows(data);

        // Nothing changed since the cached copy: no redraw needed
        if (showingCache && JSON.stringify(rows) === JSON.stringify(cachedRows)) return;

        const list = parseRows(rows);
        console.log("Seating rows loaded:", list.length);

        writeCache(rows);
        applyGuests(list, {focus: !showingCache});

    } catch (err) {
        console.error(err);

        // The saved list keeps working, so stay quiet when we already have it
        if (showingCache) return;

        setStatus(`
            We couldn't load the guest list.<br>
            Check your connection and try again, or ask an usher to help you find your table.
            <br><button type="button" class="retry" id="retryBtn">Try again</button>`);

        document.getElementById("retryBtn").addEventListener("click", init);
    }
}

/* ----------------------------------------------------------
   FLOATING LEAVES (same idea as the invitation, kept light)
---------------------------------------------------------- */

(function leaves() {

    const canvas = document.getElementById("petalCanvas");
    if (!canvas || reducedMotion) return;

    const ctx = canvas.getContext("2d");
    const hero = canvas.parentElement;
    let w = 0;
    let h = 0;

    function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        w = hero.clientWidth;
        h = hero.clientHeight;
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener("resize", resize);

    class Piece {
        constructor() {
            this.type = Math.random() < 0.7 ? "leaf" : "petal";
            this.reset(true);
        }

        reset(initial) {
            this.x = Math.random() * w;
            this.y = initial ? Math.random() * h : -30 - Math.random() * h * 0.3;
            this.size = 7 + Math.random() * 7;
            this.speed = 0.35 + Math.random() * 0.6;
            this.sway = 0.3 + Math.random() * 0.7;
            this.angle = Math.random() * Math.PI * 2;
            this.spin = (Math.random() - 0.5) * 0.012;
            this.phase = Math.random() * Math.PI * 2;
        }

        update() {
            this.y += this.speed;
            this.x += Math.sin(this.y * 0.02 + this.phase) * this.sway;
            this.angle += this.spin;
            if (this.y > h + 30) this.reset(false);
        }

        draw() {
            const len = this.size * 2.6;
            const wid = this.size;

            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.rotate(this.angle);
            ctx.fillStyle = this.type === "leaf"
                ? "rgba(196, 214, 186, .78)"
                : "rgba(255, 210, 224, .72)";
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(wid, len * 0.4, 0, len);
            ctx.quadraticCurveTo(-wid, len * 0.4, 0, 0);
            ctx.fill();
            ctx.restore();
        }
    }

    const count = window.innerWidth < 768 ? 14 : 26;
    const pieces = Array.from({length: count}, () => new Piece());

    function frame() {
        ctx.clearRect(0, 0, w, h);
        pieces.forEach(p => {
            p.update();
            p.draw();
        });
        requestAnimationFrame(frame);
    }

    frame();
})();

init();