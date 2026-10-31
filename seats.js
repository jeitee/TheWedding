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
        table: String(r.table ?? r.table_no ?? r.table_number ?? r.tableNo ?? "").trim()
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

function sealHTML(table) {
    if (!table) {
        return `<div class="seal is-word"><span class="seal-no">To be<br>assigned</span></div>`;
    }

    if (isNumeric(table)) {
        return `
            <div class="seal">
                <span class="seal-cap">Table</span>
                <span class="seal-no">${escapeHTML(table)}</span>
            </div>`;
    }

    return `<div class="seal is-word"><span class="seal-no">${escapeHTML(table)}</span></div>`;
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
                            <button type="button" class="place-link" data-table="${escapeHTML(g.table)}">
                                See who's at your table
                            </button>` : ""}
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
        return `
            <li>
                <button type="button" class="token" data-table="${escapeHTML(key)}" aria-pressed="false"
                        aria-label="${escapeHTML(tableHeading(key))}, ${plural(count, "guest", "guests")}">
                    <span class="token-disc ${key.length > 3 ? "is-word" : ""}">${escapeHTML(key)}</span>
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
    els.panel.innerHTML = `
        <h2>${escapeHTML(tableHeading(openTable))}</h2>
        <p class="panel-count">${plural(list.length, "guest", "guests")}</p>
        <ul class="guest-list">
            ${list.map((g, i) => `
                <li style="--i:${i}" class="${words.length && matchesQuery(g, words) ? "hit" : ""}">${escapeHTML(g.display)}</li>
            `).join("")}
        </ul>`;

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
    const link = e.target.closest(".place-link");
    if (link) {
        selectTable(link.dataset.table, {scroll: true});
    }
});

/* ----------------------------------------------------------
   INIT
---------------------------------------------------------- */

async function init() {

    setStatus("Loading the guest list...", "is-loading");

    try {
        const res = await fetch(SEATING_API_URL);
        const data = await res.json();

        // An Apps Script error comes back as { status: "error", message }
        if (data && data.status === "error") {
            throw new Error(data.message || "Seating API error");
        }

        const rows = Array.isArray(data) ? data : (data && data.guests) || [];

        guests = rows
            .map(normalizeRow)
            .filter(g => g.name);

        console.log("Seating rows loaded:", guests.length);

        buildTables();

        els.input.disabled = false;
        els.browse.hidden = false;
        renderResults();
        els.input.focus({preventScroll: true});

    } catch (err) {
        console.error(err);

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