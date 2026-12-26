// --- CONFIGURATION ---
const GOOGLE_SHEET_ID = "1sOYZRiOuD9Cnr-e_hlzhRuxuEq5X5Ptwq4yCfwxyfFk";
const SHEET_NAME = "Switch 2 FPS/Resolution List";
const SHEET_RANGE = "A7:Z"; // Start from row 7 to skip messy headers
const GOOGLE_SHEET_CSV_URL = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(
    SHEET_NAME
)}&range=${SHEET_RANGE}`;

// --- GLOBAL STATE ---
let allGames = [];
let gameDatabase = new Map(); // Cache for game data

// --- DOM ELEMENTS ---
const loader = document.getElementById("loader");
const gameList = document.getElementById("game-list");
const searchInput = document.getElementById("search-input");
const noResults = document.getElementById("no-results");

// Filter elements
const filterHasUpdate = document.getElementById("filter-has-update");
const filterNoUpdate = document.getElementById("filter-no-update");
const filterSwitch2Edition = document.getElementById("filter-switch2-edition");
const filterUnknown = document.getElementById("filter-unknown");
const filterFpsImproved = document.getElementById("filter-fps-improved");
const filterResolutionImproved = document.getElementById(
    "filter-resolution-improved"
);
const filterLoadingImproved = document.getElementById(
    "filter-loading-improved"
);
const clearFiltersBtn = document.getElementById("clear-filters");

const contributionModal = document.getElementById("contribution-modal");
const contributionForm = document.getElementById("contribution-form");
const openContributionModalBtn = document.getElementById(
    "open-contribution-modal"
);
const closeContributionModalBtn = document.getElementById(
    "close-contribution-modal"
);
const feedbackModal = document.getElementById("feedback-modal");
const feedbackForm = document.getElementById("feedback-form");
const openFeedbackModalBtn = document.getElementById("open-feedback-modal");
const closeFeedbackModalBtn = document.getElementById("close-feedback-modal");
const toast = document.getElementById("toast");

// --- HELPER FUNCTIONS ---

function escapeAttr(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

// Analyze performance improvement status based on text content
function analyzePerformanceStatus(text) {
    if (!text || text.trim() === "" || text.toLowerCase() === "n/a")
        return "none";
    const lowerText = text.toLowerCase().trim();

    const noneTerms = [
        "unchanged / not noticeable",
        "unchanged/not noticeable",
        "unchanged",
        "not noticeable",
        "no change",
        "same",
        "no changes",
        "no improvement",
        "unnoticeable",
        "stable",
    ];
    const worseTerms = [
        "worse",
        "lower",
        "reduced",
        "decreased",
        "poor",
        "bad",
        "downgrade",
        "slowed",
    ];
    const improvementTerms = [
        "improved",
        "better",
        "increased",
        "enhanced",
        "boosted",
        "higher",
        "smoother",
        "more consistent",
        "upgrade",
        "capped 30fps",
        "capped 60fps",
        "increased consistency",
        "increased by publisher",
        "increased with dynamic resolution scaling",
        "uncapped",
    ];

    if (noneTerms.some((term) => lowerText === term || lowerText.includes(term))) {
        return "none";
    }
    if (worseTerms.some((term) => lowerText.includes(term))) {
        return "worse";
    }
    if (improvementTerms.some((term) => lowerText.includes(term))) {
        return "improved";
    }

    return "none";
}

// Get performance indicator HTML
function getPerformanceIndicator(status, type, rawText = "") {
    const iconMap = {
        fps: "zap",
        resolution: "monitor",
        loading: "clock",
    };
    const labelMap = {
        fps: "FPS",
        resolution: "RES",
        loading: "LOAD",
    };

    const icon = iconMap[type] || "zap";
    const label = labelMap[type] || type.toUpperCase();
    const statusLabel =
        status === "improved"
            ? "Improved"
            : status === "worse"
            ? "Worse"
            : "Stable/Minor/None";
    const tooltip = rawText
        ? `${label} (${statusLabel}): ${rawText}`
        : `${label}: ${statusLabel}`;

    switch (status) {
        case "improved":
            return `<span class="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300" title="${escapeAttr(
                tooltip
            )}">
                <i data-lucide="${icon}" class="w-3 h-3"></i>
                <span>${label}</span>
            </span>`;
        case "none":
            return `<span class="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300" title="${escapeAttr(
                tooltip
            )}">
                <i data-lucide="${icon}" class="w-3 h-3"></i>
                <span>${label}</span>
            </span>`;
        case "worse":
            return `<span class="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-300" title="${escapeAttr(
                tooltip
            )}">
                <i data-lucide="${icon}" class="w-3 h-3"></i>
                <span>${label}</span>
            </span>`;
        default:
            return "";
    }
}

// Generate placeholder image for games
function generateGamePlaceholder(gameTitle) {
    const encodedTitle = encodeURIComponent(gameTitle);
    return `https://placehold.co/640x400/18181b/a1a1aa/png?text=${encodedTitle}`;
}

// Fetch Nintendo game details from IGDB, RAWG, and CheapShark APIs
async function fetchNintendoGameDetails(gameTitle) {
    if (gameDatabase.has(gameTitle)) return gameDatabase.get(gameTitle);

    const sources = [
        () => fetchFromIGDBAPI(gameTitle),
        () => fetchFromRawgAPI(gameTitle),
        () => fetchFromCheapSharkAPI(gameTitle),
    ];

    for (const source of sources) {
        try {
            const result = await source();
            if (result && result.imageUrl) {
                gameDatabase.set(gameTitle, result);
                return result;
            }
        } catch {
            /* ignore */
        }
    }

    const fallback = {
        title: gameTitle,
        imageUrl: generateGamePlaceholder(gameTitle),
        nsuid: null,
        url: null,
    };
    gameDatabase.set(gameTitle, fallback);
    return fallback;
}

// Fetch game details from IGDB API using Netlify function
async function fetchFromIGDBAPI(gameTitle) {
    try {
        const host = window.location.hostname;
        const isLocal = host === "localhost" || host === "127.0.0.1";
        const isNetlifyDev = host.includes("localhost:8888");
        const isNetlifyProd = host.includes("netlify.app");
        const isGHPages = host.includes("github.io");

        if (!(isLocal || isNetlifyDev || isNetlifyProd || isGHPages)) {
            console.log("Non-supported host for IGDB:", host);
            return null;
        }

        let baseUrl;
        if (isLocal || isNetlifyDev) {
            baseUrl = "http://localhost:8888";
        } else if (isNetlifyProd) {
            baseUrl = window.location.origin;
        } else if (isGHPages) {
            baseUrl = "https://switch-2-game-update-tracker.netlify.app";
        }

        const response = await fetch(`${baseUrl}/.netlify/functions/igdb`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ gameTitle }),
        });

        if (response.ok) {
            const data = await response.json();
            if (!data.error) {
                return {
                    title: data.title,
                    imageUrl: data.imageUrl,
                    nsuid: data.nsuid,
                    url: data.url,
                };
            }
        }

        return null;
    } catch (error) {
        console.log("IGDB API failed:", error);
        return null;
    }
}

// Fetch game details from RAWG API (free, good for indie games)
async function fetchFromRawgAPI(gameTitle) {
    try {
        const response = await fetch(
            `https://api.rawg.io/api/games?search=${encodeURIComponent(
                gameTitle
            )}&page_size=1&platforms=7&key=${window.RAWG_API_KEY}`
        );
        if (!response.ok) return null;
        const data = await response.json();
        if (!data.results || data.results.length === 0) return null;
        const game = data.results[0];
        return {
            title: game.name,
            imageUrl: game.background_image,
            nsuid: null,
            url: `https://rawg.io/games/${game.slug}`,
        };
    } catch {
        return null;
    }
}

// Fetch game details from CheapShark API (free)
async function fetchFromCheapSharkAPI(gameTitle) {
    try {
        const response = await fetch(
            `https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(
                gameTitle
            )}&limit=1`
        );
        if (!response.ok) return null;
        const results = await response.json();
        if (results.length === 0) return null;
        const game = results[0];
        return {
            title: game.external,
            imageUrl: game.thumb,
            nsuid: null,
            url: null,
        };
    } catch {
        return null;
    }
}

// Lazy load images using Intersection Observer
function setupLazyLoading() {
    const timers = new WeakMap();
    const imageObserver = new IntersectionObserver(
        (entries, observer) => {
            entries.forEach((entry) => {
                const img = entry.target;
                if (entry.isIntersecting) {
                    if (img.dataset.loaded) {
                        observer.unobserve(img);
                        return;
                    }
                    const timerId = setTimeout(() => {
                        const gameTitle = img.dataset.gameTitle;
                        if (gameTitle) {
                            img.dataset.loaded = "true";
                            fetchNintendoGameDetails(gameTitle).then((gameDetails) => {
                                if (
                                    gameDetails.imageUrl &&
                                    !gameDetails.imageUrl.includes("placehold.co")
                                ) {
                                    img.src = gameDetails.imageUrl;
                                }
                            });
                        }
                        observer.unobserve(img);
                    }, 200);
                    timers.set(img, timerId);
                } else {
                    const timerId = timers.get(img);
                    if (timerId) {
                        clearTimeout(timerId);
                        timers.delete(img);
                    }
                }
            });
        },
        { threshold: 0.1 }
    );
    document.querySelectorAll("img[data-game-title]").forEach((img) => {
        imageObserver.observe(img);
    });
}

// Fetches data from the Google Sheet and processes it
async function fetchAndProcessGames() {
    loader.classList.remove("hidden");
    loader.querySelector("p").textContent = "Loading games from Google Sheet...";
    try {
        const CSV_URL = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/export?format=csv&gid=0&range=A4:M`;
        const response = await fetch(CSV_URL);
        if (!response.ok)
            throw new Error(`Network response was not ok: ${response.statusText}`);
        const csvText = await response.text();

        const lines = csvText.split(/\r?\n/).filter((line) => line.trim());
        if (lines.length < 2) throw new Error("Not enough data in spreadsheet");

        const gameIdx = 0; // Game
        const patchIdx = 3; // Patch Type
        const fpsIdx = 4; // Framerate (Docked)
        const resolutionIdx = 5; // Resolution (Docked)
        const loadingIdx = 6; // Loading times (Docked)

        const processedGames = [];

        for (let i = 1; i < lines.length; i++) {
            const line = lines[i];
            if (!line.trim()) continue;

            const values = [];
            let current = "";
            let inQuotes = false;

            for (let j = 0; j < line.length; j++) {
                const char = line[j];
                if (char === '"') {
                    inQuotes = !inQuotes;
                } else if (char === "," && !inQuotes) {
                    values.push(current.trim());
                    current = "";
                } else {
                    current += char;
                }
            }
            values.push(current.trim());

            if (values.length < 7) continue;

            const title = values[gameIdx]?.replace(/"/g, "").trim();
            if (!title || title === "N/A" || title === "Game") continue;

            const patchType = values[patchIdx]?.replace(/"/g, "").trim() || "";
            const fpsData = values[fpsIdx]?.replace(/"/g, "").trim() || "";
            const resolutionData =
                values[resolutionIdx]?.replace(/"/g, "").trim() || "";
            const loadingData = values[loadingIdx]?.replace(/"/g, "").trim() || "";

            const notesData = values[10]?.replace(/"/g, "").trim() || "";
            const sourceMatch = notesData.match(/https?:\/\/[^(\s,;"')]+/);
            const switch2Source = sourceMatch ? sourceMatch[0] : "";

            const actualRowNumber = i + 4;
            const patchCellReference = `D${actualRowNumber}`;
            const patchCellUrl = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit?gid=0&range=${patchCellReference}`;

            const fpsStatus = analyzePerformanceStatus(fpsData);
            const resolutionStatus = analyzePerformanceStatus(resolutionData);
            const loadingStatus = analyzePerformanceStatus(loadingData);

            const status = patchType.toLowerCase().includes("switch 2 edition")
                ? "SWITCH2_EDITION"
                : patchType.toLowerCase().includes("free update")
                ? "YES"
                : patchType.toLowerCase().includes("no update")
                ? "NO"
                : "UNKNOWN";

            processedGames.push({
                title,
                switch2_status: status,
                switch2_source: switch2Source,
                imageUrl: generateGamePlaceholder(title),
                nsuid: null,
                patchType,
                patchCellUrl,
                fpsData,
                fpsStatus,
                resolutionData,
                resolutionStatus,
                loadingData,
                loadingStatus,
                originalRow: values,
            });

            if (i % 50 === 0) {
                loader.querySelector("p").textContent = `Processing games... (${i}/${
                    lines.length - 1
                })`;
                await new Promise((r) => setTimeout(r, 1));
            }
        }

        const excludedTitles = [
            "Anyone tested GameCube Switch Online update if it is improved? (input lag and others)",
            "EGGCONSOLE",
            "???",
        ];
        const filteredGames = processedGames.filter(
            (game) =>
                !excludedTitles.some((excluded) => game.title.includes(excluded))
        );
        allGames = filteredGames.sort((a, b) => a.title.localeCompare(b.title));
        loader.classList.add("hidden");
        handleSearch();
    } catch (error) {
        console.error("Error fetching from Google Sheet:", error);
        loader.innerHTML = `
            <div class="max-w-md mx-auto rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
                <p class="text-sm font-medium text-rose-300">Error loading games: ${escapeAttr(
                    error.message
                )}</p>
            </div>`;
    }
}

function showToast(message, isError = false) {
    toast.textContent = message;
    toast.className = `fixed bottom-5 right-5 z-50 border text-white text-sm font-medium py-2.5 px-4 rounded-xl shadow-xl shadow-black/40 transform transition-all duration-300 ${
        isError
            ? "bg-rose-600 border-rose-400/30"
            : "bg-emerald-600 border-emerald-400/30"
    }`;
    toast.classList.remove("translate-y-20", "opacity-0");
    setTimeout(() => {
        toast.classList.add("translate-y-20", "opacity-0");
    }, 3000);
}

function getStatusIndicator(status) {
    switch (status) {
        case "YES":
            return `<span class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-zinc-950/75 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-emerald-300 shadow-lg">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                Free Update
            </span>`;
        case "NO":
            return `<span class="inline-flex items-center gap-1.5 rounded-full border border-rose-400/30 bg-zinc-950/75 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-rose-300 shadow-lg">
                <span class="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
                No Update
            </span>`;
        case "SWITCH2_EDITION":
            return `<span class="inline-flex items-center gap-1.5 rounded-full border border-blue-400/30 bg-zinc-950/75 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-blue-300 shadow-lg">
                <span class="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
                Switch 2 Edition
            </span>`;
        default:
            return `<span class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-950/75 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-zinc-300 shadow-lg">
                <span class="w-1.5 h-1.5 rounded-full bg-zinc-400"></span>
                Unknown
            </span>`;
    }
}

function renderGames(games) {
    if (games.length === 0) {
        noResults.classList.remove("hidden");
        gameList.innerHTML = "";
        return;
    }

    noResults.classList.add("hidden");
    gameList.innerHTML = games
        .map((game) => {
            const safeTitle = escapeAttr(game.title);
            const fallbackUrl = generateGamePlaceholder(game.title);
            const isUnpatched = game.patchType?.toLowerCase().includes("unpatched");
            const hasPerfData =
                game.fpsData || game.resolutionData || game.loadingData;

            return `
            <article class="group bg-zinc-900/70 backdrop-blur border border-white/10 rounded-2xl overflow-hidden flex flex-col transition-all duration-300 hover:-translate-y-1 hover:border-indigo-500/40 hover:shadow-2xl hover:shadow-indigo-500/10">
                <!-- Cover Image -->
                <div class="relative aspect-[16/10] overflow-hidden bg-zinc-950">
                    <img src="${game.imageUrl}"
                         alt="${safeTitle}"
                         data-game-title="${safeTitle}"
                         class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                         onerror="this.onerror=null;this.src='${fallbackUrl}';">
                    <div class="absolute inset-0 bg-gradient-to-t from-zinc-900 via-zinc-900/15 to-transparent pointer-events-none"></div>
                    <div class="absolute top-2.5 right-2.5">
                        ${getStatusIndicator(game.switch2_status)}
                    </div>
                </div>

                <!-- Card Body -->
                <div class="flex flex-col flex-grow p-4 pt-3">
                    <h3 class="text-[15px] font-semibold text-white leading-snug line-clamp-2 min-h-[2.6rem] mb-2" title="${safeTitle}">
                        ${safeTitle}
                    </h3>

                    ${
                        game.patchType
                            ? `
                        <div class="mb-3">
                            ${
                                game.patchCellUrl
                                    ? `<a href="${game.patchCellUrl}"
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          class="inline-flex items-center gap-1 max-w-full text-xs font-medium transition-opacity hover:opacity-80 ${
                                              isUnpatched
                                                  ? "text-rose-400"
                                                  : "text-indigo-300"
                                          }"
                                          title="View in Google Sheet: ${escapeAttr(
                                              game.patchType
                                          )}">
                                            <span class="truncate">${escapeAttr(
                                                game.patchType
                                            )}</span>
                                            <i data-lucide="arrow-up-right" class="w-3 h-3 shrink-0 opacity-70"></i>
                                       </a>`
                                    : `<span class="text-xs font-medium ${
                                          isUnpatched
                                              ? "text-rose-400"
                                              : "text-indigo-300"
                                      }">${escapeAttr(game.patchType)}</span>`
                            }
                        </div>
                    `
                            : `<div class="mb-3"></div>`
                    }

                    <!-- Performance Badges -->
                    ${
                        hasPerfData
                            ? `
                        <div class="flex flex-wrap gap-1.5 mb-4">
                            ${
                                game.fpsData
                                    ? getPerformanceIndicator(
                                          game.fpsStatus,
                                          "fps",
                                          game.fpsData
                                      )
                                    : ""
                            }
                            ${
                                game.resolutionData
                                    ? getPerformanceIndicator(
                                          game.resolutionStatus,
                                          "resolution",
                                          game.resolutionData
                                      )
                                    : ""
                            }
                            ${
                                game.loadingData
                                    ? getPerformanceIndicator(
                                          game.loadingStatus,
                                          "loading",
                                          game.loadingData
                                      )
                                    : ""
                            }
                        </div>
                    `
                            : ""
                    }

                    <!-- Actions -->
                    <div class="flex items-center gap-2 mt-auto pt-3 border-t border-white/[0.06]">
                        <a href="https://www.google.com/search?q=${encodeURIComponent(
                            game.title + " nintendo switch 2 update"
                        )}"
                           target="_blank"
                           rel="noopener noreferrer"
                           class="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-zinc-800/80 hover:bg-zinc-700/80 hover:border-white/20 px-3 py-2 text-xs font-medium text-zinc-100 transition"
                           title="Search Switch 2 Update News for ${safeTitle}">
                            <i data-lucide="search" class="w-3.5 h-3.5 text-zinc-400"></i>
                            <span>Search News</span>
                        </a>
                        ${
                            game.switch2_source
                                ? `<a href="${escapeAttr(game.switch2_source)}"
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      class="inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-500/25 bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-2 text-xs font-medium text-indigo-300 transition"
                                      title="View source">
                                        <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                                        <span>Source</span>
                                   </a>`
                                : ""
                        }
                        <!-- Hide Report/contribute button until the feature is implemented -->
                        <button
                            style="display:none"
                            type="button"
                            class="flex-1 inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-2 px-3 rounded-lg transition text-xs"
                            title="Report or contribute update info for ${safeTitle}"
                            onclick="window.prefillContribution && window.prefillContribution('${encodeURIComponent(
                                game.title
                            )}')">
                            <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
                            <span>Report</span>
                        </button>
                    </div>
                </div>
            </article>
        `;
        })
        .join("");

    if (typeof lucide !== "undefined") lucide.createIcons();
    setupLazyLoading();
}

// Helper to strip accents and lowercase
function normalizeText(text) {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
}

function handleSearch() {
    const query = searchInput.value.trim();
    const normalizedQuery = normalizeText(query);

    const showHasUpdate = filterHasUpdate.checked;
    const showNoUpdate = filterNoUpdate.checked;
    const showSwitch2Edition = filterSwitch2Edition.checked;
    const showUnknown = filterUnknown.checked;
    const showFpsImproved = filterFpsImproved.checked;
    const showResolutionImproved = filterResolutionImproved.checked;
    const showLoadingImproved = filterLoadingImproved.checked;

    const noFiltersActive =
        !showHasUpdate &&
        !showNoUpdate &&
        !showSwitch2Edition &&
        !showUnknown &&
        !showFpsImproved &&
        !showResolutionImproved &&
        !showLoadingImproved;

    const filteredGames = allGames.filter((game) => {
        if (normalizedQuery) {
            const titleMatch = normalizeText(game.title).includes(normalizedQuery);
            const patchMatch = game.patchType
                ? normalizeText(game.patchType).includes(normalizedQuery)
                : false;
            if (!titleMatch && !patchMatch) return false;
        }
        if (noFiltersActive) return true;

        const gameStatus = game.switch2_status;
        const statusMatch =
            (showHasUpdate && gameStatus === "YES") ||
            (showNoUpdate && gameStatus === "NO") ||
            (showSwitch2Edition && gameStatus === "SWITCH2_EDITION") ||
            (showUnknown && gameStatus === "UNKNOWN");

        const fpsMatch = showFpsImproved && game.fpsStatus === "improved";
        const resolutionMatch =
            showResolutionImproved && game.resolutionStatus === "improved";
        const loadingMatch =
            showLoadingImproved && game.loadingStatus === "improved";

        const statusFiltersActive =
            showHasUpdate || showNoUpdate || showSwitch2Edition || showUnknown;
        const performanceFiltersActive =
            showFpsImproved || showResolutionImproved || showLoadingImproved;

        if (statusFiltersActive && performanceFiltersActive) {
            return statusMatch && (fpsMatch || resolutionMatch || loadingMatch);
        } else if (statusFiltersActive) {
            return statusMatch;
        } else if (performanceFiltersActive) {
            return fpsMatch || resolutionMatch || loadingMatch;
        }

        return false;
    });

    renderGames(filteredGames);
}

function clearFilters() {
    filterHasUpdate.checked = false;
    filterNoUpdate.checked = false;
    filterSwitch2Edition.checked = false;
    filterUnknown.checked = false;
    filterFpsImproved.checked = false;
    filterResolutionImproved.checked = false;
    filterLoadingImproved.checked = false;
    handleSearch();
}

// --- SIMPLE FORM HANDLING ---
function handleContributionSubmit(e) {
    e.preventDefault();
    const gameTitle = document.getElementById("contribution-game-title").value;
    const status = document.getElementById("contribution-status").value;
    const source = document.getElementById("contribution-source").value;

    console.log("Contribution submitted:", { gameTitle, status, source });

    showToast(
        "Thank you for your contribution! (Note: This is still a demo - no data was actually saved)"
    );
    contributionForm.reset();
    contributionModal.classList.add("hidden");
}

function handleFeedbackSubmit(e) {
    e.preventDefault();
    const message = document.getElementById("feedback-message").value;

    console.log("Feedback submitted:", { message });

    showToast(
        "Thank you for your feedback! (Note: This is still a demo - no data was actually saved)"
    );
    feedbackForm.reset();
    feedbackModal.classList.add("hidden");
}

// --- EVENT LISTENERS ---
searchInput.addEventListener("input", handleSearch);

filterHasUpdate.addEventListener("change", handleSearch);
filterNoUpdate.addEventListener("change", handleSearch);
filterSwitch2Edition.addEventListener("change", handleSearch);
filterUnknown.addEventListener("change", handleSearch);
filterFpsImproved.addEventListener("change", handleSearch);
filterResolutionImproved.addEventListener("change", handleSearch);
filterLoadingImproved.addEventListener("change", handleSearch);
clearFiltersBtn.addEventListener("click", clearFilters);

// Mobile filters toggle
const mobileFiltersToggle = document.getElementById("mobile-filters-toggle");
const filtersContainer = document.getElementById("filters-container");
const filtersChevron = document.getElementById("filters-chevron");

if (mobileFiltersToggle && filtersContainer && filtersChevron) {
    mobileFiltersToggle.addEventListener("click", () => {
        filtersContainer.classList.toggle("hidden");
        filtersChevron.classList.toggle("rotate-180");
    });
}

// Scroll listener to style sticky controls on scroll
const controls = document.getElementById("controls");
window.addEventListener("scroll", () => {
    if (window.scrollY > 20) controls.classList.add("scrolled");
    else controls.classList.remove("scrolled");
});

const setupModal = (openBtn, closeBtn, modal) => {
    if (openBtn && closeBtn && modal) {
        openBtn.addEventListener("click", () => modal.classList.remove("hidden"));
        closeBtn.addEventListener("click", () => modal.classList.add("hidden"));
        modal.addEventListener("click", (e) => {
            if (e.target === modal) modal.classList.add("hidden");
        });
    }
};
setupModal(
    openContributionModalBtn,
    closeContributionModalBtn,
    contributionModal
);
setupModal(openFeedbackModalBtn, closeFeedbackModalBtn, feedbackModal);
contributionForm.addEventListener("submit", handleContributionSubmit);
feedbackForm.addEventListener("submit", handleFeedbackSubmit);

if (closeContributionModalBtn && contributionModal) {
    closeContributionModalBtn.addEventListener("click", () =>
        contributionModal.classList.add("hidden")
    );
}

// --- INITIALIZATION ---
document.addEventListener("DOMContentLoaded", async () => {
    try {
        await new Promise((resolve) => setTimeout(resolve, 100));

        if (typeof lucide !== "undefined") {
            lucide.createIcons();
        }

        await fetchAndProcessGames();

        if (typeof lucide !== "undefined") {
            lucide.createIcons();
        }
    } catch (error) {
        console.error("Application initialization failed:", error);
        loader.innerHTML = `<p class="text-rose-400 text-sm">Failed to initialize application: ${escapeAttr(
            error.message
        )}</p>`;
    }
});

window.prefillContribution = function (title) {
    const decodedTitle = decodeURIComponent(title);
    const input = document.getElementById("contribution-game-title");
    if (input) input.value = decodedTitle;
    const modal = document.getElementById("contribution-modal");
    if (modal) modal.classList.remove("hidden");
};