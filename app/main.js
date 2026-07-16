// Zoho Phase-1 accent palette: Cobalt / Cardinal / Tangerine / Fern.
const MODULE_COLORS = {
  Contacts: "#2C66DD",
  Accounts: "#CC3929",
  Leads: "#EBB625",
  Deals: "#0C8844"
};

let debounceTimer = null;

const searchBox = document.getElementById("searchBox");
const searchBtn = document.getElementById("searchBtn");
const statusDiv = document.getElementById("status");
const resultsDiv = document.getElementById("results");

function setStatus(msg) {
  statusDiv.textContent = msg || "";
}
console.log("SCRIPT VERSION: DICE-DEBUG-2");

function clearResults() {
  resultsDiv.innerHTML = "";
}

function setLoading(on) {
  searchBtn.disabled = on;
  searchBtn.textContent = on ? "Searching..." : "Search";
}

function safeParseJson(value) {
  try {
    return typeof value === "string" ? JSON.parse(value) : value;
  } catch (e) {
    console.error("JSON parse failed:", e, value);
    return null;
  }
}

function getFunctionOutput(response) {
  if (!response || !response.details || response.details.output == null) {
    return [];
  }

  const parsed = safeParseJson(response.details.output);

  console.log("Parsed function output:", parsed);

  if (!parsed) return [];

  if (Array.isArray(parsed)) return parsed;

  if (parsed.results && Array.isArray(parsed.results)) {
    return parsed.results;
  }

  return [];
}

function getBigrams(str) {
  const bigrams = [];
  for (let i = 0; i < str.length - 1; i++) {
    bigrams.push(str.substring(i, i + 2));
  }
  return bigrams;
}

function normalize(str) {
  return (str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function phoneticNormalize(str) {
  return normalize(str)
    .replace(/^[aeiou]/, "v")  // starting vowel becomes common sound marker
    .replace(/q/g, "k")        // iqbal / ikbal style
    .replace(/ph/g, "f")
    .replace(/z/g, "s");
}

function soundex(str) {
  const s = normalize(str).toUpperCase();
  if (!s) return "0000";

  const codes = {
    B: "1", F: "1", P: "1", V: "1",
    C: "2", G: "2", J: "2", K: "2", Q: "2", S: "2", X: "2", Z: "2",
    D: "3", T: "3",
    L: "4",
    M: "5", N: "5",
    R: "6"
  };

  let result = s[0];
  let prev = "0";

  for (let i = 1; i < s.length && result.length < 4; i++) {
    const ch = s[i];
    const code = codes[ch];

    if (code && code !== prev) {
      result += code;
      prev = code;
    } else if (!code) {
      prev = "0";
    }
  }

  while (result.length < 4) result += "0";
  return result.slice(0, 4);
}

function levenshtein(a, b) {
  a = normalize(a);
  b = normalize(b);

  const dp = Array.from({ length: a.length + 1 }, () =>
    Array(b.length + 1).fill(0)
  );

  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  return dp[a.length][b.length];
}



function fuzzyScore(searchTerm, recordName) {
  const s1 = normalize(searchTerm);
  const s2 = normalize(recordName);

  if (s1 === s2) return 100;

  const len1 = s1.length;
  const len2 = s2.length;

  if (len1 < 2 || len2 < 2) return 0;

  const bigrams1 = getBigrams(s1);
  const bigrams2 = getBigrams(s2);

  let common = 0;
  const usedIdx = new Set();

  for (const bg1 of bigrams1) {
    for (let i = 0; i < bigrams2.length; i++) {
      if (!usedIdx.has(i) && bg1 === bigrams2[i]) {
        common++;
        usedIdx.add(i);
        break;
      }
    }
  }

  const total = bigrams1.length + bigrams2.length;
  if (total === 0) return 0;

  return Math.round((2 * common * 100) / total);
}

function combinedScore(searchTerm, recordName) {
  const s1 = normalize(searchTerm);
  const s2 = normalize(recordName);

  let score = fuzzyScore(s1, s2);

  // Prefix boost
  if (s2.startsWith(s1)) {
    score += 30;
  }

  // Word-start boost
  const words = s2.split(/\s+/).filter(Boolean);

  if (words.some(word => word.startsWith(s1))) {
    score += 15;
  }

  // Soundex / phonetic boost
  const p1 = phoneticNormalize(searchTerm);
  const p2 = phoneticNormalize(recordName);

  if (soundex(p1) === soundex(p2)) {
    score += 30;
  }
  

  // Typo / edit-distance boost
  const distance = levenshtein(s1, s2);

  if (distance <= 2) {
    score += 25;
  }

  return Math.min(score, 100);
}



function applyDiceScores(data, term, limit = 20) {
  if (!Array.isArray(data)) return [];

  return data
    .map(item => {
      const name = item.name || "";
      return {
        ...item,
        score: combinedScore(term, name)
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0,limit);
}

function createResultCard(item) {
  const div = document.createElement("div");
  div.className = "result-item";

  const left = document.createElement("div");
  left.className = "result-left";

  const name = document.createElement("span");
  name.className = "result-name";
  name.textContent = item.name || "(No name)";

  const mod = document.createElement("span");
  mod.className = "result-module";
  mod.textContent = item.module || "Unknown";
  mod.style.background = MODULE_COLORS[item.module] || "#939393";

  const score = document.createElement("span");
  score.className = "result-score";
  score.textContent = item.score != null ? `${item.score}%` : "";

  left.appendChild(name);
  left.appendChild(mod);
  div.appendChild(left);
  div.appendChild(score);

  div.addEventListener("click", function () {
    if (!item.module || !item.id) {
      setStatus("Cannot open record — missing module or ID.");
      return;
    }

    ZOHO.CRM.UI.Record.open({
      Entity: item.module,
      RecordID: String(item.id)
    }).catch(err => {
      console.error("Open record error:", err);
      setStatus("Failed to open record.");
    });
  });

  return div;
}

function renderResults(data) {
  clearResults();
  console.log("renderResults received:", data);

  if (!Array.isArray(data) || data.length === 0) {
    setStatus("No results found.");
    resultsDiv.textContent = "renderResults got empty data";
    return;
  }

  setStatus(`${data.length} result(s) found.`);
  data.forEach(item => resultsDiv.appendChild(createResultCard(item)));
}

async function runSearch(limit = 8) {
  const term = searchBox.value.trim();

  if (term.length < 2) {
    setStatus("Please enter at least 2 characters.");
    clearResults();
    return;
  }

  setLoading(true);
  setStatus("Searching...");
  clearResults();

  
  try {
    const response = await ZOHO.CRM.FUNCTIONS.execute("fuzzy_search_all_modules", {
      arguments: JSON.stringify({ search_term: term })
    });

  
    console.log("Function response:", response);
    console.log("Raw output:", response?.details?.output);

    const rawData = getFunctionOutput(response);
    console.log("rawData:", rawData);
    console.log("rawData:", rawData.map(x => x.name));

    const scoredData = applyDiceScores(rawData, term, limit);
    console.log("scoredData:", scoredData);

    renderResults(scoredData);

  } catch (err) {
    console.error("Search error:", err);
    setStatus("Error running search.");
  } finally {
    setLoading(false);
  }
}
searchBtn.addEventListener("click", () => runSearch(20));
searchBox.addEventListener("keydown", e => {
  if (e.key === "Enter") {e.preventDefault();runSearch(20);}
});

searchBox.addEventListener("input", function () {
  clearTimeout(debounceTimer);

  const term = searchBox.value.trim();

  if (term.length < 1) {
    clearResults();
    setStatus("");
    return;
  }

  debounceTimer = setTimeout(() => {
    runSearch(8);
  }, 250);
});
ZOHO.embeddedApp.on("PageLoad", function (data) {
  console.log("Widget loaded:", data);
});

ZOHO.embeddedApp.init();