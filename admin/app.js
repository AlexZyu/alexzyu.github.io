/* ============================================================================
 * Scholar Studio · 主控制台交互与状态管理
 * ============================================================================ */
(function () {
  'use strict';

  var Cite = window.ScholarCitation;
  var GH = window.ScholarGitHub;

  var DRAFT_STORAGE_KEY = 'scholar_studio_draft_v1';

  var INDEXING_PRESETS = [
    'SSCI Q1', 'SCIE Q1', 'SSCI Q2', 'SSCI', 'SCIE',
    'CSSCI', 'CSSCI扩展版', '北大核心', 'EI', 'CCF-A', 'CCF-B',
    '国际会议', '国内会议', '预印本', '专著/章节'
  ];

  var FUNDING_PRESETS = [
    '24&ZD323', '26CXJH0170', 'KYCX25_0130', '2025JTZD06',
    '202430059', '19ZDA346', 'SCU10015', '20XTQ008'
  ];

  var TALK_CAT_LABELS = {
    talk: '学术报告',
    teaching: '讲座与教学',
    conference: '会议交流'
  };

  var VIEW_TITLES = {
    overview: '概览与缺项体检',
    publications: '论文库',
    awards: '奖项库',
    talks: '学术报告与会议',
    pages: '双语页面文稿',
    exports: '报奖与引文导出'
  };

  var CORE_PAGE_SLUGS = ['about', 'cv', 'research'];

  var state = {
    mode: 'guest', // 'github' | 'readonly'
    token: '',
    user: null,
    activeView: 'overview',
    activeTalkCat: 'all',
    activeCorePage: 'about',
    corePageMode: 'edit', // 'edit' | 'preview'
    activeExportTab: 'publications',
    expSelectedIndexing: new Set(),

    // 原始基线（用于单文件撤回与 dirty 判定）
    baseline: {
      publications: [],
      awards: [],
      talks: [],
      pages: {} // key: 'zh/about' -> { fmObj, title, body, raw }
    },

    // 当前内存工作副本
    data: {
      publications: [],
      awards: [],
      talks: [],
      pages: {}
    },

    // 脏标记与待上传 PDF 队列
    dirtyFiles: new Set(), // '_data/publications.yml', '_data/awards.yml', '_data/talks.yml', '_pages/core/zh/about.md', ...
    pendingUploads: [], // [{ path: 'files/publications/xxx.pdf', filename, size, base64 }]

    // 抽屉状态
    drawer: {
      open: false,
      kind: null, // 'publication' | 'award' | 'talk'
      index: -1, // -1 表示新增
      draft: null
    }
  };

  var toastTimer = null;

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2600);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // 仅保留引文允许的 <b> / <i> 标签，其余转义防 XSS
  function sanitizeCiteHtml(s) {
    return escapeHtml(s)
      .replace(/&lt;b&gt;/gi, '<b>')
      .replace(/&lt;\/b&gt;/gi, '</b>')
      .replace(/&lt;i&gt;/gi, '<i>')
      .replace(/&lt;\/i&gt;/gi, '</i>');
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function todayStamp() {
    return todayIso().replace(/-/g, '');
  }

  function splitFrontMatter(mdText) {
    var txt = String(mdText || '');
    var m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) {
      return { fmObj: {}, title: '', body: txt };
    }
    var fmObj = {};
    try {
      fmObj = window.jsyaml ? (window.jsyaml.load(m[1]) || {}) : {};
    } catch (e) {
      fmObj = {};
    }
    return {
      fmObj: fmObj,
      title: fmObj.title || '',
      body: m[2] || ''
    };
  }

  function composeMarkdown(pageObj) {
    var fm = Object.assign({}, pageObj.fmObj || {});
    if (pageObj.title != null && pageObj.title !== '') {
      fm.title = pageObj.title;
    }
    var yamlPart = window.jsyaml
      ? window.jsyaml.dump(fm, { lineWidth: -1, noRefs: true }).trim()
      : ('title: "' + String(fm.title || '').replace(/"/g, '\\"') + '"');
    var body = String(pageObj.body || '').replace(/^\r?\n+/, '');
    return '---\n' + yamlPart + '\n---\n\n' + body.trimEnd() + '\n';
  }

  function normalizePublication(p) {
    var authors = Array.isArray(p.authors) ? p.authors.map(function (a) {
      if (typeof a === 'string') {
        return { name_zh: a, name_en: a, is_self: false, corresponding: false, orcid: '' };
      }
      return {
        name_zh: a.name_zh != null ? String(a.name_zh) : String(a.name || ''),
        name_en: a.name_en != null ? String(a.name_en) : String(a.name || ''),
        is_self: !!a.is_self,
        corresponding: !!a.corresponding,
        orcid: a.orcid ? String(a.orcid) : ''
      };
    }) : [];

    return {
      slug: String(p.slug || p.date || ''),
      date: String(p.date || ''),
      published_date: p.published_date != null ? String(p.published_date) : '',
      uploaded_at: p.uploaded_at != null ? String(p.uploaded_at) : '',
      updated_at: p.updated_at != null ? String(p.updated_at) : '',
      pub_type: String(p.pub_type || 'journal-article'),
      paper_lang: String(p.paper_lang || 'zh'),
      status: String(p.status || 'published'),
      title_zh: String(p.title_zh || ''),
      title_en: String(p.title_en || ''),
      venue_zh: String(p.venue_zh || ''),
      venue_en: String(p.venue_en || ''),
      volume: p.volume != null ? String(p.volume) : '',
      issue: p.issue != null ? String(p.issue) : '',
      pages: p.pages != null ? String(p.pages) : '',
      doi: p.doi != null ? String(p.doi) : '',
      doi_exempt: !!p.doi_exempt,
      pdf: p.pdf != null ? String(p.pdf) : '',
      external_url: p.external_url != null ? String(p.external_url) : '',
      indexing: Array.isArray(p.indexing) ? p.indexing.map(String).filter(Boolean) : [],
      funding: Array.isArray(p.funding) ? p.funding.map(String).filter(Boolean) : [],
      authors: authors,
      keywords_zh: Array.isArray(p.keywords_zh) ? p.keywords_zh.map(String).filter(Boolean) : [],
      keywords_en: Array.isArray(p.keywords_en) ? p.keywords_en.map(String).filter(Boolean) : [],
      tldr_zh: p.tldr_zh != null ? String(p.tldr_zh) : '',
      tldr_en: p.tldr_en != null ? String(p.tldr_en) : '',
      note_zh: p.note_zh != null ? String(p.note_zh) : '',
      note_en: p.note_en != null ? String(p.note_en) : '',
      citation_gbt_override: p.citation_gbt_override != null ? String(p.citation_gbt_override) : '',
      citation_apa_override: p.citation_apa_override != null ? String(p.citation_apa_override) : ''
    };
  }

  function normalizeAward(a, idx) {
    return {
      slug: String(a.slug || ('portfolio-' + String(idx + 1).padStart(2, '0'))),
      order: a.order != null ? Number(a.order) : (idx + 1),
      date: String(a.date != null ? a.date : (a.award_date || '')),
      level: String(a.level != null ? a.level : (a.award_level || '')),
      title_zh: String(a.title_zh || ''),
      title_en: String(a.title_en || ''),
      issuer_zh: String(a.issuer_zh || ''),
      issuer_en: String(a.issuer_en || ''),
      summary_zh: String(a.summary_zh != null ? a.summary_zh : (a.excerpt_zh || '')),
      summary_en: String(a.summary_en != null ? a.summary_en : (a.excerpt_en || '')),
      detail_zh: String(a.detail_zh || ''),
      detail_en: String(a.detail_en || ''),
      link: String(a.link || ''),
      uploaded_at: a.uploaded_at != null ? String(a.uploaded_at) : '',
      updated_at: a.updated_at != null ? String(a.updated_at) : ''
    };
  }

  function normalizeTalk(t, idx) {
    return {
      id: String(t.id || ('talk-' + String(idx + 1).padStart(2, '0'))),
      date: String(t.date || ''),
      category: String(t.category || 'talk'),
      title_zh: String(t.title_zh || ''),
      title_en: String(t.title_en || ''),
      event_zh: String(t.event_zh != null ? t.event_zh : (typeof t.meta_zh === 'string' ? t.meta_zh : '')),
      event_en: String(t.event_en != null ? t.event_en : (typeof t.meta_en === 'string' ? t.meta_en : '')),
      location_zh: String(t.location_zh || ''),
      location_en: String(t.location_en || ''),
      role_zh: String(t.role_zh || ''),
      role_en: String(t.role_en || ''),
      link: String(t.link || ''),
      note_zh: String(t.note_zh || ''),
      note_en: String(t.note_en || ''),
      uploaded_at: t.uploaded_at != null ? String(t.uploaded_at) : '',
      updated_at: t.updated_at != null ? String(t.updated_at) : ''
    };
  }

  /* ==================== 本地草稿持久化 ==================== */
  function saveLocalDraft() {
    try {
      var payload = {
        savedAt: new Date().toISOString(),
        dirtyFiles: Array.from(state.dirtyFiles),
        publications: state.dirtyFiles.has('_data/publications.yml') ? state.data.publications : null,
        awards: state.dirtyFiles.has('_data/awards.yml') ? state.data.awards : null,
        talks: state.dirtyFiles.has('_data/talks.yml') ? state.data.talks : null,
        pages: {},
        pendingUploads: state.pendingUploads
      };
      state.dirtyFiles.forEach(function (f) {
        if (f.indexOf('_pages/core/') === 0) {
          var key = f.replace('_pages/core/', '').replace(/\.md$/, '');
          if (state.data.pages[key]) payload.pages[key] = state.data.pages[key];
        }
      });
      if (state.dirtyFiles.size === 0 && state.pendingUploads.length === 0) {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      } else {
        window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
      }
    } catch (e) {
      // 超出 localStorage 配额（如大 PDF）时仍保留在内存中，不阻断编辑
    }
  }

  function restoreLocalDraftIfAny() {
    try {
      var raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      var draft = JSON.parse(raw);
      if (!draft || (!draft.dirtyFiles.length && !(draft.pendingUploads && draft.pendingUploads.length))) return;
      var count = draft.dirtyFiles.length + (draft.pendingUploads ? draft.pendingUploads.length : 0);
      if (!window.confirm('检测到本地有 ' + count + ' 处未发布的草稿改动（保存于 ' + draft.savedAt.replace('T', ' ').slice(0, 16) + '），是否恢复？')) {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
        return;
      }
      if (draft.publications) state.data.publications = draft.publications.map(normalizePublication);
      if (draft.awards) state.data.awards = draft.awards.map(normalizeAward);
      if (draft.talks) state.data.talks = draft.talks.map(normalizeTalk);
      if (draft.pages) {
        Object.keys(draft.pages).forEach(function (k) {
          state.data.pages[k] = draft.pages[k];
        });
      }
      (draft.dirtyFiles || []).forEach(function (f) { state.dirtyFiles.add(f); });
      state.pendingUploads = Array.isArray(draft.pendingUploads) ? draft.pendingUploads : [];
      showToast('已恢复本地草稿');
    } catch (e) {
      // ignore corrupted draft
    }
  }

  function markDirty(filePath) {
    state.dirtyFiles.add(filePath);
    saveLocalDraft();
    updateTopbarStatus();
  }

  function discardAllDrafts() {
    state.data = deepClone(state.baseline);
    state.dirtyFiles.clear();
    state.pendingUploads = [];
    try { window.localStorage.removeItem(DRAFT_STORAGE_KEY); } catch (e) {}
    updateTopbarStatus();
    renderAllViews();
    showToast('已放弃全部本地草稿，恢复至仓库最新状态');
  }

  function revertSingleFile(filePath) {
    if (filePath === '_data/publications.yml') {
      state.data.publications = deepClone(state.baseline.publications);
    } else if (filePath === '_data/awards.yml') {
      state.data.awards = deepClone(state.baseline.awards);
    } else if (filePath === '_data/talks.yml') {
      state.data.talks = deepClone(state.baseline.talks);
    } else if (filePath.indexOf('_pages/core/') === 0) {
      var key = filePath.replace('_pages/core/', '').replace(/\.md$/, '');
      if (state.baseline.pages[key]) {
        state.data.pages[key] = deepClone(state.baseline.pages[key]);
      }
    } else {
      state.pendingUploads = state.pendingUploads.filter(function (u) { return u.path !== filePath; });
    }
    state.dirtyFiles.delete(filePath);
    saveLocalDraft();
    updateTopbarStatus();
    renderAllViews();
    showToast('已撤回 ' + filePath);
  }

  /* ==================== 登录与数据加载 ==================== */
  function showAuthError(msg) {
    var el = $('authError');
    el.textContent = msg;
    el.hidden = false;
  }

  function hideAuthError() {
    $('authError').hidden = true;
  }

  function enterShell() {
    $('authScreen').hidden = true;
    $('appShell').hidden = false;
    updateUserBadge();
    updateTopbarStatus();
    renderAllViews();
  }

  function updateUserBadge() {
    if (state.mode === 'github' && state.user) {
      var avatarEl = $('userAvatar');
      if (state.user.avatar_url) {
        avatarEl.innerHTML = '<img src="' + escapeHtml(state.user.avatar_url) + '" alt="">';
      } else {
        avatarEl.textContent = (state.user.login || 'U').slice(0, 1).toUpperCase();
      }
      $('userName').textContent = state.user.name || state.user.login;
      $('userMode').textContent = 'GitHub 已连接 · 可发布';
      $('readonlyPill').hidden = true;
      $('corePageReadonlyNotice').hidden = true;
    } else {
      $('userAvatar').textContent = '预';
      $('userName').textContent = '只读预览模式';
      $('userMode').textContent = '数据源 ./data/exports.json';
      $('readonlyPill').hidden = false;
      $('corePageReadonlyNotice').hidden = false;
    }
  }

  function updateTopbarStatus() {
    var totalPending = state.dirtyFiles.size + state.pendingUploads.length;
    var dirtyPill = $('btnDirtySummary');
    var discardBtn = $('btnDiscardDraft');
    var pubBtn = $('btnPublish');

    if (totalPending > 0) {
      dirtyPill.hidden = false;
      discardBtn.hidden = false;
      $('dirtyCountText').textContent = totalPending + ' 处待发布';
    } else {
      dirtyPill.hidden = true;
      discardBtn.hidden = true;
    }

    pubBtn.disabled = (totalPending === 0);
    pubBtn.textContent = state.mode === 'github'
      ? (totalPending > 0 ? ('🚀 发布上线（' + totalPending + '）') : '🚀 发布上线')
      : '🔑 登录并发布';
  }

  function loadFromGitHub(token) {
    hideAuthError();
    state.token = token;
    return GH.fetchCurrentUser(token).then(function (user) {
      state.user = user;
      state.mode = 'github';

      var filesToLoad = [
        '_data/publications.yml',
        '_data/awards.yml',
        '_data/talks.yml'
      ];
      CORE_PAGE_SLUGS.forEach(function (slug) {
        filesToLoad.push('_pages/core/zh/' + slug + '.md');
        filesToLoad.push('_pages/core/en/' + slug + '.md');
      });

      return Promise.all(filesToLoad.map(function (fp) {
        return GH.fetchRepoFile(token, fp).catch(function () {
          return { path: fp, content: '' };
        });
      }));
    }).then(function (results) {
      var byPath = {};
      results.forEach(function (r) { byPath[r.path] = r.content; });

      var pubs = window.jsyaml && byPath['_data/publications.yml']
        ? (window.jsyaml.load(byPath['_data/publications.yml']) || [])
        : [];
      var awards = window.jsyaml && byPath['_data/awards.yml']
        ? (window.jsyaml.load(byPath['_data/awards.yml']) || [])
        : [];
      var talks = window.jsyaml && byPath['_data/talks.yml']
        ? (window.jsyaml.load(byPath['_data/talks.yml']) || [])
        : [];

      var pages = {};
      CORE_PAGE_SLUGS.forEach(function (slug) {
        ['zh', 'en'].forEach(function (lang) {
          var fp = '_pages/core/' + lang + '/' + slug + '.md';
          pages[lang + '/' + slug] = splitFrontMatter(byPath[fp] || '');
        });
      });

      state.baseline = {
        publications: pubs.map(normalizePublication),
        awards: awards.map(normalizeAward),
        talks: talks.map(normalizeTalk),
        pages: pages
      };
      state.data = deepClone(state.baseline);
      state.dirtyFiles.clear();
      state.pendingUploads = [];
      restoreLocalDraftIfAny();
      enterShell();
      showToast('已同步 GitHub 仓库最新数据（' + state.data.publications.length + ' 篇论文）');
    });
  }

  function loadReadonlyExports() {
    hideAuthError();
    return fetch('./data/exports.json', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (json) {
        state.mode = 'readonly';
        state.user = null;
        var pubs = Array.isArray(json.publications) ? json.publications.map(normalizePublication) : [];
        var awards = Array.isArray(json.awards) ? json.awards.map(normalizeAward) : [];
        var talks = Array.isArray(json.talks) ? json.talks.map(normalizeTalk) : [];
        var pages = {};
        CORE_PAGE_SLUGS.forEach(function (slug) {
          ['zh', 'en'].forEach(function (lang) {
            pages[lang + '/' + slug] = { fmObj: {}, title: '', body: '' };
          });
        });
        state.baseline = { publications: pubs, awards: awards, talks: talks, pages: pages };
        state.data = deepClone(state.baseline);
        state.dirtyFiles.clear();
        state.pendingUploads = [];
        enterShell();
        showToast('已加载只读预览数据（' + pubs.length + ' 篇论文 · ' + awards.length + ' 项奖项）');
      });
  }

  /* ==================== 视图切换与渲染 ==================== */
  function switchView(viewName) {
    state.activeView = viewName;
    $('topbarTitle').textContent = VIEW_TITLES[viewName] || 'Scholar Studio';

    document.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view-section').forEach(function (sec) {
      sec.classList.toggle('active', sec.id === 'view-' + viewName);
    });

    closeMobileSidebar();

    if (viewName === 'overview') renderOverview();
    else if (viewName === 'publications') renderPublicationList();
    else if (viewName === 'awards') renderAwardList();
    else if (viewName === 'talks') renderTalkList();
    else if (viewName === 'pages') renderCorePageEditor();
    else if (viewName === 'exports') renderExportsWorkspace();
  }

  function renderAllViews() {
    updateSidebarBadges();
    renderOverview();
    populatePubListFilters();
    renderPublicationList();
    renderAwardList();
    renderTalkList();
    renderCorePageEditor();
    renderExportsWorkspace();
  }

  function updateSidebarBadges() {
    var totalMissing = 0;
    state.data.publications.forEach(function (p) { totalMissing += Cite.computeMissingFields(p, 'publication').length; });
    state.data.awards.forEach(function (a) { totalMissing += Cite.computeMissingFields(a, 'award').length; });
    state.data.talks.forEach(function (t) { totalMissing += Cite.computeMissingFields(t, 'talk').length; });

    $('navMissingCount').textContent = String(totalMissing);
    $('navPubCount').textContent = String(state.data.publications.length);
    $('navAwardCount').textContent = String(state.data.awards.length);
    $('navTalkCount').textContent = String(state.data.talks.length);
  }

  /* ==================== 1. 概览与缺项体检 ==================== */
  function renderOverview() {
    var pubs = state.data.publications;
    var awards = state.data.awards;
    var talks = state.data.talks;

    var pubChecks = ['missing_doi', 'missing_vol_issue', 'missing_pages', 'missing_pdf', 'missing_indexing', 'missing_funding', 'missing_tldr', 'missing_keywords'];
    var awardChecks = ['missing_date', 'missing_level', 'missing_issuer_zh', 'missing_issuer_en'];
    var talkChecks = ['missing_date', 'missing_title_en', 'missing_location_zh'];

    var counts = { publications: {}, awards: {}, talks: {} };
    pubChecks.forEach(function (k) { counts.publications[k] = 0; });
    awardChecks.forEach(function (k) { counts.awards[k] = 0; });
    talkChecks.forEach(function (k) { counts.talks[k] = 0; });

    var totalSlots = pubs.length * 8 + awards.length * 4 + talks.length * 3;
    var missingSlots = 0;

    var pubMissingList = pubs.map(function (p, idx) {
      var m = Cite.computeMissingFields(p, 'publication');
      m.forEach(function (k) { counts.publications[k] = (counts.publications[k] || 0) + 1; });
      missingSlots += m.length;
      return { pub: p, idx: idx, missing: m };
    });

    awards.forEach(function (a) {
      var m = Cite.computeMissingFields(a, 'award');
      m.forEach(function (k) { counts.awards[k] = (counts.awards[k] || 0) + 1; });
      missingSlots += m.length;
    });

    talks.forEach(function (t) {
      var m = Cite.computeMissingFields(t, 'talk');
      m.forEach(function (k) { counts.talks[k] = (counts.talks[k] || 0) + 1; });
      missingSlots += m.length;
    });

    var completeness = totalSlots > 0 ? Math.round(((totalSlots - missingSlots) / totalSlots) * 100) : 100;
    var firstAuthorCount = pubs.filter(Cite.isFirstAuthor).length;
    var corrCount = pubs.filter(Cite.isCorrespondingAuthor).length;

    $('overviewStats').innerHTML =
      '<div class="stat-card">' +
        '<div class="stat-label">发表与录用论文</div>' +
        '<div class="stat-value">' + pubs.length + '</div>' +
        '<div class="stat-sub">一作 ' + firstAuthorCount + ' 篇 · 通信 ' + corrCount + ' 篇</div>' +
      '</div>' +
      '<div class="stat-card">' +
        '<div class="stat-label">获奖与荣誉</div>' +
        '<div class="stat-value">' + awards.length + '</div>' +
        '<div class="stat-sub">国家级 ' + awards.filter(function (a) { return a.level === '国家级'; }).length + ' 项</div>' +
      '</div>' +
      '<div class="stat-card">' +
        '<div class="stat-label">学术报告与会议</div>' +
        '<div class="stat-value">' + talks.length + '</div>' +
        '<div class="stat-sub">报告 ' + talks.filter(function (t) { return t.category === 'talk'; }).length + ' · 参会 ' + talks.filter(function (t) { return t.category === 'conference'; }).length + '</div>' +
      '</div>' +
      '<div class="stat-card">' +
        '<div class="stat-label">全库元数据完整度</div>' +
        '<div class="stat-value">' + completeness + '%</div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + completeness + '%"></div></div>' +
      '</div>';

    var matrixItems = [];
    pubChecks.forEach(function (k) { matrixItems.push({ key: k, kind: 'publications', kindLabel: '论文库' }); });
    awardChecks.forEach(function (k) { matrixItems.push({ key: k, kind: 'awards', kindLabel: '奖项库' }); });
    talkChecks.forEach(function (k) { matrixItems.push({ key: k, kind: 'talks', kindLabel: '学术报告' }); });

    $('healthMatrix').innerHTML = matrixItems.map(function (it) {
      var cnt = (counts[it.kind] && counts[it.kind][it.key]) || 0;
      var cls = cnt > 0 ? 'has-issue' : 'is-clean';
      return '<button type="button" class="health-item ' + cls + '" data-jump-kind="' + it.kind + '" data-jump-key="' + it.key + '">' +
        '<div>' +
          '<div class="health-label">' + escapeHtml(Cite.MISSING_FIELD_LABELS[it.key] || it.key) + '</div>' +
          '<div class="health-kind">' + it.kindLabel + '</div>' +
        '</div>' +
        '<span class="health-count">' + (cnt > 0 ? cnt : '✓') + '</span>' +
      '</button>';
    }).join('');

    $('healthMatrix').querySelectorAll('.health-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.dataset.jumpKind;
        var key = btn.dataset.jumpKey;
        if (kind === 'publications') {
          $('pubListMissing').value = key;
          switchView('publications');
        } else if (kind === 'awards') {
          $('awardListMissing').value = key;
          switchView('awards');
        } else if (kind === 'talks') {
          $('talkListMissing').value = key;
          switchView('talks');
        }
      });
    });

    var topMissing = pubMissingList
      .filter(function (x) { return x.missing.length > 0; })
      .sort(function (a, b) { return b.missing.length - a.missing.length; })
      .slice(0, 6);

    var tbody = $('priorityPubsBody');
    if (topMissing.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-state">🎉 全部论文核心元数据均已完整！</td></tr>';
    } else {
      tbody.innerHTML = topMissing.map(function (x) {
        var badges = x.missing.map(function (k) {
          return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
        }).join('');
        return '<tr data-open-pub="' + x.idx + '">' +
          '<td>' + escapeHtml(Cite.extractYear(x.pub.date)) + '</td>' +
          '<td>' +
            '<div class="row-title-zh">' + escapeHtml(x.pub.title_zh || x.pub.title_en) + '</div>' +
            '<div class="row-title-en">' + escapeHtml(x.pub.venue_zh || x.pub.venue_en) + '</div>' +
          '</td>' +
          '<td>' + badges + '</td>' +
          '<td><button type="button" class="btn btn-sm">补全 →</button></td>' +
        '</tr>';
      }).join('');
      tbody.querySelectorAll('tr[data-open-pub]').forEach(function (tr) {
        tr.addEventListener('click', function () {
          openPubDrawer(parseInt(tr.dataset.openPub, 10));
        });
      });
    }
  }

  /* ==================== 2. 论文库列表与双列编辑抽屉 ==================== */
  function populatePubListFilters() {
    var years = Array.from(new Set(state.data.publications.map(function (p) { return Cite.extractYear(p.date); }).filter(Boolean))).sort().reverse();
    var ySel = $('pubListYear');
    var prevY = ySel.value;
    ySel.innerHTML = '<option value="">全部年份</option>' + years.map(function (y) {
      return '<option value="' + y + '">' + y + ' 年</option>';
    }).join('');
    ySel.value = prevY;

    var idxs = Array.from(new Set([].concat.apply([], state.data.publications.map(function (p) { return p.indexing || []; })))).sort();
    var iSel = $('pubListIndexing');
    var prevI = iSel.value;
    iSel.innerHTML = '<option value="">全部收录级别</option>' + idxs.map(function (t) {
      return '<option value="' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>';
    }).join('');
    iSel.value = prevI;
  }

  function renderPublicationList() {
    var q = $('pubListSearch').value.trim().toLowerCase();
    var yearF = $('pubListYear').value;
    var idxF = $('pubListIndexing').value;
    var missF = $('pubListMissing').value;
    var sortF = $('pubListSort') ? $('pubListSort').value : 'date';

    var rows = [];
    state.data.publications.forEach(function (p, idx) {
      var missing = Cite.computeMissingFields(p, 'publication');
      var effYear = Cite.extractYear(p.published_date) || Cite.extractYear(p.date);
      if (yearF && effYear !== yearF && Cite.extractYear(p.date) !== yearF) return;
      if (idxF && (p.indexing || []).indexOf(idxF) === -1) return;
      if (missF === 'any_missing' && missing.length === 0) return;
      if (missF === 'clean' && missing.length > 0) return;
      if (missF && missF !== 'any_missing' && missF !== 'clean' && missing.indexOf(missF) === -1) return;
      if (q) {
        var hay = [
          p.title_zh, p.title_en, p.venue_zh, p.venue_en, p.doi, p.published_date,
          (p.funding || []).join(' '), (p.indexing || []).join(' '),
          (p.authors || []).map(function (a) { return a.name_zh + ' ' + a.name_en; }).join(' ')
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return;
      }
      rows.push({ pub: p, idx: idx, missing: missing });
    });

    if (sortF === 'published_date') {
      rows.sort(function (a, b) {
        return String(b.pub.published_date || b.pub.date || '').localeCompare(String(a.pub.published_date || a.pub.date || ''));
      });
    } else if (sortF === 'updated_at') {
      rows.sort(function (a, b) {
        return String(b.pub.updated_at || b.pub.date || '').localeCompare(String(a.pub.updated_at || a.pub.date || ''));
      });
    }

    var tbody = $('pubListBody');
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-state">没有匹配的论文记录</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (r) {
      var p = r.pub;
      var role = Cite.computeAuthorRole(p.authors);
      var missHtml = r.missing.length === 0
        ? '<span class="pill pill-green">✓ 完整</span>'
        : r.missing.slice(0, 4).map(function (k) {
            return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
          }).join('') + (r.missing.length > 4 ? '<span class="pill pill-amber">+' + (r.missing.length - 4) + '</span>' : '');

      var tagsHtml = '';
      if (role) tagsHtml += '<span class="pill pill-green">' + escapeHtml(role) + '</span>';
      (p.indexing || []).forEach(function (t) {
        tagsHtml += '<span class="pill pill-blue">' + escapeHtml(t) + '</span>';
      });
      if (p.pdf) tagsHtml += '<span class="pill pill-gray">PDF</span>';

      var metaDates = [];
      if (p.published_date) metaDates.push('发表 ' + escapeHtml(p.published_date));
      if (p.uploaded_at) metaDates.push('上传 ' + escapeHtml(p.uploaded_at));
      if (p.updated_at) metaDates.push('更新 ' + escapeHtml(p.updated_at));

      return '<tr data-pub-idx="' + r.idx + '">' +
        '<td><strong>' + escapeHtml(Cite.extractYear(p.published_date) || Cite.extractYear(p.date)) + '</strong></td>' +
        '<td>' +
          '<div class="row-title-zh">' + escapeHtml(p.title_zh || p.title_en || '（未命名论文）') + '</div>' +
          (p.title_en && p.title_en !== p.title_zh ? '<div class="row-title-en">' + escapeHtml(p.title_en) + '</div>' : '') +
          (metaDates.length ? '<div class="row-title-en" style="margin-top:2px;font-size:11px;">' + metaDates.join(' · ') + '</div>' : '') +
          '<div style="margin-top:4px;">' + missHtml + '</div>' +
        '</td>' +
        '<td>' +
          '<div>' + escapeHtml(p.venue_zh || p.venue_en) + '</div>' +
          (p.venue_en && p.venue_en !== p.venue_zh ? '<div class="row-title-en">' + escapeHtml(p.venue_en) + '</div>' : '') +
        '</td>' +
        '<td>' + tagsHtml + '</td>' +
      '</tr>';
    }).join('');

    tbody.querySelectorAll('tr[data-pub-idx]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        openPubDrawer(parseInt(tr.dataset.pubIdx, 10));
      });
    });
  }

  function openPubDrawer(index) {
    var isNew = index < 0;
    var today = todayIso();
    var item = isNew
      ? normalizePublication({
          slug: today,
          date: today,
          published_date: today,
          uploaded_at: today,
          updated_at: today,
          pub_type: 'journal-article',
          paper_lang: 'zh',
          status: 'published',
          authors: [{ name_zh: '朱禹', name_en: 'Yu Zhu', is_self: true, corresponding: false, orcid: '0000-0002-2548-828X' }]
        })
      : deepClone(state.data.publications[index]);

    state.drawer = { open: true, kind: 'publication', index: index, draft: item };
    $('editorDrawer').classList.remove('drawer-narrow');
    $('drawerTitle').textContent = isNew ? '新增论文' : ('编辑论文 · ' + (item.slug || item.date));
    $('drawerFooterLeft').innerHTML = isNew
      ? '<span class="card-sub">暂存后点击顶栏「发布上线」一次性提交</span>'
      : '<button type="button" class="btn btn-danger-ghost btn-sm" id="btnDrawerDelete">🗑 删除此论文</button>';

    renderPubDrawerBody();
    openDrawerShell();

    var delBtn = $('btnDrawerDelete');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        if (!window.confirm('确认从列表中删除论文「' + (item.title_zh || item.title_en) + '」？')) return;
        state.data.publications.splice(index, 1);
        markDirty('_data/publications.yml');
        closeDrawerShell();
        renderAllViews();
        showToast('已删除论文（待发布生效）');
      });
    }
  }

  function renderPubDrawerBody() {
    var p = state.drawer.draft;
    var missing = new Set(Cite.computeMissingFields(p, 'publication'));
    var has = function (k) { return missing.has(k); };
    var dot = function (k) { return has(k) ? '<span class="field-missing-dot" title="体检提示：此项待补全"></span>' : ''; };

    $('drawerBody').innerHTML =
      '<div class="smart-bar">' +
        '<div class="smart-bar-title">' +
          '<span>⚡ 智能预填工具栏（输入 DOI 自动拉取 / 粘贴引文智能解析 / 拖拽上传 PDF）</span>' +
          '<button type="button" class="btn btn-sm" id="btnOpenCiteModal">✨ 粘贴引文解析</button>' +
        '</div>' +
        '<div class="smart-bar-row">' +
          '<input type="text" class="input" id="smartDoiInput" placeholder="输入 DOI（如 10.1002/asi.70079），并发查 Crossref + OpenAlex" value="' + escapeHtml(p.doi) + '">' +
          '<button type="button" class="btn btn-primary btn-sm" id="btnFetchDoi">🔍 自动抓取元数据</button>' +
        '</div>' +
        '<label class="dropzone" id="pdfDropzone">' +
          '<span id="pdfDropLabel">📄 拖拽或点击选择 PDF 文件上传至 <code>/files/publications/</code>' + (p.pdf ? ('（当前：<code>' + escapeHtml(p.pdf) + '</code>）') : '') + '</span>' +
          '<input type="file" accept=".pdf,application/pdf" id="pdfFileInput" hidden>' +
          '<span class="btn btn-sm">选择 PDF</span>' +
        '</label>' +
      '</div>' +

      '<div class="editor-two-col">' +
        '<div id="pubFormCol">' +
          '<div class="form-group-title">基础与时间信息</div>' +
          '<div class="form-grid-3">' +
            '<div class="form-field"><label>URL Slug（唯一标识）</label><input class="input" data-f="slug" value="' + escapeHtml(p.slug) + '"></div>' +
            '<div class="form-field"><label>发表日期 (published_date)</label><input class="input" data-f="published_date" value="' + escapeHtml(p.published_date) + '" placeholder="YYYY-MM-DD / YYYY-MM / YYYY"></div>' +
            '<div class="form-field"><label>归档/排序日期 (date)</label><input class="input" type="date" data-f="date" value="' + escapeHtml(p.date) + '"></div>' +
          '</div>' +
          '<div class="form-grid-3">' +
            '<div class="form-field"><label>状态</label><select class="select" data-f="status">' +
              '<option value="published"' + (p.status === 'published' ? ' selected' : '') + '>已发表 (published)</option>' +
              '<option value="accepted"' + (p.status === 'accepted' ? ' selected' : '') + '>已录用 (accepted)</option>' +
              '<option value="preprint"' + (p.status === 'preprint' ? ' selected' : '') + '>预印本 (preprint)</option>' +
              '<option value="not-presented"' + (p.status === 'not-presented' ? ' selected' : '') + '>录用未报告 (not-presented)</option>' +
            '</select></div>' +
            '<div class="form-field"><label>上传日期 (uploaded_at)</label><input class="input" type="date" data-f="uploaded_at" value="' + escapeHtml(p.uploaded_at) + '"></div>' +
            '<div class="form-field"><label>最近修改 (保存自动刷新)</label><input class="input" type="date" data-f="updated_at" value="' + escapeHtml(p.updated_at) + '"></div>' +
          '</div>' +
          '<div class="form-grid-2">' +
            '<div class="form-field"><label>文献类型</label><select class="select" data-f="pub_type">' +
              '<option value="journal-article"' + (p.pub_type === 'journal-article' ? ' selected' : '') + '>期刊论文 (journal-article)</option>' +
              '<option value="paper-conference"' + (p.pub_type === 'paper-conference' ? ' selected' : '') + '>会议论文 (paper-conference)</option>' +
              '<option value="chapter"' + (p.pub_type === 'chapter' ? ' selected' : '') + '>专著/章节 (chapter)</option>' +
              '<option value="preprint"' + (p.pub_type === 'preprint' ? ' selected' : '') + '>预印本 (preprint)</option>' +
            '</select></div>' +
            '<div class="form-field"><label>论文原文语种（决定 Scholar PDF 绑定页）</label><select class="select" data-f="paper_lang">' +
              '<option value="zh"' + (p.paper_lang === 'zh' ? ' selected' : '') + '>中文论文 (zh)</option>' +
              '<option value="en"' + (p.paper_lang === 'en' ? ' selected' : '') + '>英文论文 (en)</option>' +
            '</select></div>' +
          '</div>' +

          '<div class="form-field"><label>中文题名 (title_zh)</label><input class="input" data-f="title_zh" value="' + escapeHtml(p.title_zh) + '"></div>' +
          '<div class="form-field"><label>英文题名 (title_en)</label><input class="input" data-f="title_en" value="' + escapeHtml(p.title_en) + '"></div>' +
          '<div class="form-grid-2">' +
            '<div class="form-field"><label>中文期刊/会议名 (venue_zh)</label><input class="input" data-f="venue_zh" value="' + escapeHtml(p.venue_zh) + '"></div>' +
            '<div class="form-field"><label>英文期刊/会议名 (venue_en)</label><input class="input" data-f="venue_en" value="' + escapeHtml(p.venue_en) + '"></div>' +
          '</div>' +

          '<div class="form-grid-3">' +
            '<div class="form-field ' + (has('missing_vol_issue') ? 'field-missing' : '') + '"><label>卷 (volume)' + dot('missing_vol_issue') + '</label><input class="input" data-f="volume" value="' + escapeHtml(p.volume) + '"></div>' +
            '<div class="form-field ' + (has('missing_vol_issue') ? 'field-missing' : '') + '"><label>期 (issue)' + dot('missing_vol_issue') + '</label><input class="input" data-f="issue" value="' + escapeHtml(p.issue) + '"></div>' +
            '<div class="form-field ' + (has('missing_pages') ? 'field-missing' : '') + '"><label>页码/文章号 (pages)' + dot('missing_pages') + '</label><input class="input" data-f="pages" value="' + escapeHtml(p.pages) + '"></div>' +
          '</div>' +

          '<div class="form-grid-2">' +
            '<div class="form-field ' + (has('missing_doi') ? 'field-missing' : '') + '"><label>纯 DOI（不含 https://doi.org/）' + dot('missing_doi') + '</label><input class="input" data-f="doi" value="' + escapeHtml(p.doi) + '"></div>' +
            '<div class="form-field ' + (has('missing_pdf') ? 'field-missing' : '') + '"><label>站内 PDF 路径' + dot('missing_pdf') + '</label><input class="input" data-f="pdf" value="' + escapeHtml(p.pdf) + '" placeholder="/files/publications/xxx.pdf"></div>' +
          '</div>' +
          '<div class="form-grid-2">' +
            '<div class="form-field"><label>外部链接 (external_url)</label><input class="input" data-f="external_url" value="' + escapeHtml(p.external_url) + '" placeholder="https://..."></div>' +
            '<div class="form-field" style="display:flex;align-items:flex-end;padding-bottom:8px;">' +
              '<label class="checkbox-inline"><input type="checkbox" id="chkDoiExempt"' + (p.doi_exempt ? ' checked' : '') + '> 此篇无需 DOI（豁免缺失体检）</label>' +
            '</div>' +
          '</div>' +

          '<div class="form-group-title" style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span>作者列表（实时位次：<strong id="liveAuthorRole" style="color:var(--green);">' + escapeHtml(Cite.computeAuthorRole(p.authors) || '未标记本人') + '</strong>）</span>' +
            '<button type="button" class="btn btn-sm" id="btnAddAuthor">+ 添加作者</button>' +
          '</div>' +
          '<div class="form-field">' +
            '<table class="author-table"><thead><tr><th>中文名</th><th>英文名 (如 Yu Zhu)</th><th style="width:128px;text-align:center;">本人 / 通信 / 排序</th></tr></thead>' +
            '<tbody id="authorRowsBody"></tbody></table>' +
          '</div>' +

          '<div class="form-group-title">收录级别与基金资助</div>' +
          '<div class="form-field ' + (has('missing_indexing') ? 'field-missing' : '') + '">' +
            '<label>收录级别（点击胶囊快速勾选）' + dot('missing_indexing') + '</label>' +
            '<div class="chip-list" id="pubIndexingChipList"></div>' +
            '<div style="display:flex;gap:6px;"><input class="input" id="customIndexingInput" placeholder="自定义收录标签，回车添加"><button type="button" class="btn btn-sm" id="btnAddIndexing">添加</button></div>' +
          '</div>' +
          '<div class="form-field ' + (has('missing_funding') ? 'field-missing' : '') + '">' +
            '<label>基金项目编号（点击常用基金号或自定义）' + dot('missing_funding') + '</label>' +
            '<div class="chip-list" id="pubFundingChipList"></div>' +
            '<div style="display:flex;gap:6px;"><input class="input" id="customFundingInput" placeholder="输入新基金编号/名称，回车添加"><button type="button" class="btn btn-sm" id="btnAddFunding">添加</button></div>' +
          '</div>' +

          '<div class="form-group-title">SEO / GEO 摘要、关键词与备注</div>' +
          '<div class="form-grid-2">' +
            '<div class="form-field ' + (has('missing_keywords') ? 'field-missing' : '') + '"><label>中文关键词（逗号分隔）' + dot('missing_keywords') + '</label><input class="input" id="inputKwZh" value="' + escapeHtml((p.keywords_zh || []).join('，')) + '"></div>' +
            '<div class="form-field ' + (has('missing_keywords') ? 'field-missing' : '') + '"><label>英文关键词（逗号分隔）' + dot('missing_keywords') + '</label><input class="input" id="inputKwEn" value="' + escapeHtml((p.keywords_en || []).join(', ')) + '"></div>' +
          '</div>' +
          '<div class="form-field ' + (has('missing_tldr') ? 'field-missing' : '') + '"><label>一句话核心发现 · 中文 (tldr_zh)' + dot('missing_tldr') + '</label><textarea class="textarea" data-f="tldr_zh" rows="2">' + escapeHtml(p.tldr_zh) + '</textarea></div>' +
          '<div class="form-field ' + (has('missing_tldr') ? 'field-missing' : '') + '"><label>One-sentence TL;DR · English (tldr_en)' + dot('missing_tldr') + '</label><textarea class="textarea" data-f="tldr_en" rows="2">' + escapeHtml(p.tldr_en) + '</textarea></div>' +
          '<div class="form-grid-2">' +
            '<div class="form-field"><label>详情页中文补充说明 (note_zh)</label><textarea class="textarea" data-f="note_zh" rows="2">' + escapeHtml(p.note_zh) + '</textarea></div>' +
            '<div class="form-field"><label>详情页英文补充说明 (note_en)</label><textarea class="textarea" data-f="note_en" rows="2">' + escapeHtml(p.note_en) + '</textarea></div>' +
          '</div>' +
        '</div>' +

        /* 右侧 Sticky 实时预览面板 */
        '<div class="preview-sticky">' +
          '<div class="preview-box">' +
            '<div class="preview-box-label"><span>GB/T 7714-2015 实时预览</span><span id="gbtModeTag" class="pill pill-blue">自动拼接</span></div>' +
            '<div class="preview-cite" id="livePreviewGbt"></div>' +
          '</div>' +
          '<div class="preview-box">' +
            '<div class="preview-box-label"><span>APA 7th 实时预览</span><span id="apaModeTag" class="pill pill-blue">自动拼接</span></div>' +
            '<div class="preview-cite" id="livePreviewApa"></div>' +
          '</div>' +
          '<div class="preview-box">' +
            '<div class="preview-box-label"><span>BibTeX（ORCID / ResearchGate）</span></div>' +
            '<pre class="preview-code" id="livePreviewBib"></pre>' +
          '</div>' +
          '<details class="override-details"' + ((p.citation_gbt_override || p.citation_apa_override) ? ' open' : '') + '>' +
            '<summary>⚙️ 特例手动覆盖引文（留空则使用上方自动拼接）</summary>' +
            '<div class="form-field" style="margin-top:10px;"><label>手动覆盖 GB/T 7714</label><textarea class="textarea" data-f="citation_gbt_override" rows="2" placeholder="留空自动拼接">' + escapeHtml(p.citation_gbt_override) + '</textarea></div>' +
            '<div class="form-field"><label>手动覆盖 APA 7</label><textarea class="textarea" data-f="citation_apa_override" rows="2" placeholder="留空自动拼接">' + escapeHtml(p.citation_apa_override) + '</textarea></div>' +
          '</details>' +
        '</div>' +
      '</div>';

    bindPubDrawerEvents();
    renderAuthorRows();
    renderPubChips();
    updateLivePubPreview();
  }

  function bindPubDrawerEvents() {
    var p = state.drawer.draft;

    $('drawerBody').querySelectorAll('[data-f]').forEach(function (el) {
      var ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, function () {
        p[el.dataset.f] = el.value;
        if (el.dataset.f === 'doi') {
          var sd = $('smartDoiInput');
          if (sd) sd.value = el.value;
        }
        updateLivePubPreview();
      });
    });

    $('chkDoiExempt').addEventListener('change', function (e) {
      p.doi_exempt = e.target.checked;
      updateLivePubPreview();
    });

    $('inputKwZh').addEventListener('input', function (e) {
      p.keywords_zh = e.target.value.split(/[,，;；]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    });
    $('inputKwEn').addEventListener('input', function (e) {
      p.keywords_en = e.target.value.split(/[,，;；]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    });

    $('btnAddAuthor').addEventListener('click', function () {
      p.authors.push({ name_zh: '', name_en: '', is_self: false, corresponding: false, orcid: '' });
      renderAuthorRows();
      updateLivePubPreview();
    });

    // 自定义收录级别与基金号
    function addCustomChip(inputId, arrKey) {
      var val = $(inputId).value.trim();
      if (!val) return;
      if (p[arrKey].indexOf(val) === -1) p[arrKey].push(val);
      $(inputId).value = '';
      renderPubChips();
    }
    $('btnAddIndexing').addEventListener('click', function () { addCustomChip('customIndexingInput', 'indexing'); });
    $('customIndexingInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addCustomChip('customIndexingInput', 'indexing'); } });
    $('btnAddFunding').addEventListener('click', function () { addCustomChip('customFundingInput', 'funding'); });
    $('customFundingInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addCustomChip('customFundingInput', 'funding'); } });

    // 智能抓取 DOI
    $('btnFetchDoi').addEventListener('click', function () {
      var doiVal = $('smartDoiInput').value.trim();
      if (!doiVal) {
        showToast('请先输入 DOI');
        return;
      }
      var btn = $('btnFetchDoi');
      btn.disabled = true;
      btn.textContent = '抓取中...';
      GH.fetchDoiMetadata(doiVal)
        .then(function (res) {
          var d = res.data || {};
          Object.keys(d).forEach(function (k) {
            if (k === 'authors' && Array.isArray(d.authors) && d.authors.length > 0) {
              p.authors = d.authors;
            } else if (d[k]) {
              p[k] = d[k];
            }
          });
          if (state.drawer.index < 0 && d.date) p.slug = d.date;
          renderPubDrawerBody();
          showToast('已从 ' + res.source + ' 自动回填元数据');
        })
        .catch(function (err) {
          showToast('DOI 抓取失败：' + err.message);
          btn.disabled = false;
          btn.textContent = '🔍 自动抓取元数据';
        });
    });

    // 打开粘贴引文解析弹窗
    $('btnOpenCiteModal').addEventListener('click', function () {
      $('citePasteInput').value = '';
      $('citeModal').hidden = false;
      $('citePasteInput').focus();
    });

    // PDF 拖拽与选择上传
    var dz = $('pdfDropzone');
    var fi = $('pdfFileInput');
    function handlePdfFile(file) {
      if (!file) return;
      if (!/\.pdf$/i.test(file.name)) {
        showToast('请选择 .pdf 格式文件');
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        var b64 = dataUrl.indexOf(',') !== -1 ? dataUrl.split(',')[1] : dataUrl;
        var repoPath = 'files/publications/' + file.name;
        var publicPath = '/' + repoPath;
        // 去重入队
        state.pendingUploads = state.pendingUploads.filter(function (u) { return u.path !== repoPath; });
        state.pendingUploads.push({
          path: repoPath,
          filename: file.name,
          size: file.size,
          base64: b64
        });
        p.pdf = publicPath;
        var pdfInput = $('drawerBody').querySelector('[data-f="pdf"]');
        if (pdfInput) pdfInput.value = publicPath;
        $('pdfDropLabel').innerHTML = '✅ 已加入待上传队列：<code>' + escapeHtml(publicPath) + '</code>（' + Math.round(file.size / 1024) + ' KB）';
        saveLocalDraft();
        updateTopbarStatus();
        showToast('PDF 已排入待发布队列');
      };
      reader.readAsDataURL(file);
    }

    fi.addEventListener('change', function () {
      if (fi.files && fi.files[0]) handlePdfFile(fi.files[0]);
    });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('dragover'); });
    dz.addEventListener('drop', function (e) {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handlePdfFile(e.dataTransfer.files[0]);
      }
    });
  }

  function renderAuthorRows() {
    var p = state.drawer.draft;
    var tbody = $('authorRowsBody');
    if (!tbody) return;
    if (!p.authors.length) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:12px;">暂无作者，请点击右上角「+ 添加作者」</td></tr>';
      return;
    }
    tbody.innerHTML = p.authors.map(function (a, i) {
      return '<tr>' +
        '<td><input class="input" data-au-i="' + i + '" data-au-f="name_zh" value="' + escapeHtml(a.name_zh) + '" placeholder="中文名"></td>' +
        '<td><input class="input" data-au-i="' + i + '" data-au-f="name_en" value="' + escapeHtml(a.name_en) + '" placeholder="Yu Zhu"></td>' +
        '<td style="text-align:center;"><div class="author-actions">' +
          '<button type="button" class="icon-btn ' + (a.is_self ? 'active-self' : '') + '" data-au-act="self" data-au-i="' + i + '" title="标记为本人">我</button>' +
          '<button type="button" class="icon-btn ' + (a.corresponding ? 'active-star' : '') + '" data-au-act="corr" data-au-i="' + i + '" title="切换通信作者 ★">★</button>' +
          '<button type="button" class="icon-btn" data-au-act="up" data-au-i="' + i + '" title="上移">↑</button>' +
          '<button type="button" class="icon-btn" data-au-act="down" data-au-i="' + i + '" title="下移">↓</button>' +
          '<button type="button" class="icon-btn" data-au-act="del" data-au-i="' + i + '" title="删除">✕</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');

    tbody.querySelectorAll('input[data-au-i]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var idx = parseInt(inp.dataset.auI, 10);
        p.authors[idx][inp.dataset.auF] = inp.value;
        updateLivePubPreview();
      });
    });

    tbody.querySelectorAll('button[data-au-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = parseInt(btn.dataset.auI, 10);
        var act = btn.dataset.auAct;
        if (act === 'self') {
          var next = !p.authors[idx].is_self;
          p.authors.forEach(function (x, j) {
            x.is_self = (j === idx) ? next : false;
            if (x.is_self && !x.orcid) x.orcid = '0000-0002-2548-828X';
          });
        } else if (act === 'corr') {
          p.authors[idx].corresponding = !p.authors[idx].corresponding;
        } else if (act === 'up' && idx > 0) {
          var tmp = p.authors[idx - 1];
          p.authors[idx - 1] = p.authors[idx];
          p.authors[idx] = tmp;
        } else if (act === 'down' && idx < p.authors.length - 1) {
          var tmp2 = p.authors[idx + 1];
          p.authors[idx + 1] = p.authors[idx];
          p.authors[idx] = tmp2;
        } else if (act === 'del') {
          p.authors.splice(idx, 1);
        }
        renderAuthorRows();
        updateLivePubPreview();
      });
    });
  }

  function renderPubChips() {
    var p = state.drawer.draft;

    var allIdx = Array.from(new Set(INDEXING_PRESETS.concat(p.indexing || [])));
    $('pubIndexingChipList').innerHTML = allIdx.map(function (tag) {
      var sel = (p.indexing || []).indexOf(tag) !== -1;
      return '<button type="button" class="chip ' + (sel ? 'selected' : '') + '" data-chip-type="indexing" data-chip-val="' + escapeHtml(tag) + '">' + escapeHtml(tag) + '</button>';
    }).join('');

    var allFund = Array.from(new Set(FUNDING_PRESETS.concat(p.funding || [])));
    $('pubFundingChipList').innerHTML = allFund.map(function (tag) {
      var sel = (p.funding || []).indexOf(tag) !== -1;
      return '<button type="button" class="chip ' + (sel ? 'selected' : '') + '" data-chip-type="funding" data-chip-val="' + escapeHtml(tag) + '">' + escapeHtml(tag) + '</button>';
    }).join('');

    $('drawerBody').querySelectorAll('button[data-chip-type]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.chipType;
        var val = btn.dataset.chipVal;
        var pos = p[key].indexOf(val);
        if (pos === -1) p[key].push(val);
        else p[key].splice(pos, 1);
        renderPubChips();
      });
    });
  }

  function updateLivePubPreview() {
    var p = state.drawer.draft;
    if (!p) return;
    var roleEl = $('liveAuthorRole');
    if (roleEl) roleEl.textContent = Cite.computeAuthorRole(p.authors) || '未标记本人';
    var gbtEl = $('livePreviewGbt');
    if (gbtEl) gbtEl.innerHTML = sanitizeCiteHtml(Cite.formatGbt7714(p)) || '<span style="color:var(--text-muted)">填写题名与作者后实时生成...</span>';
    var apaEl = $('livePreviewApa');
    if (apaEl) apaEl.innerHTML = sanitizeCiteHtml(Cite.formatApa7(p)) || '<span style="color:var(--text-muted)">填写英文题名与作者后实时生成...</span>';
    var bibEl = $('livePreviewBib');
    if (bibEl) bibEl.textContent = Cite.formatBibtex(p);
    var gTag = $('gbtModeTag');
    if (gTag) gTag.textContent = p.citation_gbt_override ? '手动覆盖' : '自动拼接';
    var aTag = $('apaModeTag');
    if (aTag) aTag.textContent = p.citation_apa_override ? '手动覆盖' : '自动拼接';
  }

  /* ==================== 3. 奖项库列表与编辑抽屉 ==================== */
  function renderAwardList() {
    var q = $('awardListSearch').value.trim().toLowerCase();
    var lv = $('awardListLevel').value;
    var missF = $('awardListMissing').value;

    var rows = [];
    state.data.awards.forEach(function (a, idx) {
      var missing = Cite.computeMissingFields(a, 'award');
      if (lv && a.level !== lv) return;
      if (missF === 'any_missing' && missing.length === 0) return;
      if (missF && missF !== 'any_missing' && missing.indexOf(missF) === -1) return;
      if (q) {
        var hay = [a.title_zh, a.title_en, a.issuer_zh, a.issuer_en, a.summary_zh, a.date].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return;
      }
      rows.push({ award: a, idx: idx, missing: missing });
    });

    var tbody = $('awardListBody');
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">没有匹配的奖项记录</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (r) {
      var a = r.award;
      var missHtml = r.missing.map(function (k) {
        return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
      }).join('');
      var aDates = [];
      if (a.uploaded_at) aDates.push('上传 ' + escapeHtml(a.uploaded_at));
      if (a.updated_at) aDates.push('更新 ' + escapeHtml(a.updated_at));
      return '<tr data-award-idx="' + r.idx + '">' +
        '<td>' + escapeHtml(a.order) + '</td>' +
        '<td>' + escapeHtml(a.date) + '</td>' +
        '<td>' + (a.level ? '<span class="pill pill-blue">' + escapeHtml(a.level) + '</span>' : '') + '</td>' +
        '<td>' +
          '<div class="row-title-zh">' + escapeHtml(a.title_zh || a.title_en) + '</div>' +
          (a.title_en ? '<div class="row-title-en">' + escapeHtml(a.title_en) + '</div>' : '') +
          (aDates.length ? '<div class="row-title-en" style="margin-top:2px;font-size:11px;">' + aDates.join(' · ') + '</div>' : '') +
          (missHtml ? '<div style="margin-top:4px;">' + missHtml + '</div>' : '') +
        '</td>' +
        '<td>' +
          '<div>' + escapeHtml(a.issuer_zh) + '</div>' +
          (a.issuer_en ? '<div class="row-title-en">' + escapeHtml(a.issuer_en) + '</div>' : '') +
        '</td>' +
      '</tr>';
    }).join('');

    tbody.querySelectorAll('tr[data-award-idx]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        openAwardDrawer(parseInt(tr.dataset.awardIdx, 10));
      });
    });
  }

  function openAwardDrawer(index) {
    var isNew = index < 0;
    var maxOrder = state.data.awards.reduce(function (m, a) { return Math.max(m, Number(a.order) || 0); }, 0);
    var nextOrder = maxOrder + 1;
    var today = todayIso();
    var item = isNew
      ? normalizeAward({
          slug: 'portfolio-' + String(nextOrder).padStart(2, '0'),
          order: nextOrder,
          date: today.slice(0, 7),
          level: '国家级',
          uploaded_at: today,
          updated_at: today
        }, nextOrder - 1)
      : deepClone(state.data.awards[index]);

    state.drawer = { open: true, kind: 'award', index: index, draft: item };
    $('editorDrawer').classList.add('drawer-narrow');
    $('drawerTitle').textContent = isNew ? '新增奖项' : ('编辑奖项 · ' + item.slug);
    $('drawerFooterLeft').innerHTML = isNew
      ? ''
      : '<button type="button" class="btn btn-danger-ghost btn-sm" id="btnDrawerDelete">🗑 删除此奖项</button>';

    var levels = ['国家级', '省部级', '校级', '国际/学会'];
    $('drawerBody').innerHTML =
      '<div class="form-grid-3">' +
        '<div class="form-field"><label>Slug</label><input class="input" data-f="slug" value="' + escapeHtml(item.slug) + '"></div>' +
        '<div class="form-field"><label>排序序号 (order)</label><input class="input" type="number" data-f="order" value="' + escapeHtml(item.order) + '"></div>' +
        '<div class="form-field"><label>获奖时间</label><input class="input" data-f="date" value="' + escapeHtml(item.date) + '" placeholder="如 2026-10 或 2026"></div>' +
      '</div>' +
      '<div class="form-field"><label>奖项级别</label><div class="chip-list" id="awardLevelChips">' +
        levels.map(function (lv) {
          return '<button type="button" class="chip ' + (item.level === lv ? 'selected' : '') + '" data-lv="' + lv + '">' + lv + '</button>';
        }).join('') +
      '</div></div>' +
      '<div class="form-field"><label>中文名称 (title_zh)</label><input class="input" data-f="title_zh" value="' + escapeHtml(item.title_zh) + '"></div>' +
      '<div class="form-field"><label>英文名称 (title_en)</label><input class="input" data-f="title_en" value="' + escapeHtml(item.title_en) + '"></div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>中文颁发机构 (issuer_zh)</label><input class="input" data-f="issuer_zh" value="' + escapeHtml(item.issuer_zh) + '"></div>' +
        '<div class="form-field"><label>英文颁发机构 (issuer_en)</label><input class="input" data-f="issuer_en" value="' + escapeHtml(item.issuer_en) + '"></div>' +
      '</div>' +
      '<div class="form-field"><label>中文简要说明 (summary_zh)</label><textarea class="textarea" data-f="summary_zh" rows="2">' + escapeHtml(item.summary_zh) + '</textarea></div>' +
      '<div class="form-field"><label>英文简要说明 (summary_en)</label><textarea class="textarea" data-f="summary_en" rows="2">' + escapeHtml(item.summary_en) + '</textarea></div>' +
      '<div class="form-field"><label>中文详情正文 (detail_zh)</label><textarea class="textarea" data-f="detail_zh" rows="4">' + escapeHtml(item.detail_zh) + '</textarea></div>' +
      '<div class="form-field"><label>英文详情正文 (detail_en)</label><textarea class="textarea" data-f="detail_en" rows="4">' + escapeHtml(item.detail_en) + '</textarea></div>' +
      '<div class="form-field"><label>相关链接 (link，选填)</label><input class="input" data-f="link" value="' + escapeHtml(item.link) + '" placeholder="https://..."></div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>上传日期 (uploaded_at)</label><input class="input" type="date" data-f="uploaded_at" value="' + escapeHtml(item.uploaded_at) + '"></div>' +
        '<div class="form-field"><label>最近修改 (保存自动刷新)</label><input class="input" type="date" data-f="updated_at" value="' + escapeHtml(item.updated_at) + '"></div>' +
      '</div>';

    $('drawerBody').querySelectorAll('[data-f]').forEach(function (el) {
      el.addEventListener('input', function () {
        item[el.dataset.f] = el.dataset.f === 'order' ? Number(el.value) : el.value;
      });
    });
    $('awardLevelChips').querySelectorAll('button[data-lv]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        item.level = btn.dataset.lv;
        $('awardLevelChips').querySelectorAll('button').forEach(function (b) {
          b.classList.toggle('selected', b === btn);
        });
      });
    });

    openDrawerShell();

    var delBtn = $('btnDrawerDelete');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        if (!window.confirm('确认删除奖项「' + item.title_zh + '」？')) return;
        state.data.awards.splice(index, 1);
        markDirty('_data/awards.yml');
        closeDrawerShell();
        renderAllViews();
        showToast('已删除奖项（待发布生效）');
      });
    }
  }

  /* ==================== 4. 学术报告列表与编辑抽屉 ==================== */
  function renderTalkList() {
    var cat = state.activeTalkCat;
    var q = $('talkListSearch').value.trim().toLowerCase();
    var missF = $('talkListMissing').value;

    var rows = [];
    state.data.talks.forEach(function (t, idx) {
      var missing = Cite.computeMissingFields(t, 'talk');
      if (cat !== 'all' && t.category !== cat) return;
      if (missF === 'any_missing' && missing.length === 0) return;
      if (missF && missF !== 'any_missing' && missing.indexOf(missF) === -1) return;
      if (q) {
        var hay = [t.date, t.title_zh, t.title_en, t.event_zh, t.event_en, t.location_zh, t.location_en].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return;
      }
      rows.push({ talk: t, idx: idx, missing: missing });
    });

    var tbody = $('talkListBody');
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-state">没有匹配的报告或会议记录</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (r) {
      var t = r.talk;
      var missHtml = r.missing.map(function (k) {
        return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
      }).join('');
      var tDates = [];
      if (t.uploaded_at) tDates.push('上传 ' + escapeHtml(t.uploaded_at));
      if (t.updated_at) tDates.push('更新 ' + escapeHtml(t.updated_at));
      return '<tr data-talk-idx="' + r.idx + '">' +
        '<td>' + escapeHtml(t.date) + '</td>' +
        '<td><span class="pill pill-gray">' + escapeHtml(TALK_CAT_LABELS[t.category] || t.category) + '</span></td>' +
        '<td>' +
          '<div class="row-title-zh">' + escapeHtml(t.title_zh || t.title_en) + '</div>' +
          (t.title_en ? '<div class="row-title-en">' + escapeHtml(t.title_en) + '</div>' : '') +
          (tDates.length ? '<div class="row-title-en" style="margin-top:2px;font-size:11px;">' + tDates.join(' · ') + '</div>' : '') +
          (missHtml ? '<div style="margin-top:4px;">' + missHtml + '</div>' : '') +
        '</td>' +
        '<td>' +
          '<div>' + escapeHtml([t.event_zh, t.location_zh].filter(Boolean).join(' · ')) + '</div>' +
          (t.role_zh ? '<div class="row-title-en">' + escapeHtml(t.role_zh) + '</div>' : '') +
        '</td>' +
      '</tr>';
    }).join('');

    tbody.querySelectorAll('tr[data-talk-idx]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        openTalkDrawer(parseInt(tr.dataset.talkIdx, 10));
      });
    });
  }

  function openTalkDrawer(index) {
    var isNew = index < 0;
    var today = todayIso();
    var item = isNew
      ? normalizeTalk({
          id: 'talk-' + todayStamp(),
          date: today,
          category: state.activeTalkCat === 'all' ? 'talk' : state.activeTalkCat,
          uploaded_at: today,
          updated_at: today
        }, state.data.talks.length)
      : deepClone(state.data.talks[index]);

    state.drawer = { open: true, kind: 'talk', index: index, draft: item };
    $('editorDrawer').classList.add('drawer-narrow');
    $('drawerTitle').textContent = isNew ? '新增学术报告 / 会议' : ('编辑记录 · ' + item.id);
    $('drawerFooterLeft').innerHTML = isNew
      ? ''
      : '<button type="button" class="btn btn-danger-ghost btn-sm" id="btnDrawerDelete">🗑 删除此记录</button>';

    $('drawerBody').innerHTML =
      '<div class="form-grid-3">' +
        '<div class="form-field"><label>ID</label><input class="input" data-f="id" value="' + escapeHtml(item.id) + '"></div>' +
        '<div class="form-field"><label>日期</label><input class="input" data-f="date" value="' + escapeHtml(item.date) + '" placeholder="如 2026-05-17"></div>' +
        '<div class="form-field"><label>分类</label><select class="select" data-f="category">' +
          '<option value="talk"' + (item.category === 'talk' ? ' selected' : '') + '>学术报告 (talk)</option>' +
          '<option value="teaching"' + (item.category === 'teaching' ? ' selected' : '') + '>讲座与教学 (teaching)</option>' +
          '<option value="conference"' + (item.category === 'conference' ? ' selected' : '') + '>会议交流 (conference)</option>' +
        '</select></div>' +
      '</div>' +
      '<div class="form-field"><label>中文标题 (title_zh)</label><input class="input" data-f="title_zh" value="' + escapeHtml(item.title_zh) + '"></div>' +
      '<div class="form-field"><label>英文标题 (title_en)</label><input class="input" data-f="title_en" value="' + escapeHtml(item.title_en) + '"></div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>会议 / 课程名 · 中文 (event_zh)</label><input class="input" data-f="event_zh" value="' + escapeHtml(item.event_zh) + '"></div>' +
        '<div class="form-field"><label>Event / Course · EN (event_en)</label><input class="input" data-f="event_en" value="' + escapeHtml(item.event_en) + '"></div>' +
      '</div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>地点 · 中文 (location_zh)</label><input class="input" data-f="location_zh" value="' + escapeHtml(item.location_zh) + '"></div>' +
        '<div class="form-field"><label>Location · EN (location_en)</label><input class="input" data-f="location_en" value="' + escapeHtml(item.location_en) + '"></div>' +
      '</div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>角色 / 主办方 · 中文 (role_zh)</label><input class="input" data-f="role_zh" value="' + escapeHtml(item.role_zh) + '"></div>' +
        '<div class="form-field"><label>Role / Organizer · EN (role_en)</label><input class="input" data-f="role_en" value="' + escapeHtml(item.role_en) + '"></div>' +
      '</div>' +
      '<div class="form-field"><label>相关链接 (link)</label><input class="input" data-f="link" value="' + escapeHtml(item.link) + '" placeholder="https://..."></div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>中文备注 (note_zh)</label><textarea class="textarea" data-f="note_zh" rows="2">' + escapeHtml(item.note_zh) + '</textarea></div>' +
        '<div class="form-field"><label>英文备注 (note_en)</label><textarea class="textarea" data-f="note_en" rows="2">' + escapeHtml(item.note_en) + '</textarea></div>' +
      '</div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>上传日期 (uploaded_at)</label><input class="input" type="date" data-f="uploaded_at" value="' + escapeHtml(item.uploaded_at) + '"></div>' +
        '<div class="form-field"><label>最近修改 (保存自动刷新)</label><input class="input" type="date" data-f="updated_at" value="' + escapeHtml(item.updated_at) + '"></div>' +
      '</div>';

    $('drawerBody').querySelectorAll('[data-f]').forEach(function (el) {
      var ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, function () { item[el.dataset.f] = el.value; });
    });

    openDrawerShell();

    var delBtn = $('btnDrawerDelete');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        if (!window.confirm('确认删除记录「' + (item.title_zh || item.title_en) + '」？')) return;
        state.data.talks.splice(index, 1);
        markDirty('_data/talks.yml');
        closeDrawerShell();
        renderAllViews();
        showToast('已删除记录（待发布生效）');
      });
    }
  }

  /* ==================== 抽屉通用开关与暂存 ==================== */
  function openDrawerShell() {
    $('drawerBackdrop').classList.add('open');
    $('editorDrawer').classList.add('open');
    $('editorDrawer').setAttribute('aria-hidden', 'false');
  }

  function closeDrawerShell() {
    state.drawer.open = false;
    $('drawerBackdrop').classList.remove('open');
    $('editorDrawer').classList.remove('open');
    $('editorDrawer').setAttribute('aria-hidden', 'true');
  }

  function saveDrawerDraft() {
    if (!state.drawer.open || !state.drawer.draft) return;
    var kind = state.drawer.kind;
    var idx = state.drawer.index;
    var item = state.drawer.draft;
    var today = todayIso();

    // 自动维护上传日期与最近修改日期
    if (!item.uploaded_at) item.uploaded_at = today;
    item.updated_at = today;

    if (kind === 'publication') {
      if (!item.slug) item.slug = item.date || todayIso();
      if (idx < 0) {
        state.data.publications.unshift(item);
      } else {
        state.data.publications[idx] = item;
      }
      state.data.publications.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
      markDirty('_data/publications.yml');
      showToast('已暂存论文修改');
    } else if (kind === 'award') {
      if (idx < 0) state.data.awards.push(item);
      else state.data.awards[idx] = item;
      state.data.awards.sort(function (a, b) { return (Number(a.order) || 999) - (Number(b.order) || 999); });
      markDirty('_data/awards.yml');
      showToast('已暂存奖项修改');
    } else if (kind === 'talk') {
      if (idx < 0) state.data.talks.unshift(item);
      else state.data.talks[idx] = item;
      state.data.talks.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
      markDirty('_data/talks.yml');
      showToast('已暂存报告修改');
    }

    closeDrawerShell();
    renderAllViews();
  }

  /* ==================== 5. 双语核心页面文稿编辑器 ==================== */
  function renderCorePageEditor() {
    var slug = state.activeCorePage;
    document.querySelectorAll('.corePageSlug').forEach(function (el) { el.textContent = slug; });
    var zh = state.data.pages['zh/' + slug] || { fmObj: {}, title: '', body: '' };
    var en = state.data.pages['en/' + slug] || { fmObj: {}, title: '', body: '' };

    $('coreTitleZh').value = zh.title || '';
    $('coreBodyZh').value = zh.body || '';
    $('coreTitleEn').value = en.title || '';
    $('coreBodyEn').value = en.body || '';

    var isPreview = state.corePageMode === 'preview';
    $('coreBodyZh').hidden = isPreview;
    $('coreBodyEn').hidden = isPreview;
    $('corePreviewZh').hidden = !isPreview;
    $('corePreviewEn').hidden = !isPreview;

    if (isPreview) {
      var renderMd = function (txt) {
        if (window.marked && typeof window.marked.parse === 'function') {
          return window.marked.parse(String(txt || ''));
        }
        return '<pre style="white-space:pre-wrap">' + escapeHtml(txt) + '</pre>';
      };
      $('corePreviewZh').innerHTML = renderMd(zh.body);
      $('corePreviewEn').innerHTML = renderMd(en.body);
    }
  }

  function saveCurrentCorePage() {
    var slug = state.activeCorePage;
    var zhKey = 'zh/' + slug;
    var enKey = 'en/' + slug;
    var zhObj = state.data.pages[zhKey] || { fmObj: {}, title: '', body: '' };
    var enObj = state.data.pages[enKey] || { fmObj: {}, title: '', body: '' };

    zhObj.title = $('coreTitleZh').value;
    zhObj.body = $('coreBodyZh').value;
    enObj.title = $('coreTitleEn').value;
    enObj.body = $('coreBodyEn').value;

    state.data.pages[zhKey] = zhObj;
    state.data.pages[enKey] = enObj;
    markDirty('_pages/core/' + zhKey + '.md');
    markDirty('_pages/core/' + enKey + '.md');
    showToast('已暂存 ' + slug + ' 中英文页面文稿');
  }

  /* ==================== 6. 报奖与引文导出工作台 ==================== */
  function populateYearPair(startEl, endEl, years) {
    var uniq = Array.from(new Set(years.filter(Boolean))).sort().reverse();
    [startEl, endEl].forEach(function (sel) {
      var prev = sel.value;
      sel.innerHTML = '<option value="">不限</option>' + uniq.map(function (y) {
        return '<option value="' + y + '">' + y + ' 年</option>';
      }).join('');
      sel.value = prev;
    });
  }

  function getFilteredExportPubs() {
    var yStart = $('expPubYearStart').value ? parseInt($('expPubYearStart').value, 10) : null;
    var yEnd = $('expPubYearEnd').value ? parseInt($('expPubYearEnd').value, 10) : null;
    var lang = $('expPubLang').value;
    var role = $('expPubRole').value;
    var type = $('expPubType').value;
    var q = $('expPubSearch').value.trim().toLowerCase();

    return state.data.publications.filter(function (p) {
      var y = parseInt(Cite.extractYear(p.date), 10);
      if (yStart !== null && (isNaN(y) || y < yStart)) return false;
      if (yEnd !== null && (isNaN(y) || y > yEnd)) return false;
      if (lang !== 'all' && p.paper_lang !== lang) return false;
      if (type !== 'all' && p.pub_type !== type) return false;
      if (role === 'first' && !Cite.isFirstAuthor(p)) return false;
      if (role === 'corresponding' && !Cite.isCorrespondingAuthor(p)) return false;
      if (role === 'first_or_corr' && !(Cite.isFirstAuthor(p) || Cite.isCorrespondingAuthor(p))) return false;
      if (state.expSelectedIndexing.size > 0) {
        var hit = (p.indexing || []).some(function (t) { return state.expSelectedIndexing.has(t); });
        if (!hit) return false;
      }
      if (q) {
        var hay = [
          p.title_zh, p.title_en, p.venue_zh, p.venue_en, p.doi,
          (p.funding || []).join(' '), (p.indexing || []).join(' '),
          Cite.stripHtml(Cite.formatGbt7714(p)), Cite.stripHtml(Cite.formatApa7(p))
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function getFilteredExportAwards() {
    var yStart = $('expAwardYearStart').value ? parseInt($('expAwardYearStart').value, 10) : null;
    var yEnd = $('expAwardYearEnd').value ? parseInt($('expAwardYearEnd').value, 10) : null;
    var lv = $('expAwardLevel').value;
    var q = $('expAwardSearch').value.trim().toLowerCase();

    return state.data.awards.filter(function (a) {
      var y = parseInt(Cite.extractYear(a.date || a.title_zh), 10);
      if (yStart !== null && (isNaN(y) || y < yStart)) return false;
      if (yEnd !== null && (isNaN(y) || y > yEnd)) return false;
      if (lv !== 'all' && a.level !== lv) return false;
      if (q) {
        var hay = [a.title_zh, a.title_en, a.issuer_zh, a.issuer_en, a.summary_zh].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function getFilteredExportTalks() {
    var yStart = $('expTalkYearStart').value ? parseInt($('expTalkYearStart').value, 10) : null;
    var yEnd = $('expTalkYearEnd').value ? parseInt($('expTalkYearEnd').value, 10) : null;
    var cat = $('expTalkCat').value;
    var q = $('expTalkSearch').value.trim().toLowerCase();

    return state.data.talks.filter(function (t) {
      var y = parseInt(Cite.extractYear(t.date || t.title_zh), 10);
      if (yStart !== null && (isNaN(y) || y < yStart)) return false;
      if (yEnd !== null && (isNaN(y) || y > yEnd)) return false;
      if (cat !== 'all' && t.category !== cat) return false;
      if (q) {
        var hay = [t.title_zh, t.title_en, t.event_zh, t.event_en, t.location_zh].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderExportsWorkspace() {
    populateYearPair($('expPubYearStart'), $('expPubYearEnd'), state.data.publications.map(function (p) { return Cite.extractYear(p.date); }));
    populateYearPair($('expAwardYearStart'), $('expAwardYearEnd'), state.data.awards.map(function (a) { return Cite.extractYear(a.date || a.title_zh); }));
    populateYearPair($('expTalkYearStart'), $('expTalkYearEnd'), state.data.talks.map(function (t) { return Cite.extractYear(t.date || t.title_zh); }));

    // 奖项级别选项
    var aLevels = Array.from(new Set(state.data.awards.map(function (a) { return a.level; }).filter(Boolean)));
    var aSel = $('expAwardLevel');
    var prevLv = aSel.value;
    aSel.innerHTML = '<option value="all">全部级别</option>' + aLevels.map(function (l) {
      return '<option value="' + escapeHtml(l) + '">' + escapeHtml(l) + '</option>';
    }).join('');
    aSel.value = prevLv || 'all';

    // 收录多选胶囊
    var idxCounts = {};
    state.data.publications.forEach(function (p) {
      (p.indexing || []).forEach(function (t) { idxCounts[t] = (idxCounts[t] || 0) + 1; });
    });
    var idxKeys = Object.keys(idxCounts).sort(function (a, b) { return idxCounts[b] - idxCounts[a]; });
    $('expPubIdxChips').innerHTML = idxKeys.map(function (k) {
      var sel = state.expSelectedIndexing.has(k);
      return '<button type="button" class="chip ' + (sel ? 'selected' : '') + '" data-exp-idx="' + escapeHtml(k) + '">' + escapeHtml(k) + ' (' + idxCounts[k] + ')</button>';
    }).join('');
    $('expPubIdxChips').querySelectorAll('button[data-exp-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tag = btn.dataset.expIdx;
        if (state.expSelectedIndexing.has(tag)) state.expSelectedIndexing.delete(tag);
        else state.expSelectedIndexing.add(tag);
        btn.classList.toggle('selected', state.expSelectedIndexing.has(tag));
        renderExportPubTable();
      });
    });

    renderExportPubTable();
    renderExportAwardTable();
    renderExportTalkTable();
  }

  function renderExportPubTable() {
    var list = getFilteredExportPubs();
    var firstCnt = list.filter(Cite.isFirstAuthor).length;
    var corrCnt = list.filter(Cite.isCorrespondingAuthor).length;
    $('expPubStats').innerHTML = '当前命中 <strong>' + list.length + '</strong> / ' + state.data.publications.length + ' 篇（一作 ' + firstCnt + ' · 通信 ' + corrCnt + '）';
    var disabled = list.length === 0;
    ['btnExpPubCsv', 'btnExpPubGbt', 'btnExpPubApa', 'btnExpPubBib', 'btnExpPubCopyBib', 'btnExpPubRis', 'btnExpPubCsl']
      .forEach(function (id) { $(id).disabled = disabled; });

    var tbody = $('expPubTableBody');
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">无符合条件的论文</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(function (p, i) {
      var role = Cite.computeAuthorRole(p.authors);
      return '<tr>' +
        '<td>' + (i + 1) + '</td>' +
        '<td>' + escapeHtml(Cite.extractYear(p.date)) + '</td>' +
        '<td>' +
          '<div class="row-title-zh">' + escapeHtml(p.title_zh || p.title_en) + '</div>' +
          '<div class="row-title-en" style="margin-top:3px;"><strong>GB/T:</strong> ' + sanitizeCiteHtml(Cite.formatGbt7714(p)) + '</div>' +
          '<div class="row-title-en"><strong>APA:</strong> ' + sanitizeCiteHtml(Cite.formatApa7(p)) + '</div>' +
        '</td>' +
        '<td>' + escapeHtml(p.venue_zh || p.venue_en) + '</td>' +
        '<td>' + (role ? '<span class="pill pill-green">' + escapeHtml(role) + '</span>' : '') +
          (p.indexing || []).map(function (t) { return '<span class="pill pill-blue">' + escapeHtml(t) + '</span>'; }).join('') +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function renderExportAwardTable() {
    var list = getFilteredExportAwards();
    $('expAwardStats').innerHTML = '当前命中 <strong>' + list.length + '</strong> / ' + state.data.awards.length + ' 项';
    ['btnExpAwardCsv', 'btnExpAwardZh', 'btnExpAwardEn'].forEach(function (id) { $(id).disabled = list.length === 0; });
    $('expAwardTableBody').innerHTML = list.length === 0
      ? '<tr><td colspan="5" class="empty-state">无符合条件的奖项</td></tr>'
      : list.map(function (a, i) {
          return '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(a.date) + '</td><td>' + escapeHtml(a.level) + '</td><td><div class="row-title-zh">' + escapeHtml(a.title_zh) + '</div><div class="row-title-en">' + escapeHtml(a.title_en) + '</div></td><td>' + escapeHtml(a.issuer_zh) + '</td></tr>';
        }).join('');
  }

  function renderExportTalkTable() {
    var list = getFilteredExportTalks();
    $('expTalkStats').innerHTML = '当前命中 <strong>' + list.length + '</strong> / ' + state.data.talks.length + ' 条';
    ['btnExpTalkCsv', 'btnExpTalkZh', 'btnExpTalkEn'].forEach(function (id) { $(id).disabled = list.length === 0; });
    $('expTalkTableBody').innerHTML = list.length === 0
      ? '<tr><td colspan="5" class="empty-state">无符合条件的记录</td></tr>'
      : list.map(function (t, i) {
          return '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(t.date) + '</td><td>' + escapeHtml(TALK_CAT_LABELS[t.category] || t.category) + '</td><td><div class="row-title-zh">' + escapeHtml(t.title_zh) + '</div><div class="row-title-en">' + escapeHtml(t.title_en) + '</div></td><td>' + escapeHtml([t.event_zh, t.location_zh].filter(Boolean).join(' · ')) + '</td></tr>';
        }).join('');
  }

  function downloadBlob(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function copyToClipboard(text, msg) {
    if (!text) return showToast('无内容可复制');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast(msg); }, function () { fallbackCopy(text, msg); });
    } else {
      fallbackCopy(text, msg);
    }
  }

  function fallbackCopy(text, msg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(msg); } catch (e) { showToast('复制失败，请手动下载'); }
    document.body.removeChild(ta);
  }

  /* ==================== 发布与草稿明细弹窗 ==================== */
  function openPublishModal(viewOnlyDirty) {
    var dirtyArr = Array.from(state.dirtyFiles);
    var uploads = state.pendingUploads;
    var total = dirtyArr.length + uploads.length;

    if (total === 0) {
      showToast('当前没有待发布的改动');
      return;
    }

    var defaultMsg = 'chore(studio): 更新 ' + dirtyArr.concat(uploads.map(function (u) { return u.filename; })).slice(0, 3).join(', ');
    var listHtml = '<ul class="change-list">' +
      dirtyArr.map(function (fp) {
        return '<li><span>📄 <code>' + escapeHtml(fp) + '</code></span><button type="button" class="btn btn-ghost btn-sm" data-revert-fp="' + escapeHtml(fp) + '">撤回</button></li>';
      }).join('') +
      uploads.map(function (u) {
        return '<li><span>📎 <code>' + escapeHtml(u.path) + '</code> (' + Math.round(u.size / 1024) + ' KB)</span><button type="button" class="btn btn-ghost btn-sm" data-revert-fp="' + escapeHtml(u.path) + '">移除</button></li>';
      }).join('') +
    '</ul>';

    $('publishModalTitle').textContent = viewOnlyDirty ? '待发布改动明细' : '🚀 一次原子 Commit 发布上线';
    $('publishModalBody').innerHTML =
      '<p class="card-sub" style="margin-top:0;">以下 <strong>' + total + '</strong> 个文件将通过 GitHub Git Trees API 一次性打包为单个 Commit 推送至 <code>' + GH.CONFIG.owner + '/' + GH.CONFIG.repo + ' (' + GH.CONFIG.branch + ')</code>：</p>' +
      listHtml +
      '<div class="form-field"><label for="commitMsgInput">Commit 说明</label><input type="text" class="input" id="commitMsgInput" value="' + escapeHtml(defaultMsg) + '"></div>' +
      '<div id="publishProgress"></div>';

    $('publishModalFooter').innerHTML =
      '<button type="button" class="btn" id="btnPubModalCancel">取消</button>' +
      '<button type="button" class="btn btn-primary" id="btnConfirmAtomicPublish">确认发布上线</button>';

    $('publishModal').hidden = false;

    $('publishModalBody').querySelectorAll('button[data-revert-fp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        revertSingleFile(btn.dataset.revertFp);
        if (state.dirtyFiles.size + state.pendingUploads.length === 0) {
          $('publishModal').hidden = true;
        } else {
          openPublishModal(viewOnlyDirty);
        }
      });
    });

    $('btnPubModalCancel').addEventListener('click', function () { $('publishModal').hidden = true; });
    $('btnConfirmAtomicPublish').addEventListener('click', executeAtomicPublish);
  }

  function executeAtomicPublish() {
    if (state.mode !== 'github' || !state.token) {
      $('publishModal').hidden = true;
      $('appShell').hidden = true;
      $('authScreen').hidden = false;
      showAuthError('请先登录 GitHub 账号后再发布改动（您的本地草稿已安全保留）。');
      return;
    }

    var textFiles = [];
    var yamlOpts = { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false };
    state.dirtyFiles.forEach(function (fp) {
      if (fp === '_data/publications.yml') {
        textFiles.push({ path: fp, content: window.jsyaml.dump(state.data.publications, yamlOpts) });
      } else if (fp === '_data/awards.yml') {
        textFiles.push({ path: fp, content: window.jsyaml.dump(state.data.awards, yamlOpts) });
      } else if (fp === '_data/talks.yml') {
        textFiles.push({ path: fp, content: window.jsyaml.dump(state.data.talks, yamlOpts) });
      } else if (fp.indexOf('_pages/core/') === 0) {
        var key = fp.replace('_pages/core/', '').replace(/\.md$/, '');
        textFiles.push({ path: fp, content: composeMarkdown(state.data.pages[key] || {}) });
      }
    });

    var binaryFiles = state.pendingUploads.map(function (u) {
      return { path: u.path, base64: u.base64 };
    });

    var msg = $('commitMsgInput').value.trim() || 'chore(studio): 更新学术成果数据';
    var btn = $('btnConfirmAtomicPublish');
    btn.disabled = true;
    btn.textContent = '正在原子提交...';
    $('publishProgress').innerHTML = '<div class="form-hint">正在调用 GitHub Git Trees API 上传文件并更新 master 分支...</div>';

    GH.publishAtomicCommit(state.token, { textFiles: textFiles, binaryFiles: binaryFiles, message: msg })
      .then(function (res) {
        state.baseline = deepClone(state.data);
        state.dirtyFiles.clear();
        state.pendingUploads = [];
        saveLocalDraft();
        updateTopbarStatus();
        $('publishModalBody').innerHTML =
          '<div style="padding:12px 14px;border-radius:10px;background:var(--green-soft);border:1px solid var(--green-border);color:var(--green);font-weight:600;margin-bottom:12px;">✅ 已成功原子提交至 master 分支！GitHub Actions 正在自动重建站点。</div>' +
          '<p style="margin:6px 0;">Commit：<code>' + escapeHtml(res.shortSha) + '</code> · <a href="' + escapeHtml(res.commitUrl) + '" target="_blank" rel="noopener noreferrer">查看本次 Commit 详情 ↗</a></p>' +
          '<p style="margin:6px 0;"><a href="' + escapeHtml(res.actionsUrl) + '" target="_blank" rel="noopener noreferrer">查看 GitHub Actions 构建与部署进度 ↗</a></p>';
        $('publishModalFooter').innerHTML = '<button type="button" class="btn btn-primary" id="btnPubDoneClose">完成</button>';
        $('btnPubDoneClose').addEventListener('click', function () { $('publishModal').hidden = true; });
        showToast('发布成功（Commit ' + res.shortSha + '）');
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = '重试发布';
        $('publishProgress').innerHTML = '<div class="auth-error">' + escapeHtml(err.message) + '</div>';
      });
  }

  /* ==================== 全局事件绑定与启动 ==================== */
  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebarBackdrop').hidden = true;
  }

  function bindGlobalEvents() {
    // 登录页按钮
    $('btnOAuthLogin').addEventListener('click', function () {
      hideAuthError();
      var btn = $('btnOAuthLogin');
      btn.disabled = true;
      btn.textContent = '等待 GitHub 授权弹窗...';
      GH.loginWithOAuthPopup()
        .then(function (token) { return loadFromGitHub(token); })
        .catch(function (err) {
          showAuthError(err.message);
        })
        .finally(function () {
          btn.disabled = false;
          btn.textContent = '使用 GitHub 账号一键登录';
        });
    });

    $('btnPatLogin').addEventListener('click', function () {
      var token = $('inputPatToken').value.trim();
      if (!token) return showAuthError('请先粘贴 GitHub Personal Access Token');
      hideAuthError();
      GH.saveToken(token);
      loadFromGitHub(token).catch(function (err) {
        GH.saveToken('');
        showAuthError(err.message);
      });
    });

    $('btnReadonlyEnter').addEventListener('click', function () {
      loadReadonlyExports().catch(function (err) {
        showAuthError('加载 ./data/exports.json 失败：' + err.message);
      });
    });

    $('btnSwitchAuth').addEventListener('click', function () {
      if (state.mode === 'github' && window.confirm('是否退出当前 GitHub 登录并清除本地 Token？')) {
        GH.saveToken('');
        state.token = '';
        state.user = null;
        state.mode = 'guest';
      }
      $('appShell').hidden = true;
      $('authScreen').hidden = false;
    });

    // 侧边栏导航
    document.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () { switchView(btn.dataset.view); });
    });
    $('btnMobileMenu').addEventListener('click', function () {
      $('sidebar').classList.add('open');
      $('sidebarBackdrop').hidden = false;
    });
    $('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

    // 顶栏发布与草稿控制
    $('btnPublish').addEventListener('click', function () {
      if (state.mode !== 'github') {
        $('appShell').hidden = true;
        $('authScreen').hidden = false;
        showAuthError('请先登录 GitHub 后即可一键原子发布全部改动。');
        return;
      }
      openPublishModal(false);
    });
    $('btnDirtySummary').addEventListener('click', function () { openPublishModal(true); });
    $('btnDiscardDraft').addEventListener('click', function () {
      if (window.confirm('确认放弃全部未发布的本地草稿改动？')) discardAllDrafts();
    });
    $('btnPublishModalClose').addEventListener('click', function () { $('publishModal').hidden = true; });

    // 快捷新增
    $('btnQuickNewPub').addEventListener('click', function () { openPubDrawer(-1); });
    $('btnNewPub').addEventListener('click', function () { openPubDrawer(-1); });
    $('btnQuickNewAward').addEventListener('click', function () { openAwardDrawer(-1); });
    $('btnNewAward').addEventListener('click', function () { openAwardDrawer(-1); });
    $('btnQuickNewTalk').addEventListener('click', function () { openTalkDrawer(-1); });
    $('btnNewTalk').addEventListener('click', function () { openTalkDrawer(-1); });

    // 列表筛选
    ['pubListYear', 'pubListIndexing', 'pubListMissing', 'pubListSort'].forEach(function (id) { if ($(id)) $(id).addEventListener('change', renderPublicationList); });
    $('pubListSearch').addEventListener('input', renderPublicationList);

    ['awardListLevel', 'awardListMissing'].forEach(function (id) { $(id).addEventListener('change', renderAwardList); });
    $('awardListSearch').addEventListener('input', renderAwardList);

    $('talkCategoryTabs').querySelectorAll('.subtab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeTalkCat = btn.dataset.cat;
        $('talkCategoryTabs').querySelectorAll('.subtab-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderTalkList();
      });
    });
    $('talkListMissing').addEventListener('change', renderTalkList);
    $('talkListSearch').addEventListener('input', renderTalkList);

    // 核心页面文稿切换
    $('corePageTabs').querySelectorAll('.subtab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeCorePage = btn.dataset.page;
        $('corePageTabs').querySelectorAll('.subtab-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderCorePageEditor();
      });
    });
    $('mdModeTabs').querySelectorAll('.subtab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        // 先同步当前输入到内存再切预览
        var slug = state.activeCorePage;
        if (state.data.pages['zh/' + slug]) state.data.pages['zh/' + slug].body = $('coreBodyZh').value;
        if (state.data.pages['en/' + slug]) state.data.pages['en/' + slug].body = $('coreBodyEn').value;
        state.corePageMode = btn.dataset.mode;
        $('mdModeTabs').querySelectorAll('.subtab-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderCorePageEditor();
      });
    });
    $('btnSaveCorePage').addEventListener('click', saveCurrentCorePage);

    // 抽屉关闭与保存
    $('btnDrawerClose').addEventListener('click', closeDrawerShell);
    $('btnDrawerCancel').addEventListener('click', closeDrawerShell);
    $('drawerBackdrop').addEventListener('click', closeDrawerShell);
    $('btnDrawerSave').addEventListener('click', saveDrawerDraft);

    // 粘贴引文解析弹窗
    $('btnCiteModalClose').addEventListener('click', function () { $('citeModal').hidden = true; });
    $('btnCiteModalCancel').addEventListener('click', function () { $('citeModal').hidden = true; });
    $('btnCiteParseConfirm').addEventListener('click', function () {
      var raw = $('citePasteInput').value.trim();
      if (!raw) return showToast('请先粘贴引文文本');
      var parsed = Cite.parseCitationText(raw);
      var p = state.drawer.draft;
      if (p) {
        Object.keys(parsed).forEach(function (k) {
          if (k === 'authors' && parsed.authors.length > 0) p.authors = parsed.authors;
          else if (parsed[k]) p[k] = parsed[k];
        });
        if (state.drawer.index < 0 && parsed.date) p.slug = parsed.date;
        $('citeModal').hidden = true;
        renderPubDrawerBody();
        showToast('已解析引文并自动回填表单');
      }
    });

    // 导出子标签与导出动作
    $('exportSubTabs').querySelectorAll('.subtab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.dataset.exportTab;
        state.activeExportTab = tab;
        $('exportSubTabs').querySelectorAll('.subtab-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
        ['publications', 'awards', 'talks'].forEach(function (k) {
          $('exp-panel-' + k).hidden = (k !== tab);
        });
      });
    });

    ['expPubYearStart', 'expPubYearEnd', 'expPubLang', 'expPubRole', 'expPubType'].forEach(function (id) { $(id).addEventListener('change', renderExportPubTable); });
    $('expPubSearch').addEventListener('input', renderExportPubTable);
    $('btnExpIdxAll').addEventListener('click', function () {
      $('expPubIdxChips').querySelectorAll('button[data-exp-idx]').forEach(function (b) {
        state.expSelectedIndexing.add(b.dataset.expIdx);
        b.classList.add('selected');
      });
      renderExportPubTable();
    });
    $('btnExpIdxClear').addEventListener('click', function () {
      state.expSelectedIndexing.clear();
      $('expPubIdxChips').querySelectorAll('button[data-exp-idx]').forEach(function (b) { b.classList.remove('selected'); });
      renderExportPubTable();
    });
    $('btnExpPubReset').addEventListener('click', function () {
      $('expPubYearStart').value = '';
      $('expPubYearEnd').value = '';
      $('expPubLang').value = 'all';
      $('expPubRole').value = 'all';
      $('expPubType').value = 'all';
      $('expPubSearch').value = '';
      state.expSelectedIndexing.clear();
      renderExportsWorkspace();
    });

    // 导出下载/复制按钮
    $('btnExpPubCsv').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      var headers = ['序号', '年份', '发表日期', '归档日期', '上传日期', '最近修改日期', '类型', '中文题名', '英文题名', '全部作者', '本人位次', '是否通信作者', '期刊/会议', '收录级别', '卷', '期', '页码', 'DOI', '基金标注', 'GB/T 7714 引文', 'APA 7 引文', 'PDF 链接'];
      var rows = list.map(function (p, i) {
        var authorsStr = (p.authors || []).map(function (a) {
          var n = p.paper_lang === 'en' ? (a.name_en || a.name_zh) : (a.name_zh || a.name_en);
          return n + (a.corresponding ? '*' : '');
        }).filter(Boolean).join(p.paper_lang === 'en' ? '; ' : '、');
        var venue = p.venue_zh && p.venue_en && p.venue_zh !== p.venue_en ? (p.venue_zh + ' / ' + p.venue_en) : (p.venue_zh || p.venue_en || '');
        var pdfUrl = p.pdf ? (/^https?:\/\//i.test(p.pdf) ? p.pdf : ('https://alexzyu.github.io' + p.pdf)) : '';
        return [
          i + 1, Cite.extractYear(p.published_date) || Cite.extractYear(p.date),
          p.published_date || p.date, p.date, p.uploaded_at || '', p.updated_at || '',
          Cite.PUB_TYPE_LABELS[p.pub_type] || p.pub_type,
          p.title_zh, p.title_en, authorsStr, Cite.computeAuthorRole(p.authors),
          Cite.isCorrespondingAuthor(p) ? '是' : '否', venue,
          (p.indexing || []).join('; '), p.volume, p.issue, p.pages, p.doi,
          (p.funding || []).join('; '),
          Cite.stripHtml(Cite.formatGbt7714(p)),
          Cite.stripHtml(Cite.formatApa7(p)),
          pdfUrl
        ];
      });
      downloadBlob('publications-report-' + todayStamp() + '.csv', Cite.buildCsv(headers, rows), 'text/csv;charset=utf-8');
      showToast('已下载 Excel 报奖清册（' + rows.length + ' 篇，含 UTF-8 BOM）');
    });

    $('btnExpPubGbt').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      var text = list.map(function (p, i) { return '[' + (i + 1) + '] ' + Cite.stripHtml(Cite.formatGbt7714(p)); }).join('\n');
      copyToClipboard(text, '已复制 ' + list.length + ' 条 GB/T 7714 编号清单');
    });

    $('btnExpPubApa').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      var text = list.map(function (p, i) { return (i + 1) + '. ' + Cite.stripHtml(Cite.formatApa7(p)); }).join('\n');
      copyToClipboard(text, '已复制 ' + list.length + ' 条 APA 7 编号清单');
    });

    $('btnExpPubBib').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      var bib = list.map(function (p) { return Cite.formatBibtex(p); }).join('\n\n') + '\n';
      downloadBlob('publications-orcid-' + todayStamp() + '.bib', bib, 'application/x-bibtex;charset=utf-8');
      showToast('已下载 ORCID / RG BibTeX（' + list.length + ' 篇）');
    });

    $('btnExpPubCopyBib').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      copyToClipboard(list.map(function (p) { return Cite.formatBibtex(p); }).join('\n\n'), '已复制 ' + list.length + ' 篇 BibTeX');
    });

    $('btnExpPubRis').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      var ris = list.map(function (p) { return Cite.formatRis(p); }).join('\r\n\r\n') + '\r\n';
      downloadBlob('publications-' + todayStamp() + '.ris', ris, 'application/x-research-info-systems;charset=utf-8');
      showToast('已下载 RIS（' + list.length + ' 篇）');
    });

    $('btnExpPubCsl').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      var csl = JSON.stringify(list.map(function (p) { return Cite.formatCsl(p); }), null, 2) + '\n';
      downloadBlob('publications-' + todayStamp() + '.csl.json', csl, 'application/json;charset=utf-8');
      showToast('已下载 CSL-JSON（' + list.length + ' 篇）');
    });

    // 奖项与报告导出
    ['expAwardYearStart', 'expAwardYearEnd', 'expAwardLevel'].forEach(function (id) { $(id).addEventListener('change', renderExportAwardTable); });
    $('expAwardSearch').addEventListener('input', renderExportAwardTable);
    $('btnExpAwardCsv').addEventListener('click', function () {
      var list = getFilteredExportAwards();
      var headers = ['序号', '获奖时间', '级别', '中文名称', '英文名称', '中文颁发机构', '英文颁发机构', '中文说明', '英文说明', '上传日期', '最近修改日期'];
      var rows = list.map(function (a, i) { return [i + 1, a.date, a.level, a.title_zh, a.title_en, a.issuer_zh, a.issuer_en, a.summary_zh, a.summary_en, a.uploaded_at || '', a.updated_at || '']; });
      downloadBlob('awards-report-' + todayStamp() + '.csv', Cite.buildCsv(headers, rows), 'text/csv;charset=utf-8');
      showToast('已下载奖项清册（' + rows.length + ' 项）');
    });
    $('btnExpAwardZh').addEventListener('click', function () {
      var list = getFilteredExportAwards();
      copyToClipboard(list.map(function (a, i) { return (i + 1) + '. ' + [a.title_zh, a.issuer_zh, a.date].filter(Boolean).join('，'); }).join('\n'), '已复制中文奖项清单');
    });
    $('btnExpAwardEn').addEventListener('click', function () {
      var list = getFilteredExportAwards();
      copyToClipboard(list.map(function (a, i) { return (i + 1) + '. ' + [a.title_en || a.title_zh, a.issuer_en, a.date].filter(Boolean).join(', '); }).join('\n'), '已复制英文奖项清单');
    });

    ['expTalkYearStart', 'expTalkYearEnd', 'expTalkCat'].forEach(function (id) { $(id).addEventListener('change', renderExportTalkTable); });
    $('expTalkSearch').addEventListener('input', renderExportTalkTable);
    $('btnExpTalkCsv').addEventListener('click', function () {
      var list = getFilteredExportTalks();
      var headers = ['序号', '日期', '类别', '中文标题', '英文标题', '中文活动', '英文活动', '中文地点', '英文地点', '上传日期', '最近修改日期'];
      var rows = list.map(function (t, i) { return [i + 1, t.date, TALK_CAT_LABELS[t.category] || t.category, t.title_zh, t.title_en, t.event_zh, t.event_en, t.location_zh, t.location_en, t.uploaded_at || '', t.updated_at || '']; });
      downloadBlob('talks-report-' + todayStamp() + '.csv', Cite.buildCsv(headers, rows), 'text/csv;charset=utf-8');
      showToast('已下载学术报告清册（' + rows.length + ' 条）');
    });
    $('btnExpTalkZh').addEventListener('click', function () {
      var list = getFilteredExportTalks();
      copyToClipboard(list.map(function (t, i) { return (i + 1) + '. [' + t.date + '] ' + t.title_zh + (t.location_zh ? '（' + t.location_zh + '）' : ''); }).join('\n'), '已复制中文报告清单');
    });
    $('btnExpTalkEn').addEventListener('click', function () {
      var list = getFilteredExportTalks();
      copyToClipboard(list.map(function (t, i) { return (i + 1) + '. [' + t.date + '] ' + (t.title_en || t.title_zh) + (t.location_en ? ' (' + t.location_en + ')' : ''); }).join('\n'), '已复制英文报告清单');
    });

    // 全局快捷键：Cmd/Ctrl + S 暂存，Esc 关闭弹窗/抽屉
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (state.drawer.open) {
          e.preventDefault();
          saveDrawerDraft();
        } else if (state.activeView === 'pages' && !$('appShell').hidden) {
          e.preventDefault();
          saveCurrentCorePage();
        }
      } else if (e.key === 'Escape') {
        if (!$('citeModal').hidden) $('citeModal').hidden = true;
        else if (!$('publishModal').hidden) $('publishModal').hidden = true;
        else if (state.drawer.open) closeDrawerShell();
      }
    });
  }

  function bootstrap() {
    bindGlobalEvents();
    var saved = GH.getSavedToken();
    if (saved) {
      loadFromGitHub(saved).catch(function () {
        GH.saveToken('');
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
