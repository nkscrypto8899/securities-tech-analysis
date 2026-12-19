(function () {
  "use strict";

  const STORAGE_KEY = "sta-course-progress-v1";
  const REVIEW_DAYS = [1, 3, 7, 14, 30];

  let data = null;
  const store = loadStore();

  // ---------- storage ----------
  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { lessons: {}, journal: [] };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return { lessons: {}, journal: [] };
      return {
        lessons: parsed.lessons && typeof parsed.lessons === "object" ? parsed.lessons : {},
        journal: Array.isArray(parsed.journal) ? parsed.journal : []
      };
    } catch (error) {
      return { lessons: {}, journal: [] };
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (error) {
      // localStorage may be unavailable in private mode; the page still works.
    }
  }

  function lessonState(id) {
    if (!store.lessons[id]) {
      store.lessons[id] = { doneAt: null, reviews: {}, steps: [], quiz: null, note: "" };
    }
    const state = store.lessons[id];
    if (!state.reviews) state.reviews = {};
    if (!Array.isArray(state.steps)) state.steps = [];
    if (typeof state.note !== "string") state.note = "";
    return state;
  }

  // ---------- helpers ----------
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function addDays(iso, days) {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function diffDays(fromISO, toISO) {
    const a = new Date(fromISO + "T00:00:00Z").getTime();
    const b = new Date(toISO + "T00:00:00Z").getTime();
    return Math.round((b - a) / 86400000);
  }

  function fmtShort(iso) {
    if (!iso) return "";
    const parts = iso.split("-");
    return Number(parts[1]) + "月" + Number(parts[2]) + "日";
  }

  function allLessons() {
    if (!data) return [];
    return data.modules.flatMap(function (module) { return module.lessons; });
  }

  function findLesson(id) {
    return allLessons().find(function (lesson) { return lesson.id === id; }) || null;
  }

  function moduleForLesson(id) {
    if (!data) return null;
    return data.modules.find(function (module) {
      return module.lessons.some(function (lesson) { return lesson.id === id; });
    }) || null;
  }

  function lessonHref(id) { return "lesson.html?l=" + encodeURIComponent(id); }

  function isDone(id) {
    const state = store.lessons[id];
    return !!(state && state.doneAt);
  }

  function completedCount() {
    return allLessons().filter(function (lesson) { return isDone(lesson.id); }).length;
  }

  function percent() {
    const total = allLessons().length;
    return total ? Math.round((completedCount() / total) * 100) : 0;
  }

  function firstIncomplete() {
    return allLessons().find(function (lesson) { return !isDone(lesson.id); }) || null;
  }

  function typeLabel(type) {
    return { video: "影片", article: "文章", collection: "Collection", book: "書中章節" }[type] || "書中章節";
  }

  function dueReviews() {
    const today = todayISO();
    const due = [];
    allLessons().forEach(function (lesson) {
      const state = store.lessons[lesson.id];
      if (!state || !state.doneAt) return;
      REVIEW_DAYS.forEach(function (day) {
        const dueAt = addDays(state.doneAt, day);
        if (dueAt <= today && !state.reviews[day]) {
          due.push({ lesson: lesson, day: day, dueAt: dueAt, overdue: diffDays(dueAt, today) });
        }
      });
    });
    due.sort(function (a, b) { return a.dueAt < b.dueAt ? -1 : a.dueAt > b.dueAt ? 1 : a.day - b.day; });
    return due;
  }

  async function loadCourse() {
    const response = await fetch("data/course.json", { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    data = await response.json();
  }

  function showError(target, message) {
    if (!target) return;
    target.innerHTML =
      '<div class="error-box"><strong>未能載入課程資料。</strong><p>' + esc(message) +
      '</p><p>請使用 <code>開啟書本課程.bat</code> 啟動本機伺服器，或者經 GitHub Pages 網址開啟，不要直接雙擊 HTML 檔案。</p></div>';
  }

  // ---------- home ----------
  function renderHome() {
    const grid = document.getElementById("module-grid");
    if (!grid) return;

    const total = allLessons().length;
    const done = completedCount();
    const pct = percent();
    const next = firstIncomplete();

    function setText(selector, value) {
      const node = document.querySelector(selector);
      if (node) node.textContent = value;
    }

    setText("[data-home-total]", total);
    setText("[data-home-done]", done);
    setText("[data-home-percent]", pct + "%");
    setText("[data-home-progress-text]", done + " / " + total + " 課完成");

    const ring = document.getElementById("hero-ring");
    if (ring) ring.style.setProperty("--p", String(pct));
    const bar = document.getElementById("home-progress-bar");
    if (bar) bar.style.width = pct + "%";

    const continueCard = document.getElementById("continue-card");
    if (continueCard) {
      if (next) {
        const module = moduleForLesson(next.id);
        continueCard.innerHTML =
          '<div><p class="eyebrow">' + (done === 0 ? "START HERE" : "CONTINUE") + '</p><h2>' + esc(next.title) + '</h2>' +
          '<p>模組 ' + esc(module ? module.number : "") + " · " + esc(next.duration) + " · " + esc(next.level) + "</p></div>" +
          '<a class="btn primary" href="' + lessonHref(next.id) + '">' + (done === 0 ? "由第一課開始" : "繼續學習") + " →</a>";
      } else {
        continueCard.innerHTML =
          '<div><p class="eyebrow">COURSE COMPLETE</p><h2>39 課全部完成</h2><p>接下來只做兩件事：按時重溫、用交易日誌累積樣本。</p></div>' +
          '<a class="btn primary" href="plan.html">查看 13 週計劃</a>';
      }
    }

    const dueBox = document.getElementById("due-list");
    if (dueBox) {
      const due = dueReviews();
      if (!due.length) {
        dueBox.innerHTML = '<div class="empty-note">目前沒有到期重溫。完成一課後，會在 1、3、7、14、30 日後自動排定重溫。</div>';
      } else {
        dueBox.innerHTML = '<div class="due-list">' + due.slice(0, 6).map(function (item) {
          const tag = item.day === 1 ? "1 日" : item.overdue > 0 ? "逾期 " + item.overdue + " 日" : "今日";
          return '<a class="due-item" href="' + lessonHref(item.lesson.id) + '#review">' +
            '<span class="due-tag">' + tag + "</span>" +
            '<span class="due-title">' + esc(item.lesson.title) + "<small>第 " + item.day + " 日重溫 · " + fmtShort(item.dueAt) + "</small></span>" +
            '<span class="muted">→</span></a>';
        }).join("") + "</div>";
      }
    }

    grid.innerHTML = data.modules.map(function (module) {
      const moduleDone = module.lessons.filter(function (lesson) { return isDone(lesson.id); }).length;
      const modulePct = Math.round((moduleDone / module.lessons.length) * 100);
      const target = module.lessons.find(function (lesson) { return !isDone(lesson.id); }) || module.lessons[0];
      const preview = module.lessons.map(function (lesson) { return '<span class="pill">' + esc(lesson.title) + "</span>"; }).join("");
      return (
        '<a class="module-card" href="' + lessonHref(target.id) + '">' +
          '<div class="module-top"><span class="module-number">' + pad(module.number) + "</span>" +
          '<span class="module-meta">' + module.lessons.length + " 課<br>" +
          (moduleDone === module.lessons.length ? '<span class="done">已完成</span>' : moduleDone + " 課完成") + "</span></div>" +
          "<h3>" + esc(module.title) + "</h3>" +
          '<p class="sub">' + esc(module.subtitle) + "</p>" +
          '<div class="lesson-preview">' + preview + "</div>" +
          '<div class="bar-label"><span>模組進度</span><span>' + modulePct + "%</span></div>" +
          '<div class="progress-line"><i style="width:' + modulePct + '%"></i></div>' +
        "</a>"
      );
    }).join("");
  }

  // ---------- sidebar ----------
  function sidebarMarkup(activeId) {
    const total = allLessons().length;
    const done = completedCount();
    const pct = percent();
    const modules = data.modules.map(function (module) {
      const moduleDone = module.lessons.filter(function (lesson) { return isDone(lesson.id); }).length;
      const lessons = module.lessons.map(function (lesson) {
        const cls = (lesson.id === activeId ? " active" : "") + (isDone(lesson.id) ? " completed" : "");
        return '<a class="nav-lesson' + cls + '" href="' + lessonHref(lesson.id) + '">' +
          '<span class="tick">✓</span><span class="idx">' + lesson.number + "</span><span>" + esc(lesson.title) + "</span></a>";
      }).join("");
      return '<div><div class="nav-module-title"><span>' + pad(module.number) + " · " + esc(module.title) + "</span><span>" + moduleDone + "/" + module.lessons.length + "</span></div>" + lessons + "</div>";
    }).join("");

    return (
      '<div class="sidebar-panel">' +
        '<div class="sidebar-head"><strong>課程目錄</strong><span>' + total + " 課 · " + data.modules.length + " 模組</span></div>" +
        '<div class="sidebar-progress"><div class="row"><span>總進度</span><span>' + done + " / " + total + '</span></div><div class="progress-line"><i style="width:' + pct + '%"></i></div></div>' +
        '<nav class="course-nav" aria-label="課程目錄">' + modules + "</nav>" +
      "</div>"
    );
  }

  function renderSidebar(activeId) {
    const sidebar = document.getElementById("course-sidebar");
    if (!sidebar) return;
    sidebar.innerHTML = sidebarMarkup(activeId);
  }

  // ---------- lesson ----------
  function sectionsMarkup(sections) {
    return sections.map(function (section) {
      return "<h3>" + esc(section.heading) + "</h3>" + section.paragraphs.map(function (paragraph) {
        return "<p>" + esc(paragraph) + "</p>";
      }).join("");
    }).join("");
  }

  function practiceMarkup(lesson, state) {
    const practice = lesson.practice;
    const steps = practice.steps.map(function (step, index) {
      const checked = state.steps[index] ? " checked" : "";
      const cls = state.steps[index] ? "step done" : "step";
      return '<label class="' + cls + '"><input type="checkbox" data-step="' + index + '"' + checked + "><span>" + esc(step) + "</span></label>";
    }).join("");

    let reviewBlock;
    if (!state.doneAt) {
      reviewBlock = '<div class="empty-note">完成本課後，會自動排定第 1、3、7、14、30 日的重溫。</div>';
    } else {
      reviewBlock = '<div class="review-row">' + REVIEW_DAYS.map(function (day) {
        const dueAt = addDays(state.doneAt, day);
        const checked = state.reviews[day] ? " checked" : "";
        const cls = state.reviews[day] ? "review-chip done" : "review-chip";
        return '<label class="' + cls + '"><input type="checkbox" data-review="' + day + '"' + checked + "><span>第 " + day + " 日 <small>" + fmtShort(dueAt) + "</small></span></label>";
      }).join("") + "</div>";
    }

    return (
      '<section class="lesson-body-card" id="practice">' +
        '<h2>刻意練習</h2>' +
        '<div class="practice-goal">目標：' + esc(practice.goal) + "</div>" +
        '<div class="practice-meta">' +
          "<div><b>準備</b><span>" + esc(practice.setup) + "</span></div>" +
        "</div>" +
        "<h3>練習步驟</h3>" +
        '<div class="steps">' + steps + "</div>" +
        '<div class="practice-foot">' +
          "<div><b>即時回饋</b>" + esc(practice.feedback) + "</div>" +
          "<div><b>升級條件</b>" + esc(practice.upgrade) + "</div>" +
        "</div>" +
        '<h3 id="review">間隔重溫</h3>' +
        '<p class="muted small">唔好一次過背；喺指定日子再做一次同類案例，先算記得。</p>' +
        reviewBlock +
      "</section>"
    );
  }

  function quizMarkup(lesson, state) {
    const quiz = lesson.quiz;
    const answered = state.quiz && typeof state.quiz === "object" && state.quiz.picked != null;
    const options = quiz.options.map(function (option, index) {
      let cls = "quiz-option";
      if (answered) {
        if (index === Number(quiz.answer)) cls += " correct";
        if (index === state.quiz.picked && state.quiz.picked !== Number(quiz.answer)) cls += " wrong";
      }
      return '<button class="' + cls + '" type="button" data-quiz-option="' + index + '"' + (answered ? " disabled" : "") + ">" + esc(option) + "</button>";
    }).join("");
    return (
      '<div class="quiz" data-quiz data-answer="' + Number(quiz.answer) + '">' +
        '<p class="quiz-question">' + esc(quiz.question) + "</p>" +
        '<div class="quiz-options">' + options + "</div>" +
        '<div class="quiz-explain" data-quiz-explain' + (answered ? "" : " hidden") + ">" + esc(quiz.explain) + "</div>" +
      "</div>"
    );
  }

  function sourceMarkup(source) {
    const inner = "<span>" + esc(source.label) + "</span><span>" + typeLabel(source.type) + "</span>";
    if (source.href) {
      return '<a class="source-link" href="' + esc(source.href) + '" target="_blank" rel="noopener">' + inner + "</a>";
    }
    return '<div class="source-link static">' + inner + "</div>";
  }

  function excerptMarkup(excerpt) {
    const link = excerpt.href
      ? '<a href="' + esc(excerpt.href) + '" target="_blank" rel="noopener">看原文 ↗</a>'
      : '<span>書中原文</span>';
    return '<div class="quote">' + esc(excerpt.text) + "</div>" +
      '<div class="quote-source"><span>' + esc(excerpt.label) + " · " + typeLabel(excerpt.type) + "</span>" + link + "</div>";
  }

  function renderLessonContent(lesson, module) {
    const root = document.getElementById("lesson-root");
    if (!root) return;
    const state = lessonState(lesson.id);
    const complete = !!state.doneAt;
    const index = allLessons().findIndex(function (item) { return item.id === lesson.id; }) + 1;
    const total = allLessons().length;

    document.title = lesson.title + " · " + data.meta.title;

    const rules = (lesson.rules || []).length
      ? '<section class="lesson-body-card"><h2>決策規則卡（If / Then）</h2><div class="rules">' +
        lesson.rules.map(function (rule) { return '<div class="rule">' + esc(rule) + "</div>"; }).join("") +
        "</div></section>"
      : "";

    const mistakes = (lesson.mistakes || []).length
      ? '<section class="lesson-body-card"><h2>常見錯誤</h2><div class="mistakes">' +
        lesson.mistakes.map(function (item) { return '<div class="mistake">' + esc(item) + "</div>"; }).join("") +
        "</div></section>"
      : "";

    const excerpts = (lesson.sourceExcerpts || []).length
      ? lesson.sourceExcerpts.map(excerptMarkup).join("")
      : '<div class="empty-note">本課未附原文摘錄，請直接對照書中相應章節。</div>';

    const sources = lesson.sources.map(sourceMarkup).join("");

    const lessons = allLessons();
    const idx = lessons.findIndex(function (item) { return item.id === lesson.id; });
    const prev = idx > 0 ? lessons[idx - 1] : null;
    const next = idx < lessons.length - 1 ? lessons[idx + 1] : null;
    const prevMarkup = prev
      ? '<a href="' + lessonHref(prev.id) + '"><small>← 上一課</small><strong>' + esc(prev.title) + "</strong></a>"
      : "<span></span>";
    const nextMarkup = next
      ? '<a class="next" href="' + lessonHref(next.id) + '"><small>下一課 →</small><strong>' + esc(next.title) + "</strong></a>"
      : "<span></span>";

    root.innerHTML =
      '<article class="lesson-hero">' +
        '<nav class="breadcrumb"><a href="index.html">學習地圖</a><span>/</span><span>模組 ' + module.number + " · " + esc(module.title) + "</span><span>/</span><span>第 " + index + " / " + total + " 課</span></nav>" +
        '<div class="lesson-badges"><span class="badge">模組 ' + module.number + '</span><span class="badge blue">' + esc(lesson.level) + '</span><span class="badge gold">' + esc(lesson.duration) + "</span>" +
        (lesson.tags || []).slice(0, 3).map(function (tag) { return '<span class="badge green">' + esc(tag) + "</span>"; }).join("") + "</div>" +
        "<h1>" + esc(lesson.title) + "</h1>" +
        '<p class="lesson-summary">' + esc(lesson.summary) + "</p>" +
        '<div class="lesson-toolbar">' +
          '<button class="btn primary" type="button" data-complete>' + (complete ? "已完成 ✓（點擊取消）" : "標記為完成") + "</button>" +
          '<a class="btn" href="index.html">學習地圖</a>' +
          '<span class="spacer"></span><span class="muted">進度自動儲存在此瀏覽器</span>' +
        "</div>" +
      "</article>" +
      '<section class="lesson-body-card"><h2>本課目標</h2><div class="objectives">' +
        lesson.objectives.map(function (item, i) { return '<div class="objective"><span>目標 ' + (i + 1) + "</span>" + esc(item) + "</div>"; }).join("") +
      "</div></section>" +
      '<section class="lesson-body-card"><h2>核心概念</h2>' + sectionsMarkup(lesson.sections) + "</section>" +
      rules + mistakes +
      '<section class="lesson-body-card"><h2>書中原文</h2><p class="muted small">' + esc(data.meta.quotesNote || "") + "</p>" + excerpts + "</section>" +
      practiceMarkup(lesson, state) +
      '<section class="lesson-body-card"><h2>實戰檢查表</h2><ul class="checklist">' +
        lesson.checklist.map(function (item) { return "<li>" + esc(item) + "</li>"; }).join("") +
      "</ul></section>" +
      '<section class="lesson-body-card"><h2>快速測驗</h2>' + quizMarkup(lesson, state) + "</section>" +
      '<section class="lesson-body-card"><h2>我的筆記</h2><textarea class="notes-area" data-note placeholder="寫低你嘅理解、例子同疑問…">' + esc(state.note || "") + '</textarea><div class="notes-status" data-note-status>剩餘字數會自動儲存在此瀏覽器</div></section>' +
      '<section class="lesson-body-card"><h2>書中出處</h2><p class="muted small">本課對應章節（開啟你嘅電子書或紙書對照圖表）。原文摘錄只作學習引用，完整內容請支持正版。</p><div class="sources">' + sources + "</div></section>" +
      '<div class="lesson-nav">' + prevMarkup + nextMarkup + "</div>";

    bindLesson(root, lesson);
  }

  function bindLesson(root, lesson) {
    const state = lessonState(lesson.id);

    const completeButton = root.querySelector("[data-complete]");
    if (completeButton) {
      completeButton.addEventListener("click", function () {
        if (state.doneAt) {
          state.doneAt = null;
        } else {
          state.doneAt = todayISO();
        }
        saveStore();
        renderLessonContent(lesson, moduleForLesson(lesson.id));
        renderSidebar(lesson.id);
      });
    }

    root.querySelectorAll("[data-step]").forEach(function (input) {
      input.addEventListener("change", function () {
        const index = Number(input.getAttribute("data-step"));
        state.steps[index] = input.checked;
        saveStore();
        input.closest(".step").classList.toggle("done", input.checked);
      });
    });

    root.querySelectorAll("[data-review]").forEach(function (input) {
      input.addEventListener("change", function () {
        const day = input.getAttribute("data-review");
        state.reviews[day] = input.checked;
        saveStore();
        input.closest(".review-chip").classList.toggle("done", input.checked);
      });
    });

    const quiz = root.querySelector("[data-quiz]");
    if (quiz) {
      const answer = Number(quiz.getAttribute("data-answer"));
      const explain = quiz.querySelector("[data-quiz-explain]");
      quiz.querySelectorAll("[data-quiz-option]").forEach(function (button) {
        button.addEventListener("click", function () {
          if (state.quiz && typeof state.quiz === "object" && state.quiz.picked != null) return;
          const picked = Number(button.getAttribute("data-quiz-option"));
          state.quiz = { picked: picked, at: todayISO() };
          saveStore();
          quiz.querySelectorAll("[data-quiz-option]").forEach(function (item) {
            const itemIndex = Number(item.getAttribute("data-quiz-option"));
            if (itemIndex === answer) item.classList.add("correct");
            if (itemIndex === picked && picked !== answer) item.classList.add("wrong");
            item.disabled = true;
          });
          if (explain) explain.hidden = false;
        });
      });
    }

    const note = root.querySelector("[data-note]");
    const status = root.querySelector("[data-note-status]");
    if (note) {
      let timer = null;
      note.addEventListener("input", function () {
        state.note = note.value;
        if (status) status.textContent = "儲存中…";
        clearTimeout(timer);
        timer = setTimeout(function () {
          saveStore();
          if (status) status.textContent = "已儲存 " + new Date().toLocaleTimeString("zh-HK", { hour: "2-digit", minute: "2-digit" });
        }, 400);
      });
    }
  }

  function renderLesson() {
    const root = document.getElementById("lesson-root");
    if (!root) return;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("l");
    const lesson = (requested && findLesson(requested)) || firstIncomplete() || allLessons()[0];
    if (!lesson) {
      showError(root, "課程資料是空的。");
      return;
    }
    renderSidebar(lesson.id);
    renderLessonContent(lesson, moduleForLesson(lesson.id));
  }

  // ---------- plan ----------
  function renderPlan() {
    const root = document.getElementById("plan-root");
    if (!root) return;
    const weeks = data.meta.plan || [];
    const currentWeek = weeks.find(function (week) {
      return week.lessonIds.some(function (id) { return !isDone(id); });
    });
    const currentNumber = currentWeek ? currentWeek.week : null;

    const summary = document.getElementById("plan-summary");
    if (summary) {
      const done = completedCount();
      summary.textContent = done + " / " + allLessons().length + " 課完成" + (currentNumber ? " · 建議本週：第 " + currentNumber + " 週" : " · 全部週次已完成");
    }

    root.innerHTML = '<div class="plan-grid">' + weeks.map(function (week) {
      const chips = week.lessonIds.map(function (id) {
        const lesson = findLesson(id);
        if (!lesson) return "";
        const complete = isDone(id);
        return '<a class="week-lesson' + (complete ? " completed" : "") + '" href="' + lessonHref(id) + '">' +
          (complete ? "✓ " : "") + esc(lesson.title) + "</a>";
      }).join("");
      const completeCount = week.lessonIds.filter(isDone).length;
      return (
        '<article class="week-card' + (week.week === currentNumber ? " current" : "") + '">' +
          '<div class="week-head"><span class="week-num">W<br>' + pad(week.week) + "</span>" +
          "<div><h3>" + esc(week.theme) + "</h3><p>第 " + week.week + " 週 · 進度 " + completeCount + " / " + week.lessonIds.length + (week.week === currentNumber ? " · 本週" : "") + "</p></div></div>" +
          '<div class="week-body">' +
            '<div class="week-block"><b>本週課堂</b><div class="week-lessons">' + chips + "</div></div>" +
            '<div class="week-block"><b>重點</b><p>' + esc(week.focus) + "</p></div>" +
            '<div class="week-block"><b>重溫</b><p>' + esc(week.review) + "</p></div>" +
          "</div>" +
        "</article>"
      );
    }).join("") + "</div>";
  }

  // ---------- journal ----------
  function computeR(side, entry, stop, exit) {
    if (![entry, stop, exit].every(function (n) { return Number.isFinite(n); })) return null;
    const risk = side === "short" ? stop - entry : entry - stop;
    if (risk <= 0) return null;
    const reward = side === "short" ? entry - exit : exit - entry;
    return Math.round((reward / risk) * 100) / 100;
  }

  function computeSizing(side, entry, stop, account, riskPct) {
    if (![entry, stop].every(function (n) { return Number.isFinite(n); }) || stop <= 0) return null;
    if (![account, riskPct].every(function (n) { return Number.isFinite(n); }) || account <= 0 || riskPct <= 0) return null;
    const unit = side === "short" ? stop - entry : entry - stop;
    if (unit <= 0) return null;
    const riskAmount = account * riskPct / 100;
    return {
      riskAmount: Math.round(riskAmount * 100) / 100,
      unit: Math.round(unit * 10000) / 10000,
      shares: Math.floor(riskAmount / unit),
      pct: Math.round(riskPct * 100) / 100
    };
  }

  function journalStats() {
    const list = store.journal || [];
    const closed = list.filter(function (item) { return typeof item.r === "number"; });
    const wins = closed.filter(function (item) { return item.r > 0; });
    const avg = closed.length ? closed.reduce(function (sum, item) { return sum + item.r; }, 0) / closed.length : 0;
    const followed = list.filter(function (item) { return item.followed; });
    return {
      count: list.length,
      winRate: closed.length ? Math.round((wins.length / closed.length) * 100) : 0,
      avgR: Math.round(avg * 100) / 100,
      followedRate: list.length ? Math.round((followed.length / list.length) * 100) : 0
    };
  }

  function journalListMarkup() {
    const list = (store.journal || []).slice().sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.id || 0) - (a.id || 0);
    });
    if (!list.length) return '<div class="empty-note">尚未有紀錄。每次交易後用上面表格寫一筆，先有數據可以覆盤。</div>';
    return '<div class="trade-list">' + list.map(function (item) {
      const win = typeof item.r === "number" && item.r >= 0;
      const rText = typeof item.r === "number" ? (item.r > 0 ? "+" : "") + item.r + "R" : "未計";
      const detail = [
        item.side === "short" ? "Short" : "Long",
        item.setup || "未填 setup",
        item.grade ? item.grade + " 級" : "",
        "入 " + item.entry + " / 止 " + item.stop + " / 出 " + item.exit,
        typeof item.shares === "number" && item.shares > 0 ? "倉位 " + item.shares + " 股（風險 " + item.riskPct + "%）" : "",
        item.followed ? "有跟規則" : "冇跟規則"
      ].filter(Boolean).join(" · ");
      return (
        '<div class="trade' + (win ? " win" : " loss") + '">' +
          '<div class="trade-top"><span class="trade-sym">' + esc(item.symbol) + '</span><span class="trade-r ' + (win ? "win" : "loss") + '">' + esc(rText) + "</span></div>" +
          '<div class="trade-meta">' + esc(item.date) + " · " + esc(detail) + "</div>" +
          (item.note ? '<div class="trade-note">' + esc(item.note) + "</div>" : "") +
          '<div class="trade-actions"><button type="button" data-del="' + item.id + '">刪除</button></div>' +
        "</div>"
      );
    }).join("") + "</div>";
  }

  function renderJournal() {
    const root = document.getElementById("journal-form");
    if (!root) return;
    const form = root;
    const preview = document.getElementById("r-preview");
    const listBox = document.getElementById("journal-list");
    const statsBox = document.getElementById("journal-stats");

    if (!form.getAttribute("data-bound")) {
      form.setAttribute("data-bound", "1");
      form.querySelector("[name=date]").value = todayISO();

      form.addEventListener("input", function () {
        updatePreview(form, preview);
      });
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        const get = function (name) { return form.elements[name].value.trim(); };
        const symbol = get("symbol").toUpperCase();
        const entry = Number(get("entry"));
        const stop = Number(get("stop"));
        const exit = Number(get("exit"));
        const side = get("side");
        if (!symbol) { alert("請輸入股票代號"); return; }
        const r = computeR(side, entry, stop, exit);
        if (r === null) { alert("請輸入有效嘅入場、止蝕、離場價（Long 要 stop < entry；Short 要 stop > entry）"); return; }
        const account = Number(get("account"));
        const riskPct = Number(get("riskPct"));
        const sizing = computeSizing(side, entry, stop, account, riskPct);
        store.journal.push({
          id: Date.now(),
          date: get("date") || todayISO(),
          symbol: symbol,
          side: side,
          setup: get("setup"),
          grade: get("grade"),
          entry: entry,
          stop: stop,
          exit: exit,
          r: r,
          account: Number.isFinite(account) && account > 0 ? account : null,
          riskPct: sizing ? sizing.pct : null,
          shares: sizing ? sizing.shares : null,
          followed: get("followed") === "yes",
          note: get("note")
        });
        saveStore();
        form.reset();
        form.elements.date.value = todayISO();
        form.elements.side.value = side;
        updatePreview(form, preview);
        refreshJournal();
        renderHome();
      });
    }

    refreshJournal();
    updatePreview(form, preview);

    function refreshJournal() {
      if (listBox) {
        listBox.innerHTML = journalListMarkup();
        listBox.querySelectorAll("[data-del]").forEach(function (button) {
          button.addEventListener("click", function () {
            const id = Number(button.getAttribute("data-del"));
            store.journal = store.journal.filter(function (item) { return item.id !== id; });
            saveStore();
            refreshJournal();
          });
        });
      }
      if (statsBox) {
        const stats = journalStats();
        statsBox.innerHTML =
          '<div class="jstat"><strong>' + stats.count + "</strong><span>交易紀錄</span></div>" +
          '<div class="jstat"><strong>' + stats.winRate + "%</strong><span>勝率</span></div>" +
          '<div class="jstat"><strong>' + (stats.avgR > 0 ? "+" : "") + stats.avgR + "R</strong><span>平均 R</span></div>" +
          '<div class="jstat"><strong>' + stats.followedRate + "%</strong><span>遵守規則率</span></div>";
      }
    }
  }

  function updatePreview(form, preview) {
    if (!preview) return;
    const get = function (name) { return form.elements[name].value.trim(); };
    const side = get("side");
    const entry = Number(get("entry"));
    const stop = Number(get("stop"));
    const exit = Number(get("exit"));
    const r = computeR(side, entry, stop, exit);
    const sizing = computeSizing(side, entry, stop, Number(get("account")), Number(get("riskPct")));
    const parts = [];
    if (r !== null) parts.push("這筆交易結果：" + (r > 0 ? "+" : "") + r + "R" + (r >= 0 ? "（賺）" : "（蝕）"));
    if (sizing) parts.push("建議倉位：" + sizing.shares + " 股（風險 $" + sizing.riskAmount.toLocaleString("en-US") + "，" + sizing.pct + "%）");
    preview.textContent = parts.length ? parts.join(" · ") : "輸入入場、止蝕、離場價後，會自動計算 R multiple；填埋賬戶資金同風險 %，會計埋建議股數。";
  }

  function setupDataTools() {
    const exportBtn = document.getElementById("export-data");
    const importBtn = document.getElementById("import-data");
    const box = document.getElementById("data-box");
    if (!exportBtn || !box) return;
    exportBtn.addEventListener("click", function () {
      box.value = JSON.stringify(store);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(box.value).catch(function () {});
      }
      exportBtn.textContent = "已複製／可手動複製";
    });
    if (importBtn) {
      importBtn.addEventListener("click", function () {
        try {
          const parsed = JSON.parse(box.value);
          if (!parsed || typeof parsed !== "object" || !parsed.lessons) throw new Error("格式不正確");
          store.lessons = parsed.lessons;
          store.journal = Array.isArray(parsed.journal) ? parsed.journal : [];
          saveStore();
          location.reload();
        } catch (error) {
          alert("匯入失敗：" + error.message);
        }
      });
    }
  }

  // ---------- init ----------
  function setupSidebarToggle() {
    const button = document.getElementById("sidebar-toggle");
    const sidebar = document.getElementById("course-sidebar");
    if (!button || !sidebar) return;
    button.addEventListener("click", function () {
      const open = sidebar.classList.toggle("open");
      button.setAttribute("aria-expanded", open ? "true" : "false");
    });
    sidebar.addEventListener("click", function (event) {
      if (event.target === sidebar) {
        sidebar.classList.remove("open");
        button.setAttribute("aria-expanded", "false");
      }
    });
  }

  async function init() {
    setupSidebarToggle();
    try {
      await loadCourse();
    } catch (error) {
      showError(document.getElementById("module-grid") || document.getElementById("lesson-root") || document.getElementById("plan-root") || document.getElementById("journal-form"), error.message);
      return;
    }
    if (document.getElementById("module-grid")) renderHome();
    if (document.getElementById("lesson-root")) renderLesson();
    if (document.getElementById("plan-root")) renderPlan();
    if (document.getElementById("journal-form")) renderJournal();
    setupDataTools();
  }

  init();
})();
