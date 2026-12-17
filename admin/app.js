/* ============================================================================
 * Scholar Studio · 低认知负荷学术工作台主控逻辑（Swiss Minimalism）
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
    overview: '概览与体检',
    publications: '论文库',
    awards: '奖项库',
    talks: '学术报告与会议',
    pages: '双语页面文稿',
    exports: '报奖与导出'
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
    plus: svgIcon('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>')
  };

  var state = {
    mode: 'guest', // 'github' | 'readonly'
    token: '',
    user: null,
    activeView: 'overview',
    overviewMissingFilter: 'all', // 'all' | 'missing_doi' | ...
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

  /* ==================== 1. 概览：单行 KPI + 横向缺项胶囊 + 行内快速补缺 ==================== */
  function renderOverview() {
    var pubs = state.data.publications;
    var awards = state.data.awards;
    var talks = state.data.talks;

    var pubChecks = ['missing_doi', 'missing_vol_issue', 'missing_pages', 'missing_pdf', 'missing_indexing', 'missing_funding', 'missing_tldr', 'missing_keywords'];
    var pubCounts = {};
    pubChecks.forEach(function (k) { pubCounts[k] = 0; });

    var totalSlots = pubs.length * 8 + awards.length * 4 + talks.length * 3;
    var missingSlots = 0;
    var awardMissingTotal = 0;
    var talkMissingTotal = 0;

    var pubItems = pubs.map(function (p, idx) {
      var m = Cite.computeMissingFields(p, 'publication');
      m.forEach(function (k) { pubCounts[k] = (pubCounts[k] || 0) + 1; });
      missingSlots += m.length;
      return { pub: p, idx: idx, missing: m };
    });

    awards.forEach(function (a) {
      var m = Cite.computeMissingFields(a, 'award');
      awardMissingTotal += m.length;
      missingSlots += m.length;
    });

    talks.forEach(function (t) {
      var m = Cite.computeMissingFields(t, 'talk');
      talkMissingTotal += m.length;
      missingSlots += m.length;
    });

    var completeness = totalSlots > 0 ? Math.round(((totalSlots - missingSlots) / totalSlots) * 100) : 100;
    var firstCount = pubs.filter(Cite.isFirstAuthor).length;
    var corrCount = pubs.filter(Cite.isCorrespondingAuthor).length;

    // 顶部精简单行 KPI 条
    $('overviewKpiStrip').innerHTML =
      '<div class="kpi-item"><span class="kpi-num">' + pubs.length + '</span><span class="kpi-label">论文（一作 ' + firstCount + ' · 通信 ' + corrCount + '）</span></div>' +
      '<div class="kpi-sep" aria-hidden="true"></div>' +
      '<div class="kpi-item"><span class="kpi-num">' + awards.length + '</span><span class="kpi-label">奖项</span></div>' +
      '<div class="kpi-sep" aria-hidden="true"></div>' +
      '<div class="kpi-item"><span class="kpi-num">' + talks.length + '</span><span class="kpi-label">报告与会议</span></div>' +
      '<div class="kpi-sep" aria-hidden="true"></div>' +
      '<div class="kpi-completeness">' +
        '<span class="kpi-label">完整度</span>' +
        '<span class="kpi-num" style="font-size:18px;">' + completeness + '%</span>' +
        '<div class="mini-progress" aria-hidden="true"><div class="mini-progress-fill" style="width:' + completeness + '%"></div></div>' +
      '</div>';

    // 0 缺项的库统一收敛为一行绿字提示
    var cleanParts = [];
    if (awardMissingTotal === 0) cleanParts.push('奖项库（' + awards.length + '）');
    if (talkMissingTotal === 0) cleanParts.push('学术报告（' + talks.length + '）');
    if (missingSlots === 0) {
      $('cleanSummarySlot').innerHTML = '<span class="clean-notice">' + ICONS.check + '<span>全库元数据均已 100% 完整</span></span>';
    } else if (cleanParts.length > 0) {
      $('cleanSummarySlot').innerHTML = '<span class="clean-notice">' + ICONS.check + '<span>' + cleanParts.join('与') + '已 100% 完整</span></span>';
    } else {
      $('cleanSummarySlot').innerHTML = '';
    }

    // 仅渲染有缺项的横向胶囊条（彻底砍掉 15 个方格矩阵）
    var activePubCapsules = pubChecks.filter(function (k) { return pubCounts[k] > 0; });
    if (state.overviewMissingFilter !== 'all' && !pubCounts[state.overviewMissingFilter]) {
      state.overviewMissingFilter = 'all';
    }

    var pubsWithMissing = pubItems.filter(function (x) { return x.missing.length > 0; });
    var capsuleHtml = '';
    if (activePubCapsules.length > 0) {
      capsuleHtml += '<button type="button" class="missing-capsule ' + (state.overviewMissingFilter === 'all' ? 'active' : '') + '" data-ov-miss="all">' +
        '<span>全部待补论文</span><span class="missing-capsule-cnt">' + pubsWithMissing.length + '</span></button>';
      activePubCapsules.forEach(function (k) {
        capsuleHtml += '<button type="button" class="missing-capsule ' + (state.overviewMissingFilter === k ? 'active' : '') + '" data-ov-miss="' + k + '">' +
          '<span>' + escapeHtml(Cite.MISSING_FIELD_LABELS[k] || k) + '</span><span class="missing-capsule-cnt">' + pubCounts[k] + '</span></button>';
      });
    }
    $('missingCapsuleBar').innerHTML = capsuleHtml;
    $('missingCapsuleBar').querySelectorAll('button[data-ov-miss]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.overviewMissingFilter = btn.dataset.ovMiss;
        renderOverview();
      });
    });

    // 渲染行内快速补缺清单（Inline Quick-Fill）
    var activeKey = state.overviewMissingFilter;
    var filtered = pubsWithMissing.filter(function (x) {
      return activeKey === 'all' ? true : x.missing.indexOf(activeKey) !== -1;
    });

    var listEl = $('quickfillList');
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="empty-state">当前维度下无待补全条目，全部元数据已就绪。</div>';
      return;
    }

    // 确定每一行的主补缺控件类型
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
      if (missF && missing.indexOf(missF) === -1) return;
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
    }
    return true;
  }

  function saveDrawerAndClose() {
    if (!commitCurrentDrawerDraft(false)) return;
    closeDrawerShell();
    renderAllViews();
    showToast('已暂存修改');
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

    // 快捷新增
    $('btnQuickNewPub').addEventListener('click', function () { openPubDrawer(-1); });
    $('btnNewPub').addEventListener('click', function () { openPubDrawer(-1); });
    $('btnQuickNewAward').addEventListener('click', function () { openAwardDrawer(-1); });
    $('btnNewAward').addEventListener('click', function () { openAwardDrawer(-1); });
    $('btnQuickNewTalk').addEventListener('click', function () { openTalkDrawer(-1); });
    $('btnNewTalk').addEventListener('click', function () { openTalkDrawer(-1); });

    // 论文库工具栏
    $('pubStatusSeg').querySelectorAll('button[data-seg]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.pubStatusSeg = btn.dataset.seg;
        $('pubStatusSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderPublicationList();
      });
    });
    ['pubListYear', 'pubListIndexing', 'pubListMissing', 'pubListSort'].forEach(function (id) {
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
