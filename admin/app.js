/* ============================================================================
 * Scholar Studio · 低认知负荷学术工作台主控逻辑（Swiss Minimalism）
 * ============================================================================ */
(function () {
  'use strict';

  var Cite = window.ScholarCitation;
  var GH = window.ScholarGitHub;

  var DRAFT_STORAGE_KEY = 'scholar_studio_draft_v1';
  var PRIVATE_DRAFT_KEY = 'scholar_studio_private_draft_v1';

  var INDEXING_PRESETS = [
    'SSCI Q1', 'SCIE Q1', 'SSCI Q2', 'SSCI', 'SCIE',
    'CSSCI', 'CSSCI扩展版', '北大核心', 'EI', 'CCF-A', 'CCF-B',
    '国际会议', '国内会议', '预印本', '专著/章节'
  ];

  var INLINE_INDEXING_QUICK = ['SSCI Q1', 'CSSCI', '国际会议', 'SCIE Q1'];

  var FUNDING_CATALOG = [
    { code: '24&ZD323', label: '24&ZD323 · 国社科重大', full: '国家社会科学基金重大项目(24&ZD323)' },
    { code: 'KYCX25_0130', label: 'KYCX25_0130 · 江苏创新', full: '江苏省研究生科研与实践创新计划项目(KYCX25_0130)' },
    { code: '202430059', label: '202430059 · 南大引领', full: '南京大学中国特色哲学社会科学自主知识体系建构“引领工程”重大研究专项(202430059)' },
    { code: '19ZDA346', label: '19ZDA346 · 国社科重大', full: '国家社会科学基金重大项目(19ZDA346)' },
    { code: '26CXJH0170', label: '26CXJH0170 · 江苏创新', full: '江苏省研究生科研与实践创新计划项目(26CXJH0170)' },
    { code: '26CXJH0169', label: '26CXJH0169 · 江苏创新', full: '江苏省研究生科研与实践创新计划项目(26CXJH0169)' },
    { code: '24&ZD182', label: '24&ZD182 · 国社科重大', full: '国家社会科学基金重大项目(24&ZD182)' },
    { code: '20XTQ008', label: '20XTQ008 · 国社科西部', full: '国家社会科学基金西部项目(20XTQ008)' },
    { code: 'SCU10015', label: 'SCU10015 · 川大教改', full: '四川大学高等教育教学改革工程(第十期)研究项目(SCU10015)' }
  ];

  var FUNDING_BY_CODE = {};
  FUNDING_CATALOG.forEach(function (item, idx) {
    FUNDING_BY_CODE[item.code.toUpperCase()] = Object.assign({ presetOrder: idx }, item);
  });

  var INLINE_FUNDING_QUICK = ['24&ZD323', 'KYCX25_0130', '26CXJH0170'];

  function extractFundingKey(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    // 匹配末尾中/英文括号内含数字的项目编号（避免误匹配 “(第十期)” 等中文说明）
    var parenMatch = s.match(/[（(]\s*([A-Za-z0-9&_/-]{4,})\s*[)）]\s*$/);
    if (parenMatch && /\d/.test(parenMatch[1])) {
      return parenMatch[1].toUpperCase();
    }
    // 纯编号输入（如 24&ZD323 / KYCX25_0130 / 202430059）
    if (/^[A-Za-z0-9&_/-]{4,}$/.test(s) && /\d/.test(s)) {
      return s.toUpperCase();
    }
    return s.replace(/\s+/g, ' ');
  }

  function resolveFundingEntry(raw) {
    var clean = String(raw == null ? '' : raw).trim().replace(/\s+/g, ' ');
    if (!clean) return null;
    var key = extractFundingKey(clean);
    var known = FUNDING_BY_CODE[key];
    if (known) {
      return { key: known.code.toUpperCase(), label: known.label, full: known.full };
    }
    var shortLabel = clean;
    var parenMatch = clean.match(/^(.*?)[（(]\s*([A-Za-z0-9&_/-]{4,})\s*[)）]\s*$/);
    if (parenMatch && /\d/.test(parenMatch[2])) {
      var prefix = parenMatch[1].trim();
      shortLabel = parenMatch[2] + (prefix ? (' · ' + (prefix.length > 6 ? prefix.slice(0, 6) : prefix)) : '');
    } else if (clean.length > 16) {
      shortLabel = clean.slice(0, 15) + '…';
    }
    return { key: key, label: shortLabel, full: clean };
  }

  function dedupeFundingList(arr) {
    if (!Array.isArray(arr)) return [];
    var seen = new Set();
    var out = [];
    arr.forEach(function (raw) {
      var entry = resolveFundingEntry(raw);
      if (!entry || seen.has(entry.key)) return;
      seen.add(entry.key);
      out.push(entry.full);
    });
    return out;
  }

  function dedupeIndexingList(arr) {
    if (!Array.isArray(arr)) return [];
    var seen = new Set();
    var out = [];
    arr.forEach(function (raw) {
      var clean = String(raw == null ? '' : raw).trim();
      if (!clean) return;
      var k = clean.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(clean);
    });
    return out;
  }

  function buildFundingCatalogOptions(currentFunding) {
    var freq = {};
    var pool = {};
    var orderCounter = 0;

    function register(raw, increment) {
      var entry = resolveFundingEntry(raw);
      if (!entry) return;
      if (!pool[entry.key]) {
        pool[entry.key] = {
          key: entry.key,
          label: entry.label,
          full: entry.full,
          order: FUNDING_BY_CODE[entry.key] ? FUNDING_BY_CODE[entry.key].presetOrder : (1000 + orderCounter++)
        };
      }
      if (increment) {
        freq[entry.key] = (freq[entry.key] || 0) + 1;
      }
    }

    FUNDING_CATALOG.forEach(function (item) { register(item.full, false); });
    state.data.publications.forEach(function (pub) {
      (pub.funding || []).forEach(function (f) { register(f, true); });
    });
    (currentFunding || []).forEach(function (f) { register(f, false); });

    return Object.keys(pool).map(function (k) {
      return Object.assign({ count: freq[k] || 0 }, pool[k]);
    }).sort(function (a, b) {
      return (b.count - a.count) || (a.order - b.order);
    });
  }

  function buildIndexingCatalogOptions(currentIndexing) {
    var seen = {};
    var list = [];
    function add(raw) {
      var clean = String(raw == null ? '' : raw).trim();
      if (!clean) return;
      var k = clean.toLowerCase();
      if (seen[k]) return;
      seen[k] = clean;
      list.push(clean);
    }
    INDEXING_PRESETS.forEach(add);
    state.data.publications.forEach(function (pub) {
      (pub.indexing || []).forEach(add);
    });
    (currentIndexing || []).forEach(add);
    return list;
  }

  var TALK_CAT_LABELS = {
    talk: '学术报告',
    teaching: '讲座与教学',
    conference: '会议交流'
  };

  var VIEW_TITLES = {
    overview: '科研全景概览',
    bibliometrics: '文献计量分析',
    health: '元数据体检',
    publications: '论文库',
    awards: '奖项库',
    talks: '学术报告与会议',
    pages: '双语页面文稿',
    exports: '报奖与导出',
    submissions: '投稿追踪（私密库）'
  };

  var CORE_PAGE_SLUGS = ['about', 'cv', 'research'];

  // 统一 1.5px stroke Lucide 风格内联 SVG（彻底零 Emoji）
  function svgIcon(paths, cls) {
    return '<svg class="icon ' + (cls || 'icon-sm') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  }

  var ICONS = {
    check: svgIcon('<polyline points="20 6 9 17 4 12"/>'),
    copy: svgIcon('<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    edit: svgIcon('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'),
    trash: svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
    upload: svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>'),
    search: svgIcon('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
    sparkles: svgIcon('<path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z"/>'),
    star: svgIcon('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'),
    up: svgIcon('<polyline points="18 15 12 9 6 15"/>'),
    down: svgIcon('<polyline points="6 9 12 15 18 9"/>'),
    x: svgIcon('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    file: svgIcon('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>'),
    paperclip: svgIcon('<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>'),
    external: svgIcon('<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'),
    plus: svgIcon('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    arrowRight: svgIcon('<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>')
  };

  var state = {
    mode: 'guest', // 'github' | 'readonly'
    token: '',
    user: null,
    activeView: 'overview',
    healthMissingFilter: 'all', // 'all' | 'missing_doi' | ...
    trendMode: 'tier', // 'tier' | 'lang' | 'role'
    venueMode: 'indexing', // 'indexing' | 'venues'
    collabMode: 'coauthors', // 'coauthors' | 'funding'
    kwLang: 'zh', // 'zh' | 'en'
    bib: {
      tab: 'theme', // 'theme' | 'collab' | 'strategy' | 'synergy'
      yearStart: '',
      yearEnd: '',
      scope: 'all', // 'all' | 'formal' | 'exclude_preprint'
      dateField: 'published_date', // 'published_date' | 'date'
      useSynonyms: true,
      kwLang: 'zh',
      minKwFreq: 1,
      egoMode: 'with_ego' // 'with_ego' | 'alter_only'
    },
    pubStatusSeg: 'all', // 'all' | 'any_missing' | 'clean'
    activeTalkCat: 'all',
    activeCorePage: 'about',
    corePageMode: 'edit',
    activeExportTab: 'publications',
    activeExportPreset: '',
    expSelectedIndexing: new Set(),

    baseline: {
      publications: [],
      awards: [],
      talks: [],
      pages: {}
    },

    data: {
      publications: [],
      awards: [],
      talks: [],
      pages: {}
    },

    dirtyFiles: new Set(),
    pendingUploads: [],

    // 独立私有仓库投稿追踪状态（与公开站 dirtyFiles 物理隔离）
    privateDirty: false,
    privateSub: {
      loaded: false,
      loading: false,
      localPreview: false,
      exists: false,
      isPrivate: true,
      branch: '',
      sha: '',
      repoUrl: '',
      error: '',
      list: [],
      tab: 'manuscripts', // 'manuscripts' | 'list' | 'venues'
      listStatus: 'all'
    },

    drawer: {
      open: false,
      kind: null, // 'publication' | 'award' | 'talk'
      index: -1,
      draft: null,
      onlyMissing: false,
      previewTab: 'cite', // 'cite' | 'bibtex'
      navList: [] // 论文连续补录时的索引序列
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
    }, 2400);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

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
      indexing: dedupeIndexingList(p.indexing),
      funding: dedupeFundingList(p.funding),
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
      // 超出配额时保留在内存中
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
    } catch (e) {}
  }

  function markDirty(filePath) {
    state.dirtyFiles.add(filePath);
    saveLocalDraft();
    updateTopbarStatus();
  }

  var PDF_STOPWORDS = new Set([
    'a', 'an', 'the', 'of', 'in', 'on', 'for', 'and', 'or', 'to', 'with',
    'based', 'study', 'research', 'analysis', 'from', 'by', 'as', 'into',
    'its', 'their', 'using', 'via', 'under', 'between', 'over', 'towards',
    'toward', 'perspective', 'does', 'do', 'can', 'how', 'when', 'what',
    'within', 'among', 'through', 'about', 'case', 'not', 'come', 'doesnt'
  ]);

  function extractBasenameLower(pathStr) {
    var s = String(pathStr || '').trim();
    if (!s) return '';
    var parts = s.split('/');
    return parts[parts.length - 1].toLowerCase();
  }

  function sanitizeAsciiSlug(raw) {
    return String(raw == null ? '' : raw)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-{2,}/g, '-');
  }

  function extractFirstAuthorSurname(pub) {
    var authors = Array.isArray(pub && pub.authors) ? pub.authors : [];
    var first = authors[0];
    var rawEn = '';
    if (typeof first === 'string') rawEn = first;
    else if (first && typeof first === 'object') rawEn = first.name_en || first.name || '';
    rawEn = String(rawEn || '').replace(/\*+$/, '').trim();
    if (!rawEn) return 'zhu';

    var family = '';
    if (Cite && typeof Cite.splitEnglishName === 'function') {
      family = Cite.splitEnglishName(rawEn).family;
    } else if (rawEn.indexOf(',') !== -1) {
      family = rawEn.split(',')[0].trim();
    } else {
      var toks = rawEn.split(/\s+/).filter(Boolean);
      family = toks.length ? toks[toks.length - 1] : '';
    }
    var clean = sanitizeAsciiSlug(family).replace(/-/g, '');
    return clean || 'zhu';
  }

  /**
   * 确定性生成纯小写 ASCII 语义标准 PDF 文件名：
   * {year}-{firstAuthorSurname}-{titleKeywords}.pdf（仅 [a-z0-9-] + .pdf，总长 ≤ 60 字符，自动避让重名）
   */
  function buildStandardPdfFilename(pub, allPubs, pendingUploads) {
    var MAX_TOTAL = 60;
    var EXT = '.pdf';
    var maxStemLen = MAX_TOTAL - EXT.length; // 56

    var year = (Cite && Cite.extractYear(pub && pub.published_date))
      || (Cite && Cite.extractYear(pub && pub.date))
      || String(new Date().getFullYear());
    var surname = extractFirstAuthorSurname(pub);
    var titleEn = String((pub && pub.title_en) || '').trim();

    var stem = '';
    if (titleEn) {
      var rawWords = titleEn
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      var keywords = [];
      for (var i = 0; i < rawWords.length; i++) {
        var w = rawWords[i];
        if (w.length < 2 || PDF_STOPWORDS.has(w)) continue;
        if (keywords.indexOf(w) === -1) keywords.push(w);
        if (keywords.length >= 5) break;
      }
      if (keywords.length === 0) {
        keywords = rawWords.filter(function (w) { return w.length >= 2; }).slice(0, 4);
      }

      var prefix = year + '-' + surname;
      if (keywords.length > 0) {
        var chosen = [];
        for (var j = 0; j < keywords.length; j++) {
          var nextStem = prefix + '-' + chosen.concat([keywords[j]]).join('-');
          if (nextStem.length <= maxStemLen) {
            chosen.push(keywords[j]);
          } else if (chosen.length === 0) {
            var remain = Math.max(4, maxStemLen - prefix.length - 1);
            chosen.push(keywords[j].slice(0, remain));
            break;
          } else {
            break;
          }
        }
        stem = prefix + '-' + chosen.join('-');
      }
    }

    if (!stem) {
      var fallbackSlug = sanitizeAsciiSlug((pub && pub.slug) || '') || 'paper';
      stem = fallbackSlug.slice(0, maxStemLen).replace(/-+$/, '') || 'paper';
    }

    stem = sanitizeAsciiSlug(stem).slice(0, maxStemLen).replace(/-+$/, '') || 'paper';

    // 收集除当前论文外已占用的 PDF 文件名（含已有论文库与待上传队列）
    var taken = new Set();
    var curSlug = pub && pub.slug ? String(pub.slug) : '';
    var curOwnPdf = extractBasenameLower(pub && pub.pdf);

    (Array.isArray(allPubs) ? allPubs : []).forEach(function (other) {
      if (!other || other === pub) return;
      if (curSlug && other.slug && String(other.slug) === curSlug) return;
      var bn = extractBasenameLower(other.pdf);
      if (bn) taken.add(bn);
    });

    (Array.isArray(pendingUploads) ? pendingUploads : []).forEach(function (u) {
      var bn = extractBasenameLower((u && (u.filename || u.path)) || '');
      if (bn && bn !== curOwnPdf) taken.add(bn);
    });

    var candidate = stem + EXT;
    if (!taken.has(candidate)) return candidate;

    var seq = 2;
    while (seq < 999) {
      var suffix = '-' + seq;
      var trimmedStem = stem.slice(0, maxStemLen - suffix.length).replace(/-+$/, '') || 'paper';
      candidate = trimmedStem + suffix + EXT;
      if (!taken.has(candidate)) return candidate;
      seq += 1;
    }
    return stem.slice(0, maxStemLen - 5) + '-' + Date.now().toString().slice(-4) + EXT;
  }

  function queuePdfFile(file, pubObj, onDone) {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) {
      showToast('请选择 .pdf 格式文件');
      return;
    }
    var stdFilename = buildStandardPdfFilename(pubObj, state.data.publications, state.pendingUploads);
    var reader = new FileReader();
    reader.onload = function () {
      var dataUrl = String(reader.result || '');
      var b64 = dataUrl.indexOf(',') !== -1 ? dataUrl.split(',')[1] : dataUrl;
      var repoPath = 'files/publications/' + stdFilename;
      var publicPath = '/' + repoPath;
      // 若同一篇论文之前已排过一个未发布的临时 PDF，替换之避免冗余上传
      var prevPath = pubObj && pubObj.pdf ? String(pubObj.pdf).replace(/^\//, '') : '';
      state.pendingUploads = state.pendingUploads.filter(function (u) {
        return u.path !== repoPath && (!prevPath || u.path !== prevPath);
      });
      state.pendingUploads.push({
        path: repoPath,
        filename: stdFilename,
        size: file.size,
        base64: b64
      });
      pubObj.pdf = publicPath;
      var today = todayIso();
      if (!pubObj.uploaded_at) pubObj.uploaded_at = today;
      pubObj.updated_at = today;
      markDirty('_data/publications.yml');
      if (typeof onDone === 'function') onDone(publicPath, stdFilename, file);
    };
    reader.readAsDataURL(file);
  }

  function discardAllDrafts() {
    state.data = deepClone(state.baseline);
    state.dirtyFiles.clear();
    state.pendingUploads = [];
    try { window.localStorage.removeItem(DRAFT_STORAGE_KEY); } catch (e) {}
    updateTopbarStatus();
    renderAllViews();
    showToast('已放弃全部本地草稿，恢复至仓库状态');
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
      $('userMode').textContent = 'GitHub 已连接';
      $('readonlyPill').hidden = true;
      $('corePageReadonlyNotice').hidden = true;
    } else {
      $('userAvatar').textContent = '预';
      $('userName').textContent = '只读预览模式';
      $('userMode').textContent = '读取 exports.json';
      $('readonlyPill').hidden = false;
      $('corePageReadonlyNotice').hidden = false;
    }
  }

  function updateTopbarStatus() {
    var totalPending = state.dirtyFiles.size + state.pendingUploads.length;
    var dirtyPill = $('btnDirtySummary');
    var discardBtn = $('btnDiscardDraft');
    var pubBtn = $('btnPublish');
    var pubLabel = $('btnPublishLabel');

    if (totalPending > 0) {
      dirtyPill.hidden = false;
      discardBtn.hidden = false;
      $('dirtyCountText').textContent = totalPending + ' 处待发布';
    } else {
      dirtyPill.hidden = true;
      discardBtn.hidden = true;
    }

    pubBtn.disabled = (totalPending === 0);
    if (pubLabel) {
      pubLabel.textContent = state.mode === 'github'
        ? (totalPending > 0 ? ('发布上线（' + totalPending + '）') : '发布上线')
        : '登录并发布';
    }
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
      // 静默同步独立私有投稿仓库，不阻断公开站工作台
      loadPrivateSubmissions(true);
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
        showToast('已加载只读预览数据（' + pubs.length + ' 篇论文）');
      });
  }

  /* ==================== 视图切换与总渲染 ==================== */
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
    else if (viewName === 'bibliometrics') renderBibliometricsView();
    else if (viewName === 'health') renderHealthView();
    else if (viewName === 'publications') renderPublicationList();
    else if (viewName === 'awards') renderAwardList();
    else if (viewName === 'talks') renderTalkList();
    else if (viewName === 'pages') renderCorePageEditor();
    else if (viewName === 'exports') renderExportsWorkspace();
    else if (viewName === 'submissions') {
      if (state.mode === 'github' && !state.privateSub.loaded && !state.privateSub.loading) {
        loadPrivateSubmissions(false);
      } else {
        renderSubmissionsView();
      }
    }
  }

  function renderAllViews() {
    updateSidebarBadges();
    populatePubListFilters();
    populateBibYearOptions();
    renderOverview();
    if (state.activeView === 'bibliometrics') renderBibliometricsView();
    if (state.activeView === 'submissions') renderSubmissionsView();
    renderHealthView();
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

    var missEl = $('navMissingCount');
    if (totalMissing === 0) {
      missEl.className = 'nav-badge nav-badge-green';
      missEl.innerHTML = ICONS.check;
      missEl.setAttribute('title', '全库元数据已 100% 完整');
    } else {
      missEl.className = 'nav-badge nav-badge-amber';
      missEl.textContent = String(totalMissing);
      missEl.setAttribute('title', totalMissing + ' 项元数据待补全');
    }
    $('navPubCount').textContent = String(state.data.publications.length);
    $('navAwardCount').textContent = String(state.data.awards.length);
    $('navTalkCount').textContent = String(state.data.talks.length);
    updateSubActiveBadge();
  }

  /* ==================== 科研分析聚合与下钻辅助 ==================== */
  function getPubYear(pub) {
    return (Cite.extractYear(pub && pub.published_date) || Cite.extractYear(pub && pub.date) || '');
  }

  function isQ1Paper(pub) {
    return (pub.indexing || []).some(function (t) {
      return /^(SSCI|SCIE)\s*Q1$/i.test(String(t || '').trim());
    });
  }

  function isIntlCorePaper(pub) {
    return (pub.indexing || []).some(function (t) {
      return /^(SSCI|SCIE)\b/i.test(String(t || '').trim());
    });
  }

  function isCssciPaper(pub, includeExt) {
    return (pub.indexing || []).some(function (t) {
      var s = String(t || '').trim();
      return includeExt ? /^CSSCI/i.test(s) : s.toUpperCase() === 'CSSCI';
    });
  }

  function classifyIndexingTier(pub) {
    if (isIntlCorePaper(pub)) return 'intl_core';
    if (isCssciPaper(pub, true)) return 'cn_core';
    return 'other';
  }

  function classifyAuthorRoleBucket(pub) {
    var isFirst = Cite.isFirstAuthor(pub);
    var isCorr = Cite.isCorrespondingAuthor(pub);
    if (isFirst && isCorr) return 'first_and_corr';
    if (isFirst) return 'first_only';
    if (isCorr) return 'corr_only';
    return 'coauthor';
  }

  function normalizeSortDate(raw) {
    var s = String(raw || '').trim();
    var m = s.match(/^(\d{4})(?:[-./](\d{1,2}))?(?:[-./](\d{1,2}))?/);
    if (!m) return '0000-00-00';
    return m[1] + '-' + String(m[2] || '00').padStart(2, '0') + '-' + String(m[3] || '00').padStart(2, '0');
  }

  function computeHealthSnapshot() {
    var pubs = state.data.publications;
    var awards = state.data.awards;
    var talks = state.data.talks;

    var pubChecks = ['missing_doi', 'missing_vol_issue', 'missing_pages', 'missing_pdf', 'missing_indexing', 'missing_funding', 'missing_tldr', 'missing_keywords'];
    var pubCounts = {};
    pubChecks.forEach(function (k) { pubCounts[k] = 0; });

    var pubMissingTotal = 0;
    var awardMissingTotal = 0;
    var talkMissingTotal = 0;

    var pubItems = pubs.map(function (p, idx) {
      var m = Cite.computeMissingFields(p, 'publication');
      m.forEach(function (k) { pubCounts[k] = (pubCounts[k] || 0) + 1; });
      pubMissingTotal += m.length;
      return { pub: p, idx: idx, missing: m };
    });

    var awardItems = awards.map(function (a, idx) {
      var m = Cite.computeMissingFields(a, 'award');
      awardMissingTotal += m.length;
      return { award: a, idx: idx, missing: m };
    });

    var talkItems = talks.map(function (t, idx) {
      var m = Cite.computeMissingFields(t, 'talk');
      talkMissingTotal += m.length;
      return { talk: t, idx: idx, missing: m };
    });

    var pubSlots = pubs.length * 8;
    var awardSlots = awards.length * 4;
    var talkSlots = talks.length * 3;
    var totalSlots = pubSlots + awardSlots + talkSlots;
    var missingSlots = pubMissingTotal + awardMissingTotal + talkMissingTotal;

    function pct(slots, miss) {
      return slots > 0 ? Math.round(((slots - miss) / slots) * 100) : 100;
    }

    return {
      pubChecks: pubChecks,
      pubCounts: pubCounts,
      pubItems: pubItems,
      awardItems: awardItems,
      talkItems: talkItems,
      pubMissingTotal: pubMissingTotal,
      awardMissingTotal: awardMissingTotal,
      talkMissingTotal: talkMissingTotal,
      totalSlots: totalSlots,
      missingSlots: missingSlots,
      completeness: pct(totalSlots, missingSlots),
      pubPct: pct(pubSlots, pubMissingTotal),
      awardPct: pct(awardSlots, awardMissingTotal),
      talkPct: pct(talkSlots, talkMissingTotal)
    };
  }

  function drillToPublications(opts) {
    var o = opts || {};
    populatePubListFilters();
    $('pubListSearch').value = o.search != null ? String(o.search) : '';
    $('pubListYear').value = o.year != null ? String(o.year) : '';
    $('pubListIndexing').value = o.indexing != null ? String(o.indexing) : '';
    $('pubListRole').value = o.role != null ? String(o.role) : '';
    $('pubListMissing').value = o.missing != null ? String(o.missing) : '';
    state.pubStatusSeg = o.statusSeg || 'all';
    $('pubStatusSeg').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.seg === state.pubStatusSeg);
    });
    switchView('publications');
    if (o.toast) showToast(o.toast);
  }

  function computeCoauthorStats(pubs) {
    function normEn(s) {
      return String(s || '').replace(/\*+$/, '').trim().toLowerCase().replace(/\s+/g, ' ');
    }
    function isSelfAuthor(a) {
      if (!a) return true;
      if (a.is_self) return true;
      var zh = String(a.name_zh || '').replace(/\s+/g, '');
      var en = normEn(a.name_en);
      return zh === '朱禹' || en === 'yu zhu' || en === 'zhu yu' || en === 'zhu, yu' || en === 'y. zhu';
    }

    var enToZh = {};
    pubs.forEach(function (p) {
      (p.authors || []).forEach(function (a) {
        if (isSelfAuthor(a)) return;
        var zh = String(a.name_zh || '').replace(/\*+$/, '').trim();
        var en = normEn(a.name_en);
        if (zh && en && !enToZh[en]) enToZh[en] = zh;
      });
    });

    var map = {};
    pubs.forEach(function (p) {
      var seenInPaper = new Set();
      (p.authors || []).forEach(function (a) {
        if (isSelfAuthor(a)) return;
        var zh = String(a.name_zh || '').replace(/\*+$/, '').trim();
        var enRaw = String(a.name_en || '').replace(/\*+$/, '').trim();
        var enKey = normEn(enRaw);
        var resolvedZh = zh || (enKey && enToZh[enKey]) || '';
        var key = resolvedZh ? ('zh:' + resolvedZh) : (enKey ? ('en:' + enKey) : '');
        if (!key || seenInPaper.has(key)) return;
        seenInPaper.add(key);

        if (!map[key]) {
          map[key] = {
            label: resolvedZh || enRaw,
            sub: (resolvedZh && enRaw && resolvedZh !== enRaw) ? enRaw : '',
            search: resolvedZh || enRaw,
            count: 0
          };
        }
        map[key].count += 1;
      });
    });

    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      return (b.count - a.count) || a.label.localeCompare(b.label, 'zh-CN');
    });
  }

  function computeFundingStats(pubs) {
    var map = {};
    pubs.forEach(function (p) {
      var seenInPaper = new Set();
      (p.funding || []).forEach(function (raw) {
        var entry = resolveFundingEntry(raw);
        if (!entry || seenInPaper.has(entry.key)) return;
        seenInPaper.add(entry.key);
        if (!map[entry.key]) {
          map[entry.key] = {
            key: entry.key,
            label: entry.label,
            full: entry.full,
            count: 0
          };
        }
        map[entry.key].count += 1;
      });
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      return (b.count - a.count) || a.label.localeCompare(b.label);
    });
  }

  function computeKeywordStats(pubs, lang) {
    var field = lang === 'en' ? 'keywords_en' : 'keywords_zh';
    var map = {};
    pubs.forEach(function (p) {
      var seen = new Set();
      (p[field] || []).forEach(function (raw) {
        var clean = String(raw || '').trim();
        if (!clean) return;
        var key = lang === 'en' ? clean.toLowerCase() : clean;
        if (seen.has(key)) return;
        seen.add(key);
        if (!map[key]) {
          map[key] = { key: key, label: clean, count: 0, forms: {} };
        }
        map[key].count += 1;
        map[key].forms[clean] = (map[key].forms[clean] || 0) + 1;
      });
    });
    return Object.keys(map).map(function (k) {
      var item = map[k];
      var bestForm = Object.keys(item.forms).sort(function (a, b) {
        return (item.forms[b] - item.forms[a]) || a.localeCompare(b);
      })[0] || item.label;
      return { label: bestForm, count: item.count };
    }).sort(function (a, b) {
      return (b.count - a.count) || a.label.localeCompare(b.label, lang === 'en' ? 'en' : 'zh-CN');
    }).slice(0, 20);
  }

  function renderSummaryBanner(elId, payload, fallbackTag) {
    var el = $(elId);
    if (!el) return;
    if (!payload) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    var headline = '';
    var summary = '';
    var highlights = [];
    if (typeof payload === 'string') {
      summary = payload.trim();
    } else if (typeof payload === 'object') {
      headline = String(payload.headline || payload.title || '').trim();
      summary = String(payload.summary || payload.text || '').trim();
      var rawHi = payload.highlights || payload.tags || [];
      if (Array.isArray(rawHi)) {
        highlights = rawHi.map(function (x) { return String(x == null ? '' : x).trim(); }).filter(Boolean);
      }
    }
    if (!headline && !summary && !highlights.length) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.innerHTML =
      '<div class="summary-banner-head">' +
        '<span class="summary-banner-tag">' + escapeHtml(fallbackTag || '当前情况总结') + '</span>' +
        (headline ? '<span>' + escapeHtml(headline) + '</span>' : '') +
      '</div>' +
      (summary ? '<p class="summary-banner-text">' + escapeHtml(summary) + '</p>' : '') +
      (highlights.length
        ? '<div class="summary-banner-chips">' + highlights.map(function (h) {
            return '<span class="summary-banner-chip">' + escapeHtml(h) + '</span>';
          }).join('') + '</div>'
        : '');
  }

  /* ==================== 1. 科研全景概览（纯原生 SVG 可视化） ==================== */
  function renderOverview() {
    var pubs = state.data.publications;
    var awards = state.data.awards;
    var talks = state.data.talks;
    var health = computeHealthSnapshot();

    var yearsNum = pubs.map(function (p) { return parseInt(getPubYear(p), 10); }).filter(function (y) { return !isNaN(y) && y > 1900; });
    var minYear = yearsNum.length ? Math.min.apply(null, yearsNum) : new Date().getFullYear();
    var maxYear = yearsNum.length ? Math.max.apply(null, yearsNum) : minYear;

    $('overviewSubtitle').textContent = (yearsNum.length ? (minYear + ' – ' + maxYear + ' ') : '') +
      '学术成果全景 · 共 ' + pubs.length + ' 篇论文 · ' + awards.length + ' 项获奖 · ' + talks.length + ' 次学术交流';

    var Bib = window.ScholarBibliometrics;
    if (Bib && typeof Bib.buildOverviewSummary === 'function') {
      renderSummaryBanner('overviewSummaryBanner', Bib.buildOverviewSummary(pubs, awards, talks), '当前情况总结');
    } else {
      renderSummaryBanner('overviewSummaryBanner', null);
    }

    renderOverviewKpis(pubs, awards, talks, health);
    renderOverviewTrendChart(pubs, awards, talks, yearsNum, minYear, maxYear);
    renderOverviewRoleDonut(pubs);
    renderOverviewVenuePanel(pubs);
    renderOverviewCollabPanel(pubs);
    renderOverviewKeywords(pubs);
    renderOverviewTimeline(pubs, awards, talks);
  }

  function renderOverviewKpis(pubs, awards, talks, health) {
    var totalPubs = pubs.length;
    var firstCount = pubs.filter(Cite.isFirstAuthor).length;
    var corrCount = pubs.filter(Cite.isCorrespondingAuthor).length;
    var enCount = pubs.filter(function (p) { return p.paper_lang === 'en'; }).length;
    var zhCount = totalPubs - enCount;
    var enPct = totalPubs > 0 ? Math.round((enCount / totalPubs) * 100) : 0;
    var zhPct = totalPubs > 0 ? (100 - enPct) : 0;

    // 按篇去重统计国际 1 区期刊（同一篇同时含 SSCI Q1 与 SCIE Q1 仅计 1 篇）
    var q1Count = pubs.filter(isQ1Paper).length;
    var cssciCount = pubs.filter(function (p) { return isCssciPaper(p, false); }).length;
    var intlConfCount = pubs.filter(function (p) { return (p.indexing || []).indexOf('国际会议') !== -1; }).length;
    var q1BarPct = totalPubs > 0 ? Math.round((q1Count / totalPubs) * 100) : 0;
    var cssciBarPct = totalPubs > 0 ? Math.round((cssciCount / totalPubs) * 100) : 0;
    var confBarPct = totalPubs > 0 ? Math.round((intlConfCount / totalPubs) * 100) : 0;
    var otherBarPct = Math.max(0, 100 - q1BarPct - cssciBarPct - confBarPct);

    var nationalAwards = awards.filter(function (a) { return a.level === '国家级'; }).length;
    var intlAwards = awards.filter(function (a) { return a.level === '国际/学会'; }).length;
    var schoolAwards = awards.filter(function (a) { return a.level === '校级'; }).length;
    var otherAwards = Math.max(0, awards.length - nationalAwards - intlAwards - schoolAwards);
    var awTotal = awards.length || 1;
    var awNatPct = Math.round((nationalAwards / awTotal) * 100);
    var awIntlPct = Math.round((intlAwards / awTotal) * 100);
    var awSchPct = Math.max(0, 100 - awNatPct - awIntlPct);

    var pdfCount = pubs.filter(function (p) { return !!(p.pdf && String(p.pdf).trim()); }).length;
    var pdfPct = totalPubs > 0 ? Math.round((pdfCount / totalPubs) * 100) : 100;
    var healthTagCls = health.missingSlots === 0 ? 'kpi-card-tag kpi-card-tag-green' : 'kpi-card-tag kpi-card-tag-amber';
    var healthTagText = health.missingSlots === 0 ? '100% 就绪' : ('待补 ' + health.missingSlots + ' 项');
    var healthBarColor = health.missingSlots === 0 ? 'var(--accent-green)' : 'var(--primary)';

    var el = $('overviewKpiGrid');
    el.innerHTML =
      /* KPI 1: 发表与录用论文 */
      '<div class="kpi-card kpi-card-clickable" role="button" tabindex="0" data-kpi-act="pubs">' +
        '<div class="kpi-card-top">' +
          '<span class="kpi-card-label">发表与录用论文</span>' +
          '<span class="kpi-card-tag">全部成果</span>' +
        '</div>' +
        '<div class="kpi-card-val-row">' +
          '<span class="kpi-card-val">' + totalPubs + '</span>' +
          '<span class="kpi-card-unit">篇</span>' +
          '<span class="kpi-card-subval">一作 ' + firstCount + ' · 通信 ' + corrCount + '</span>' +
        '</div>' +
        '<div class="kpi-mini-bar" aria-hidden="true">' +
          '<div class="kpi-mini-seg" style="width:' + enPct + '%;background:var(--primary);"></div>' +
          '<div class="kpi-mini-seg" style="width:' + zhPct + '%;background:var(--brand-cyan);"></div>' +
        '</div>' +
        '<div class="kpi-mini-foot"><span>英文 ' + enCount + ' 篇（' + enPct + '%）</span><span>中文 ' + zhCount + ' 篇（' + zhPct + '%）</span></div>' +
      '</div>' +

      /* KPI 2: 高水平核心收录 */
      '<div class="kpi-card kpi-card-clickable" role="button" tabindex="0" data-kpi-act="q1">' +
        '<div class="kpi-card-top">' +
          '<span class="kpi-card-label">高水平核心收录</span>' +
          '<span class="kpi-card-tag">SSCI / SCIE 1区</span>' +
        '</div>' +
        '<div class="kpi-card-val-row">' +
          '<span class="kpi-card-val">' + q1Count + '</span>' +
          '<span class="kpi-card-unit">篇（按篇去重）</span>' +
        '</div>' +
        '<div class="kpi-card-sub">CSSCI ' + cssciCount + ' 篇 · 国际会议 ' + intlConfCount + ' 篇</div>' +
        '<div class="kpi-mini-bar" aria-hidden="true">' +
          '<div class="kpi-mini-seg" style="width:' + q1BarPct + '%;background:var(--primary);"></div>' +
          '<div class="kpi-mini-seg" style="width:' + cssciBarPct + '%;background:var(--brand-cyan);"></div>' +
          '<div class="kpi-mini-seg" style="width:' + confBarPct + '%;background:#64748B;"></div>' +
          '<div class="kpi-mini-seg" style="width:' + otherBarPct + '%;background:#CBD5E1;"></div>' +
        '</div>' +
      '</div>' +

      /* KPI 3: 奖项与学术交流 */
      '<div class="kpi-card kpi-card-clickable" role="button" tabindex="0" data-kpi-act="awards">' +
        '<div class="kpi-card-top">' +
          '<span class="kpi-card-label">奖项与学术交流</span>' +
          '<span class="kpi-card-tag">' + talks.length + ' 次报告/参会</span>' +
        '</div>' +
        '<div class="kpi-card-val-row">' +
          '<span class="kpi-card-val">' + awards.length + '</span>' +
          '<span class="kpi-card-unit">项获奖</span>' +
        '</div>' +
        '<div class="kpi-card-sub">国家级 ' + nationalAwards + ' · 国际/学会 ' + intlAwards + ' · 校级 ' + schoolAwards + (otherAwards > 0 ? (' · 其他 ' + otherAwards) : '') + '</div>' +
        '<div class="kpi-mini-bar" aria-hidden="true">' +
          '<div class="kpi-mini-seg" style="width:' + awNatPct + '%;background:var(--primary);"></div>' +
          '<div class="kpi-mini-seg" style="width:' + awIntlPct + '%;background:var(--brand-cyan);"></div>' +
          '<div class="kpi-mini-seg" style="width:' + awSchPct + '%;background:#94A3B8;"></div>' +
        '</div>' +
      '</div>' +

      /* KPI 4: 科研资产健康度（整卡直达元数据体检页） */
      '<div class="kpi-card kpi-card-clickable" role="button" tabindex="0" data-kpi-act="health">' +
        '<div class="kpi-card-top">' +
          '<span class="kpi-card-label">科研资产健康度</span>' +
          '<span class="' + healthTagCls + '">' + healthTagText + '</span>' +
        '</div>' +
        '<div class="kpi-card-val-row">' +
          '<span class="kpi-card-val">' + health.completeness + '%</span>' +
          '<span class="kpi-card-unit">元数据完整度</span>' +
        '</div>' +
        '<div class="kpi-mini-bar" aria-hidden="true">' +
          '<div class="kpi-mini-seg" style="width:' + health.completeness + '%;background:' + healthBarColor + ';"></div>' +
        '</div>' +
        '<div class="kpi-mini-foot">' +
          '<span>PDF 覆盖率 ' + pdfPct + '%（' + pdfCount + '/' + totalPubs + '）</span>' +
          '<span class="kpi-link-hint"><span>去体检</span>' + ICONS.arrowRight + '</span>' +
        '</div>' +
      '</div>';

    el.querySelectorAll('[data-kpi-act]').forEach(function (card) {
      function handle() {
        var act = card.dataset.kpiAct;
        if (act === 'pubs') drillToPublications({});
        else if (act === 'q1') drillToPublications({ indexing: 'SSCI Q1', toast: '已筛选国际 1 区（SSCI Q1）论文' });
        else if (act === 'awards') switchView('awards');
        else if (act === 'health') switchView('health');
      }
      card.addEventListener('click', handle);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handle(); }
      });
    });
  }

  function renderOverviewTrendChart(pubs, awards, talks, yearsNum, minYear, maxYear) {
    var mode = state.trendMode;
    var svgWrap = $('chartTrendSvg');
    var legendEl = $('trendLegend');
    var tipEl = $('trendTooltip');
    if (tipEl) tipEl.hidden = true;

    if (!yearsNum.length) {
      legendEl.innerHTML = '';
      svgWrap.innerHTML = '<div class="empty-state">暂无论文年份数据</div>';
      return;
    }

    var seriesDef = {
      tier: [
        { key: 'intl_core', label: '国际核心（SSCI/SCIE）', color: '#2E6DA4' },
        { key: 'cn_core', label: '中文核心（CSSCI）', color: '#2F8578' },
        { key: 'other', label: '会议与其他', color: '#94A3B8' }
      ],
      lang: [
        { key: 'en', label: '英文论文', color: '#2E6DA4' },
        { key: 'zh', label: '中文论文', color: '#2F8578' }
      ],
      role: [
        { key: 'first', label: '第一作者', color: '#2E6DA4' },
        { key: 'corr_only', label: '通信作者（非一作）', color: '#2F8578' },
        { key: 'coauthor', label: '合作作者', color: '#94A3B8' }
      ]
    }[mode];

    legendEl.innerHTML = seriesDef.map(function (s) {
      return '<span class="legend-item"><span class="legend-dot" style="background:' + s.color + ';"></span><span>' + escapeHtml(s.label) + '</span></span>';
    }).join('') + '<span class="legend-item"><span class="legend-line" aria-hidden="true"></span><span>累计发文量</span></span>';

    var years = [];
    for (var y = minYear; y <= maxYear; y++) years.push(String(y));

    var awardByYear = {};
    awards.forEach(function (a) {
      var yr = Cite.extractYear(a.date);
      if (yr) awardByYear[yr] = (awardByYear[yr] || 0) + 1;
    });
    var talkByYear = {};
    talks.forEach(function (t) {
      var yr = Cite.extractYear(t.date);
      if (yr) talkByYear[yr] = (talkByYear[yr] || 0) + 1;
    });

    var buckets = {};
    years.forEach(function (yr) {
      var obj = { year: yr, total: 0, cum: 0, awards: awardByYear[yr] || 0, talks: talkByYear[yr] || 0, parts: {} };
      seriesDef.forEach(function (s) { obj.parts[s.key] = 0; });
      buckets[yr] = obj;
    });

    pubs.forEach(function (p) {
      var yr = getPubYear(p);
      if (!buckets[yr]) return;
      buckets[yr].total += 1;
      var k = '';
      if (mode === 'tier') k = classifyIndexingTier(p);
      else if (mode === 'lang') k = p.paper_lang === 'en' ? 'en' : 'zh';
      else {
        var rb = classifyAuthorRoleBucket(p);
        k = (rb === 'first_and_corr' || rb === 'first_only') ? 'first' : rb;
      }
      buckets[yr].parts[k] = (buckets[yr].parts[k] || 0) + 1;
    });

    var running = 0;
    var rows = years.map(function (yr) {
      running += buckets[yr].total;
      buckets[yr].cum = running;
      return buckets[yr];
    });

    var maxAnnual = Math.max(4, Math.max.apply(null, rows.map(function (r) { return r.total; })));
    var yStep = maxAnnual <= 5 ? 1 : (maxAnnual <= 12 ? 2 : (maxAnnual <= 25 ? 5 : 10));
    var yMax = Math.ceil(maxAnnual / yStep) * yStep;
    var maxCum = Math.max(1, running);

    // 统一标准图画布 920 × 440（内部字号严格锁定 13px–15px，0 处 <13px）
    var W = 920;
    var H = 440;
    var padL = 64;
    var padR = 68;
    var padT = 44;
    var padB = 56;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var slotW = plotW / rows.length;
    var barW = Math.min(64, Math.max(28, Math.round(slotW * 0.42)));

    function yAnnual(v) { return padT + plotH - (v / yMax) * plotH; }
    function yCum(v) { return padT + plotH - (v / maxCum) * (plotH * 0.90); }

    var axisTitles =
      '<text x="' + padL + '" y="22" text-anchor="start" fill="#4A5A6E" font-size="13" font-weight="600">年度发文（篇）</text>' +
      '<text x="' + (W - padR) + '" y="22" text-anchor="end" fill="#2F8578" font-size="13" font-weight="600">累计发文（篇）</text>';

    var gridLines = '';
    for (var gv = 0; gv <= yMax; gv += yStep) {
      var gy = yAnnual(gv).toFixed(1);
      gridLines += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="' + (gv === 0 ? '#CBD5E1' : '#E2E8F0') + '" stroke-dasharray="' + (gv === 0 ? '' : '4,4') + '" stroke-width="1"/>';
      gridLines += '<text x="' + (padL - 12) + '" y="' + (Number(gy) + 4.5).toFixed(1) + '" text-anchor="end" fill="#4A5A6E" font-size="13">' + gv + '</text>';
    }

    // 右轴轻标注（累计最大与中值）
    var rightAxis =
      '<text x="' + (W - padR + 12) + '" y="' + (yCum(maxCum) + 4.5).toFixed(1) + '" text-anchor="start" fill="#2F8578" font-size="13" font-weight="600">' + maxCum + '</text>' +
      '<text x="' + (W - padR + 12) + '" y="' + (yCum(Math.round(maxCum / 2)) + 4.5).toFixed(1) + '" text-anchor="start" fill="#4A5A6E" font-size="13">' + Math.round(maxCum / 2) + '</text>';

    var colsSvg = '';
    var linePoints = [];
    var dotsSvg = '';

    rows.forEach(function (r, i) {
      var cx = padL + slotW * i + slotW / 2;
      var bx = cx - barW / 2;
      var cumY = yCum(r.cum);
      linePoints.push(cx.toFixed(1) + ',' + cumY.toFixed(1));

      var yCursor = padT + plotH;
      var segs = '';
      var nonZero = seriesDef.filter(function (s) { return (r.parts[s.key] || 0) > 0; });
      nonZero.forEach(function (s, idx) {
        var val = r.parts[s.key] || 0;
        var sh = (val / yMax) * plotH;
        yCursor -= sh;
        var isTop = (idx === nonZero.length - 1);
        segs += '<rect class="trend-bar-seg" x="' + bx.toFixed(1) + '" y="' + yCursor.toFixed(1) + '" width="' + barW + '" height="' + Math.max(2, sh).toFixed(1) + '" fill="' + s.color + '"' + (isTop ? ' rx="4"' : '') + '/>';
      });

      var topLabelY = Math.max(padT - 8, yCursor - 10);
      colsSvg += '<g class="trend-col-group" tabindex="0" role="button" aria-label="' + r.year + '年 ' + r.total + '篇论文，点击筛选" data-trend-idx="' + i + '" data-drill-year="' + r.year + '">' +
        '<rect class="trend-col-bg" x="' + (padL + slotW * i + 4).toFixed(1) + '" y="' + padT + '" width="' + Math.max(12, slotW - 8).toFixed(1) + '" height="' + plotH + '" rx="8"/>' +
        segs +
        (r.total > 0 ? '<text x="' + cx.toFixed(1) + '" y="' + topLabelY.toFixed(1) + '" text-anchor="middle" fill="#273240" font-size="13.5" font-weight="600">' + r.total + '</text>' : '') +
        '<text x="' + cx.toFixed(1) + '" y="' + (H - 20) + '" text-anchor="middle" fill="#273240" font-size="13.5" font-weight="600">' + r.year + '</text>' +
      '</g>';

      dotsSvg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cumY.toFixed(1) + '" r="4.5" fill="#FFFFFF" stroke="#2F8578" stroke-width="2.2" pointer-events="none"/>';
    });

    var linePath = linePoints.length > 1
      ? '<polyline fill="none" stroke="#2F8578" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="5,4" points="' + linePoints.join(' ') + '" pointer-events="none"/>'
      : '';

    svgWrap.innerHTML =
      '<svg class="trend-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="年度科研产出趋势组合图">' +
        axisTitles +
        gridLines +
        rightAxis +
        colsSvg +
        linePath +
        dotsSvg +
      '</svg>';

    var stage = $('chartTrendWrap');
    svgWrap.querySelectorAll('.trend-col-group').forEach(function (g) {
      var idx = parseInt(g.getAttribute('data-trend-idx'), 10);
      var row = rows[idx];
      function showTip(evt) {
        if (!tipEl || !row) return;
        var detailHtml = seriesDef.map(function (s) {
          return '<div class="chart-tooltip-row"><span><span class="chart-tooltip-dot" style="background:' + s.color + ';"></span>' + escapeHtml(s.label) + '</span><strong>' + (row.parts[s.key] || 0) + ' 篇</strong></div>';
        }).join('');
        tipEl.innerHTML =
          '<div class="chart-tooltip-title"><span>' + row.year + ' 年</span><span>' + row.total + ' 篇（累计 ' + row.cum + '）</span></div>' +
          detailHtml +
          '<div class="chart-tooltip-foot">当年获奖 ' + row.awards + ' 项 · 学术交流 ' + row.talks + ' 次 · 点击筛选</div>';
        tipEl.hidden = false;
        if (evt && stage && typeof stage.getBoundingClientRect === 'function') {
          var rect = stage.getBoundingClientRect();
          var relX = evt.clientX ? (evt.clientX - rect.left) : ((idx + 0.5) / rows.length) * rect.width;
          var placeRight = relX < rect.width * 0.58;
          tipEl.style.left = placeRight ? Math.min(rect.width - 210, Math.max(8, relX + 14)) + 'px' : Math.max(8, relX - 216) + 'px';
          tipEl.style.top = '8px';
        }
      }
      function hideTip() { if (tipEl) tipEl.hidden = true; }
      function drill() {
        drillToPublications({ year: row.year, toast: '已筛选 ' + row.year + ' 年论文（' + row.total + ' 篇）' });
      }
      g.addEventListener('mouseenter', showTip);
      g.addEventListener('mousemove', showTip);
      g.addEventListener('mouseleave', hideTip);
      g.addEventListener('focus', function () { showTip(null); });
      g.addEventListener('blur', hideTip);
      g.addEventListener('click', drill);
      g.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drill(); }
      });
    });
  }

  function renderOverviewRoleDonut(pubs) {
    var wrap = $('chartRoleWrap');
    var total = pubs.length;
    if (total === 0) {
      wrap.innerHTML = '<div class="empty-state">暂无论文数据</div>';
      return;
    }

    var buckets = [
      { key: 'first_and_corr', label: '一作兼通信', color: '#2E6DA4', count: 0 },
      { key: 'first_only', label: '第一作者', color: '#2F8578', count: 0 },
      { key: 'corr_only', label: '通信作者（非一作）', color: '#C88A2E', count: 0 },
      { key: 'coauthor', label: '合作作者', color: '#94A3B8', count: 0 }
    ];
    var byKey = {};
    buckets.forEach(function (b) { byKey[b.key] = b; });

    pubs.forEach(function (p) {
      byKey[classifyAuthorRoleBucket(p)].count += 1;
    });

    var leadCount = byKey.first_and_corr.count + byKey.first_only.count + byKey.corr_only.count;
    var leadPct = Math.round((leadCount / total) * 100);

    var r = 68;
    var circ = 2 * Math.PI * r;
    var offset = 0;
    var segsSvg = buckets.map(function (b) {
      if (b.count <= 0) return '';
      var dash = (b.count / total) * circ;
      var gap = buckets.filter(function (x) { return x.count > 0; }).length > 1 ? 2 : 0;
      var drawLen = Math.max(1, dash - gap);
      var seg = '<circle class="donut-seg" cx="100" cy="100" r="' + r + '" fill="none" stroke="' + b.color + '" stroke-width="22" ' +
        'stroke-dasharray="' + drawLen.toFixed(2) + ' ' + (circ - drawLen).toFixed(2) + '" ' +
        'stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 100 100)" ' +
        'data-drill-role="' + b.key + '"><title>' + escapeHtml(b.label) + '：' + b.count + ' 篇（' + Math.round((b.count / total) * 100) + '%）</title></circle>';
      offset += dash;
      return seg;
    }).join('');

    var legendHtml = buckets.map(function (b) {
      var pct = Math.round((b.count / total) * 100);
      return '<button type="button" class="donut-legend-btn" data-drill-role="' + b.key + '">' +
        '<span class="donut-legend-left"><span class="legend-dot" style="background:' + b.color + ';"></span><span>' + escapeHtml(b.label) + '</span></span>' +
        '<span class="donut-legend-val">' + b.count + ' 篇 · ' + pct + '%</span>' +
      '</button>';
    }).join('');

    // 底部 2 条微型结构分布条：中英文语种比 + 文献类型分布
    var enCount = pubs.filter(function (p) { return p.paper_lang === 'en'; }).length;
    var zhCount = total - enCount;
    var enPct = Math.round((enCount / total) * 100);
    var zhPct = 100 - enPct;

    var typeCounts = { 'journal-article': 0, 'paper-conference': 0, preprint: 0, chapter: 0 };
    pubs.forEach(function (p) {
      var k = typeCounts[p.pub_type] != null ? p.pub_type : 'journal-article';
      typeCounts[k] += 1;
    });
    var jPct = Math.round((typeCounts['journal-article'] / total) * 100);
    var cPct = Math.round((typeCounts['paper-conference'] / total) * 100);
    var pPct = Math.round((typeCounts.preprint / total) * 100);
    var chPct = Math.max(0, 100 - jPct - cPct - pPct);

    wrap.innerHTML =
      '<div class="donut-layout">' +
        '<div class="donut-top">' +
          '<div class="donut-svg-wrap">' +
            '<svg class="donut-svg" viewBox="0 0 200 200" role="img" aria-label="作者角色分布环形图">' +
              '<circle cx="100" cy="100" r="' + r + '" fill="none" stroke="#F1F5F9" stroke-width="22"/>' +
              segsSvg +
              '<text x="100" y="95" text-anchor="middle" fill="#273240" font-size="30" font-weight="700">' + total + '</text>' +
              '<text x="100" y="118" text-anchor="middle" fill="#4A5A6E" font-size="13" font-weight="600">一作/通信 ' + leadPct + '%</text>' +
            '</svg>' +
          '</div>' +
          '<div class="donut-legend">' + legendHtml + '</div>' +
        '</div>' +
        '<div class="micro-bars">' +
          '<div class="micro-bar-row">' +
            '<div class="micro-bar-head"><strong>语种结构</strong><span>英文 ' + enCount + '（' + enPct + '%）· 中文 ' + zhCount + '（' + zhPct + '%）</span></div>' +
            '<div class="kpi-mini-bar" aria-hidden="true">' +
              '<div class="kpi-mini-seg" style="width:' + enPct + '%;background:#2E6DA4;"></div>' +
              '<div class="kpi-mini-seg" style="width:' + zhPct + '%;background:#2F8578;"></div>' +
            '</div>' +
          '</div>' +
          '<div class="micro-bar-row">' +
            '<div class="micro-bar-head"><strong>文献类型</strong><span>期刊 ' + typeCounts['journal-article'] + ' · 会议 ' + typeCounts['paper-conference'] + ' · 预印 ' + typeCounts.preprint + ' · 书章 ' + typeCounts.chapter + '</span></div>' +
            '<div class="kpi-mini-bar" aria-hidden="true">' +
              '<div class="kpi-mini-seg" style="width:' + jPct + '%;background:#2E6DA4;"></div>' +
              '<div class="kpi-mini-seg" style="width:' + cPct + '%;background:#2F8578;"></div>' +
              '<div class="kpi-mini-seg" style="width:' + pPct + '%;background:#7C63A6;"></div>' +
              '<div class="kpi-mini-seg" style="width:' + chPct + '%;background:#94A3B8;"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var roleLabels = { first_and_corr: '一作兼通信', first_only: '第一作者', corr_only: '通信作者（非一作）', coauthor: '合作作者' };
    wrap.querySelectorAll('[data-drill-role]').forEach(function (el) {
      el.addEventListener('click', function () {
        var rKey = el.getAttribute('data-drill-role');
        drillToPublications({ role: rKey, toast: '已筛选作者位次：' + (roleLabels[rKey] || rKey) });
      });
    });
  }

  function renderHorizontalBarList(container, items, opts) {
    if (!items.length) {
      container.innerHTML = '<div class="empty-state">' + escapeHtml((opts && opts.emptyText) || '暂无统计数据') + '</div>';
      return;
    }
    var maxVal = Math.max(1, items[0].count);
    var fillCls = (opts && opts.cyan) ? 'hbar-fill hbar-fill-cyan' : 'hbar-fill';
    container.innerHTML = '<div class="hbar-list">' + items.map(function (item, idx) {
      var pct = Math.max(6, Math.round((item.count / maxVal) * 100));
      return '<button type="button" class="hbar-row" data-hbar-idx="' + idx + '" title="' + escapeHtml(item.title || item.label) + '">' +
        '<span class="hbar-label">' + escapeHtml(item.label) + '</span>' +
        '<span class="hbar-track" aria-hidden="true"><span class="' + fillCls + '" style="width:' + pct + '%;display:block;"></span></span>' +
        '<span class="hbar-val">' + item.count + ' 篇</span>' +
      '</button>';
    }).join('') + '</div>';

    container.querySelectorAll('.hbar-row[data-hbar-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var it = items[parseInt(btn.dataset.hbarIdx, 10)];
        if (it && opts && typeof opts.onClick === 'function') opts.onClick(it);
      });
    });
  }

  function renderOverviewVenuePanel(pubs) {
    var mode = state.venueMode;
    var wrap = $('chartVenueWrap');
    if (mode === 'indexing') {
      $('venueCardTitle').textContent = '收录级别分布';
      $('venueCardSub').textContent = '按篇数降序 · 点击条目跳转论文库筛选';
      var counts = {};
      pubs.forEach(function (p) {
        var seen = new Set();
        (p.indexing || []).forEach(function (t) {
          var clean = String(t || '').trim();
          if (!clean || seen.has(clean)) return;
          seen.add(clean);
          counts[clean] = (counts[clean] || 0) + 1;
        });
      });
      var items = Object.keys(counts).map(function (k) {
        return { label: k, title: k + '：' + counts[k] + ' 篇', value: k, count: counts[k] };
      }).sort(function (a, b) {
        return (b.count - a.count) || a.label.localeCompare(b.label, 'zh-CN');
      });
      renderHorizontalBarList(wrap, items, {
        emptyText: '暂无收录级别标注',
        onClick: function (it) {
          drillToPublications({ indexing: it.value, toast: '已筛选收录级别：' + it.label });
        }
      });
    } else {
      $('venueCardTitle').textContent = '高频发表期刊 / 会议 Top 8';
      $('venueCardSub').textContent = '按发表篇数降序 · 点击检索该刊全部论文';
      var vMap = {};
      pubs.forEach(function (p) {
        var display = p.paper_lang === 'en' ? (p.venue_en || p.venue_zh) : (p.venue_zh || p.venue_en);
        display = String(display || '').trim();
        if (!display) return;
        var key = display.toLowerCase();
        if (!vMap[key]) {
          vMap[key] = { label: display, title: display, search: display, count: 0 };
        }
        vMap[key].count += 1;
      });
      var vItems = Object.keys(vMap).map(function (k) { return vMap[k]; }).sort(function (a, b) {
        return (b.count - a.count) || a.label.localeCompare(b.label, 'zh-CN');
      }).slice(0, 8);
      renderHorizontalBarList(wrap, vItems, {
        cyan: true,
        emptyText: '暂无期刊/会议数据',
        onClick: function (it) {
          drillToPublications({ search: it.search, toast: '已筛选期刊/会议：' + it.label });
        }
      });
    }
  }

  function renderOverviewCollabPanel(pubs) {
    var mode = state.collabMode;
    var wrap = $('chartCollabWrap');
    if (mode === 'coauthors') {
      $('collabCardTitle').textContent = '合作者 Top 10';
      $('collabCardSub').textContent = '自动合并中英文姓名并排除本人 · 点击查看全部合作论文';
      var coList = computeCoauthorStats(pubs).slice(0, 10).map(function (c) {
        return {
          label: c.label,
          title: c.label + (c.sub ? (' (' + c.sub + ')') : '') + ' · 合作 ' + c.count + ' 篇',
          search: c.search,
          count: c.count
        };
      });
      renderHorizontalBarList(wrap, coList, {
        emptyText: '暂无合作者数据',
        onClick: function (it) {
          drillToPublications({ search: it.search, toast: '已筛选合作者：' + it.label });
        }
      });
    } else {
      $('collabCardTitle').textContent = '基金项目产出统计';
      $('collabCardSub').textContent = '按规范项目编号聚合支撑篇数 · 结项/中期填表快捷下钻';
      var fList = computeFundingStats(pubs).map(function (f) {
        return {
          label: f.label,
          title: f.full + '（共支撑 ' + f.count + ' 篇）',
          search: f.key,
          count: f.count
        };
      });
      renderHorizontalBarList(wrap, fList, {
        cyan: true,
        emptyText: '暂无基金项目标注',
        onClick: function (it) {
          drillToPublications({ search: it.search, toast: '已筛选基金项目：' + it.label });
        }
      });
    }
  }

  function renderOverviewKeywords(pubs) {
    var lang = state.kwLang;
    var wrap = $('chartKeywordsWrap');
    var list = computeKeywordStats(pubs, lang);
    if (!list.length) {
      wrap.innerHTML = '<div class="empty-state">暂无' + (lang === 'en' ? '英文' : '中文') + '关键词数据</div>';
      return;
    }
    var maxC = list[0].count;
    var minC = list[list.length - 1].count;
    function tierOf(cnt) {
      if (maxC === minC) return 3;
      var ratio = (cnt - minC) / (maxC - minC);
      if (ratio >= 0.72) return 4;
      if (ratio >= 0.42) return 3;
      if (ratio >= 0.18) return 2;
      return 1;
    }

    wrap.innerHTML = '<div class="kw-cloud">' + list.map(function (kw) {
      var tier = tierOf(kw.count);
      return '<button type="button" class="kw-pill kw-tier-' + tier + '" data-kw-search="' + escapeHtml(kw.label) + '">' +
        '<span>' + escapeHtml(kw.label) + '</span>' +
        '<span class="kw-cnt">' + kw.count + '</span>' +
      '</button>';
    }).join('') + '</div>';

    wrap.querySelectorAll('button[data-kw-search]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var term = btn.dataset.kwSearch;
        drillToPublications({ search: term, toast: '已按主题词筛选：' + term });
      });
    });
  }

  function renderOverviewTimeline(pubs, awards, talks) {
    var wrap = $('chartTimelineWrap');
    var events = [];

    pubs.forEach(function (p, idx) {
      var d = p.published_date || p.date || '';
      events.push({
        kind: 'publication',
        idx: idx,
        sortKey: normalizeSortDate(d),
        priority: 3,
        date: d || '未填日期',
        badge: '论文',
        badgeCls: 'pill pill-primary',
        dotCls: 'timeline-dot',
        title: p.title_zh || p.title_en || '（未命名论文）',
        sub: [p.venue_zh || p.venue_en, (p.indexing || []).slice(0, 2).join(' · ')].filter(Boolean).join(' · ')
      });
    });

    awards.forEach(function (a, idx) {
      events.push({
        kind: 'award',
        idx: idx,
        sortKey: normalizeSortDate(a.date),
        priority: 2,
        date: a.date || '未填日期',
        badge: a.level || '奖项',
        badgeCls: 'pill pill-amber',
        dotCls: 'timeline-dot timeline-dot-award',
        title: a.title_zh || a.title_en || '（未命名奖项）',
        sub: a.issuer_zh || a.issuer_en || ''
      });
    });

    talks.forEach(function (t, idx) {
      events.push({
        kind: 'talk',
        idx: idx,
        sortKey: normalizeSortDate(t.date),
        priority: 1,
        date: t.date || '未填日期',
        badge: TALK_CAT_LABELS[t.category] || '报告',
        badgeCls: 'pill pill-gray',
        dotCls: 'timeline-dot timeline-dot-talk',
        title: t.title_zh || t.title_en || '（未命名记录）',
        sub: [t.event_zh || t.event_en, t.location_zh || t.location_en].filter(Boolean).join(' · ')
      });
    });

    events.sort(function (a, b) {
      return b.sortKey.localeCompare(a.sortKey) || (b.priority - a.priority);
    });
    var recent = events.slice(0, 6);

    if (!recent.length) {
      wrap.innerHTML = '<div class="empty-state">暂无动态记录</div>';
      return;
    }

    wrap.innerHTML = '<div class="timeline-list">' + recent.map(function (ev, i) {
      return '<button type="button" class="timeline-item" data-tl-i="' + i + '">' +
        '<span class="' + ev.dotCls + '" aria-hidden="true"></span>' +
        '<div class="timeline-meta">' +
          '<span class="' + ev.badgeCls + '">' + escapeHtml(ev.badge) + '</span>' +
          '<span>' + escapeHtml(ev.date) + '</span>' +
        '</div>' +
        '<div class="timeline-title">' + escapeHtml(ev.title) + '</div>' +
        (ev.sub ? '<div class="timeline-sub">' + escapeHtml(ev.sub) + '</div>' : '') +
      '</button>';
    }).join('') + '</div>';

    wrap.querySelectorAll('.timeline-item[data-tl-i]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var ev = recent[parseInt(btn.dataset.tlI, 10)];
        if (!ev) return;
        if (ev.kind === 'publication') openPubDrawer(ev.idx);
        else if (ev.kind === 'award') openAwardDrawer(ev.idx);
        else if (ev.kind === 'talk') openTalkDrawer(ev.idx);
      });
    });
  }

  /* ==================== 1.5 文献计量分析（对接 ScholarBibliometrics） ==================== */
  function populateBibYearOptions() {
    var years = Array.from(new Set(state.data.publications.map(function (p) {
      return Cite.extractYear(p.published_date) || Cite.extractYear(p.date);
    }).filter(Boolean))).sort();
    var startSel = $('bibYearStart');
    var endSel = $('bibYearEnd');
    if (!startSel || !endSel) return;
    var prevS = state.bib.yearStart;
    var prevE = state.bib.yearEnd;
    startSel.innerHTML = '<option value="">起始年</option>' + years.map(function (y) {
      return '<option value="' + y + '">' + y + ' 年</option>';
    }).join('');
    endSel.innerHTML = '<option value="">结束年</option>' + years.map(function (y) {
      return '<option value="' + y + '">' + y + ' 年</option>';
    }).join('');
    startSel.value = prevS;
    endSel.value = prevE;
  }

  function hideBibTooltip() {
    var tip = $('bibTooltip');
    if (tip) tip.hidden = true;
  }

  function parseTipLines(raw) {
    if (!raw) return [];
    var s = String(raw).trim();
    if (!s) return [];
    if (s[0] === '[') {
      try {
        var parsed = JSON.parse(s);
        if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
      } catch (e) {}
    }
    return s.split('|').map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function showBibTooltip(title, linesRaw, evt) {
    var tip = $('bibTooltip');
    if (!tip) return;
    var lines = parseTipLines(linesRaw);
    tip.innerHTML =
      '<div class="chart-tooltip-title"><span>' + escapeHtml(title) + '</span></div>' +
      lines.map(function (ln) {
        return '<div class="chart-tooltip-row"><span>' + escapeHtml(ln) + '</span></div>';
      }).join('');
    tip.hidden = false;
    if (evt && typeof evt.clientX === 'number' && typeof evt.clientY === 'number') {
      var vw = window.innerWidth || 1280;
      var vh = window.innerHeight || 800;
      var left = evt.clientX + 16;
      var top = evt.clientY + 14;
      if (left + 290 > vw) left = Math.max(12, evt.clientX - 284);
      if (top + 180 > vh) top = Math.max(12, evt.clientY - 140);
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    } else {
      tip.style.left = '24px';
      tip.style.top = '80px';
    }
  }

  function handleBibDrill(type, val) {
    if (!type) return;
    hideBibTooltip();
    var v = String(val == null ? '' : val).trim();
    if (type === 'year') {
      drillToPublications({ year: v, toast: '已筛选 ' + v + ' 年论文' });
    } else if (type === 'indexing') {
      drillToPublications({ indexing: v, toast: '已筛选收录级别：' + v });
    } else if (type === 'role') {
      drillToPublications({ role: v, toast: '已按作者位次筛选' });
    } else if (type === 'search') {
      drillToPublications({ search: v, toast: '已检索相关论文：' + v });
    } else if (type === 'pub_slug') {
      var pIdx = state.data.publications.findIndex(function (p) { return p.slug === v || p.date === v; });
      if (pIdx !== -1) openPubDrawer(pIdx);
    } else if (type === 'award_slug') {
      var aIdx = state.data.awards.findIndex(function (a) { return a.slug === v; });
      if (aIdx !== -1) openAwardDrawer(aIdx);
    } else if (type === 'talk_id') {
      var tIdx = state.data.talks.findIndex(function (t) { return t.id === v; });
      if (tIdx !== -1) openTalkDrawer(tIdx);
    }
  }

  function bindBibInteractiveElements(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('[data-tip-title]').forEach(function (el) {
      var title = el.getAttribute('data-tip-title') || '';
      var lines = el.getAttribute('data-tip-lines') || '';
      el.addEventListener('mouseenter', function (evt) { showBibTooltip(title, lines, evt); });
      el.addEventListener('mousemove', function (evt) { showBibTooltip(title, lines, evt); });
      el.addEventListener('mouseleave', hideBibTooltip);
      el.addEventListener('focus', function () { showBibTooltip(title, lines, null); });
      el.addEventListener('blur', hideBibTooltip);
    });

    rootEl.querySelectorAll('[data-drill-type]').forEach(function (el) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', function () {
        handleBibDrill(el.getAttribute('data-drill-type'), el.getAttribute('data-drill-val'));
      });
    });
  }

  var PLAIN_METRIC_META = {
    leadRate: {
      label: '独立主导占比',
      term: '学术指标：主导产出率（独著/一作/通讯占比）',
      hint: '一作或通讯作者论文占总篇数比例'
    },
    harmonicCredit: {
      label: '折算个人净产出',
      term: '学术指标：Hagen 调和净贡献 C_H',
      hint: '按作者位次加权折算后的个人净贡献篇数'
    },
    rankPremium: {
      label: '合著主导含金量',
      term: '学术指标：位次主导溢价（C_H / 分数计数）',
      hint: '>1.0× 说明合著中通常位次靠前、挑大梁'
    },
    collabCoeff: {
      label: '团队协作程度',
      term: '学术指标：Ajiferuke 合作系数 CC',
      hint: '0 为全独作，越接近 1 越偏向多人团队协作'
    },
    egoEfficiency: {
      label: '合作圈跨度',
      term: '学术指标：Burt 合作网络效率',
      hint: '越高说明链接了多个不重叠的研究圈层'
    },
    venueEvenness: {
      label: '发表期刊分散度',
      term: '学术指标：期刊阵地香农均衡度 J',
      hint: '越高说明发表阵地多元、不依赖单一期刊'
    }
  };

  function normalizeBibMetricCards(metrics) {
    var Bib = window.ScholarBibliometrics;
    var palette = (Bib && Array.isArray(Bib.PALETTE)) ? Bib.PALETTE : ['#2E6DA4', '#2F8578', '#C88A2E', '#7C63A6', '#C65D4F', '#64748B'];
    function toCard(m, idx, keyOverride) {
      var key = keyOverride || m.key || '';
      var plain = PLAIN_METRIC_META[key];
      var color = palette[(m.accentIndex != null ? m.accentIndex : idx) % palette.length];
      var val = m.formatted != null ? String(m.formatted)
        : (m.display != null ? String(m.display)
          : (m.value != null ? String(m.value) : '—'));
      var subText = m.sub || m.desc || m.subtitle || (plain ? plain.hint : '');
      return {
        label: plain ? plain.label : (m.label || m.title || ''),
        value: val,
        sub: subText,
        term: plain ? plain.term : (m.label || ''),
        color: color
      };
    }
    if (Array.isArray(metrics)) {
      return metrics.map(function (m, idx) { return toCard(m, idx, m && m.key); });
    }
    if (metrics && typeof metrics === 'object') {
      if (Array.isArray(metrics.cards)) return metrics.cards.map(function (m, idx) { return toCard(m, idx, m && m.key); });
      var orderedKeys = ['leadRate', 'harmonicCredit', 'rankPremium', 'collabCoeff', 'egoEfficiency', 'venueEvenness'];
      var keys = orderedKeys.filter(function (k) { return metrics[k] && typeof metrics[k] === 'object'; });
      Object.keys(metrics).forEach(function (k) {
        if (keys.indexOf(k) === -1 && metrics[k] && typeof metrics[k] === 'object' && metrics[k].label) {
          keys.push(k);
        }
      });
      if (keys.length > 0) {
        return keys.map(function (k, idx) { return toCard(metrics[k], idx, k); });
      }
    }
    return [];
  }

  function renderBibliometricsView() {
    var Bib = window.ScholarBibliometrics;
    hideBibTooltip();
    if (!Bib || typeof Bib.analyze !== 'function') {
      $('bibMetricsGrid').innerHTML = '';
      $('bibChartCallon').innerHTML = '<div class="empty-state">文献计量分析引擎未加载</div>';
      return;
    }

    var opts = {
      yearStart: state.bib.yearStart ? parseInt(state.bib.yearStart, 10) : null,
      yearEnd: state.bib.yearEnd ? parseInt(state.bib.yearEnd, 10) : null,
      scope: state.bib.scope,
      dateField: state.bib.dateField,
      useSynonyms: !!state.bib.useSynonyms,
      kwLang: state.bib.kwLang,
      minKwFreq: state.bib.minKwFreq
    };

    var analysis = Bib.analyze({
      publications: state.data.publications,
      awards: state.data.awards,
      talks: state.data.talks
    }, opts);

    var filteredCount = Array.isArray(analysis.filteredPubs) ? analysis.filteredPubs.length : state.data.publications.length;
    $('bibScopeSummary').textContent = '当前口径命中 ' + filteredCount + ' 篇论文（共 ' + state.data.publications.length + ' 篇）· 点击节点或区块直达筛选';

    // 文献计量总览：当前情况总结
    if (typeof Bib.buildBibSummary === 'function') {
      renderSummaryBanner('bibOverviewSummaryBanner', Bib.buildBibSummary(analysis.filteredPubs || state.data.publications, analysis.metrics), '当前情况总结');
    } else {
      renderSummaryBanner('bibOverviewSummaryBanner', null);
    }

    // 渲染顶部 6 枚通俗化核心指标卡片
    var cards = normalizeBibMetricCards(analysis.metrics);
    $('bibMetricsGrid').innerHTML = cards.map(function (c) {
      return '<div class="bib-kpi-card" style="border-top:3px solid ' + escapeHtml(c.color || '#2E6DA4') + ';" title="' + escapeHtml(c.term || c.label) + '">' +
        '<div class="bib-kpi-label">' + escapeHtml(c.label) + '</div>' +
        '<div class="bib-kpi-val" style="color:' + escapeHtml(c.color || '#2E6DA4') + ';">' + escapeHtml(c.value) + '</div>' +
        '<div class="bib-kpi-sub">' + escapeHtml(c.sub) + '</div>' +
      '</div>';
    }).join('');

    // 切换当前专注分析 Tab 并按需渲染对应 Tab 总结与 SVG 图谱
    var activeTab = state.bib.tab;
    ['theme', 'collab', 'strategy', 'synergy'].forEach(function (t) {
      var panel = $('bib-panel-' + t);
      if (panel) panel.hidden = (t !== activeTab);
    });

    var tabBannerMap = {
      theme: 'bibTabSummaryTheme',
      collab: 'bibTabSummaryCollab',
      strategy: 'bibTabSummaryStrategy',
      synergy: 'bibTabSummarySynergy'
    };
    if (typeof Bib.buildBibTabSummary === 'function' && tabBannerMap[activeTab]) {
      renderSummaryBanner(tabBannerMap[activeTab], Bib.buildBibTabSummary(activeTab, analysis), '本板块解读');
    } else if (tabBannerMap[activeTab]) {
      renderSummaryBanner(tabBannerMap[activeTab], null);
    }

    if (activeTab === 'theme') {
      Bib.renderCallonStrategic($('bibChartCallon'), analysis, opts);
      Bib.renderCowordNetwork($('bibChartCoword'), analysis, { minFreq: state.bib.minKwFreq, lang: state.bib.kwLang });
      Bib.renderThematicTimezone($('bibChartTimezone'), analysis, opts);
      Bib.renderBilingualButterfly($('bibChartButterfly'), analysis, opts);
      bindBibInteractiveElements($('bib-panel-theme'));
    } else if (activeTab === 'collab') {
      Bib.renderCoauthorNetwork($('bibChartCoauthor'), analysis, { egoMode: state.bib.egoMode });
      Bib.renderCollaboratorTrajectory($('bibChartTrajectory'), analysis, opts);
      Bib.renderCreditAllocation($('bibChartCredit'), analysis, opts);
      bindBibInteractiveElements($('bib-panel-collab'));
    } else if (activeTab === 'strategy') {
      Bib.renderThreeFieldSankey($('bibChartSankey'), analysis, opts);
      Bib.renderTopicTierHeatmap($('bibChartHeatmap'), analysis, opts);
      bindBibInteractiveElements($('bib-panel-strategy'));
    } else if (activeTab === 'synergy') {
      Bib.renderAcademicSynergy($('bibChartSynergy'), analysis, opts);
      bindBibInteractiveElements($('bib-panel-synergy'));
    }
  }

  function openSynonymsModal() {
    var Bib = window.ScholarBibliometrics;
    var syn = Bib && Bib.BIBLIO_SYNONYMS ? Bib.BIBLIO_SYNONYMS : null;
    var body = $('synonymsModalBody');
    if (!syn) {
      body.innerHTML = '<div class="empty-state">暂无受控同义词词表</div>';
    } else {
      function renderMapTable(mapObj) {
        var grouped = {};
        Object.keys(mapObj || {}).forEach(function (alias) {
          var canon = mapObj[alias];
          if (!grouped[canon]) grouped[canon] = [];
          grouped[canon].push(alias);
        });
        var rows = Object.keys(grouped).map(function (canon) {
          return '<tr><td><strong>' + escapeHtml(canon) + '</strong></td><td>' + escapeHtml(grouped[canon].join('、')) + '</td></tr>';
        }).join('');
        return '<div class="table-wrap"><table class="data-table"><thead><tr><th style="width:190px">规范主题词</th><th>归并的原始词形 / 缩写</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
      }

      if (syn.zh || syn.en) {
        var html = '<p class="section-sub" style="margin-top:0;">开启“同义词归并”时，下列同义词/缩写将在共词聚类与战略坐标计算中自动合并，不修改原始 YAML 数据：</p>';
        if (syn.zh && Object.keys(syn.zh).length) {
          html += '<div class="synonym-section-title">中文受控词表</div>' + renderMapTable(syn.zh);
        }
        if (syn.en && Object.keys(syn.en).length) {
          html += '<div class="synonym-section-title">英文受控词表</div>' + renderMapTable(syn.en);
        }
        body.innerHTML = html;
      } else {
        body.innerHTML = '<p class="section-sub" style="margin-top:0;">开启“同义词归并”时，下列词形将在计量分析中自动归并，不修改原始数据：</p>' + renderMapTable(syn);
      }
    }
    $('synonymsModal').hidden = false;
  }

  /* ==================== 2. 元数据体检（独立专注页面） ==================== */
  function renderHealthView() {
    var pubs = state.data.publications;
    var awards = state.data.awards;
    var talks = state.data.talks;
    var h = computeHealthSnapshot();

    function libBar(label, count, pctVal, missCnt) {
      var green = missCnt === 0;
      var fillColor = green ? 'var(--accent-green)' : 'var(--primary)';
      return '<div class="health-lib-item">' +
        '<div class="health-lib-top">' +
          '<span>' + label + '（' + count + '）</span>' +
          '<span class="health-lib-pct ' + (green ? 'health-lib-pct-green' : '') + '">' + pctVal + '%</span>' +
        '</div>' +
        '<div class="mini-progress" style="width:100%;" aria-hidden="true"><div class="mini-progress-fill" style="width:' + pctVal + '%;background:' + fillColor + ';"></div></div>' +
      '</div>';
    }

    $('healthSummaryStrip').innerHTML =
      '<div class="kpi-item">' +
        '<span class="kpi-num" style="color:' + (h.missingSlots === 0 ? 'var(--accent-green)' : 'var(--fg)') + ';">' + h.completeness + '%</span>' +
        '<span class="kpi-label">总体完整度' + (h.missingSlots > 0 ? ('（待补 ' + h.missingSlots + ' 项）') : '（全部就绪）') + '</span>' +
      '</div>' +
      '<div class="kpi-sep" aria-hidden="true"></div>' +
      libBar('论文库', pubs.length, h.pubPct, h.pubMissingTotal) +
      libBar('奖项库', awards.length, h.awardPct, h.awardMissingTotal) +
      libBar('学术报告', talks.length, h.talkPct, h.talkMissingTotal);

    // 0 缺项模块绿字提示
    var cleanParts = [];
    if (h.awardMissingTotal === 0) cleanParts.push('奖项库（' + awards.length + '）');
    if (h.talkMissingTotal === 0) cleanParts.push('学术报告（' + talks.length + '）');
    if (h.missingSlots === 0) {
      $('cleanSummarySlot').innerHTML = '<span class="clean-notice">' + ICONS.check + '<span>全库元数据均已 100% 完整</span></span>';
    } else if (cleanParts.length > 0) {
      $('cleanSummarySlot').innerHTML = '<span class="clean-notice">' + ICONS.check + '<span>' + cleanParts.join('与') + '已 100% 完整</span></span>';
    } else {
      $('cleanSummarySlot').innerHTML = '';
    }

    // 仅渲染有缺项的横向胶囊条
    var activePubCapsules = h.pubChecks.filter(function (k) { return h.pubCounts[k] > 0; });
    if (state.healthMissingFilter !== 'all' && !h.pubCounts[state.healthMissingFilter]) {
      state.healthMissingFilter = 'all';
    }

    var pubsWithMissing = h.pubItems.filter(function (x) { return x.missing.length > 0; });
    var capsuleHtml = '';
    if (activePubCapsules.length > 0) {
      capsuleHtml += '<button type="button" class="missing-capsule ' + (state.healthMissingFilter === 'all' ? 'active' : '') + '" data-ov-miss="all">' +
        '<span>全部待补论文</span><span class="missing-capsule-cnt">' + pubsWithMissing.length + '</span></button>';
      activePubCapsules.forEach(function (k) {
        capsuleHtml += '<button type="button" class="missing-capsule ' + (state.healthMissingFilter === k ? 'active' : '') + '" data-ov-miss="' + k + '">' +
          '<span>' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span><span class="missing-capsule-cnt">' + h.pubCounts[k] + '</span></button>';
      });
    }
    $('missingCapsuleBar').innerHTML = capsuleHtml;
    $('missingCapsuleBar').querySelectorAll('button[data-ov-miss]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.healthMissingFilter = btn.dataset.ovMiss;
        renderHealthView();
      });
    });

    // 渲染行内快速补缺清单（Inline Quick-Fill）
    var activeKey = state.healthMissingFilter;
    var filtered = pubsWithMissing.filter(function (x) {
      return activeKey === 'all' ? true : x.missing.indexOf(activeKey) !== -1;
    });

    var listEl = $('quickfillList');
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="empty-state">当前维度下无待补全条目，全部元数据已就绪。</div>';
    } else {
      var quickOrder = ['missing_indexing', 'missing_doi', 'missing_vol_issue', 'missing_pages', 'missing_funding', 'missing_pdf', 'missing_tldr', 'missing_keywords'];
      function pickRowFocus(missingArr) {
        if (activeKey !== 'all') return activeKey;
        for (var i = 0; i < quickOrder.length; i++) {
          if (missingArr.indexOf(quickOrder[i]) !== -1) return quickOrder[i];
        }
        return missingArr[0];
      }

      var navIndices = filtered.map(function (x) { return x.idx; });

      listEl.innerHTML = filtered.map(function (x) {
        var p = x.pub;
        var focus = pickRowFocus(x.missing);
        var badges = x.missing.map(function (k) {
          return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
        }).join('');

        var inlineControls = '';
        if (focus === 'missing_indexing') {
          inlineControls = INLINE_INDEXING_QUICK.map(function (tag) {
            return '<button type="button" class="chip" data-qf-act="indexing" data-qf-idx="' + x.idx + '" data-qf-val="' + escapeHtml(tag) + '">' + escapeHtml(tag) + '</button>';
          }).join('');
        } else if (focus === 'missing_funding') {
          inlineControls = INLINE_FUNDING_QUICK.map(function (code) {
            var entry = resolveFundingEntry(code);
            return '<button type="button" class="chip" data-qf-act="funding-chip" data-qf-idx="' + x.idx + '" data-qf-val="' + escapeHtml(entry.full) + '" title="' + escapeHtml(entry.full) + '">' + escapeHtml(code) + '</button>';
          }).join('') +
          '<input type="text" class="input input-sm" style="width:128px;" data-qf-input="funding" data-qf-idx="' + x.idx + '" placeholder="输入基金号回车">';
        } else if (focus === 'missing_doi') {
          inlineControls =
            '<input type="text" class="input input-sm" style="width:185px;" data-qf-input="doi" data-qf-idx="' + x.idx + '" placeholder="10.xxxx/... 回车保存">' +
            '<button type="button" class="btn btn-sm" data-qf-act="doi-exempt" data-qf-idx="' + x.idx + '" title="此刊无 DOI，豁免体检">豁免</button>';
        } else if (focus === 'missing_vol_issue' || focus === 'missing_pages') {
          inlineControls =
            '<input type="text" class="input input-sm" style="width:54px;" data-qf-vi="volume" data-qf-idx="' + x.idx + '" value="' + escapeHtml(p.volume) + '" placeholder="卷">' +
            '<input type="text" class="input input-sm" style="width:54px;" data-qf-vi="issue" data-qf-idx="' + x.idx + '" value="' + escapeHtml(p.issue) + '" placeholder="期">' +
            '<input type="text" class="input input-sm" style="width:78px;" data-qf-vi="pages" data-qf-idx="' + x.idx + '" value="' + escapeHtml(p.pages) + '" placeholder="页码">' +
            '<button type="button" class="btn btn-primary btn-sm" data-qf-act="save-vi" data-qf-idx="' + x.idx + '">保存</button>';
        } else if (focus === 'missing_pdf') {
          inlineControls =
            '<label class="btn btn-sm">' + ICONS.upload + '<span>传 PDF</span><input type="file" accept=".pdf,application/pdf" data-qf-pdf="' + x.idx + '" hidden></label>';
        } else {
          inlineControls =
            '<button type="button" class="btn btn-sm" data-qf-act="open-missing" data-qf-idx="' + x.idx + '">仅看缺项补填</button>';
        }

        inlineControls += '<button type="button" class="btn btn-ghost btn-sm" data-qf-act="open-detail" data-qf-idx="' + x.idx + '">详情</button>';

        return '<div class="quickfill-row">' +
          '<div class="quickfill-info">' +
            '<div class="quickfill-title" data-qf-act="open-detail" data-qf-idx="' + x.idx + '">' +
              escapeHtml((Cite.extractYear(p.published_date) || Cite.extractYear(p.date)) + ' · ' + (p.title_zh || p.title_en)) +
            '</div>' +
            '<div class="quickfill-meta">' +
              '<span>' + escapeHtml(p.venue_zh || p.venue_en) + '</span>' +
              badges +
            '</div>' +
          '</div>' +
          '<div class="quickfill-controls">' + inlineControls + '</div>' +
        '</div>';
      }).join('');

      bindQuickfillEvents(listEl, navIndices);
    }

    // 奖项与报告若存在缺项，在下方展示快捷直达列表
    var otherRows = [];
    h.awardItems.forEach(function (x) {
      if (x.missing.length) otherRows.push({ kind: 'award', idx: x.idx, title: x.award.title_zh || x.award.title_en, sub: x.award.date || '奖项', missing: x.missing });
    });
    h.talkItems.forEach(function (x) {
      if (x.missing.length) otherRows.push({ kind: 'talk', idx: x.idx, title: x.talk.title_zh || x.talk.title_en, sub: x.talk.date || '学术报告', missing: x.missing });
    });

    var otherSec = $('healthOtherSection');
    var otherList = $('healthOtherList');
    if (otherRows.length === 0) {
      otherSec.hidden = true;
      otherList.innerHTML = '';
    } else {
      otherSec.hidden = false;
      otherList.innerHTML = otherRows.map(function (r, i) {
        var badges = r.missing.map(function (k) {
          return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
        }).join('');
        return '<div class="quickfill-row">' +
          '<div class="quickfill-info">' +
            '<div class="quickfill-title" data-other-i="' + i + '">' + escapeHtml(r.title) + '</div>' +
            '<div class="quickfill-meta"><span class="pill pill-gray">' + (r.kind === 'award' ? '奖项' : '学术报告') + '</span><span>' + escapeHtml(r.sub) + '</span>' + badges + '</div>' +
          '</div>' +
          '<div class="quickfill-controls"><button type="button" class="btn btn-sm" data-other-i="' + i + '">补填详情</button></div>' +
        '</div>';
      }).join('');
      otherList.querySelectorAll('[data-other-i]').forEach(function (el) {
        el.addEventListener('click', function () {
          var row = otherRows[parseInt(el.dataset.otherI, 10)];
          if (!row) return;
          if (row.kind === 'award') openAwardDrawer(row.idx);
          else openTalkDrawer(row.idx);
        });
      });
    }
  }

  function mutatePubInline(idx, mutator, toastMsg) {
    var pub = state.data.publications[idx];
    if (!pub) return;
    mutator(pub);
    var today = todayIso();
    if (!pub.uploaded_at) pub.uploaded_at = today;
    pub.updated_at = today;
    markDirty('_data/publications.yml');
    renderAllViews();
    showToast(toastMsg);
  }

  function bindQuickfillEvents(container, navIndices) {
    container.querySelectorAll('[data-qf-act]').forEach(function (el) {
      el.addEventListener('click', function () {
        var idx = parseInt(el.dataset.qfIdx, 10);
        var act = el.dataset.qfAct;
        if (act === 'indexing') {
          var tag = String(el.dataset.qfVal || '').trim();
          mutatePubInline(idx, function (p) {
            p.indexing = dedupeIndexingList((p.indexing || []).concat([tag]));
          }, '已标注收录级别：' + tag);
        } else if (act === 'funding-chip') {
          var entry = resolveFundingEntry(el.dataset.qfVal);
          if (entry) {
            mutatePubInline(idx, function (p) {
              p.funding = dedupeFundingList((p.funding || []).concat([entry.full]));
            }, '已添加基金项目：' + entry.label);
          }
        } else if (act === 'doi-exempt') {
          mutatePubInline(idx, function (p) { p.doi_exempt = true; }, '已设为豁免 DOI 体检');
        } else if (act === 'save-vi') {
          var vEl = container.querySelector('input[data-qf-vi="volume"][data-qf-idx="' + idx + '"]');
          var iEl = container.querySelector('input[data-qf-vi="issue"][data-qf-idx="' + idx + '"]');
          var pEl = container.querySelector('input[data-qf-vi="pages"][data-qf-idx="' + idx + '"]');
          mutatePubInline(idx, function (p) {
            if (vEl) p.volume = vEl.value.trim();
            if (iEl) p.issue = iEl.value.trim();
            if (pEl) p.pages = pEl.value.trim();
          }, '已保存卷/期/页码');
        } else if (act === 'open-missing') {
          openPubDrawer(idx, { onlyMissing: true, navList: navIndices });
        } else if (act === 'open-detail') {
          openPubDrawer(idx, { onlyMissing: false, navList: navIndices });
        }
      });
    });

    container.querySelectorAll('input[data-qf-input]').forEach(function (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var val = inp.value.trim();
        if (!val) return;
        var idx = parseInt(inp.dataset.qfIdx, 10);
        var kind = inp.dataset.qfInput;
        if (kind === 'doi') {
          var clean = val.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
          mutatePubInline(idx, function (p) { p.doi = clean; }, '已保存 DOI：' + clean);
        } else if (kind === 'funding') {
          var fEntry = resolveFundingEntry(val);
          if (fEntry) {
            mutatePubInline(idx, function (p) {
              p.funding = dedupeFundingList((p.funding || []).concat([fEntry.full]));
            }, '已添加基金项目：' + fEntry.label);
          }
        }
      });
    });

    container.querySelectorAll('input[data-qf-vi]').forEach(function (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var idx = inp.dataset.qfIdx;
        var btn = container.querySelector('button[data-qf-act="save-vi"][data-qf-idx="' + idx + '"]');
        if (btn) btn.click();
      });
    });

    container.querySelectorAll('input[data-qf-pdf]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var idx = parseInt(inp.dataset.qfPdf, 10);
        var pub = state.data.publications[idx];
        if (inp.files && inp.files[0] && pub) {
          queuePdfFile(inp.files[0], pub, function (publicPath, stdFilename) {
            renderAllViews();
            showToast('已自动规范命名为 ' + stdFilename + '（发布时上传）');
          });
        }
      });
    });
  }

  /* ==================== 2. 论文库：清爽两行高扫读 + 悬停快捷复制 ==================== */
  function populatePubListFilters() {
    var years = Array.from(new Set(state.data.publications.map(function (p) {
      return Cite.extractYear(p.published_date) || Cite.extractYear(p.date);
    }).filter(Boolean))).sort().reverse();
    var ySel = $('pubListYear');
    var prevY = ySel.value;
    ySel.innerHTML = '<option value="">全部年份</option>' + years.map(function (y) {
      return '<option value="' + y + '">' + y + ' 年</option>';
    }).join('');
    ySel.value = prevY;

    var idxs = Array.from(new Set([].concat.apply([], state.data.publications.map(function (p) { return p.indexing || []; })))).sort();
    var iSel = $('pubListIndexing');
    var prevI = iSel.value;
    iSel.innerHTML = '<option value="">全部收录</option>' + idxs.map(function (t) {
      return '<option value="' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>';
    }).join('');
    iSel.value = prevI;
  }

  function renderPublicationList() {
    var q = $('pubListSearch').value.trim().toLowerCase();
    var seg = state.pubStatusSeg;
    var yearF = $('pubListYear').value;
    var idxF = $('pubListIndexing').value;
    var roleF = $('pubListRole').value;
    var missF = $('pubListMissing').value;
    var sortF = $('pubListSort').value;

    var rows = [];
    state.data.publications.forEach(function (p, idx) {
      var missing = Cite.computeMissingFields(p, 'publication');
      var effYear = Cite.extractYear(p.published_date) || Cite.extractYear(p.date);
      if (seg === 'any_missing' && missing.length === 0) return;
      if (seg === 'clean' && missing.length > 0) return;
      if (yearF && effYear !== yearF && Cite.extractYear(p.date) !== yearF) return;
      if (idxF && (p.indexing || []).indexOf(idxF) === -1) return;
      if (roleF && classifyAuthorRoleBucket(p) !== roleF) return;
      if (missF && missing.indexOf(missF) === -1) return;
      if (q) {
        var hay = [
          p.title_zh, p.title_en, p.venue_zh, p.venue_en, p.doi, p.published_date,
          p.tldr_zh, p.tldr_en,
          (p.keywords_zh || []).join(' '), (p.keywords_en || []).join(' '),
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

    var container = $('pubListContainer');
    if (rows.length === 0) {
      container.innerHTML = '<div class="empty-state">没有匹配的论文记录</div>';
      return;
    }

    var navList = rows.map(function (r) { return r.idx; });

    container.innerHTML = rows.map(function (r) {
      var p = r.pub;
      var year = Cite.extractYear(p.published_date) || Cite.extractYear(p.date);
      var role = Cite.computeAuthorRole(p.authors);

      var badgesHtml = '';
      if (role) badgesHtml += '<span class="pill pill-green">' + escapeHtml(role) + '</span>';
      (p.indexing || []).forEach(function (t) {
        badgesHtml += '<span class="pill pill-primary">' + escapeHtml(t) + '</span>';
      });
      if (p.pdf) badgesHtml += '<span class="pill pill-gray">PDF</span>';

      var missHtml = r.missing.length === 0
        ? '<span class="pill pill-green">' + ICONS.check + '完整</span>'
        : r.missing.slice(0, 3).map(function (k) {
            return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
          }).join('') + (r.missing.length > 3 ? '<span class="pill pill-amber">+' + (r.missing.length - 3) + '</span>' : '');

      var dateHints = [];
      if (p.published_date) dateHints.push('发表 ' + escapeHtml(p.published_date));
      if (p.updated_at) dateHints.push('更新 ' + escapeHtml(p.updated_at));

      return '<div class="list-row" tabindex="0" role="button" data-pub-idx="' + r.idx + '">' +
        '<div class="list-row-top">' +
          '<div class="list-row-main">' +
            '<span class="list-year">' + escapeHtml(year) + '</span>' +
            '<span class="list-title">' + escapeHtml(p.title_zh || p.title_en || '（未命名论文）') + '</span>' +
          '</div>' +
          '<div class="list-badges">' + badgesHtml + '</div>' +
        '</div>' +
        '<div class="list-row-bottom">' +
          '<div class="list-sub-left">' +
            '<span>' + escapeHtml(p.venue_zh || p.venue_en) + '</span>' +
            (dateHints.length ? '<span>· ' + dateHints.join(' · ') + '</span>' : '') +
            missHtml +
          '</div>' +
          '<div class="row-hover-actions">' +
            '<button type="button" class="btn btn-sm" data-row-act="copy-gbt" data-pub-idx="' + r.idx + '">' + ICONS.copy + '<span>复制 GB</span></button>' +
            '<button type="button" class="btn btn-sm" data-row-act="copy-apa" data-pub-idx="' + r.idx + '">' + ICONS.copy + '<span>复制 APA</span></button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-row-act="edit" data-pub-idx="' + r.idx + '">' + ICONS.edit + '<span>编辑</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    container.querySelectorAll('.list-row[data-pub-idx]').forEach(function (row) {
      row.addEventListener('click', function (e) {
        if (e.target.closest('button[data-row-act]')) return;
        openPubDrawer(parseInt(row.dataset.pubIdx, 10), { navList: navList });
      });
      row.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target === row) {
          openPubDrawer(parseInt(row.dataset.pubIdx, 10), { navList: navList });
        }
      });
    });

    container.querySelectorAll('button[data-row-act]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var idx = parseInt(btn.dataset.pubIdx, 10);
        var act = btn.dataset.rowAct;
        var p = state.data.publications[idx];
        if (!p) return;
        if (act === 'copy-gbt') {
          copyToClipboard(Cite.stripHtml(Cite.formatGbt7714(p)), '已复制 GB/T 7714 引文');
        } else if (act === 'copy-apa') {
          copyToClipboard(Cite.stripHtml(Cite.formatApa7(p)), '已复制 APA 7 引文');
        } else if (act === 'edit') {
          openPubDrawer(idx, { navList: navList });
        }
      });
    });
  }

  /* ==================== 论文双列渐进披露抽屉 + 连续补录 ==================== */
  function openPubDrawer(index, options) {
    var opts = options || {};
    var isNew = index < 0;
    var today = todayIso();
    var defaultNewPub = {
      slug: today,
      date: today,
      published_date: today,
      uploaded_at: today,
      updated_at: today,
      pub_type: 'journal-article',
      paper_lang: 'zh',
      status: 'published',
      authors: [{ name_zh: '朱禹', name_en: 'Yu Zhu', is_self: true, corresponding: false, orcid: '0000-0002-2548-828X' }]
    };
    var item = isNew
      ? normalizePublication(opts.prefill ? Object.assign({}, defaultNewPub, opts.prefill) : defaultNewPub)
      : deepClone(state.data.publications[index]);

    var defaultNav = state.data.publications.map(function (_, i) { return i; });
    var navList = Array.isArray(opts.navList) && opts.navList.length ? opts.navList : defaultNav;
    var onlyMissing = opts.onlyMissing != null ? !!opts.onlyMissing : state.drawer.onlyMissing;
    if (isNew) onlyMissing = false;

    state.drawer = {
      open: true,
      kind: 'publication',
      index: index,
      draft: item,
      onlyMissing: onlyMissing,
      previewTab: state.drawer.previewTab || 'cite',
      navList: isNew ? [] : navList
    };

    $('editorDrawer').classList.remove('drawer-narrow');
    $('drawerTitle').textContent = isNew ? '新增论文' : ('编辑论文 · ' + (item.slug || item.date));

    // 抽屉顶栏连续翻页与「仅看缺项」开关
    var pos = navList.indexOf(index);
    var showNav = !isNew && pos !== -1 && navList.length > 1;
    $('drawerPos').hidden = !showNav;
    if (showNav) $('drawerPos').textContent = (pos + 1) + ' / ' + navList.length;

    $('btnToggleOnlyMissing').hidden = isNew;
    $('btnToggleOnlyMissing').classList.toggle('active', onlyMissing);
    $('btnToggleOnlyMissing').setAttribute('aria-pressed', String(onlyMissing));

    $('btnDrawerPrev').hidden = !showNav;
    $('btnDrawerNext').hidden = !showNav;
    if (showNav) {
      $('btnDrawerPrev').disabled = (pos <= 0);
      $('btnDrawerNext').disabled = (pos >= navList.length - 1);
    }

    var hasNext = showNav && pos < navList.length - 1;
    $('btnDrawerSaveNext').hidden = !hasNext;
    $('btnDrawerSave').classList.toggle('btn-primary', !hasNext);

    $('drawerFooterLeft').innerHTML = isNew
      ? '<span class="section-sub">暂存后点击顶栏「发布上线」一次性原子提交</span>'
      : '<button type="button" class="btn btn-danger-ghost btn-sm" id="btnDrawerDelete">' + ICONS.trash + '<span>删除此论文</span></button>';

    renderPubDrawerBody();
    openDrawerShell();

    var delBtn = $('btnDrawerDelete');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        if (!window.confirm('确认删除论文「' + (item.title_zh || item.title_en) + '」？')) return;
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
    var missingArr = Cite.computeMissingFields(p, 'publication');
    var missing = new Set(missingArr);
    var has = function (k) { return missing.has(k); };
    var dot = function (k) { return has(k) ? '<span class="field-missing-dot" title="此项待补全"></span>' : ''; };
    var fieldCls = function (keys) {
      var arr = Array.isArray(keys) ? keys : [keys];
      var hit = arr.some(function (k) { return k && has(k); });
      return hit ? 'field-missing' : 'is-filled-hidden';
    };

    var seoMissingCount = (has('missing_tldr') ? 1 : 0) + (has('missing_keywords') ? 1 : 0);
    var openSeo = state.drawer.onlyMissing && seoMissingCount > 0;
    var openAdv = !!(p.citation_gbt_override || p.citation_apa_override);

    var allDoneBanner = (state.drawer.onlyMissing && missingArr.length === 0)
      ? '<div class="clean-notice" style="margin-bottom:16px;width:100%;justify-content:center;">' + ICONS.check + '<span>当前论文全部元数据均已完整，可按 ⌘↵ 进入下一篇</span></div>'
      : '';

    $('drawerBody').classList.toggle('only-missing-active', state.drawer.onlyMissing);

    $('drawerBody').innerHTML =
      allDoneBanner +
      '<div class="smart-bar is-filled-hidden" id="pdfDropzone">' +
        '<input type="text" class="input" id="smartDoiInput" placeholder="输入 DOI 自动抓取（Crossref + OpenAlex）" value="' + escapeHtml(p.doi) + '">' +
        '<button type="button" class="btn btn-primary btn-sm" id="btnFetchDoi">' + ICONS.search + '<span>DOI 抓取</span></button>' +
        '<button type="button" class="btn btn-sm" id="btnOpenCiteModal">' + ICONS.sparkles + '<span>粘贴引文</span></button>' +
        '<label class="btn btn-sm">' + ICONS.upload + '<span>传 PDF</span><input type="file" accept=".pdf,application/pdf" id="pdfFileInput" hidden></label>' +
      '</div>' +

      '<div class="editor-two-col">' +
        '<div id="pubFormCol">' +
          /* ① 核心书目（默认展开） */
          '<div class="form-section-title is-filled-hidden"><span>1 · 核心书目</span><span class="section-sub" id="pdfStatusInline">' + (p.pdf ? ('PDF: ' + escapeHtml(p.pdf)) : '未绑定 PDF') + '</span></div>' +
          '<div class="form-field is-filled-hidden"><label>中文题名 (title_zh)</label><input class="input" data-f="title_zh" value="' + escapeHtml(p.title_zh) + '"></div>' +
          '<div class="form-field is-filled-hidden"><label>英文题名 (title_en)</label><input class="input" data-f="title_en" value="' + escapeHtml(p.title_en) + '"></div>' +
          '<div class="form-grid-2 is-filled-hidden">' +
            '<div class="form-field"><label>中文期刊 / 会议 (venue_zh)</label><input class="input" data-f="venue_zh" value="' + escapeHtml(p.venue_zh) + '"></div>' +
            '<div class="form-field"><label>英文期刊 / 会议 (venue_en)</label><input class="input" data-f="venue_en" value="' + escapeHtml(p.venue_en) + '"></div>' +
          '</div>' +
          '<div class="form-grid-3 is-filled-hidden">' +
            '<div class="form-field"><label>发表日期 (published_date)</label><input class="input" data-f="published_date" value="' + escapeHtml(p.published_date) + '" placeholder="YYYY-MM-DD / YYYY-MM / YYYY"></div>' +
            '<div class="form-field"><label>文献类型</label><select class="select" data-f="pub_type">' +
              '<option value="journal-article"' + (p.pub_type === 'journal-article' ? ' selected' : '') + '>期刊论文</option>' +
              '<option value="paper-conference"' + (p.pub_type === 'paper-conference' ? ' selected' : '') + '>会议论文</option>' +
              '<option value="chapter"' + (p.pub_type === 'chapter' ? ' selected' : '') + '>专著 / 章节</option>' +
              '<option value="preprint"' + (p.pub_type === 'preprint' ? ' selected' : '') + '>预印本</option>' +
            '</select></div>' +
            '<div class="form-field"><label>原文语种 / 状态</label><div style="display:flex;gap:6px;">' +
              '<select class="select" data-f="paper_lang" aria-label="原文语种"><option value="zh"' + (p.paper_lang === 'zh' ? ' selected' : '') + '>中</option><option value="en"' + (p.paper_lang === 'en' ? ' selected' : '') + '>英</option></select>' +
              '<select class="select" data-f="status" aria-label="状态">' +
                '<option value="published"' + (p.status === 'published' ? ' selected' : '') + '>已刊</option>' +
                '<option value="accepted"' + (p.status === 'accepted' ? ' selected' : '') + '>录用</option>' +
                '<option value="preprint"' + (p.status === 'preprint' ? ' selected' : '') + '>预印</option>' +
                '<option value="not-presented"' + (p.status === 'not-presented' ? ' selected' : '') + '>未报告</option>' +
              '</select>' +
            '</div></div>' +
          '</div>' +

          '<div class="form-grid-3">' +
            '<div class="form-field ' + fieldCls('missing_vol_issue') + '"><label>卷 (volume)' + dot('missing_vol_issue') + '</label><input class="input" data-f="volume" value="' + escapeHtml(p.volume) + '"></div>' +
            '<div class="form-field ' + fieldCls('missing_vol_issue') + '"><label>期 (issue)' + dot('missing_vol_issue') + '</label><input class="input" data-f="issue" value="' + escapeHtml(p.issue) + '"></div>' +
            '<div class="form-field ' + fieldCls('missing_pages') + '"><label>页码 / 文章号 (pages)' + dot('missing_pages') + '</label><input class="input" data-f="pages" value="' + escapeHtml(p.pages) + '"></div>' +
          '</div>' +

          '<div class="form-grid-2">' +
            '<div class="form-field ' + fieldCls('missing_doi') + '"><label>纯 DOI（不含前缀）' + dot('missing_doi') + '</label><input class="input" data-f="doi" value="' + escapeHtml(p.doi) + '" placeholder="10.xxxx/..."></div>' +
            '<div class="form-field ' + fieldCls('missing_pdf') + '"><label>站内 PDF 路径' + dot('missing_pdf') + '</label>' +
              '<div style="display:flex;gap:6px;"><input class="input" data-f="pdf" value="' + escapeHtml(p.pdf) + '" placeholder="/files/publications/xxx.pdf">' +
              '<label class="btn btn-sm" style="flex-shrink:0;">' + ICONS.upload + '<span>上传</span><input type="file" accept=".pdf,application/pdf" id="pdfFileInputInline" hidden></label></div>' +
              '<div class="form-hint">上传将自动改名为纯英文语义标准名，保证全球访问不断链</div>' +
            '</div>' +
          '</div>' +

          /* ② 作者与报奖标签（默认展开） */
          '<div class="form-section-title is-filled-hidden">' +
            '<span>2 · 作者与报奖标签（位次：<strong id="liveAuthorRole" style="color:var(--accent-green);">' + escapeHtml(Cite.computeAuthorRole(p.authors) || '未标记本人') + '</strong>）</span>' +
            '<button type="button" class="btn btn-sm" id="btnAddAuthor">' + ICONS.plus + '<span>添加作者</span></button>' +
          '</div>' +
          '<div class="form-field is-filled-hidden">' +
            '<table class="author-table"><thead><tr><th>中文名</th><th>英文名（如 Yu Zhu）</th><th style="width:146px;text-align:center;">本人 / 通信 / 排序</th></tr></thead>' +
            '<tbody id="authorRowsBody"></tbody></table>' +
          '</div>' +
          '<div class="form-field ' + fieldCls('missing_indexing') + '">' +
            '<label>收录级别（点击胶囊勾选）' + dot('missing_indexing') + '</label>' +
            '<div class="chip-list" id="pubIndexingChipList"></div>' +
            '<div style="display:flex;gap:6px;"><input class="input input-sm" id="customIndexingInput" placeholder="自定义收录标签，回车添加"><button type="button" class="btn btn-sm" id="btnAddIndexing">添加</button></div>' +
          '</div>' +
          '<div class="form-field ' + fieldCls('missing_funding') + '">' +
            '<label>基金资助编号（点击常用基金或输入回车）' + dot('missing_funding') + '</label>' +
            '<div class="chip-list" id="pubFundingChipList"></div>' +
            '<div style="display:flex;gap:6px;"><input class="input input-sm" id="customFundingInput" placeholder="输入基金编号/名称，回车添加"><button type="button" class="btn btn-sm" id="btnAddFunding">添加</button></div>' +
          '</div>' +

          /* ③ 摘要与关键词（渐进披露折叠组） */
          '<details class="disclosure ' + (seoMissingCount > 0 ? '' : 'is-filled-hidden') + '"' + (openSeo ? ' open' : '') + '>' +
            '<summary>' +
              '<span>3 · 摘要与关键词（SEO / GEO）' + (seoMissingCount > 0 ? '<span class="field-missing-dot"></span>' : '') + '</span>' +
              '<span class="section-sub">' + (seoMissingCount > 0 ? (seoMissingCount + ' 项待补') : '已完整') + '</span>' +
            '</summary>' +
            '<div class="disclosure-body">' +
              '<div class="form-grid-2">' +
                '<div class="form-field ' + fieldCls('missing_keywords') + '"><label>中文关键词（逗号分隔）' + dot('missing_keywords') + '</label><input class="input" id="inputKwZh" value="' + escapeHtml((p.keywords_zh || []).join('，')) + '"></div>' +
                '<div class="form-field ' + fieldCls('missing_keywords') + '"><label>英文关键词（逗号分隔）' + dot('missing_keywords') + '</label><input class="input" id="inputKwEn" value="' + escapeHtml((p.keywords_en || []).join(', ')) + '"></div>' +
              '</div>' +
              '<div class="form-field ' + fieldCls('missing_tldr') + '"><label>一句话核心发现 · 中文 (tldr_zh)' + dot('missing_tldr') + '</label><textarea class="textarea" data-f="tldr_zh" rows="2">' + escapeHtml(p.tldr_zh) + '</textarea></div>' +
              '<div class="form-field ' + fieldCls('missing_tldr') + '"><label>One-sentence TL;DR · English (tldr_en)' + dot('missing_tldr') + '</label><textarea class="textarea" data-f="tldr_en" rows="2">' + escapeHtml(p.tldr_en) + '</textarea></div>' +
              '<div class="form-grid-2 is-filled-hidden">' +
                '<div class="form-field"><label>详情页中文备注 (note_zh)</label><textarea class="textarea" data-f="note_zh" rows="2">' + escapeHtml(p.note_zh) + '</textarea></div>' +
                '<div class="form-field"><label>详情页英文备注 (note_en)</label><textarea class="textarea" data-f="note_en" rows="2">' + escapeHtml(p.note_en) + '</textarea></div>' +
              '</div>' +
            '</div>' +
          '</details>' +

          /* ④ 归档、日期与高级覆盖（渐进披露折叠组） */
          '<details class="disclosure is-filled-hidden"' + (openAdv ? ' open' : '') + '>' +
            '<summary>' +
              '<span>4 · 归档日期、外链与手动覆盖引文</span>' +
              '<span class="section-sub">' + ((p.citation_gbt_override || p.citation_apa_override) ? '已启用手动覆盖' : '自动维护') + '</span>' +
            '</summary>' +
            '<div class="disclosure-body">' +
              '<div class="form-grid-2">' +
                '<div class="form-field"><label>URL Slug（唯一标识）</label><input class="input" data-f="slug" value="' + escapeHtml(p.slug) + '"></div>' +
                '<div class="form-field"><label>归档 / 排序日期 (date)</label><input class="input" type="date" data-f="date" value="' + escapeHtml(p.date) + '"></div>' +
              '</div>' +
              '<div class="form-grid-2">' +
                '<div class="form-field"><label>上传日期 (uploaded_at)</label><input class="input" type="date" data-f="uploaded_at" value="' + escapeHtml(p.uploaded_at) + '"></div>' +
                '<div class="form-field"><label>最近修改 (保存自动刷新)</label><input class="input" type="date" data-f="updated_at" value="' + escapeHtml(p.updated_at) + '"></div>' +
              '</div>' +
              '<div class="form-grid-2">' +
                '<div class="form-field"><label>外部全文链接 (external_url)</label><input class="input" data-f="external_url" value="' + escapeHtml(p.external_url) + '" placeholder="https://..."></div>' +
                '<div class="form-field" style="display:flex;align-items:flex-end;padding-bottom:8px;">' +
                  '<label class="checkbox-inline"><input type="checkbox" id="chkDoiExempt"' + (p.doi_exempt ? ' checked' : '') + '> 此篇无需 DOI（豁免缺失体检）</label>' +
                '</div>' +
              '</div>' +
              '<div class="form-field"><label>特例手动覆盖 GB/T 7714（留空自动拼接）</label><textarea class="textarea" data-f="citation_gbt_override" rows="2">' + escapeHtml(p.citation_gbt_override) + '</textarea></div>' +
              '<div class="form-field"><label>特例手动覆盖 APA 7（留空自动拼接）</label><textarea class="textarea" data-f="citation_apa_override" rows="2">' + escapeHtml(p.citation_apa_override) + '</textarea></div>' +
            '</div>' +
          '</details>' +
        '</div>' +

        /* 右侧 Sticky 减负预览区（Tab 切换：引文预览 / BibTeX） */
        '<div class="preview-sticky">' +
          '<div class="segmented" id="previewTabSwitch" style="align-self:flex-start;">' +
            '<button type="button" class="seg-btn ' + (state.drawer.previewTab === 'cite' ? 'active' : '') + '" data-ptab="cite">引文预览</button>' +
            '<button type="button" class="seg-btn ' + (state.drawer.previewTab === 'bibtex' ? 'active' : '') + '" data-ptab="bibtex">BibTeX</button>' +
          '</div>' +
          '<div id="previewPaneCite"' + (state.drawer.previewTab !== 'cite' ? ' hidden' : '') + ' style="display:flex;flex-direction:column;gap:12px;">' +
            '<div class="preview-box">' +
              '<div class="preview-box-label"><span>GB/T 7714-2015</span><button type="button" class="btn btn-ghost btn-sm" id="btnCopyLiveGbt">' + ICONS.copy + '<span>复制</span></button></div>' +
              '<div class="preview-cite" id="livePreviewGbt"></div>' +
            '</div>' +
            '<div class="preview-box">' +
              '<div class="preview-box-label"><span>APA 7th</span><button type="button" class="btn btn-ghost btn-sm" id="btnCopyLiveApa">' + ICONS.copy + '<span>复制</span></button></div>' +
              '<div class="preview-cite" id="livePreviewApa"></div>' +
            '</div>' +
          '</div>' +
          '<div id="previewPaneBib"' + (state.drawer.previewTab !== 'bibtex' ? ' hidden' : '') + '>' +
            '<div class="preview-box">' +
              '<div class="preview-box-label"><span>BibTeX（ORCID / ResearchGate）</span><button type="button" class="btn btn-ghost btn-sm" id="btnCopyLiveBib">' + ICONS.copy + '<span>复制</span></button></div>' +
              '<pre class="preview-code" id="livePreviewBib"></pre>' +
            '</div>' +
          '</div>' +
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
        if (el.dataset.f === 'doi' && $('smartDoiInput')) $('smartDoiInput').value = el.value;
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

    function addCustomIndexing() {
      var val = $('customIndexingInput').value.trim();
      if (!val) return;
      var k = val.toLowerCase();
      var exists = (p.indexing || []).some(function (t) { return String(t).trim().toLowerCase() === k; });
      if (exists) {
        showToast('该收录级别已选中');
      } else {
        p.indexing = dedupeIndexingList((p.indexing || []).concat([val]));
      }
      $('customIndexingInput').value = '';
      renderPubChips();
    }
    function addCustomFunding() {
      var val = $('customFundingInput').value.trim();
      if (!val) return;
      var entry = resolveFundingEntry(val);
      if (!entry) return;
      var exists = (p.funding || []).some(function (f) { return extractFundingKey(f) === entry.key; });
      if (exists) {
        showToast('该基金项目已选中：' + entry.label);
      } else {
        p.funding = dedupeFundingList((p.funding || []).concat([entry.full]));
        showToast('已添加基金项目：' + entry.label);
      }
      $('customFundingInput').value = '';
      renderPubChips();
    }
    $('btnAddIndexing').addEventListener('click', addCustomIndexing);
    $('customIndexingInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addCustomIndexing(); } });
    $('btnAddFunding').addEventListener('click', addCustomFunding);
    $('customFundingInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addCustomFunding(); } });

    // 右侧预览 Tab 切换与一键复制
    $('previewTabSwitch').querySelectorAll('button[data-ptab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.drawer.previewTab = btn.dataset.ptab;
        $('previewTabSwitch').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        $('previewPaneCite').hidden = (state.drawer.previewTab !== 'cite');
        $('previewPaneBib').hidden = (state.drawer.previewTab !== 'bibtex');
      });
    });

    $('btnCopyLiveGbt').addEventListener('click', function () {
      copyToClipboard(Cite.stripHtml(Cite.formatGbt7714(p)), '已复制 GB/T 7714 引文');
    });
    $('btnCopyLiveApa').addEventListener('click', function () {
      copyToClipboard(Cite.stripHtml(Cite.formatApa7(p)), '已复制 APA 7 引文');
    });
    $('btnCopyLiveBib').addEventListener('click', function () {
      copyToClipboard(Cite.formatBibtex(p), '已复制 BibTeX');
    });

    // DOI 自动抓取
    $('btnFetchDoi').addEventListener('click', function () {
      var doiVal = $('smartDoiInput').value.trim();
      if (!doiVal) return showToast('请先输入 DOI');
      var btn = $('btnFetchDoi');
      btn.disabled = true;
      btn.textContent = '抓取中...';
      GH.fetchDoiMetadata(doiVal)
        .then(function (res) {
          var d = res.data || {};
          Object.keys(d).forEach(function (k) {
            if (k === 'authors' && Array.isArray(d.authors) && d.authors.length > 0) p.authors = d.authors;
            else if (d[k]) p[k] = d[k];
          });
          if (state.drawer.index < 0 && d.date) p.slug = d.date;
          renderPubDrawerBody();
          showToast('已从 ' + res.source + ' 自动回填元数据');
        })
        .catch(function (err) {
          showToast('DOI 抓取失败：' + err.message);
          btn.disabled = false;
          btn.innerHTML = ICONS.search + '<span>DOI 抓取</span>';
        });
    });

    $('btnOpenCiteModal').addEventListener('click', function () {
      $('citePasteInput').value = '';
      $('citeModal').hidden = false;
      $('citePasteInput').focus();
    });

    // PDF 拖拽与双入口选择上传
    function onPdfPicked(file) {
      queuePdfFile(file, p, function (publicPath, stdFilename) {
        var pdfInput = $('drawerBody').querySelector('[data-f="pdf"]');
        if (pdfInput) pdfInput.value = publicPath;
        var st = $('pdfStatusInline');
        if (st) st.textContent = 'PDF: ' + publicPath;
        showToast('已自动规范命名为 ' + stdFilename + '（发布时上传）');
      });
    }
    var dz = $('pdfDropzone');
    [$('pdfFileInput'), $('pdfFileInputInline')].forEach(function (inp) {
      if (inp) {
        inp.addEventListener('change', function () {
          if (inp.files && inp.files[0]) onPdfPicked(inp.files[0]);
        });
      }
    });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('dragover'); });
    dz.addEventListener('drop', function (e) {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) onPdfPicked(e.dataTransfer.files[0]);
    });
  }

  function renderAuthorRows() {
    var p = state.drawer.draft;
    var tbody = $('authorRowsBody');
    if (!tbody) return;
    if (!p.authors.length) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--muted);padding:12px;">暂无作者，点击右上角「添加作者」</td></tr>';
      return;
    }
    tbody.innerHTML = p.authors.map(function (a, i) {
      return '<tr>' +
        '<td><input class="input" data-au-i="' + i + '" data-au-f="name_zh" value="' + escapeHtml(a.name_zh) + '" placeholder="中文名"></td>' +
        '<td><input class="input" data-au-i="' + i + '" data-au-f="name_en" value="' + escapeHtml(a.name_en) + '" placeholder="Yu Zhu"></td>' +
        '<td style="text-align:center;"><div class="author-actions">' +
          '<button type="button" class="icon-btn ' + (a.is_self ? 'active-self' : '') + '" data-au-act="self" data-au-i="' + i + '" title="标记为本人" aria-label="标记为本人">我</button>' +
          '<button type="button" class="icon-btn ' + (a.corresponding ? 'active-star' : '') + '" data-au-act="corr" data-au-i="' + i + '" title="切换通信作者" aria-label="切换通信作者">' + ICONS.star + '</button>' +
          '<button type="button" class="icon-btn" data-au-act="up" data-au-i="' + i + '" title="上移" aria-label="上移">' + ICONS.up + '</button>' +
          '<button type="button" class="icon-btn" data-au-act="down" data-au-i="' + i + '" title="下移" aria-label="下移">' + ICONS.down + '</button>' +
          '<button type="button" class="icon-btn" data-au-act="del" data-au-i="' + i + '" title="删除" aria-label="删除">' + ICONS.x + '</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');

    tbody.querySelectorAll('input[data-au-i]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        p.authors[parseInt(inp.dataset.auI, 10)][inp.dataset.auF] = inp.value;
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
    p.indexing = dedupeIndexingList(p.indexing);
    p.funding = dedupeFundingList(p.funding);

    var selectedIdxKeys = new Set(p.indexing.map(function (t) { return t.toLowerCase(); }));
    var allIdx = buildIndexingCatalogOptions(p.indexing);
    $('pubIndexingChipList').innerHTML = allIdx.map(function (tag) {
      var sel = selectedIdxKeys.has(tag.toLowerCase());
      return '<button type="button" class="chip ' + (sel ? 'selected' : '') + '" data-chip-type="indexing" data-chip-val="' + escapeHtml(tag) + '">' + escapeHtml(tag) + '</button>';
    }).join('');

    var selectedFundKeys = new Set(p.funding.map(extractFundingKey));
    var allFundOpts = buildFundingCatalogOptions(p.funding);
    $('pubFundingChipList').innerHTML = allFundOpts.map(function (opt) {
      var sel = selectedFundKeys.has(opt.key);
      return '<button type="button" class="chip ' + (sel ? 'selected' : '') + '" data-chip-type="funding" data-chip-key="' + escapeHtml(opt.key) + '" data-chip-val="' + escapeHtml(opt.full) + '" title="' + escapeHtml(opt.full) + '">' + escapeHtml(opt.label) + '</button>';
    }).join('');

    $('drawerBody').querySelectorAll('button[data-chip-type]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.chipType;
        var val = btn.dataset.chipVal;
        if (key === 'indexing') {
          var low = val.trim().toLowerCase();
          var existsIdx = p.indexing.some(function (t) { return t.toLowerCase() === low; });
          if (existsIdx) {
            p.indexing = p.indexing.filter(function (t) { return t.toLowerCase() !== low; });
          } else {
            p.indexing = dedupeIndexingList(p.indexing.concat([val]));
          }
        } else if (key === 'funding') {
          var fKey = btn.dataset.chipKey || extractFundingKey(val);
          var existsFund = p.funding.some(function (f) { return extractFundingKey(f) === fKey; });
          if (existsFund) {
            p.funding = p.funding.filter(function (f) { return extractFundingKey(f) !== fKey; });
          } else {
            p.funding = dedupeFundingList(p.funding.concat([val]));
          }
        }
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
    if (gbtEl) gbtEl.innerHTML = sanitizeCiteHtml(Cite.formatGbt7714(p)) || '<span style="color:var(--muted)">填写题名与作者后实时生成...</span>';
    var apaEl = $('livePreviewApa');
    if (apaEl) apaEl.innerHTML = sanitizeCiteHtml(Cite.formatApa7(p)) || '<span style="color:var(--muted)">填写英文题名与作者后实时生成...</span>';
    var bibEl = $('livePreviewBib');
    if (bibEl) bibEl.textContent = Cite.formatBibtex(p);
  }

  /* ==================== 3. 奖项库 ==================== */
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

    var container = $('awardListContainer');
    if (rows.length === 0) {
      container.innerHTML = '<div class="empty-state">没有匹配的奖项记录</div>';
      return;
    }

    container.innerHTML = rows.map(function (r) {
      var a = r.award;
      var missHtml = r.missing.map(function (k) {
        return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
      }).join('');
      return '<div class="list-row" tabindex="0" role="button" data-award-idx="' + r.idx + '">' +
        '<div class="list-row-top">' +
          '<div class="list-row-main">' +
            '<span class="list-year">#' + escapeHtml(a.order) + '</span>' +
            '<span class="list-title">' + escapeHtml(a.title_zh || a.title_en) + '</span>' +
          '</div>' +
          '<div class="list-badges">' +
            (a.level ? '<span class="pill pill-primary">' + escapeHtml(a.level) + '</span>' : '') +
            (a.date ? '<span class="pill pill-gray">' + escapeHtml(a.date) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="list-row-bottom">' +
          '<div class="list-sub-left">' +
            '<span>' + escapeHtml(a.issuer_zh || a.title_en) + '</span>' +
            (a.updated_at ? '<span>· 更新 ' + escapeHtml(a.updated_at) + '</span>' : '') +
            missHtml +
          '</div>' +
          '<div class="row-hover-actions">' +
            '<button type="button" class="btn btn-ghost btn-sm" data-award-edit="' + r.idx + '">' + ICONS.edit + '<span>编辑</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    container.querySelectorAll('.list-row[data-award-idx]').forEach(function (row) {
      row.addEventListener('click', function () {
        openAwardDrawer(parseInt(row.dataset.awardIdx, 10));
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

    state.drawer = { open: true, kind: 'award', index: index, draft: item, onlyMissing: false, previewTab: 'cite', navList: [] };
    $('editorDrawer').classList.add('drawer-narrow');
    $('drawerTitle').textContent = isNew ? '新增奖项' : ('编辑奖项 · ' + item.slug);
    hidePubOnlyDrawerControls();

    $('drawerFooterLeft').innerHTML = isNew
      ? ''
      : '<button type="button" class="btn btn-danger-ghost btn-sm" id="btnDrawerDelete">' + ICONS.trash + '<span>删除此奖项</span></button>';

    var levels = ['国家级', '省部级', '校级', '国际/学会'];
    $('drawerBody').classList.remove('only-missing-active');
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
      '<div class="form-field"><label>中文详情正文 (detail_zh)</label><textarea class="textarea" data-f="detail_zh" rows="3">' + escapeHtml(item.detail_zh) + '</textarea></div>' +
      '<div class="form-field"><label>英文详情正文 (detail_en)</label><textarea class="textarea" data-f="detail_en" rows="3">' + escapeHtml(item.detail_en) + '</textarea></div>' +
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
        $('awardLevelChips').querySelectorAll('button').forEach(function (b) { b.classList.toggle('selected', b === btn); });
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

  /* ==================== 4. 学术报告 ==================== */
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

    var container = $('talkListContainer');
    if (rows.length === 0) {
      container.innerHTML = '<div class="empty-state">没有匹配的报告或会议记录</div>';
      return;
    }

    container.innerHTML = rows.map(function (r) {
      var t = r.talk;
      var missHtml = r.missing.map(function (k) {
        return '<span class="pill pill-amber">' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span>';
      }).join('');
      return '<div class="list-row" tabindex="0" role="button" data-talk-idx="' + r.idx + '">' +
        '<div class="list-row-top">' +
          '<div class="list-row-main">' +
            '<span class="list-year" style="min-width:86px;">' + escapeHtml(t.date) + '</span>' +
            '<span class="list-title">' + escapeHtml(t.title_zh || t.title_en) + '</span>' +
          '</div>' +
          '<div class="list-badges"><span class="pill pill-gray">' + escapeHtml(TALK_CAT_LABELS[t.category] || t.category) + '</span></div>' +
        '</div>' +
        '<div class="list-row-bottom" style="padding-left:96px;">' +
          '<div class="list-sub-left">' +
            '<span>' + escapeHtml([t.event_zh, t.location_zh].filter(Boolean).join(' · ')) + '</span>' +
            (t.updated_at ? '<span>· 更新 ' + escapeHtml(t.updated_at) + '</span>' : '') +
            missHtml +
          '</div>' +
          '<div class="row-hover-actions">' +
            '<button type="button" class="btn btn-ghost btn-sm">' + ICONS.edit + '<span>编辑</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    container.querySelectorAll('.list-row[data-talk-idx]').forEach(function (row) {
      row.addEventListener('click', function () {
        openTalkDrawer(parseInt(row.dataset.talkIdx, 10));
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

    state.drawer = { open: true, kind: 'talk', index: index, draft: item, onlyMissing: false, previewTab: 'cite', navList: [] };
    $('editorDrawer').classList.add('drawer-narrow');
    $('drawerTitle').textContent = isNew ? '新增学术报告 / 会议' : ('编辑记录 · ' + item.id);
    hidePubOnlyDrawerControls();

    $('drawerFooterLeft').innerHTML = isNew
      ? ''
      : '<button type="button" class="btn btn-danger-ghost btn-sm" id="btnDrawerDelete">' + ICONS.trash + '<span>删除此记录</span></button>';

    $('drawerBody').classList.remove('only-missing-active');
    $('drawerBody').innerHTML =
      '<div class="form-grid-3">' +
        '<div class="form-field"><label>ID</label><input class="input" data-f="id" value="' + escapeHtml(item.id) + '"></div>' +
        '<div class="form-field"><label>日期</label><input class="input" data-f="date" value="' + escapeHtml(item.date) + '" placeholder="如 2026-05-17"></div>' +
        '<div class="form-field"><label>分类</label><select class="select" data-f="category">' +
          '<option value="talk"' + (item.category === 'talk' ? ' selected' : '') + '>学术报告</option>' +
          '<option value="teaching"' + (item.category === 'teaching' ? ' selected' : '') + '>讲座与教学</option>' +
          '<option value="conference"' + (item.category === 'conference' ? ' selected' : '') + '>会议交流</option>' +
        '</select></div>' +
      '</div>' +
      '<div class="form-field"><label>中文标题 (title_zh)</label><input class="input" data-f="title_zh" value="' + escapeHtml(item.title_zh) + '"></div>' +
      '<div class="form-field"><label>英文标题 (title_en)</label><input class="input" data-f="title_en" value="' + escapeHtml(item.title_en) + '"></div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>会议 / 课程 · 中文</label><input class="input" data-f="event_zh" value="' + escapeHtml(item.event_zh) + '"></div>' +
        '<div class="form-field"><label>Event / Course · EN</label><input class="input" data-f="event_en" value="' + escapeHtml(item.event_en) + '"></div>' +
      '</div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>地点 · 中文</label><input class="input" data-f="location_zh" value="' + escapeHtml(item.location_zh) + '"></div>' +
        '<div class="form-field"><label>Location · EN</label><input class="input" data-f="location_en" value="' + escapeHtml(item.location_en) + '"></div>' +
      '</div>' +
      '<div class="form-grid-2">' +
        '<div class="form-field"><label>角色 / 主办方 · 中文</label><input class="input" data-f="role_zh" value="' + escapeHtml(item.role_zh) + '"></div>' +
        '<div class="form-field"><label>Role / Organizer · EN</label><input class="input" data-f="role_en" value="' + escapeHtml(item.role_en) + '"></div>' +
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

  /* ==================== 抽屉通用控制与连续保存 ==================== */
  function hidePubOnlyDrawerControls() {
    $('drawerPos').hidden = true;
    $('btnToggleOnlyMissing').hidden = true;
    $('btnDrawerPrev').hidden = true;
    $('btnDrawerNext').hidden = true;
    $('btnDrawerSaveNext').hidden = true;
    $('btnDrawerSave').classList.add('btn-primary');
  }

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

  function commitCurrentDrawerDraft(keepOrderForStep) {
    if (!state.drawer.open || !state.drawer.draft) return false;
    var kind = state.drawer.kind;
    var idx = state.drawer.index;
    var item = state.drawer.draft;
    var today = todayIso();

    if (!item.uploaded_at) item.uploaded_at = today;
    item.updated_at = today;

    if (kind === 'publication') {
      if (!item.slug) item.slug = item.date || today;
      if (idx < 0) {
        state.data.publications.unshift(item);
      } else {
        state.data.publications[idx] = item;
      }
      if (!keepOrderForStep) {
        state.data.publications.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
      }
      markDirty('_data/publications.yml');
    } else if (kind === 'award') {
      if (idx < 0) state.data.awards.push(item);
      else state.data.awards[idx] = item;
      state.data.awards.sort(function (a, b) { return (Number(a.order) || 999) - (Number(b.order) || 999); });
      markDirty('_data/awards.yml');
    } else if (kind === 'talk') {
      if (idx < 0) state.data.talks.unshift(item);
      else state.data.talks[idx] = item;
      state.data.talks.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
      markDirty('_data/talks.yml');
    } else if (kind === 'submission') {
      var Sub = window.ScholarSubmissions;
      var norm = Sub ? Sub.normalizeRecord(item, idx < 0 ? state.privateSub.list.length : idx) : item;
      if (!norm.title) {
        showToast('请先填写稿件题名');
        return false;
      }
      if (!norm.id && Sub) {
        norm.id = Sub.generateSubmissionId(norm.submitted_at || today, state.privateSub.list);
      }
      norm.updated_at = today;
      if (idx < 0) state.privateSub.list.unshift(norm);
      else state.privateSub.list[idx] = norm;
      markPrivateDirty();
      return true;
    }
    return true;
  }

  function saveDrawerAndClose() {
    var kind = state.drawer.kind;
    if (!commitCurrentDrawerDraft(false)) return;
    closeDrawerShell();
    if (kind === 'submission') {
      renderSubmissionsView();
      showToast('已暂存至私密草稿（请点击「保存至私有库」同步）');
    } else {
      renderAllViews();
      showToast('已暂存修改');
    }
  }

  function stepPubDrawer(delta, saveFirst) {
    if (!state.drawer.open || state.drawer.kind !== 'publication') return;
    var navList = state.drawer.navList || [];
    var curPos = navList.indexOf(state.drawer.index);
    if (curPos === -1) return;
    var targetPos = curPos + delta;
    if (saveFirst) {
      commitCurrentDrawerDraft(true);
      renderAllViews();
    }
    if (targetPos < 0 || targetPos >= navList.length) {
      if (saveFirst) {
        closeDrawerShell();
        showToast('已保存最后一条记录');
      }
      return;
    }
    openPubDrawer(navList[targetPos], {
      onlyMissing: state.drawer.onlyMissing,
      navList: navList
    });
    if (saveFirst) showToast('已暂存，切换至下一篇（' + (targetPos + 1) + ' / ' + navList.length + '）');
  }

  /* ==================== 7. 投稿追踪（私密工作区 · 物理隔离独立私有库） ==================== */
  function savePrivateLocalDraft() {
    try {
      if (!state.privateDirty) {
        window.localStorage.removeItem(PRIVATE_DRAFT_KEY);
      } else {
        window.localStorage.setItem(PRIVATE_DRAFT_KEY, JSON.stringify({
          savedAt: new Date().toISOString(),
          list: state.privateSub.list
        }));
      }
    } catch (e) {}
  }

  function markPrivateDirty() {
    state.privateDirty = true;
    savePrivateLocalDraft();
    updateSubActiveBadge();
  }

  function clearPrivateDirty() {
    state.privateDirty = false;
    try { window.localStorage.removeItem(PRIVATE_DRAFT_KEY); } catch (e) {}
  }

  function updateSubActiveBadge() {
    var badge = $('navSubActiveCount');
    if (!badge) return;
    var Sub = window.ScholarSubmissions;
    if ((!state.privateSub.loaded && !state.privateSub.localPreview) || !Sub) {
      badge.hidden = true;
      return;
    }
    var activeCnt = state.privateSub.list.filter(function (it) { return Sub.isActiveStatus(it.status); }).length;
    if (activeCnt > 0) {
      badge.textContent = String(activeCnt);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  function syncPrivateSettingsInputs() {
    var cfg = GH.getPrivateRepoConfig();
    if ($('subCfgOwner')) $('subCfgOwner').value = cfg.owner;
    if ($('subCfgRepo')) $('subCfgRepo').value = cfg.repo;
    if ($('subCfgPath')) $('subCfgPath').value = cfg.path;
  }

  function loadPrivateSubmissions(silent) {
    var Sub = window.ScholarSubmissions;
    if (state.mode !== 'github' || !state.token) {
      renderSubmissionsView();
      return Promise.resolve();
    }
    var cfg = GH.getPrivateRepoConfig();
    state.privateSub.loading = true;
    state.privateSub.error = '';
    state.privateSub.localPreview = false;
    if (!silent) renderSubmissionsView();

    return GH.fetchPrivateFile(state.token, cfg).then(function (res) {
      var list = [];
      if (res.exists && res.content && Sub) {
        list = Sub.parseImportedText(res.content, cfg.path, window.jsyaml);
      }
      state.privateSub.loaded = true;
      state.privateSub.loading = false;
      state.privateSub.exists = !!res.exists;
      state.privateSub.isPrivate = !!res.isPrivate;
      state.privateSub.branch = res.branch || 'main';
      state.privateSub.sha = res.sha || '';
      state.privateSub.repoUrl = res.repoUrl || '';
      state.privateSub.list = list;
      state.privateSub.error = '';
      clearPrivateDirty();

      // 检查是否有未同步的本地私密草稿
      try {
        var rawDraft = window.localStorage.getItem(PRIVATE_DRAFT_KEY);
        if (rawDraft) {
          var parsedDraft = JSON.parse(rawDraft);
          if (parsedDraft && Array.isArray(parsedDraft.list) && parsedDraft.list.length > 0) {
            if (!silent && window.confirm('检测到本地有未同步至私有库的投稿草稿（保存于 ' + String(parsedDraft.savedAt || '').replace('T', ' ').slice(0, 16) + '），是否恢复？')) {
              state.privateSub.list = parsedDraft.list.map(function (r, idx) {
                return Sub ? Sub.normalizeRecord(r, idx) : r;
              });
              state.privateDirty = true;
            }
          }
        }
      } catch (e) {}

      updateSubActiveBadge();
      if (state.activeView === 'submissions' || !silent) renderSubmissionsView();
    }).catch(function (err) {
      state.privateSub.loading = false;
      state.privateSub.loaded = false;
      state.privateSub.error = (err && err.message) ? err.message : '读取私有仓库失败';
      updateSubActiveBadge();
      if (state.activeView === 'submissions' || !silent) renderSubmissionsView();
    });
  }

  function savePrivateSubmissionsToGitHub() {
    var Sub = window.ScholarSubmissions;
    if (state.mode !== 'github' || !state.token) {
      showToast('请先登录 GitHub 后再保存至私有仓库');
      return;
    }
    if (!Sub) return;
    var cfg = GH.getPrivateRepoConfig();
    var yamlText = Sub.serializeYaml(state.privateSub.list, window.jsyaml);
    var btn = $('btnSubSavePrivate');
    var lbl = $('btnSubSaveLabel');
    btn.disabled = true;
    lbl.textContent = '正在写入私有库...';

    GH.savePrivateFile(
      state.token,
      Object.assign({}, cfg, { branch: state.privateSub.branch }),
      yamlText,
      state.privateSub.sha,
      'chore(private): 更新投稿追踪记录（' + state.privateSub.list.length + ' 条）'
    ).then(function (res) {
      state.privateSub.sha = res.sha || '';
      state.privateSub.exists = true;
      state.privateSub.localPreview = false;
      state.privateSub.loaded = true;
      clearPrivateDirty();
      renderSubmissionsView();
      showToast('已安全保存至私有库（Commit ' + (res.shortSha || 'OK') + '）');
    }).catch(function (err) {
      btn.disabled = false;
      lbl.textContent = '重试保存至私有库';
      state.privateSub.error = (err && err.message) ? err.message : '写入私有仓库失败';
      renderSubmissionsView();
      showToast('保存至私有库失败：' + state.privateSub.error);
    });
  }

  function handleSubmissionFileImport(file, isLocalPreview) {
    var Sub = window.ScholarSubmissions;
    if (!file || !Sub) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var text = String(reader.result || '');
        var incoming = Sub.parseImportedText(text, file.name, window.jsyaml);
        if (!incoming.length) {
          showToast('未从文件中解析到有效的投稿记录');
          return;
        }
        if (isLocalPreview && state.mode !== 'github') {
          state.privateSub.localPreview = true;
          state.privateSub.loaded = false;
          state.privateSub.list = incoming;
          state.privateSub.error = '';
          clearPrivateDirty();
          updateSubActiveBadge();
          renderSubmissionsView();
          showToast('已加载本地临时预览（' + incoming.length + ' 条，仅存于内存不上传）');
          return;
        }
        var res = Sub.mergeRecords(state.privateSub.list, incoming);
        state.privateSub.list = res.merged;
        markPrivateDirty();
        renderSubmissionsView();
        showToast('导入成功：新增 ' + res.added + ' 条，更新 ' + res.updated + ' 条（请点击「保存至私有库」）');
      } catch (e) {
        showToast('解析文件失败：' + (e && e.message ? e.message : '格式错误'));
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function statusPillClass(status) {
    if (status === '录用') return 'pill pill-green';
    if (status === '返修中') return 'pill pill-amber';
    if (status === '审稿中') return 'pill pill-primary';
    if (status === '退稿') return 'pill pill-danger';
    return 'pill pill-gray';
  }

  function attemptDotClass(status) {
    if (status === '录用') return 'sub-attempt-dot sub-attempt-dot-accepted';
    if (status === '返修中') return 'sub-attempt-dot sub-attempt-dot-revision';
    if (status === '审稿中') return 'sub-attempt-dot sub-attempt-dot-active';
    if (status === '退稿') return 'sub-attempt-dot sub-attempt-dot-rejected';
    return 'sub-attempt-dot';
  }

  function formatRatePct(rate) {
    if (rate == null || isNaN(rate)) return '—';
    return (rate * 100).toFixed(1) + '%';
  }

  function formatDaysVal(days) {
    if (days == null || isNaN(days)) return '—';
    return Math.round(days) + ' 天';
  }

  function renderSubmissionsView() {
    var Sub = window.ScholarSubmissions;
    var isGithub = state.mode === 'github';
    var unlocked = isGithub || state.privateSub.localPreview;

    $('subLockedCard').hidden = unlocked;
    $('subWorkspace').hidden = !unlocked;
    if (!unlocked) return;

    syncPrivateSettingsInputs();

    // 公开仓库安全警示（仅在 GitHub 模式下且明确检测到 isPrivate === false 时显示）
    $('subPublicWarning').hidden = !(isGithub && state.privateSub.loaded && state.privateSub.isPrivate === false);

    var errBanner = $('subErrorBanner');
    if (state.privateSub.error) {
      errBanner.textContent = state.privateSub.error;
      errBanner.hidden = false;
    } else {
      errBanner.hidden = true;
    }

    // 顶部状态胶囊与独立保存按钮
    var cfg = GH.getPrivateRepoConfig();
    var syncPill = $('subSyncStatus');
    var syncText = $('subSyncStatusText');
    var metaText = $('subRepoMetaText');
    var saveBtn = $('btnSubSavePrivate');
    var dirtyDot = $('subDirtyDot');
    var saveLabel = $('btnSubSaveLabel');

    if (state.privateSub.loading) {
      syncPill.className = 'sub-sync-pill';
      syncText.textContent = '正在同步私有库...';
      metaText.textContent = cfg.owner + '/' + cfg.repo;
      saveBtn.disabled = true;
      dirtyDot.hidden = true;
      saveLabel.textContent = '保存至私有库';
    } else if (state.privateSub.localPreview && !isGithub) {
      syncPill.className = 'sub-sync-pill sub-sync-pill-amber';
      syncText.textContent = '本地临时预览（未登录）';
      metaText.textContent = '仅在当前浏览器内存查看，登录后可保存至私有库';
      saveBtn.disabled = true;
      dirtyDot.hidden = true;
      saveLabel.textContent = '登录后可保存';
    } else if (state.privateDirty) {
      syncPill.className = 'sub-sync-pill sub-sync-pill-amber';
      syncText.textContent = '私有库有未保存修改';
      metaText.textContent = cfg.owner + '/' + cfg.repo + ' · ' + cfg.path;
      saveBtn.disabled = false;
      dirtyDot.hidden = false;
      saveLabel.textContent = '保存至私有库';
    } else if (state.privateSub.loaded && !state.privateSub.exists) {
      syncPill.className = 'sub-sync-pill';
      syncText.textContent = '私有库尚未初始化';
      metaText.textContent = cfg.owner + '/' + cfg.repo + '（' + (state.privateSub.branch || 'main') + '）';
      saveBtn.disabled = state.privateSub.list.length === 0;
      dirtyDot.hidden = state.privateSub.list.length === 0;
      saveLabel.textContent = '初始化并保存至私有库';
    } else {
      syncPill.className = 'sub-sync-pill sub-sync-pill-green';
      syncText.textContent = '私有库已同步';
      metaText.textContent = cfg.owner + '/' + cfg.repo + ' · ' + state.privateSub.list.length + ' 条记录';
      saveBtn.disabled = true;
      dirtyDot.hidden = true;
      saveLabel.textContent = '已同步私有库';
    }

    var list = state.privateSub.list || [];
    var showInitEmpty = !state.privateSub.loading && list.length === 0;
    $('subInitEmptyCard').hidden = !showInitEmpty;
    $('subDataBody').hidden = showInitEmpty;
    if (showInitEmpty || !Sub) return;

    var today = todayIso();
    var metrics = Sub.computeMetrics(list, today);

    // 投稿追踪：当前情况总结
    if (typeof Sub.buildSubmissionsSummary === 'function') {
      renderSummaryBanner('subSummaryBanner', Sub.buildSubmissionsSummary(list, today), '投稿进展总结');
    } else {
      renderSummaryBanner('subSummaryBanner', null);
    }

    // 4 枚 KPI 卡片
    $('subKpiGrid').innerHTML =
      '<div class="kpi-card">' +
        '<div class="kpi-card-top"><span class="kpi-card-label">当前在审 / 返修</span><span class="kpi-card-tag">' + (metrics.activeCount > 0 ? '进行中' : '全部已决') + '</span></div>' +
        '<div class="kpi-card-val-row"><span class="kpi-card-val">' + metrics.activeCount + '</span><span class="kpi-card-unit">篇</span><span class="kpi-card-subval">审稿中 ' + metrics.inReviewCount + ' · 返修 ' + metrics.revisionCount + '</span></div>' +
        '<div class="kpi-card-sub">当前最长等待：' + formatDaysVal(metrics.longestActiveDays) + '</div>' +
      '</div>' +

      '<div class="kpi-card">' +
        '<div class="kpi-card-top"><span class="kpi-card-label">历史总投递与独立稿件</span><span class="kpi-card-tag">私密台账</span></div>' +
        '<div class="kpi-card-val-row"><span class="kpi-card-val">' + metrics.total + '</span><span class="kpi-card-unit">次投递</span><span class="kpi-card-subval">' + metrics.manuscriptCount + ' 篇独立稿件</span></div>' +
        '<div class="kpi-card-sub">录用 ' + metrics.acceptedCount + ' · 退稿 ' + metrics.rejectedCount + ' · 撤稿 ' + metrics.withdrawnCount + '</div>' +
      '</div>' +

      '<div class="kpi-card">' +
        '<div class="kpi-card-top"><span class="kpi-card-label">录用转化率</span><span class="kpi-card-tag kpi-card-tag-green">已决 ' + metrics.decidedCount + ' 次</span></div>' +
        '<div class="kpi-card-val-row"><span class="kpi-card-val">' + formatRatePct(metrics.acceptanceRate) + '</span><span class="kpi-card-unit">投递录用率</span></div>' +
        '<div class="kpi-card-sub">稿件最终录用率：' + formatRatePct(metrics.manuscriptAcceptRate) + '（' + metrics.manuscriptAcceptCount + ' 篇最终录用）</div>' +
      '</div>' +

      '<div class="kpi-card">' +
        '<div class="kpi-card-top"><span class="kpi-card-label">平均审稿周期</span><span class="kpi-card-tag">录用 / 退稿</span></div>' +
        '<div class="kpi-card-val-row"><span class="kpi-card-val">' + formatDaysVal(metrics.avgAcceptDays) + '</span><span class="kpi-card-unit">录用均时</span></div>' +
        '<div class="kpi-card-sub">录用中位数 ' + formatDaysVal(metrics.medianAcceptDays) + ' · 退稿均时 ' + formatDaysVal(metrics.avgRejectDays) + '</div>' +
      '</div>';

    // 轻量 SVG 概览图
    $('subOverviewChartWrap').innerHTML = Sub.renderSubmissionOverviewSvg(list, today);

    // 在审 / 返修置顶看板
    var activeRows = [];
    list.forEach(function (it, idx) {
      if (Sub.isActiveStatus(it.status)) {
        activeRows.push({ item: it, idx: idx, days: Sub.calcDurationDays(it, today) });
      }
    });
    activeRows.sort(function (a, b) {
      return (b.days || 0) - (a.days || 0);
    });

    var activeWrap = $('subActiveBoardWrap');
    if (activeRows.length === 0) {
      activeWrap.hidden = true;
    } else {
      activeWrap.hidden = false;
      $('subActiveCountPill').textContent = activeRows.length + ' 篇进行中';
      $('subActiveBoardGrid').innerHTML = activeRows.map(function (r) {
        var it = r.item;
        var isRev = it.status === '返修中';
        return '<div class="sub-active-card' + (isRev ? ' is-revision' : '') + '">' +
          '<div class="sub-active-top">' +
            '<span class="' + statusPillClass(it.status) + '">' + escapeHtml(it.status) + (it.stage && it.stage !== it.status ? (' · ' + escapeHtml(it.stage)) : '') + '</span>' +
            '<span class="sub-days-badge">已审 ' + (r.days != null ? (r.days + ' 天') : '—') + '</span>' +
          '</div>' +
          '<div class="sub-active-title">' + escapeHtml(it.title) + '</div>' +
          '<div class="sub-active-meta">' +
            '<span>' + escapeHtml(it.venue || '未填期刊') + '</span>' +
            (it.tier ? '<span class="pill pill-gray">' + escapeHtml(it.tier) + '</span>' : '') +
            '<span>投于 ' + escapeHtml(it.submitted_at || '—') + '</span>' +
          '</div>' +
          (it.notes ? '<div class="sub-active-note">' + escapeHtml(it.notes) + '</div>' : '') +
          '<div class="sub-active-actions">' +
            '<button type="button" class="btn btn-sm" data-sub-quick="录用" data-sub-idx="' + r.idx + '">标记录用</button>' +
            (!isRev ? '<button type="button" class="btn btn-sm" data-sub-quick="返修中" data-sub-idx="' + r.idx + '">转入返修</button>' : '') +
            '<button type="button" class="btn btn-sm" data-sub-quick="退稿" data-sub-idx="' + r.idx + '">标记退稿</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-sub-edit="' + r.idx + '" style="margin-left:auto;">编辑</button>' +
          '</div>' +
        '</div>';
      }).join('');

      $('subActiveBoardGrid').querySelectorAll('button[data-sub-quick]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = parseInt(btn.dataset.subIdx, 10);
          var nextStatus = btn.dataset.subQuick;
          var target = state.privateSub.list[idx];
          if (!target) return;
          target.status = nextStatus;
          if (nextStatus === '录用') {
            target.stage = target.stage === '复审返修' ? '修改录用' : '直接录用';
            if (!target.decided_at) target.decided_at = todayIso();
          } else if (nextStatus === '退稿') {
            target.stage = target.stage === '复审返修' ? '外审修改后退稿' : '外审退稿';
            if (!target.decided_at) target.decided_at = todayIso();
          } else if (nextStatus === '返修中') {
            target.stage = '复审返修';
            target.decided_at = '';
          }
          target.updated_at = todayIso();
          markPrivateDirty();
          renderSubmissionsView();
          showToast('已更新为「' + nextStatus + '」（请点击「保存至私有库」同步）');
        });
      });

      $('subActiveBoardGrid').querySelectorAll('button[data-sub-edit]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          openSubmissionDrawer(parseInt(btn.dataset.subEdit, 10));
        });
      });
    }

    // 填充明细筛选下拉
    populateSubListFilters(list);

    // 切换三视图 Tab
    var activeTab = state.privateSub.tab;
    ['manuscripts', 'list', 'venues'].forEach(function (t) {
      $('sub-tab-' + t).hidden = (t !== activeTab);
    });
    if (activeTab === 'manuscripts') renderSubManuscriptsTab(list, today);
    else if (activeTab === 'list') renderSubListTab(list, today);
    else if (activeTab === 'venues') renderSubVenuesTab(list, today);
  }

  function populateSubListFilters(list) {
    var tiers = Array.from(new Set(list.map(function (x) { return x.tier; }).filter(Boolean))).sort();
    var tierSel = $('subListTier');
    var prevT = tierSel.value;
    tierSel.innerHTML = '<option value="">全部等级</option>' + tiers.map(function (t) {
      return '<option value="' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>';
    }).join('');
    tierSel.value = prevT;

    var years = Array.from(new Set(list.map(function (x) {
      return String(x.submitted_at || '').slice(0, 4);
    }).filter(function (y) { return /^\d{4}$/.test(y); }))).sort().reverse();
    var yearSel = $('subListYear');
    var prevY = yearSel.value;
    yearSel.innerHTML = '<option value="">全部年份</option>' + years.map(function (y) {
      return '<option value="' + y + '">' + y + ' 年</option>';
    }).join('');
    yearSel.value = prevY;
  }

  function findSubmissionIndex(rec) {
    var list = state.privateSub.list;
    if (rec && rec.id) {
      var byIdIdx = list.findIndex(function (x) { return x.id === rec.id; });
      if (byIdIdx !== -1) return byIdIdx;
    }
    return list.indexOf(rec);
  }

  function convertSubmissionToPublicPub(item) {
    var Sub = window.ScholarSubmissions;
    if (!Sub || !item) return;
    var draft = Sub.buildPubDraftFromSubmission(item);
    switchView('publications');
    openPubDrawer(-1, { prefill: draft });
    showToast('已预填录用信息至公开论文新建抽屉，请审核补全后暂存发布');
  }

  function renderSubManuscriptsTab(list, today) {
    var Sub = window.ScholarSubmissions;
    var groups = Sub.groupByManuscript(list, today);
    var q = $('subMsSearch').value.trim().toLowerCase();
    var f = $('subMsFilter').value;

    var filtered = groups.filter(function (g) {
      if (f === 'active' && !g.hasActive) return false;
      if (f === 'accepted' && !g.isAccepted) return false;
      if (f === 'multi' && g.totalAttempts < 2) return false;
      if (q) {
        var hay = [g.title, g.latestVenue, g.acceptedVenue].concat(g.attempts.map(function (a) {
          return [a.venue, a.tier, a.stage, a.notes].join(' ');
        })).join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    $('subViewStatsText').textContent = '共 ' + filtered.length + ' 篇独立稿件（串联 ' + list.length + ' 次投稿记录）';
    var wrap = $('subManuscriptList');
    if (!filtered.length) {
      wrap.innerHTML = '<div class="empty-state">没有匹配的稿件历程</div>';
      return;
    }

    wrap.innerHTML = filtered.map(function (g, gIdx) {
      var chainHtml = g.attempts.map(function (att, aIdx) {
        var realIdx = findSubmissionIndex(att);
        var days = Sub.calcDurationDays(att, today);
        var isAct = Sub.isActiveStatus(att.status);
        return '<button type="button" class="sub-attempt-row" data-ms-edit="' + realIdx + '">' +
          '<span class="' + attemptDotClass(att.status) + '" aria-hidden="true"></span>' +
          '<div class="sub-attempt-main">' +
            '<span class="list-year" style="min-width:92px;">' + escapeHtml(att.submitted_at || '未填日期') + '</span>' +
            '<strong>' + escapeHtml(att.venue || '未填期刊') + '</strong>' +
            (att.tier ? '<span class="pill pill-gray">' + escapeHtml(att.tier) + '</span>' : '') +
            '<span class="' + statusPillClass(att.status) + '">' + escapeHtml(att.status) + (att.stage && att.stage !== att.status ? (' · ' + escapeHtml(att.stage)) : '') + '</span>' +
          '</div>' +
          '<div class="sub-attempt-right">' +
            '<span>' + (att.decided_at ? ('结果 ' + escapeHtml(att.decided_at)) : (isAct ? '进行中' : '')) + '</span>' +
            '<strong>' + (days != null ? ((isAct ? '已审 ' : '') + days + ' 天') : '—') + '</strong>' +
          '</div>' +
          (att.notes ? '<div class="sub-attempt-note">' + escapeHtml(att.notes) + '</div>' : '') +
        '</button>';
      }).join('');

      var acceptedAttempt = g.attempts.find(function (a) { return a.status === '录用'; });
      var acceptedIdx = acceptedAttempt ? findSubmissionIndex(acceptedAttempt) : -1;

      return '<div class="sub-ms-card">' +
        '<div class="sub-ms-head">' +
          '<div style="min-width:0;flex:1;">' +
            '<div class="sub-ms-title">' + escapeHtml(g.title) + '</div>' +
            '<div class="sub-ms-meta">' +
              '<span class="' + statusPillClass(g.latestStatus) + '">' + escapeHtml(g.latestStatus) + '</span>' +
              '<span>累计投递 ' + g.totalAttempts + ' 次</span>' +
              (g.totalSpanDays != null ? '<span>· 历程跨度 ' + g.totalSpanDays + ' 天</span>' : '') +
              (g.isAccepted && g.acceptedVenue ? '<span>· 最终录用于 <strong>' + escapeHtml(g.acceptedVenue) + '</strong></span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="kpi-actions">' +
            (acceptedIdx !== -1 ? '<button type="button" class="btn btn-sm" data-ms-promote="' + acceptedIdx + '">转入公开论文库</button>' : '') +
            '<button type="button" class="btn btn-ghost btn-sm" data-ms-resubmit="' + gIdx + '">+ 改投新刊</button>' +
          '</div>' +
        '</div>' +
        '<div class="sub-chain">' + chainHtml + '</div>' +
      '</div>';
    }).join('');

    wrap.querySelectorAll('button[data-ms-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openSubmissionDrawer(parseInt(btn.dataset.msEdit, 10));
      });
    });
    wrap.querySelectorAll('button[data-ms-resubmit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var g = filtered[parseInt(btn.dataset.msResubmit, 10)];
        if (g) openSubmissionDrawer(-1, { title: g.title, author_count: (g.attempts[0] && g.attempts[0].author_count) || '' });
      });
    });
    wrap.querySelectorAll('button[data-ms-promote]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var item = state.privateSub.list[parseInt(btn.dataset.msPromote, 10)];
        if (item) convertSubmissionToPublicPub(item);
      });
    });
  }

  function renderSubListTab(list, today) {
    var Sub = window.ScholarSubmissions;
    var st = state.privateSub.listStatus;
    var tierF = $('subListTier').value;
    var yearF = $('subListYear').value;
    var q = $('subListSearch').value.trim().toLowerCase();

    var rows = [];
    list.forEach(function (it, idx) {
      if (st !== 'all' && it.status !== st) return;
      if (tierF && it.tier !== tierF) return;
      if (yearF && String(it.submitted_at || '').slice(0, 4) !== yearF) return;
      if (q) {
        var hay = [it.title, it.venue, it.tier, it.stage, it.status, it.notes, it.submitted_at].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return;
      }
      rows.push({ item: it, idx: idx, days: Sub.calcDurationDays(it, today) });
    });

    rows.sort(function (a, b) {
      return String(b.item.submitted_at || '').localeCompare(String(a.item.submitted_at || ''));
    });

    $('subViewStatsText').textContent = '当前明细筛选命中 ' + rows.length + ' / ' + list.length + ' 条';
    var tbody = $('subListTableBody');
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state">没有匹配的投稿明细</div></td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (r) {
      var it = r.item;
      var isAct = Sub.isActiveStatus(it.status);
      return '<tr>' +
        '<td style="font-variant-numeric:tabular-nums;white-space:nowrap;">' + escapeHtml(it.submitted_at || '—') + (it.decided_at ? ('<div class="section-sub" style="font-size:13.5px;">' + escapeHtml(it.decided_at) + '</div>') : '') + '</td>' +
        '<td><div style="font-weight:600;color:var(--fg);">' + escapeHtml(it.title) + '</div>' + (it.notes ? ('<div class="section-sub" style="margin-top:3px;">' + escapeHtml(it.notes) + '</div>') : '') + '</td>' +
        '<td>' + escapeHtml(it.venue || '—') + '</td>' +
        '<td>' + (it.tier ? ('<span class="pill pill-gray">' + escapeHtml(it.tier) + '</span>') : '—') + '</td>' +
        '<td><span class="' + statusPillClass(it.status) + '">' + escapeHtml(it.status) + '</span>' + (it.stage && it.stage !== it.status ? ('<div class="section-sub" style="margin-top:3px;font-size:13.5px;">' + escapeHtml(it.stage) + '</div>') : '') + '</td>' +
        '<td style="font-variant-numeric:tabular-nums;white-space:nowrap;">' + (r.days != null ? ((isAct ? '已审 ' : '') + r.days + ' 天') : '—') + '</td>' +
        '<td><div class="kpi-actions" style="flex-wrap:wrap;">' +
          (it.status === '录用' ? '<button type="button" class="btn btn-sm" data-sub-promote="' + r.idx + '">转入公开论文库</button>' : '') +
          '<button type="button" class="btn btn-ghost btn-sm" data-sub-row-edit="' + r.idx + '">编辑</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');

    tbody.querySelectorAll('button[data-sub-row-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openSubmissionDrawer(parseInt(btn.dataset.subRowEdit, 10));
      });
    });
    tbody.querySelectorAll('button[data-sub-promote]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var it = state.privateSub.list[parseInt(btn.dataset.subPromote, 10)];
        if (it) convertSubmissionToPublicPub(it);
      });
    });
  }

  function renderSubVenuesTab(list, today) {
    var Sub = window.ScholarSubmissions;
    var venues = Sub.buildVenueIntelligence(list, today);
    var q = $('subVenueSearch').value.trim().toLowerCase();
    var sortBy = $('subVenueSort').value;

    var filtered = venues.filter(function (v) {
      if (!q) return true;
      var hay = [v.venue, v.tier].concat(v.notesList || []).join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    if (sortBy === 'acceptRate') {
      filtered.sort(function (a, b) { return ((b.acceptRate != null ? b.acceptRate : -1) - (a.acceptRate != null ? a.acceptRate : -1)) || (b.total - a.total); });
    } else if (sortBy === 'avgDays') {
      filtered.sort(function (a, b) { return ((a.avgDecidedDays != null ? a.avgDecidedDays : 99999) - (b.avgDecidedDays != null ? b.avgDecidedDays : 99999)); });
    } else if (sortBy === 'recent') {
      filtered.sort(function (a, b) { return String(b.lastSubmittedAt || '').localeCompare(String(a.lastSubmittedAt || '')); });
    } else {
      filtered.sort(function (a, b) { return (b.total - a.total) || ((b.acceptRate || 0) - (a.acceptRate || 0)); });
    }

    $('subViewStatsText').textContent = '共沉淀 ' + filtered.length + ' 个目标期刊/会议的个人审稿情报';
    var wrap = $('subVenueList');
    if (!filtered.length) {
      wrap.innerHTML = '<div class="empty-state">没有匹配的期刊情报</div>';
      return;
    }

    wrap.innerHTML = filtered.map(function (v) {
      var stages = Object.keys(v.stageCounts || {}).map(function (k) {
        return '<span class="pill pill-gray">' + escapeHtml(k) + ' ' + v.stageCounts[k] + '</span>';
      }).join('');
      var notesHtml = (v.notesList && v.notesList.length)
        ? '<ul class="sub-venue-notes">' + v.notesList.slice(0, 4).map(function (n) { return '<li>' + escapeHtml(n) + '</li>'; }).join('') + '</ul>'
        : '<div class="section-sub">暂无踩坑或审稿经验备注</div>';

      return '<div class="sub-venue-card">' +
        '<div class="sub-venue-head">' +
          '<div><div class="sub-venue-name">' + escapeHtml(v.venue) + '</div><div class="section-sub">最近投稿：' + escapeHtml(v.lastSubmittedAt || '—') + '</div></div>' +
          (v.tier ? '<span class="pill pill-primary">' + escapeHtml(v.tier) + '</span>' : '') +
        '</div>' +
        '<div class="sub-venue-stats">' +
          '<div><div class="sub-venue-stat-val">' + v.total + ' 次</div><div class="sub-venue-stat-lbl">录 ' + v.accepted + ' · 退 ' + v.rejected + (v.active ? (' · 审 ' + v.active) : '') + '</div></div>' +
          '<div><div class="sub-venue-stat-val">' + formatRatePct(v.acceptRate) + '</div><div class="sub-venue-stat-lbl">个人录用率</div></div>' +
          '<div><div class="sub-venue-stat-val">' + formatDaysVal(v.avgAcceptDays != null ? v.avgAcceptDays : v.avgRejectDays) + '</div><div class="sub-venue-stat-lbl">' + (v.avgAcceptDays != null ? '录用均时' : '退稿均时') + '</div></div>' +
        '</div>' +
        (stages ? '<div class="chip-list" style="margin:0;">' + stages + '</div>' : '') +
        notesHtml +
      '</div>';
    }).join('');
  }

  function openSubmissionDrawer(index, prefill) {
    var Sub = window.ScholarSubmissions;
    if (!Sub) return;
    var isNew = index < 0;
    var today = todayIso();
    var base = isNew
      ? Sub.normalizeRecord(Object.assign({
          id: '',
          title: '',
          submitted_at: today,
          venue: '',
          tier: '',
          stage: '审稿中',
          status: '审稿中',
          decided_at: '',
          author_count: '',
          notes: '',
          updated_at: today
        }, prefill || {}), state.privateSub.list.length)
      : deepClone(state.privateSub.list[index]);

    state.drawer = { open: true, kind: 'submission', index: index, draft: base, onlyMissing: false, previewTab: 'cite', navList: [] };
    $('editorDrawer').classList.add('drawer-narrow');
    $('drawerTitle').textContent = isNew ? '新增投稿记录（私密库）' : ('编辑投稿 · ' + (base.venue || base.submitted_at || base.id));
    hidePubOnlyDrawerControls();

    $('drawerFooterLeft').innerHTML = isNew
      ? '<span class="section-sub">暂存后点击页面「保存至私有库」写入独立私有仓库</span>'
      : '<button type="button" class="btn btn-danger-ghost btn-sm" id="btnDrawerDelete">' + ICONS.trash + '<span>删除此记录</span></button>';

    // 已有题名与期刊自动联想（改投免重打）
    var existingTitles = Array.from(new Set(state.privateSub.list.map(function (x) { return x.title; }).filter(Boolean)));
    var existingVenues = Array.from(new Set(state.privateSub.list.map(function (x) { return x.venue; }).filter(Boolean)));

    $('drawerBody').classList.remove('only-missing-active');
    $('drawerBody').innerHTML =
      '<datalist id="subTitleSuggestions">' + existingTitles.map(function (t) { return '<option value="' + escapeHtml(t) + '">'; }).join('') + '</datalist>' +
      '<datalist id="subVenueSuggestions">' + existingVenues.map(function (v) { return '<option value="' + escapeHtml(v) + '">'; }).join('') + '</datalist>' +

      '<div class="form-field"><label>稿件题名（支持已有题名联想，自动串联改投历程）</label>' +
        '<input class="input" list="subTitleSuggestions" data-sf="title" value="' + escapeHtml(base.title) + '" placeholder="请输入稿件题名">' +
      '</div>' +

      '<div class="form-grid-2">' +
        '<div class="form-field"><label>目标期刊 / 会议</label>' +
          '<input class="input" list="subVenueSuggestions" data-sf="venue" value="' + escapeHtml(base.venue) + '" placeholder="请输入期刊或会议名称">' +
        '</div>' +
        '<div class="form-field"><label>作者人数（选填）</label>' +
          '<input class="input" type="number" min="1" data-sf="author_count" value="' + escapeHtml(base.author_count) + '" placeholder="如 3">' +
        '</div>' +
      '</div>' +

      '<div class="form-field"><label>期刊 / 会议等级</label>' +
        '<div class="chip-list" id="subTierChips">' +
          Sub.TIER_PRESETS.map(function (t) {
            return '<button type="button" class="chip ' + (base.tier === t ? 'selected' : '') + '" data-sub-tier="' + escapeHtml(t) + '">' + escapeHtml(t) + '</button>';
          }).join('') +
        '</div>' +
        '<input class="input" data-sf="tier" id="subTierInput" value="' + escapeHtml(base.tier) + '" placeholder="点选上方常用等级或输入自定义等级">' +
      '</div>' +

      '<div class="form-field"><label>投稿结果状态</label>' +
        '<div class="chip-list" id="subStatusChips">' +
          Sub.STATUS_OPTIONS.map(function (st) {
            return '<button type="button" class="chip ' + (base.status === st ? 'selected' : '') + '" data-sub-st="' + escapeHtml(st) + '">' + escapeHtml(st) + '</button>';
          }).join('') +
        '</div>' +
      '</div>' +

      '<div class="form-field"><label>细化阶段（支持自定义）</label>' +
        '<div class="chip-list" id="subStageChips">' +
          Sub.STAGE_PRESETS.map(function (sg) {
            return '<button type="button" class="chip ' + (base.stage === sg ? 'selected' : '') + '" data-sub-stage="' + escapeHtml(sg) + '">' + escapeHtml(sg) + '</button>';
          }).join('') +
        '</div>' +
        '<input class="input" data-sf="stage" id="subStageInput" value="' + escapeHtml(base.stage) + '" placeholder="如：审稿中 / 复审返修 / 修改录用 / 外审退稿">' +
      '</div>' +

      '<div class="form-grid-2">' +
        '<div class="form-field"><label>投稿日期 (submitted_at)</label>' +
          '<input class="input" type="date" data-sf="submitted_at" id="subSubmittedAtInput" value="' + escapeHtml(base.submitted_at) + '">' +
        '</div>' +
        '<div class="form-field"><label>结果日期 (decided_at，在审留空) · <span id="subLiveDuration" style="color:var(--primary);"></span></label>' +
          '<input class="input" type="date" data-sf="decided_at" id="subDecidedAtInput" value="' + escapeHtml(base.decided_at) + '">' +
        '</div>' +
      '</div>' +

      '<div class="form-field"><label>审稿意见 / 改投备注（仅存私有库）</label>' +
        '<textarea class="textarea" rows="4" data-sf="notes" placeholder="可选记录审稿反馈、返修要点或期刊投稿体验...">' + escapeHtml(base.notes) + '</textarea>' +
      '</div>';

    function refreshLiveDuration() {
      var days = Sub.calcDurationDays(base, todayIso());
      var isAct = Sub.isActiveStatus(base.status);
      var el = $('subLiveDuration');
      if (el) el.textContent = days != null ? ((isAct ? '已审 ' : '耗时 ') + days + ' 天') : '待定';
    }
    refreshLiveDuration();

    $('drawerBody').querySelectorAll('[data-sf]').forEach(function (el) {
      el.addEventListener('input', function () {
        var f = el.dataset.sf;
        base[f] = f === 'author_count' ? (el.value ? parseInt(el.value, 10) : '') : el.value;
        if (f === 'submitted_at' || f === 'decided_at') refreshLiveDuration();
      });
    });

    $('subTierChips').querySelectorAll('button[data-sub-tier]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        base.tier = btn.dataset.subTier;
        $('subTierInput').value = base.tier;
        $('subTierChips').querySelectorAll('button').forEach(function (b) { b.classList.toggle('selected', b === btn); });
      });
    });

    $('subStageChips').querySelectorAll('button[data-sub-stage]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        base.stage = btn.dataset.subStage;
        $('subStageInput').value = base.stage;
        $('subStageChips').querySelectorAll('button').forEach(function (b) { b.classList.toggle('selected', b === btn); });
      });
    });

    $('subStatusChips').querySelectorAll('button[data-sub-st]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        base.status = btn.dataset.subSt;
        $('subStatusChips').querySelectorAll('button').forEach(function (b) { b.classList.toggle('selected', b === btn); });
        if (Sub.isActiveStatus(base.status)) {
          base.decided_at = '';
          $('subDecidedAtInput').value = '';
          if (base.status === '返修中' && base.stage === '审稿中') {
            base.stage = '复审返修';
            $('subStageInput').value = base.stage;
          }
        } else if (!base.decided_at) {
          base.decided_at = todayIso();
          $('subDecidedAtInput').value = base.decided_at;
        }
        refreshLiveDuration();
      });
    });

    openDrawerShell();

    var delBtn = $('btnDrawerDelete');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        if (!window.confirm('确认从私有库删除这条投稿记录？')) return;
        state.privateSub.list.splice(index, 1);
        markPrivateDirty();
        closeDrawerShell();
        renderSubmissionsView();
        showToast('已删除投稿记录（请点击「保存至私有库」生效）');
      });
    }
  }

  /* ==================== 5. 页面文稿 ==================== */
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
        if (window.marked && typeof window.marked.parse === 'function') return window.marked.parse(String(txt || ''));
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

  /* ==================== 6. 报奖与导出（含 4 大场景预设） ==================== */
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

  function clearExportPresetHighlight() {
    state.activeExportPreset = '';
    $('expPresetBar').querySelectorAll('.preset-chip').forEach(function (c) { c.classList.remove('active'); });
  }

  function resetExportPubFilters() {
    $('expPubYearStart').value = '';
    $('expPubYearEnd').value = '';
    $('expPubLang').value = 'all';
    $('expPubRole').value = 'all';
    $('expPubType').value = 'all';
    $('expPubSearch').value = '';
    state.expSelectedIndexing.clear();
  }

  function applyExportPreset(presetName) {
    if (state.activeExportPreset === presetName) {
      resetExportPubFilters();
      clearExportPresetHighlight();
      renderExportsWorkspace();
      return;
    }

    resetExportPubFilters();
    state.activeExportPreset = presetName;

    var allIndexing = Array.from(new Set([].concat.apply([], state.data.publications.map(function (p) { return p.indexing || []; }))));
    var allYears = state.data.publications.map(function (p) {
      return parseInt(Cite.extractYear(p.published_date) || Cite.extractYear(p.date), 10);
    }).filter(function (y) { return !isNaN(y); });
    var maxYear = allYears.length ? Math.max.apply(null, allYears) : new Date().getFullYear();

    if (presetName === 'first_or_corr') {
      $('expPubRole').value = 'first_or_corr';
    } else if (presetName === 'recent3') {
      $('expPubYearStart').value = String(maxYear - 2);
    } else if (presetName === 'en_ssci') {
      $('expPubLang').value = 'en';
      allIndexing.forEach(function (t) {
        if (/ssci|scie/i.test(t)) state.expSelectedIndexing.add(t);
      });
    } else if (presetName === 'zh_cssci') {
      $('expPubLang').value = 'zh';
      allIndexing.forEach(function (t) {
        if (/cssci/i.test(t)) state.expSelectedIndexing.add(t);
      });
    }

    $('expPresetBar').querySelectorAll('.preset-chip').forEach(function (c) {
      c.classList.toggle('active', c.dataset.preset === presetName);
    });
    renderExportsWorkspace();
  }

  function getFilteredExportPubs() {
    var yStart = $('expPubYearStart').value ? parseInt($('expPubYearStart').value, 10) : null;
    var yEnd = $('expPubYearEnd').value ? parseInt($('expPubYearEnd').value, 10) : null;
    var lang = $('expPubLang').value;
    var role = $('expPubRole').value;
    var type = $('expPubType').value;
    var q = $('expPubSearch').value.trim().toLowerCase();

    return state.data.publications.filter(function (p) {
      var y = parseInt(Cite.extractYear(p.published_date) || Cite.extractYear(p.date), 10);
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
    populateYearPair($('expPubYearStart'), $('expPubYearEnd'), state.data.publications.map(function (p) {
      return Cite.extractYear(p.published_date) || Cite.extractYear(p.date);
    }));
    populateYearPair($('expAwardYearStart'), $('expAwardYearEnd'), state.data.awards.map(function (a) { return Cite.extractYear(a.date || a.title_zh); }));
    populateYearPair($('expTalkYearStart'), $('expTalkYearEnd'), state.data.talks.map(function (t) { return Cite.extractYear(t.date || t.title_zh); }));

    var aLevels = Array.from(new Set(state.data.awards.map(function (a) { return a.level; }).filter(Boolean)));
    var aSel = $('expAwardLevel');
    var prevLv = aSel.value;
    aSel.innerHTML = '<option value="all">全部级别</option>' + aLevels.map(function (l) {
      return '<option value="' + escapeHtml(l) + '">' + escapeHtml(l) + '</option>';
    }).join('');
    aSel.value = prevLv || 'all';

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
        clearExportPresetHighlight();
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
        '<td>' + escapeHtml(Cite.extractYear(p.published_date) || Cite.extractYear(p.date)) + '</td>' +
        '<td>' +
          '<div class="list-title">' + escapeHtml(p.title_zh || p.title_en) + '</div>' +
          '<div class="section-sub" style="margin-top:3px;"><strong>GB/T:</strong> ' + sanitizeCiteHtml(Cite.formatGbt7714(p)) + '</div>' +
          '<div class="section-sub"><strong>APA:</strong> ' + sanitizeCiteHtml(Cite.formatApa7(p)) + '</div>' +
        '</td>' +
        '<td>' + escapeHtml(p.venue_zh || p.venue_en) + '</td>' +
        '<td>' + (role ? '<span class="pill pill-green">' + escapeHtml(role) + '</span> ' : '') +
          (p.indexing || []).map(function (t) { return '<span class="pill pill-primary">' + escapeHtml(t) + '</span>'; }).join(' ') +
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
          return '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(a.date) + '</td><td>' + escapeHtml(a.level) + '</td><td><div class="list-title">' + escapeHtml(a.title_zh) + '</div><div class="section-sub">' + escapeHtml(a.title_en) + '</div></td><td>' + escapeHtml(a.issuer_zh) + '</td></tr>';
        }).join('');
  }

  function renderExportTalkTable() {
    var list = getFilteredExportTalks();
    $('expTalkStats').innerHTML = '当前命中 <strong>' + list.length + '</strong> / ' + state.data.talks.length + ' 条';
    ['btnExpTalkCsv', 'btnExpTalkZh', 'btnExpTalkEn'].forEach(function (id) { $(id).disabled = list.length === 0; });
    $('expTalkTableBody').innerHTML = list.length === 0
      ? '<tr><td colspan="5" class="empty-state">无符合条件的记录</td></tr>'
      : list.map(function (t, i) {
          return '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(t.date) + '</td><td>' + escapeHtml(TALK_CAT_LABELS[t.category] || t.category) + '</td><td><div class="list-title">' + escapeHtml(t.title_zh) + '</div><div class="section-sub">' + escapeHtml(t.title_en) + '</div></td><td>' + escapeHtml([t.event_zh, t.location_zh].filter(Boolean).join(' · ')) + '</td></tr>';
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
    if (total === 0) return showToast('当前没有待发布的改动');

    var defaultMsg = 'chore(studio): 更新 ' + dirtyArr.concat(uploads.map(function (u) { return u.filename; })).slice(0, 3).join(', ');
    var listHtml = '<ul class="change-list">' +
      dirtyArr.map(function (fp) {
        return '<li><span style="display:inline-flex;align-items:center;gap:6px;">' + ICONS.file + '<code>' + escapeHtml(fp) + '</code></span><button type="button" class="btn btn-ghost btn-sm" data-revert-fp="' + escapeHtml(fp) + '">撤回</button></li>';
      }).join('') +
      uploads.map(function (u) {
        return '<li><span style="display:inline-flex;align-items:center;gap:6px;">' + ICONS.paperclip + '<code>' + escapeHtml(u.path) + '</code> (' + Math.round(u.size / 1024) + ' KB)</span><button type="button" class="btn btn-ghost btn-sm" data-revert-fp="' + escapeHtml(u.path) + '">移除</button></li>';
      }).join('') +
    '</ul>';

    $('publishModalTitle').textContent = viewOnlyDirty ? '待发布改动明细' : '一次原子 Commit 发布上线';
    $('publishModalBody').innerHTML =
      '<p class="section-sub" style="margin-top:0;">以下 <strong>' + total + '</strong> 个文件将通过 GitHub Git Trees API 一次性打包为单个 Commit 推送至 <code>' + GH.CONFIG.owner + '/' + GH.CONFIG.repo + ' (' + GH.CONFIG.branch + ')</code>：</p>' +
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
        if (state.dirtyFiles.size + state.pendingUploads.length === 0) $('publishModal').hidden = true;
        else openPublishModal(viewOnlyDirty);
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

    var binaryFiles = state.pendingUploads.map(function (u) { return { path: u.path, base64: u.base64 }; });
    var msg = $('commitMsgInput').value.trim() || 'chore(studio): 更新学术成果数据';
    var btn = $('btnConfirmAtomicPublish');
    btn.disabled = true;
    btn.textContent = '正在原子提交...';
    $('publishProgress').innerHTML = '<div class="form-hint">正在调用 GitHub Git Trees API 上传并推进 master 分支...</div>';

    GH.publishAtomicCommit(state.token, { textFiles: textFiles, binaryFiles: binaryFiles, message: msg })
      .then(function (res) {
        state.baseline = deepClone(state.data);
        state.dirtyFiles.clear();
        state.pendingUploads = [];
        saveLocalDraft();
        updateTopbarStatus();
        $('publishModalBody').innerHTML =
          '<div class="clean-notice" style="width:100%;margin-bottom:14px;">' + ICONS.check + '<span>已成功原子提交至 master 分支，GitHub Actions 正在自动部署。</span></div>' +
          '<p style="margin:6px 0;">Commit：<code>' + escapeHtml(res.shortSha) + '</code> · <a href="' + escapeHtml(res.commitUrl) + '" target="_blank" rel="noopener noreferrer">查看 Commit 详情</a></p>' +
          '<p style="margin:6px 0;"><a href="' + escapeHtml(res.actionsUrl) + '" target="_blank" rel="noopener noreferrer">查看 GitHub Actions 构建进度</a></p>';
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

  /* ==================== 全局事件绑定与快捷键 ==================== */
  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebarBackdrop').hidden = true;
  }

  function focusActiveSearch() {
    if (state.activeView === 'publications') { $('pubListSearch').focus(); return; }
    if (state.activeView === 'awards') { $('awardListSearch').focus(); return; }
    if (state.activeView === 'talks') { $('talkListSearch').focus(); return; }
    if (state.activeView === 'exports') {
      var id = state.activeExportTab === 'awards' ? 'expAwardSearch' : (state.activeExportTab === 'talks' ? 'expTalkSearch' : 'expPubSearch');
      $(id).focus();
      return;
    }
    switchView('publications');
    $('pubListSearch').focus();
  }

  function bindGlobalEvents() {
    // 登录页
    $('btnOAuthLogin').addEventListener('click', function () {
      hideAuthError();
      var btn = $('btnOAuthLogin');
      btn.disabled = true;
      var origHtml = btn.innerHTML;
      btn.textContent = '等待 GitHub 授权弹窗...';
      GH.loginWithOAuthPopup()
        .then(function (token) { return loadFromGitHub(token); })
        .catch(function (err) { showAuthError(err.message); })
        .finally(function () {
          btn.disabled = false;
          btn.innerHTML = origHtml;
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
        state.privateSub.loaded = false;
        state.privateSub.localPreview = false;
        state.privateSub.list = [];
        state.privateSub.sha = '';
        state.privateSub.error = '';
        clearPrivateDirty();
        updateSubActiveBadge();
      }
      $('appShell').hidden = true;
      $('authScreen').hidden = false;
    });

    // 导航
    document.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () { switchView(btn.dataset.view); });
    });
    $('btnMobileMenu').addEventListener('click', function () {
      $('sidebar').classList.add('open');
      $('sidebarBackdrop').hidden = false;
    });
    $('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

    // 顶栏发布与草稿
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

    // 快捷新增与概览切换
    $('btnQuickNewPub').addEventListener('click', function () { openPubDrawer(-1); });
    $('btnQuickGoExports').addEventListener('click', function () { switchView('exports'); });
    $('btnHealthNewPub').addEventListener('click', function () { openPubDrawer(-1); });
    $('btnNewPub').addEventListener('click', function () { openPubDrawer(-1); });
    $('btnQuickNewAward').addEventListener('click', function () { openAwardDrawer(-1); });
    $('btnNewAward').addEventListener('click', function () { openAwardDrawer(-1); });
    $('btnQuickNewTalk').addEventListener('click', function () { openTalkDrawer(-1); });
    $('btnNewTalk').addEventListener('click', function () { openTalkDrawer(-1); });

    // 科研全景概览图表交互切换
    $('trendModeSeg').querySelectorAll('button[data-trend-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.trendMode = btn.dataset.trendMode;
        $('trendModeSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderOverview();
      });
    });
    $('venueModeSeg').querySelectorAll('button[data-venue-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.venueMode = btn.dataset.venueMode;
        $('venueModeSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderOverviewVenuePanel(state.data.publications);
      });
    });
    $('collabModeSeg').querySelectorAll('button[data-collab-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.collabMode = btn.dataset.collabMode;
        $('collabModeSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderOverviewCollabPanel(state.data.publications);
      });
    });
    $('kwLangSeg').querySelectorAll('button[data-kw-lang]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.kwLang = btn.dataset.kwLang;
        $('kwLangSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderOverviewKeywords(state.data.publications);
      });
    });

    // 文献计量分析筛选、Tab、局部切换、词表与 SVG 导出
    $('bibYearStart').addEventListener('change', function (e) {
      state.bib.yearStart = e.target.value;
      renderBibliometricsView();
    });
    $('bibYearEnd').addEventListener('change', function (e) {
      state.bib.yearEnd = e.target.value;
      renderBibliometricsView();
    });
    $('bibScope').addEventListener('change', function (e) {
      state.bib.scope = e.target.value;
      renderBibliometricsView();
    });
    $('bibDateFieldSeg').querySelectorAll('button[data-bib-date]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.bib.dateField = btn.dataset.bibDate;
        $('bibDateFieldSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderBibliometricsView();
      });
    });
    $('chkBibSynonyms').addEventListener('change', function (e) {
      state.bib.useSynonyms = e.target.checked;
      renderBibliometricsView();
    });
    $('btnBibSynonymsModal').addEventListener('click', openSynonymsModal);
    $('btnSynonymsModalClose').addEventListener('click', function () { $('synonymsModal').hidden = true; });
    $('btnSynonymsModalOk').addEventListener('click', function () { $('synonymsModal').hidden = true; });
    $('btnBibReset').addEventListener('click', function () {
      state.bib.yearStart = '';
      state.bib.yearEnd = '';
      state.bib.scope = 'all';
      state.bib.dateField = 'published_date';
      state.bib.useSynonyms = true;
      $('bibYearStart').value = '';
      $('bibYearEnd').value = '';
      $('bibScope').value = 'all';
      $('chkBibSynonyms').checked = true;
      $('bibDateFieldSeg').querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('active', b.dataset.bibDate === 'published_date');
      });
      renderBibliometricsView();
      showToast('已重置文献计量分析筛选口径');
    });

    $('bibTabSeg').querySelectorAll('button[data-bib-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.bib.tab = btn.dataset.bibTab;
        $('bibTabSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderBibliometricsView();
      });
    });
    $('bibCowordLangSeg').querySelectorAll('button[data-cw-lang]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.bib.kwLang = btn.dataset.cwLang;
        $('bibCowordLangSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderBibliometricsView();
      });
    });
    $('bibCowordMinFreqSeg').querySelectorAll('button[data-cw-min]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.bib.minKwFreq = parseInt(btn.dataset.cwMin, 10) || 1;
        $('bibCowordMinFreqSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderBibliometricsView();
      });
    });
    $('bibEgoModeSeg').querySelectorAll('button[data-ego-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.bib.egoMode = btn.dataset.egoMode;
        $('bibEgoModeSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderBibliometricsView();
      });
    });

    // 文献计量导出 SVG
    document.querySelectorAll('button[data-export-svg]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var Bib = window.ScholarBibliometrics;
        var targetEl = $(btn.dataset.exportSvg);
        var filename = btn.dataset.exportName || 'bibliometrics-chart.svg';
        if (!Bib || typeof Bib.exportSvg !== 'function' || !targetEl) {
          showToast('当前图表暂不可导出');
          return;
        }
        var ok = Bib.exportSvg(targetEl, filename);
        if (ok !== false) showToast('已导出高清矢量图：' + filename);
      });
    });

    // 私密投稿追踪事件绑定（独立私有仓库）
    $('btnSubLoginGithub').addEventListener('click', function () {
      $('appShell').hidden = true;
      $('authScreen').hidden = false;
    });
    $('subLocalPreviewFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        handleSubmissionFileImport(e.target.files[0], true);
        e.target.value = '';
      }
    });
    $('subImportFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        handleSubmissionFileImport(e.target.files[0], false);
        e.target.value = '';
      }
    });
    $('subInitFileInput').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        handleSubmissionFileImport(e.target.files[0], state.mode !== 'github');
        e.target.value = '';
      }
    });
    var subDz = $('subInitDropzone');
    if (subDz) {
      ['dragenter', 'dragover'].forEach(function (ev) {
        subDz.addEventListener(ev, function (e) { e.preventDefault(); subDz.classList.add('dragover'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        subDz.addEventListener(ev, function (e) { e.preventDefault(); subDz.classList.remove('dragover'); });
      });
      subDz.addEventListener('drop', function (e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) handleSubmissionFileImport(f, state.mode !== 'github');
      });
    }
    $('btnSubSavePrivate').addEventListener('click', savePrivateSubmissionsToGitHub);
    $('btnSubNew').addEventListener('click', function () { openSubmissionDrawer(-1); });
    $('btnSubInitNew').addEventListener('click', function () { openSubmissionDrawer(-1); });
    $('btnSubToggleSettings').addEventListener('click', function () {
      $('subSettingsPanel').hidden = !$('subSettingsPanel').hidden;
      syncPrivateSettingsInputs();
    });
    $('btnSubSaveSettings').addEventListener('click', function () {
      GH.savePrivateRepoConfig({
        owner: $('subCfgOwner').value,
        repo: $('subCfgRepo').value,
        path: $('subCfgPath').value
      });
      $('subSettingsPanel').hidden = true;
      loadPrivateSubmissions(false);
      showToast('已保存私有仓库配置并重新同步');
    });
    $('btnSubResetSettings').addEventListener('click', function () {
      GH.savePrivateRepoConfig(GH.PRIVATE_REPO_DEFAULTS);
      syncPrivateSettingsInputs();
      loadPrivateSubmissions(false);
      showToast('已恢复默认私有仓库配置');
    });
    $('btnSubExportCsv').addEventListener('click', function () {
      var Sub = window.ScholarSubmissions;
      if (!Sub || !state.privateSub.list.length) return showToast('当前无投稿记录可导出');
      downloadBlob('submissions-tracker-' + todayStamp() + '.csv', Sub.exportCsv(state.privateSub.list, todayIso()), 'text/csv;charset=utf-8');
      showToast('已导出投稿台账 Excel CSV（' + state.privateSub.list.length + ' 条）');
    });
    $('btnSubExportYaml').addEventListener('click', function () {
      var Sub = window.ScholarSubmissions;
      if (!Sub || !state.privateSub.list.length) return showToast('当前无投稿记录可导出');
      downloadBlob('submissions-' + todayStamp() + '.yml', Sub.serializeYaml(state.privateSub.list, window.jsyaml), 'text/yaml;charset=utf-8');
      showToast('已导出投稿台账 YAML（' + state.privateSub.list.length + ' 条）');
    });
    $('subViewTabSeg').querySelectorAll('button[data-sub-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.privateSub.tab = btn.dataset.subTab;
        $('subViewTabSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderSubmissionsView();
      });
    });
    $('subListStatusSeg').querySelectorAll('button[data-sub-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.privateSub.listStatus = btn.dataset.subStatus;
        $('subListStatusSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderSubListTab(state.privateSub.list, todayIso());
      });
    });
    $('subMsSearch').addEventListener('input', function () { renderSubManuscriptsTab(state.privateSub.list, todayIso()); });
    $('subMsFilter').addEventListener('change', function () { renderSubManuscriptsTab(state.privateSub.list, todayIso()); });
    $('subListSearch').addEventListener('input', function () { renderSubListTab(state.privateSub.list, todayIso()); });
    ['subListTier', 'subListYear'].forEach(function (id) {
      $(id).addEventListener('change', function () { renderSubListTab(state.privateSub.list, todayIso()); });
    });
    $('subVenueSearch').addEventListener('input', function () { renderSubVenuesTab(state.privateSub.list, todayIso()); });
    $('subVenueSort').addEventListener('change', function () { renderSubVenuesTab(state.privateSub.list, todayIso()); });

    // 双库防误关保护（公开站未发布改动 或 私密投稿库未保存改动）
    window.addEventListener('beforeunload', function (e) {
      var hasPublicDirty = (state.dirtyFiles.size + state.pendingUploads.length) > 0;
      if (hasPublicDirty || state.privateDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // 论文库工具栏
    $('pubStatusSeg').querySelectorAll('button[data-seg]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.pubStatusSeg = btn.dataset.seg;
        $('pubStatusSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderPublicationList();
      });
    });
    ['pubListYear', 'pubListIndexing', 'pubListRole', 'pubListMissing', 'pubListSort'].forEach(function (id) {
      $(id).addEventListener('change', renderPublicationList);
    });
    $('pubListSearch').addEventListener('input', renderPublicationList);

    // 奖项与报告筛选
    ['awardListLevel', 'awardListMissing'].forEach(function (id) { $(id).addEventListener('change', renderAwardList); });
    $('awardListSearch').addEventListener('input', renderAwardList);

    $('talkCategoryTabs').querySelectorAll('button[data-cat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeTalkCat = btn.dataset.cat;
        $('talkCategoryTabs').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderTalkList();
      });
    });
    $('talkListMissing').addEventListener('change', renderTalkList);
    $('talkListSearch').addEventListener('input', renderTalkList);

    // 核心页面文稿
    $('corePageTabs').querySelectorAll('button[data-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeCorePage = btn.dataset.page;
        $('corePageTabs').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderCorePageEditor();
      });
    });
    $('mdModeTabs').querySelectorAll('button[data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var slug = state.activeCorePage;
        if (state.data.pages['zh/' + slug]) state.data.pages['zh/' + slug].body = $('coreBodyZh').value;
        if (state.data.pages['en/' + slug]) state.data.pages['en/' + slug].body = $('coreBodyEn').value;
        state.corePageMode = btn.dataset.mode;
        $('mdModeTabs').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderCorePageEditor();
      });
    });
    $('btnSaveCorePage').addEventListener('click', saveCurrentCorePage);

    // 抽屉控制（关闭、仅看缺项、上一篇/下一篇、保存、保存并下一篇）
    $('btnDrawerClose').addEventListener('click', closeDrawerShell);
    $('btnDrawerCancel').addEventListener('click', closeDrawerShell);
    $('drawerBackdrop').addEventListener('click', closeDrawerShell);
    $('btnDrawerSave').addEventListener('click', saveDrawerAndClose);
    $('btnDrawerSaveNext').addEventListener('click', function () { stepPubDrawer(1, true); });
    $('btnDrawerPrev').addEventListener('click', function () { stepPubDrawer(-1, false); });
    $('btnDrawerNext').addEventListener('click', function () { stepPubDrawer(1, false); });
    $('btnToggleOnlyMissing').addEventListener('click', function () {
      state.drawer.onlyMissing = !state.drawer.onlyMissing;
      $('btnToggleOnlyMissing').classList.toggle('active', state.drawer.onlyMissing);
      $('btnToggleOnlyMissing').setAttribute('aria-pressed', String(state.drawer.onlyMissing));
      if (state.drawer.kind === 'publication') renderPubDrawerBody();
    });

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
        showToast('已解析引文并回填表单');
      }
    });

    // 导出标签页 & 4 大场景预设
    $('exportSubTabs').querySelectorAll('button[data-export-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.dataset.exportTab;
        state.activeExportTab = tab;
        $('exportSubTabs').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        ['publications', 'awards', 'talks'].forEach(function (k) { $('exp-panel-' + k).hidden = (k !== tab); });
      });
    });

    $('expPresetBar').querySelectorAll('button[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyExportPreset(btn.dataset.preset); });
    });

    ['expPubYearStart', 'expPubYearEnd', 'expPubLang', 'expPubRole', 'expPubType'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        clearExportPresetHighlight();
        renderExportPubTable();
      });
    });
    $('expPubSearch').addEventListener('input', function () {
      clearExportPresetHighlight();
      renderExportPubTable();
    });
    $('btnExpIdxAll').addEventListener('click', function () {
      clearExportPresetHighlight();
      $('expPubIdxChips').querySelectorAll('button[data-exp-idx]').forEach(function (b) {
        state.expSelectedIndexing.add(b.dataset.expIdx);
        b.classList.add('selected');
      });
      renderExportPubTable();
    });
    $('btnExpIdxClear').addEventListener('click', function () {
      clearExportPresetHighlight();
      state.expSelectedIndexing.clear();
      $('expPubIdxChips').querySelectorAll('button[data-exp-idx]').forEach(function (b) { b.classList.remove('selected'); });
      renderExportPubTable();
    });
    $('btnExpPubReset').addEventListener('click', function () {
      resetExportPubFilters();
      clearExportPresetHighlight();
      renderExportsWorkspace();
    });

    // 导出下载 / 复制动作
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
      copyToClipboard(list.map(function (p, i) { return '[' + (i + 1) + '] ' + Cite.stripHtml(Cite.formatGbt7714(p)); }).join('\n'), '已复制 ' + list.length + ' 条 GB/T 7714 编号清单');
    });

    $('btnExpPubApa').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      copyToClipboard(list.map(function (p, i) { return (i + 1) + '. ' + Cite.stripHtml(Cite.formatApa7(p)); }).join('\n'), '已复制 ' + list.length + ' 条 APA 7 编号清单');
    });

    $('btnExpPubBib').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      downloadBlob('publications-orcid-' + todayStamp() + '.bib', list.map(function (p) { return Cite.formatBibtex(p); }).join('\n\n') + '\n', 'application/x-bibtex;charset=utf-8');
      showToast('已下载 ORCID / RG BibTeX（' + list.length + ' 篇）');
    });

    $('btnExpPubCopyBib').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      copyToClipboard(list.map(function (p) { return Cite.formatBibtex(p); }).join('\n\n'), '已复制 ' + list.length + ' 篇 BibTeX');
    });

    $('btnExpPubRis').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      downloadBlob('publications-' + todayStamp() + '.ris', list.map(function (p) { return Cite.formatRis(p); }).join('\r\n\r\n') + '\r\n', 'application/x-research-info-systems;charset=utf-8');
      showToast('已下载 RIS（' + list.length + ' 篇）');
    });

    $('btnExpPubCsl').addEventListener('click', function () {
      var list = getFilteredExportPubs();
      downloadBlob('publications-' + todayStamp() + '.csl.json', JSON.stringify(list.map(function (p) { return Cite.formatCsl(p); }), null, 2) + '\n', 'application/json;charset=utf-8');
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

    // 全局键盘快捷键：Cmd/Ctrl+K 搜索，Cmd/Ctrl+S 暂存，Cmd/Ctrl+Enter 保存并下一篇，Esc 关闭
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (!$('appShell').hidden) {
          e.preventDefault();
          focusActiveSearch();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (state.drawer.open) {
          e.preventDefault();
          saveDrawerAndClose();
        } else if (state.activeView === 'pages' && !$('appShell').hidden) {
          e.preventDefault();
          saveCurrentCorePage();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (state.drawer.open && state.drawer.kind === 'publication' && !$('btnDrawerSaveNext').hidden) {
          e.preventDefault();
          stepPubDrawer(1, true);
        }
      } else if (e.key === 'Escape') {
        if (!$('citeModal').hidden) $('citeModal').hidden = true;
        else if (!$('synonymsModal').hidden) $('synonymsModal').hidden = true;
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
