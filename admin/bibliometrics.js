/* Scholar Studio · 文献计量与科学计量分析引擎（纯前端零外部依赖）
 * 严格遵循微观个人计量学规范：所有指标与图谱均基于本地原子数据实时计算。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.ScholarBibliometrics = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ==================== 1. 护眼学术色板与常量 ====================
  const PALETTE = ['#3B7CB8', '#48A9C5', '#2F9E8B', '#D98A3C', '#7E72B8', '#C96D7B'];
  const PALETTE_SOFT = ['#EBF3FA', '#EBF7FA', '#EAF7F4', '#FDF4EA', '#F2F0FA', '#FBF0F2'];
  const COLORS = {
    fg: '#273240',
    fgSecondary: '#475569',
    muted: '#5B6B7F',
    neutral: '#A5B4C6',
    neutralSoft: '#EEF2F6',
    grid: '#DDE5EE',
    border: '#E6ECF2',
    surface: '#FFFFFF',
    bgSoft: '#F6F8FB',
    primary: '#2E6DA4',
    primarySoft: '#EDF5FB'
  };
  const FONT_FAMILY = "'Inter', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";

  // 内置受控同义词映射表（词形/缩写/近义核心概念规范化）
  const BIBLIO_SYNONYMS = {
    zh: {
      '生成式AI': '生成式人工智能',
      'AIGC': '人工智能生成内容',
      '科研评价': '学术评价',
      '科研评价改革': '学术评价',
      '社会科学学术评价': '学术评价',
      '学术评价体系': '学术评价',
      '研究质量评价': '学术评价',
      '学术内容评价': '学术评价',
      '论文影响力评价': '学术评价',
      '学术评述文本': '学术评述文献',
      '评价性学术文本': '学术评述文献',
      '本体': '评价本体',
      '本体构建': '评价本体',
      '评价对象': '评价客体抽取',
      '智能体': '多智能体系统',
      '人机协同': '人机交互',
      '索引编制': '索引',
      '主题索引': '索引',
      '索引构建': '索引',
      '索引学': '索引',
      '细粒度标引': '索引',
      '智慧索引': '索引',
      '数据库标引': '索引',
      '学术大语言模型': '大语言模型',
      '全评价体系': '学术“全评价”',
      '公共图书馆': '图书馆',
      '高校图书馆': '图书馆',
      '信息资源': '信息资源管理',
      '信息资源价值': '信息资源管理'
    },
    en: {
      'generative ai': 'generative artificial intelligence',
      'aigc': 'ai-generated content',
      'artificial intelligence generated content': 'ai-generated content',
      'artificial intelligence generated-content': 'ai-generated content',
      'artificial intelligence generated content (aigc)': 'ai-generated content',
      'research evaluation': 'academic evaluation',
      'research assessment': 'academic evaluation',
      'research assessment reform': 'academic evaluation',
      'academic evaluation in social sciences': 'academic evaluation',
      'research quality evaluation': 'academic evaluation',
      'academic content evaluation': 'academic evaluation',
      'academic evaluation system': 'academic evaluation',
      'paper impact evaluation': 'academic evaluation',
      'large language model': 'large language models',
      'academic large language model': 'large language models',
      'scholarly review texts': 'scholarly review literature',
      'evaluative scholarly texts': 'scholarly review literature',
      'ontology': 'evaluation ontology',
      'ontology construction': 'evaluation ontology',
      'intelligent agents': 'multi-agent systems',
      'human-ai collaboration': 'human-ai interaction',
      'index': 'indexing',
      'subject index': 'indexing',
      'index construction': 'indexing',
      'index studies': 'indexing',
      'fine-grained indexing': 'indexing',
      'intelligent indexing': 'indexing',
      'database indexing': 'indexing',
      'libraries': 'library',
      'public libraries': 'library',
      'university library': 'library',
      'information resources': 'information resources management',
      'information resource value': 'information resources management'
    }
  };

  const TIER_ORDER = ['SSCI/SCIE', 'CSSCI', 'CSSCI扩展版', '国际会议', '国内会议', '普通期刊', '书章/其他'];
  const TIER_COLOR = {
    'SSCI/SCIE': PALETTE[0],
    'CSSCI': PALETTE[1],
    'CSSCI扩展版': PALETTE[2],
    '国际会议': PALETTE[4],
    '国内会议': PALETTE[3],
    '普通期刊': COLORS.neutral,
    '书章/其他': '#B8C4D2'
  };

  // ==================== 2. 通用辅助工具 ====================
  function escXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function truncate(str, maxLen) {
    const s = String(str == null ? '' : str);
    if (s.length <= maxLen) return s;
    return s.slice(0, Math.max(1, maxLen - 1)) + '…';
  }

  function fmtNum(val, digits) {
    if (!Number.isFinite(val)) return '0';
    return Number(val).toFixed(digits == null ? 2 : digits);
  }

  function extractYear(val) {
    const m = String(val == null ? '' : val).match(/(\d{4})/);
    return m ? parseInt(m[1], 10) : null;
  }

  function getPubYear(pub, dateField) {
    const primary = dateField === 'date' ? pub.date : pub.published_date;
    const fallback = dateField === 'date' ? pub.published_date : pub.date;
    return extractYear(primary) || extractYear(fallback) || null;
  }

  // 严格收录层级判定：杜绝 'CSSCI'.includes('SSCI') 误判陷阱
  function classifyTier(pub) {
    const idxs = Array.isArray(pub.indexing) ? pub.indexing.map(s => String(s || '').trim()) : [];
    if (idxs.some(t => /^(SSCI|SCIE)\b/i.test(t))) return 'SSCI/SCIE';
    if (idxs.some(t => t === 'CSSCI')) return 'CSSCI';
    if (idxs.some(t => /CSSCI扩展/i.test(t))) return 'CSSCI扩展版';
    if (idxs.some(t => t === '国际会议')) return '国际会议';
    if (idxs.some(t => t === '国内会议')) return '国内会议';
    if (idxs.some(t => t === '普通期刊')) return '普通期刊';
    return '书章/其他';
  }

  function cleanVenueInfo(pub) {
    const raw = String(pub.venue_zh || pub.venue_en || '').trim();
    if (!raw) return { raw: '', clean: '未知载体', isConversion: false, confPart: '', journalPart: '' };
    if (raw.indexOf('/') !== -1) {
      const parts = raw.split('/').map(s => s.trim()).filter(Boolean);
      const journalPart = parts[parts.length - 1] || raw;
      const confPart = parts.slice(0, -1).join(' / ');
      return {
        raw: raw,
        clean: journalPart,
        isConversion: pub.pub_type === 'journal-article' && parts.length >= 2,
        confPart: confPart,
        journalPart: journalPart
      };
    }
    return { raw: raw, clean: raw, isConversion: false, confPart: '', journalPart: raw };
  }

  function parseFundingItem(rawStr) {
    const raw = String(rawStr || '').trim();
    if (!raw) return { group: '无基金标注', code: '', raw: '' };
    const codeMatch = raw.match(/[（(]([^()（）]+)[）)]/);
    const code = codeMatch ? codeMatch[1].trim() : '';
    let group = raw.replace(/[（(][^()（）]+[）)]/g, '').trim();
    if (/24&ZD323/i.test(raw)) {
      group = '国社科重大(24&ZD323)';
    } else if (/国家社会科学基金/.test(raw)) {
      group = '其他国社科项目';
    } else if (/江苏省研究生/.test(raw)) {
      group = '江苏省研创新计划';
    } else if (/202430059|引领工程/.test(raw)) {
      group = '南大引领工程专项';
    } else if (/SCU10015|四川大学/.test(raw)) {
      group = '川大教改项目';
    } else if (group.length > 12) {
      group = group.slice(0, 11) + '…';
    }
    return { group: group, code: code, raw: raw };
  }

  function normalizeKeyword(kw, lang, useSynonyms) {
    const raw = String(kw || '').trim();
    if (!raw) return '';
    if (lang === 'en') {
      const low = raw.toLowerCase().replace(/\s+/g, ' ');
      if (useSynonyms && BIBLIO_SYNONYMS.en[low]) {
        return BIBLIO_SYNONYMS.en[low];
      }
      return low;
    }
    if (useSynonyms && BIBLIO_SYNONYMS.zh[raw]) {
      return BIBLIO_SYNONYMS.zh[raw];
    }
    return raw;
  }

  function getSelfAuthorInfo(pub) {
    const authors = Array.isArray(pub.authors) ? pub.authors : [];
    const k = authors.length;
    if (k === 0) return { k: 0, rank: 0, isCorr: false, roleKey: 'other', roleLabel: '其他' };
    let idx = authors.findIndex(a => a && a.is_self);
    if (idx === -1) {
      idx = authors.findIndex(a => a && (a.name_zh === '朱禹' || /^yu zhu$/i.test(String(a.name_en || '').trim())));
    }
    if (idx === -1) return { k: k, rank: k, isCorr: false, roleKey: 'third_plus', roleLabel: '三作及以后' };
    const r = idx + 1;
    const isCorr = Boolean(authors[idx].corresponding);
    let roleKey = 'third_plus';
    let roleLabel = '三作及以后';
    if (k === 1) { roleKey = 'solo'; roleLabel = '独著'; }
    else if (r === 1 && isCorr) { roleKey = 'first_corr'; roleLabel = '一作兼通讯'; }
    else if (r === 1) { roleKey = 'first_only'; roleLabel = '纯第一作者'; }
    else if (isCorr) { roleKey = 'corr_only'; roleLabel = '非一作通讯'; }
    else if (r === 2) { roleKey = 'second'; roleLabel = '纯第二作者'; }
    return { k: k, rank: r, isCorr: isCorr, roleKey: roleKey, roleLabel: roleLabel };
  }

  function encodeTipAttrs(title, lines, drillType, drillVal) {
    const parts = [];
    if (title != null) parts.push(`data-tip-title="${escXml(title)}"`);
    if (lines != null) {
      const txt = Array.isArray(lines) ? lines.join('|') : String(lines);
      parts.push(`data-tip-lines="${escXml(txt)}"`);
    }
    if (drillType && drillVal != null && drillVal !== '') {
      parts.push(`data-drill-type="${escXml(drillType)}"`);
      parts.push(`data-drill-val="${escXml(drillVal)}"`);
    }
    return parts.join(' ');
  }

  function renderEmptySvg(container, width, height, message) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      <rect x="0" y="0" width="${width}" height="${height}" rx="12" fill="${COLORS.bgSoft}"/>
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" dominant-baseline="middle" fill="${COLORS.muted}" font-size="14">${escXml(message || '当前筛选口径下暂无足够数据进行计量可视化')}</text>
    </svg>`;
    if (container) container.innerHTML = svg;
    return svg;
  }

  // ==================== 3. 核心图算法：两阶段 Louvain + Brandes 中心性 ====================
  function louvainFull(nodes, edgeMap, gamma) {
    if (!nodes.length) return [];
    let curNodes = nodes.slice().sort();
    let curEdges = new Map(edgeMap);
    let nodeMap = new Map(curNodes.map(n => [n, [n]]));
    const resGamma = gamma == null ? 1.2 : gamma;

    for (let level = 0; level < 5; level++) {
      const adj = new Map();
      curNodes.forEach(n => adj.set(n, new Map()));
      curEdges.forEach((w, key) => {
        const sep = key.indexOf('\u0000');
        const u = key.slice(0, sep);
        const v = key.slice(sep + 1);
        if (!adj.has(u) || !adj.has(v)) return;
        if (u === v) {
          adj.get(u).set(u, (adj.get(u).get(u) || 0) + 2 * w);
        } else {
          adj.get(u).set(v, (adj.get(u).get(v) || 0) + w);
          adj.get(v).set(u, (adj.get(v).get(u) || 0) + w);
        }
      });

      let m2 = 0;
      const deg = new Map();
      curNodes.forEach(n => {
        let s = 0;
        adj.get(n).forEach(w => { s += w; });
        deg.set(n, s);
        m2 += s;
      });
      if (m2 <= 0) break;

      const comm = new Map();
      const tot = new Map();
      curNodes.forEach(n => { comm.set(n, n); tot.set(n, deg.get(n)); });

      let movedAny = false;
      for (let pass = 0; pass < 20; pass++) {
        let changed = false;
        for (let i = 0; i < curNodes.length; i++) {
          const u = curNodes[i];
          const cOld = comm.get(u);
          const ku = deg.get(u);
          const wTo = new Map();
          adj.get(u).forEach((w, v) => {
            if (v !== u) {
              const cv = comm.get(v);
              wTo.set(cv, (wTo.get(cv) || 0) + w);
            }
          });
          tot.set(cOld, tot.get(cOld) - ku);
          let bestC = cOld;
          let bestGain = (wTo.get(cOld) || 0) - resGamma * ku * tot.get(cOld) / m2;
          const candKeys = Array.from(wTo.keys()).sort();
          for (let j = 0; j < candKeys.length; j++) {
            const c = candKeys[j];
            const gain = wTo.get(c) - resGamma * ku * tot.get(c) / m2;
            if (gain > bestGain + 1e-12) {
              bestGain = gain;
              bestC = c;
            }
          }
          comm.set(u, bestC);
          tot.set(bestC, (tot.get(bestC) || 0) + ku);
          if (bestC !== cOld) {
            changed = true;
            movedAny = true;
          }
        }
        if (!changed) break;
      }
      if (!movedAny) break;

      const groups = new Map();
      curNodes.forEach(u => {
        const c = comm.get(u);
        if (!groups.has(c)) groups.set(c, []);
        groups.get(c).push(...nodeMap.get(u));
      });
      const newEdges = new Map();
      curEdges.forEach((w, key) => {
        const sep = key.indexOf('\u0000');
        const u = key.slice(0, sep);
        const v = key.slice(sep + 1);
        const cu = comm.get(u);
        const cv = comm.get(v);
        if (cu == null || cv == null) return;
        const ek = cu <= cv ? `${cu}\u0000${cv}` : `${cv}\u0000${cu}`;
        newEdges.set(ek, (newEdges.get(ek) || 0) + w);
      });
      curNodes = Array.from(groups.keys()).sort();
      curEdges = newEdges;
      nodeMap = groups;
    }

    return Array.from(nodeMap.values());
  }

  function computeGraphCentrality(nodes, edgesList) {
    const adj = new Map();
    const wdeg = new Map();
    nodes.forEach(n => { adj.set(n, new Set()); wdeg.set(n, 0); });
    edgesList.forEach(e => {
      if (!adj.has(e.source) || !adj.has(e.target) || e.source === e.target) return;
      adj.get(e.source).add(e.target);
      adj.get(e.target).add(e.source);
      wdeg.set(e.source, wdeg.get(e.source) + e.weight);
      wdeg.set(e.target, wdeg.get(e.target) + e.weight);
    });

    const bet = new Map();
    const clo = new Map();
    nodes.forEach(n => { bet.set(n, 0); clo.set(n, 0); });

    for (let si = 0; si < nodes.length; si++) {
      const s = nodes[si];
      const S = [];
      const P = new Map();
      const sigma = new Map();
      const dist = new Map();
      nodes.forEach(w => { P.set(w, []); sigma.set(w, 0); dist.set(w, -1); });
      sigma.set(s, 1);
      dist.set(s, 0);
      const Q = [s];
      let head = 0;
      while (head < Q.length) {
        const v = Q[head++];
        S.push(v);
        adj.get(v).forEach(w => {
          if (dist.get(w) < 0) {
            Q.push(w);
            dist.set(w, dist.get(v) + 1);
          }
          if (dist.get(w) === dist.get(v) + 1) {
            sigma.set(w, sigma.get(w) + sigma.get(v));
            P.get(w).push(v);
          }
        });
      }
      const delta = new Map();
      nodes.forEach(w => delta.set(w, 0));
      while (S.length) {
        const w = S.pop();
        const preds = P.get(w);
        for (let pi = 0; pi < preds.length; pi++) {
          const v = preds[pi];
          delta.set(v, delta.get(v) + (sigma.get(v) / sigma.get(w)) * (1 + delta.get(w)));
        }
        if (w !== s) {
          bet.set(w, bet.get(w) + delta.get(w));
        }
      }
      let hSum = 0;
      dist.forEach((d, t) => {
        if (t !== s && d > 0) hSum += 1 / d;
      });
      clo.set(s, nodes.length > 1 ? hSum / (nodes.length - 1) : 0);
    }

    const out = new Map();
    nodes.forEach(n => {
      out.set(n, {
        deg: adj.get(n).size,
        wdeg: wdeg.get(n),
        bet: bet.get(n) / 2,
        clo: clo.get(n)
      });
    });
    return out;
  }

  function findConnectedComponents(nodes, edgesList) {
    const adj = new Map();
    nodes.forEach(n => adj.set(n, new Set()));
    edgesList.forEach(e => {
      if (adj.has(e.source) && adj.has(e.target) && e.source !== e.target) {
        adj.get(e.source).add(e.target);
        adj.get(e.target).add(e.source);
      }
    });
    const visited = new Set();
    const comps = [];
    nodes.forEach(n => {
      if (visited.has(n)) return;
      const comp = [];
      const q = [n];
      visited.add(n);
      while (q.length) {
        const cur = q.shift();
        comp.push(cur);
        adj.get(cur).forEach(nb => {
          if (!visited.has(nb)) {
            visited.add(nb);
            q.push(nb);
          }
        });
      }
      comps.push(comp);
    });
    return comps;
  }

  // 确定性力导向布局（Fruchterman-Reingold + 中心引力 + 防节点重叠）
  function computeForceLayout(nodes, edges, width, height, padX, padY, groupCenters) {
    const n = nodes.length;
    if (n === 0) return new Map();
    const cx = width / 2;
    const cy = height / 2;
    const rx = (width - padX * 2) * 0.36;
    const ry = (height - padY * 2) * 0.36;

    const pos = new Map();
    nodes.forEach((node, i) => {
      const angle = (2 * Math.PI * i) / Math.max(1, n) - Math.PI / 2;
      const gc = groupCenters && groupCenters.get(node.group);
      const bx = gc ? gc.x : cx;
      const by = gc ? gc.y : cy;
      const spreadX = gc ? Math.min(85, rx * 0.45) : rx;
      const spreadY = gc ? Math.min(68, ry * 0.45) : ry;
      pos.set(node.id, {
        x: bx + Math.cos(angle * 1.7 + i * 0.3) * spreadX * (0.45 + ((i * 7) % 5) * 0.11),
        y: by + Math.sin(angle * 1.7 + i * 0.3) * spreadY * (0.45 + ((i * 11) % 5) * 0.11),
        r: node.r || 12
      });
    });

    const area = (width - padX * 2) * (height - padY * 2);
    const k = Math.sqrt(area / Math.max(1, n)) * 0.78;
    const iters = Math.min(220, Math.max(90, 260 - n));

    for (let it = 0; it < iters; it++) {
      const disp = new Map();
      nodes.forEach(nd => disp.set(nd.id, { dx: 0, dy: 0 }));

      // 节点排斥力 + 硬碰撞排斥
      for (let i = 0; i < n; i++) {
        const u = nodes[i];
        const pu = pos.get(u.id);
        for (let j = i + 1; j < n; j++) {
          const v = nodes[j];
          const pv = pos.get(v.id);
          let dx = pu.x - pv.x;
          let dy = pu.y - pv.y;
          let d = Math.hypot(dx, dy);
          if (d < 0.01) { dx = 0.5; dy = 0.5; d = 0.71; }
          let force = (k * k) / d;
          const minGap = (pu.r + pv.r) + 28;
          if (d < minGap) {
            force += (minGap - d) * 3.2;
          }
          const fx = (dx / d) * force;
          const fy = (dy / d) * force;
          disp.get(u.id).dx += fx;
          disp.get(u.id).dy += fy;
          disp.get(v.id).dx -= fx;
          disp.get(v.id).dy -= fy;
        }
      }

      // 边引力
      for (let ei = 0; ei < edges.length; ei++) {
        const e = edges[ei];
        const pu = pos.get(e.source);
        const pv = pos.get(e.target);
        if (!pu || !pv) continue;
        const dx = pu.x - pv.x;
        const dy = pu.y - pv.y;
        const d = Math.max(0.1, Math.hypot(dx, dy));
        const wBoost = 1 + Math.log2(Math.max(1, e.weight || 1)) * 0.45;
        const force = ((d * d) / k) * 0.45 * wBoost;
        const fx = (dx / d) * force;
        const fy = (dy / d) * force;
        disp.get(e.source).dx -= fx;
        disp.get(e.source).dy -= fy;
        disp.get(e.target).dx += fx;
        disp.get(e.target).dy += fy;
      }

      // 柔和中心引力或社群引力
      nodes.forEach(nd => {
        const p = pos.get(nd.id);
        const gc = groupCenters && groupCenters.get(nd.group);
        const tx = gc ? gc.x : cx;
        const ty = gc ? gc.y : cy;
        const pull = gc ? 0.14 : 0.06;
        disp.get(nd.id).dx += (tx - p.x) * pull;
        disp.get(nd.id).dy += (ty - p.y) * pull;
      });

      const temp = Math.max(1.2, (width * 0.08) * (1 - it / iters));
      nodes.forEach(nd => {
        const p = pos.get(nd.id);
        const d = disp.get(nd.id);
        const mag = Math.max(0.01, Math.hypot(d.dx, d.dy));
        const step = Math.min(mag, temp);
        p.x += (d.dx / mag) * step;
        p.y += (d.dy / mag) * step;
        p.x = Math.max(padX + p.r, Math.min(width - padX - p.r, p.x));
        p.y = Math.max(padY + p.r, Math.min(height - padY - p.r, p.y));
      });
    }
    return pos;
  }

  // ==================== 4. 核心分析引擎 analyze(data, options) ====================
  function analyze(data, options) {
    const rawPubs = Array.isArray(data && data.publications) ? data.publications : [];
    const rawAwards = Array.isArray(data && data.awards) ? data.awards : [];
    const rawTalks = Array.isArray(data && data.talks) ? data.talks : [];

    const opts = Object.assign({
      yearStart: null,
      yearEnd: null,
      scope: 'all', // 'all' | 'formal' | 'exclude_preprint'
      dateField: 'published_date', // 'published_date' | 'date'
      useSynonyms: true,
      kwLang: 'zh', // 'zh' | 'en'
      minKwFreq: 1
    }, options || {});

    // 全部可用年份范围（供筛选器下拉使用）
    const allYearsSet = new Set();
    rawPubs.forEach(p => { const y = getPubYear(p, opts.dateField); if (y) allYearsSet.add(y); });
    const availableYears = Array.from(allYearsSet).sort((a, b) => a - b);

    // 过滤论文
    const filteredPubs = rawPubs.filter(p => {
      const y = getPubYear(p, opts.dateField);
      if (opts.yearStart != null && y != null && y < opts.yearStart) return false;
      if (opts.yearEnd != null && y != null && y > opts.yearEnd) return false;
      if (opts.scope === 'formal') {
        if (p.pub_type !== 'journal-article' && p.pub_type !== 'paper-conference') return false;
        if (p.status === 'preprint' || p.status === 'not-presented') return false;
      } else if (opts.scope === 'exclude_preprint') {
        if (p.pub_type === 'preprint' || p.status === 'preprint' || p.status === 'not-presented') return false;
      }
      return true;
    }).map(p => {
      const yr = getPubYear(p, opts.dateField);
      const tier = classifyTier(p);
      const venueInfo = cleanVenueInfo(p);
      const selfInfo = getSelfAuthorInfo(p);
      const funds = (Array.isArray(p.funding) && p.funding.length)
        ? p.funding.map(parseFundingItem)
        : [{ group: '无基金标注', code: '', raw: '' }];
      return {
        raw: p,
        slug: p.slug || '',
        year: yr,
        tier: tier,
        lang: p.paper_lang === 'en' ? 'en' : 'zh',
        pubType: p.pub_type || 'journal-article',
        status: p.status || 'published',
        titleZh: p.title_zh || p.title_en || '',
        titleEn: p.title_en || p.title_zh || '',
        venueInfo: venueInfo,
        selfInfo: selfInfo,
        funds: funds,
        authors: Array.isArray(p.authors) ? p.authors : [],
        keywordsZh: Array.isArray(p.keywords_zh) ? p.keywords_zh : [],
        keywordsEn: Array.isArray(p.keywords_en) ? p.keywords_en : []
      };
    });

    const N = filteredPubs.length;

    // ---------- 4.1 贡献度分配模型 & 作者位次 ----------
    const roleCounts = {
      solo: 0, first_corr: 0, first_only: 0, corr_only: 0, second: 0, third_plus: 0
    };
    let fullSum = 0;
    let fracSum = 0;
    let harmSum = 0;
    let geomSum = 0;
    let authorCountSum = 0;
    let multiAuthorPubs = 0;
    let leadCount = 0;
    let zhLead = 0; let zhTotal = 0;
    let enLead = 0; let enTotal = 0;
    const yearlyCreditMap = new Map();

    filteredPubs.forEach(p => {
      const k = Math.max(1, p.selfInfo.k || 1);
      const r = Math.max(1, p.selfInfo.rank || k);
      const isLead = r === 1 || p.selfInfo.isCorr;
      if (roleCounts[p.selfInfo.roleKey] != null) roleCounts[p.selfInfo.roleKey]++;
      if (isLead) leadCount++;
      if (p.lang === 'zh') { zhTotal++; if (isLead) zhLead++; }
      else { enTotal++; if (isLead) enLead++; }
      authorCountSum += k;
      if (k > 1) multiAuthorPubs++;

      const wFrac = 1 / k;
      let Hk = 0;
      for (let j = 1; j <= k; j++) Hk += 1 / j;
      const wHarm = (1 / r) / Hk;
      const wGeom = Math.pow(2, k - r) / (Math.pow(2, k) - 1);

      fullSum += 1;
      fracSum += wFrac;
      harmSum += wHarm;
      geomSum += wGeom;

      if (p.year != null) {
        if (!yearlyCreditMap.has(p.year)) {
          yearlyCreditMap.set(p.year, { year: p.year, full: 0, frac: 0, harm: 0, geom: 0, lead: 0 });
        }
        const yd = yearlyCreditMap.get(p.year);
        yd.full += 1;
        yd.frac += wFrac;
        yd.harm += wHarm;
        yd.geom += wGeom;
        if (isLead) yd.lead += 1;
      }
    });

    const leadRate = N > 0 ? leadCount / N : 0;
    const rankPremium = fracSum > 0 ? harmSum / fracSum : 0;
    const collabIndex = N > 0 ? authorCountSum / N : 0;
    const degreeCollab = N > 0 ? multiAuthorPubs / N : 0;
    const collabCoeff = N > 0 ? 1 - (fracSum / N) : 0; // Ajiferuke CC = 1 - (1/N) * sum(1/k_p)
    const yearlyCredit = Array.from(yearlyCreditMap.values()).sort((a, b) => a.year - b.year);

    const credit = {
      totals: { full: fullSum, geom: geomSum, harm: harmSum, frac: fracSum },
      rankPremium: rankPremium,
      leadCount: leadCount,
      leadRate: leadRate,
      zhLeadRate: zhTotal > 0 ? zhLead / zhTotal : 0,
      enLeadRate: enTotal > 0 ? enLead / enTotal : 0,
      collabIndex: collabIndex,
      degreeCollab: degreeCollab,
      collabCoeff: collabCoeff,
      roleBreakdown: [
        { key: 'solo', label: '独著', count: roleCounts.solo, color: PALETTE[0], drillVal: 'first' },
        { key: 'first_corr', label: '一作兼通讯', count: roleCounts.first_corr, color: PALETTE[1], drillVal: 'first' },
        { key: 'first_only', label: '纯第一作者', count: roleCounts.first_only, color: PALETTE[2], drillVal: 'first' },
        { key: 'corr_only', label: '非一作通讯', count: roleCounts.corr_only, color: PALETTE[4], drillVal: 'corresponding' },
        { key: 'second', label: '纯第二作者', count: roleCounts.second, color: PALETTE[3], drillVal: 'other' },
        { key: 'third_plus', label: '三作及以后', count: roleCounts.third_plus, color: COLORS.neutral, drillVal: 'other' }
      ],
      yearly: yearlyCredit
    };

    // ---------- 4.2 合作网络、结构洞与演进轨迹 ----------
    const selfName = '朱禹';
    const coauthorMap = new Map();
    const fullEdgesMap = new Map();

    filteredPubs.forEach(p => {
      const names = [];
      p.authors.forEach(a => {
        const nm = String(a.name_zh || a.name_en || '').trim();
        if (!nm) return;
        names.push(nm);
        if (a.is_self || nm === selfName) return;
        if (!coauthorMap.has(nm)) {
          coauthorMap.set(nm, {
            id: nm,
            nameZh: nm,
            nameEn: String(a.name_en || nm),
            count: 0,
            years: [],
            tiers: new Map(),
            slugs: []
          });
        }
        const rec = coauthorMap.get(nm);
        rec.count += 1;
        if (p.year != null) rec.years.push(p.year);
        rec.tiers.set(p.tier, (rec.tiers.get(p.tier) || 0) + 1);
        rec.slugs.push(p.slug);
      });

      const uniqNames = Array.from(new Set(names)).sort();
      for (let i = 0; i < uniqNames.length; i++) {
        for (let j = i + 1; j < uniqNames.length; j++) {
          const ek = `${uniqNames[i]}\u0000${uniqNames[j]}`;
          fullEdgesMap.set(ek, (fullEdgesMap.get(ek) || 0) + 1);
        }
      }
    });

    const alterNames = Array.from(coauthorMap.keys()).sort();
    const fullEdgesList = [];
    const alterEdgesList = [];
    fullEdgesMap.forEach((w, key) => {
      const sep = key.indexOf('\u0000');
      const u = key.slice(0, sep);
      const v = key.slice(sep + 1);
      fullEdgesList.push({ source: u, target: v, weight: w });
      if (u !== selfName && v !== selfName) {
        alterEdgesList.push({ source: u, target: v, weight: w });
      }
    });

    const nAlt = alterNames.length;
    const tAlt = alterEdgesList.length;
    const alterDensity = nAlt > 1 ? (2 * tAlt) / (nAlt * (nAlt - 1)) : 0;
    const effectiveSize = nAlt > 0 ? nAlt - (2 * tAlt) / nAlt : 0;
    const egoEfficiency = nAlt > 0 ? effectiveSize / nAlt : 0;

    const alterCent = computeGraphCentrality(alterNames, alterEdgesList);
    const fullNodes = nAlt > 0 ? [selfName].concat(alterNames) : [];
    const fullCent = computeGraphCentrality(fullNodes, fullEdgesList);

    const rawComps = findConnectedComponents(alterNames, alterEdgesList)
      .sort((a, b) => b.length - a.length || (coauthorMap.get(b[0]).count - coauthorMap.get(a[0]).count));
    const authorCompMap = new Map();
    const communities = rawComps.map((members, idx) => {
      const sortedMem = members.slice().sort((a, b) => coauthorMap.get(b).count - coauthorMap.get(a).count || a.localeCompare(b));
      sortedMem.forEach(m => authorCompMap.set(m, idx));
      const yrs = sortedMem.flatMap(m => coauthorMap.get(m).years);
      return {
        id: idx,
        label: idx === 0 ? `核心主社群 (${sortedMem[0]}等)` : `子社群 ${idx + 1} (${sortedMem[0]}等)`,
        color: PALETTE[idx % PALETTE.length],
        size: sortedMem.length,
        minYear: yrs.length ? Math.min(...yrs) : null,
        maxYear: yrs.length ? Math.max(...yrs) : null,
        members: sortedMem
      };
    });

    const maxYearGlobal = availableYears.length ? availableYears[availableYears.length - 1] : 2026;
    const coauthorRanking = alterNames.map(nm => {
      const info = coauthorMap.get(nm);
      const ac = alterCent.get(nm) || { deg: 0, wdeg: 0, bet: 0, clo: 0 };
      const fc = fullCent.get(nm) || { deg: 0, wdeg: 0, bet: 0, clo: 0 };
      const minY = info.years.length ? Math.min(...info.years) : maxYearGlobal;
      const maxY = info.years.length ? Math.max(...info.years) : maxYearGlobal;
      const span = maxY - minY + 1;
      const compId = authorCompMap.get(nm) || 0;
      let circleType = '跨校/专项合作';
      if (info.count >= 3 && span >= 2) circleType = '核心固定合作圈';
      else if (minY >= maxYearGlobal - 1 && info.count >= 2) circleType = '高密新锐合作圈';
      else if (maxY <= 2022) circleType = '早期历史合作圈';
      else if (minY >= maxYearGlobal) circleType = '新兴拓展合作点';
      const topTier = Array.from(info.tiers.entries()).sort((a, b) => b[1] - a[1])[0];
      return {
        id: nm,
        name: nm,
        nameEn: info.nameEn,
        count: info.count,
        firstYear: minY,
        lastYear: maxY,
        span: span,
        communityId: compId,
        color: PALETTE[compId % PALETTE.length],
        circleType: circleType,
        topTier: topTier ? topTier[0] : '',
        alterDeg: ac.deg,
        alterWdeg: ac.wdeg,
        alterBet: ac.bet,
        alterClo: ac.clo,
        fullDeg: fc.deg,
        isBridge: ac.bet >= 10
      };
    }).sort((a, b) => b.count - a.count || b.alterBet - a.alterBet || a.firstYear - b.firstYear);

    const coauthor = {
      selfName: selfName,
      totalCoauthors: nAlt,
      totalEdgesWithEgo: fullEdgesList.length,
      alterEdgesCount: tAlt,
      alterDensity: alterDensity,
      effectiveSize: effectiveSize,
      egoEfficiency: egoEfficiency,
      communities: communities,
      ranking: coauthorRanking,
      bridges: coauthorRanking.filter(c => c.alterBet > 0).sort((a, b) => b.alterBet - a.alterBet),
      fullEdges: fullEdgesList,
      alterEdges: alterEdgesList
    };

    // ---------- 4.3 关键词归一化、两阶段 Louvain 与微尺度校准 Callon 战略坐标 ----------
    function buildKeywordModel(lang, useSyn) {
      const displayLabelVotes = new Map(); // norm -> Map(raw -> count)
      const kwFreq = new Map();
      const kwYears = new Map();
      const kwPubs = new Map();
      const docKws = [];

      filteredPubs.forEach(p => {
        const rawList = lang === 'en' ? p.keywordsEn : p.keywordsZh;
        const normSet = new Set();
        rawList.forEach(rawKw => {
          const cleanRaw = String(rawKw || '').trim();
          if (!cleanRaw) return;
          const norm = normalizeKeyword(cleanRaw, lang, useSyn);
          if (!norm) return;
          normSet.add(norm);
          if (!displayLabelVotes.has(norm)) displayLabelVotes.set(norm, new Map());
          const vm = displayLabelVotes.get(norm);
          const showForm = lang === 'en' ? (useSyn && BIBLIO_SYNONYMS.en[cleanRaw.toLowerCase()] ? norm : cleanRaw) : norm;
          vm.set(showForm, (vm.get(showForm) || 0) + 1);
        });
        const ks = Array.from(normSet).sort();
        docKws.push({ pub: p, kws: ks });
        ks.forEach(k => {
          kwFreq.set(k, (kwFreq.get(k) || 0) + 1);
          if (!kwYears.has(k)) kwYears.set(k, []);
          if (p.year != null) kwYears.get(k).push(p.year);
          if (!kwPubs.has(k)) kwPubs.set(k, []);
          kwPubs.get(k).push(p);
        });
      });

      const labelOf = new Map();
      kwFreq.forEach((_, k) => {
        if (lang === 'zh') {
          labelOf.set(k, k);
        } else {
          const vm = displayLabelVotes.get(k);
          const best = vm ? Array.from(vm.entries()).sort((a, b) => b[1] - a[1])[0][0] : k;
          // 首字母大写美化
          const pretty = best.replace(/\b(ai|aigc|llm|llms|oclc|lisgpt|chatgpt|deepseek|sss-ace|saer)\b/gi, m => m.toUpperCase());
          labelOf.set(k, pretty.charAt(0).toUpperCase() + pretty.slice(1));
        }
      });

      const cooc = new Map();
      docKws.forEach(d => {
        const ks = d.kws;
        for (let i = 0; i < ks.length; i++) {
          for (let j = i + 1; j < ks.length; j++) {
            const ek = `${ks[i]}\u0000${ks[j]}`;
            cooc.set(ek, (cooc.get(ek) || 0) + 1);
          }
        }
      });

      // 拉普拉斯平滑等价指数 e'_ij = c_ij^2 / ((c_i + 1)(c_j + 1))
      const equivSmooth = new Map();
      cooc.forEach((c, ek) => {
        const sep = ek.indexOf('\u0000');
        const u = ek.slice(0, sep);
        const v = ek.slice(sep + 1);
        equivSmooth.set(ek, (c * c) / ((kwFreq.get(u) + 1) * (kwFreq.get(v) + 1)));
      });

      const allKwNodes = Array.from(kwFreq.keys()).sort();
      const rawClusters = louvainFull(allKwNodes, cooc, 1.2);

      const kwToCluster = new Map();
      const clusters = rawClusters.map(members => {
        const memSet = new Set(members);
        let matched = docKws.filter(d => d.kws.filter(k => memSet.has(k)).length >= 2).map(d => d.pub);
        if (!matched.length) {
          matched = docKws.filter(d => d.kws.some(k => memSet.has(k))).map(d => d.pub);
        }
        const nPub = matched.length;
        // Callon 向心度 C_k
        let cent = 0;
        members.forEach(u => {
          allKwNodes.forEach(v => {
            if (memSet.has(v)) return;
            const ek = u < v ? `${u}\u0000${v}` : `${v}\u0000${u}`;
            cent += equivSmooth.get(ek) || 0;
          });
        });
        cent *= 10;

        // 微尺度校准 Callon 密度 D_k = (100 / |k|) * sum(e'_ij) * (n_k / (n_k + 2))
        let internalE = 0;
        for (let i = 0; i < members.length; i++) {
          for (let j = i + 1; j < members.length; j++) {
            const u = members[i];
            const v = members[j];
            const ek = u < v ? `${u}\u0000${v}` : `${v}\u0000${u}`;
            internalE += equivSmooth.get(ek) || 0;
          }
        }
        const dRaw = members.length > 0 ? (100 * internalE) / members.length : 0;
        const dCal = dRaw * (nPub / (nPub + 2));

        const yrs = matched.map(p => p.year).filter(Boolean);
        const avgYear = yrs.length ? yrs.reduce((a, b) => a + b, 0) / yrs.length : maxYearGlobal;
        const topKws = members.slice().sort((a, b) => (kwFreq.get(b) - kwFreq.get(a)) || a.localeCompare(b));
        const label = topKws.slice(0, 2).map(k => labelOf.get(k)).join(' / ');
        const shortLabel = topKws.slice(0, 2).map(k => truncate(labelOf.get(k), 9)).join('·');

        return {
          members: members,
          memSet: memSet,
          topKws: topKws.slice(0, 5).map(k => ({ key: k, label: labelOf.get(k), freq: kwFreq.get(k) })),
          label: label,
          shortLabel: shortLabel,
          nPub: nPub,
          nKw: members.length,
          centrality: cent,
          density: dCal,
          avgYear: avgYear,
          minYear: yrs.length ? Math.min(...yrs) : null,
          maxYear: yrs.length ? Math.max(...yrs) : null,
          papers: matched
        };
      }).sort((a, b) => b.nPub - a.nPub || b.centrality - a.centrality || a.label.localeCompare(b.label));

      const meanC = clusters.length ? clusters.reduce((s, c) => s + c.centrality, 0) / clusters.length : 0;
      const meanD = clusters.length ? clusters.reduce((s, c) => s + c.density, 0) / clusters.length : 0;

      clusters.forEach((c, idx) => {
        c.id = idx;
        c.color = PALETTE[idx % PALETTE.length];
        c.members.forEach(k => kwToCluster.set(k, idx));
        if (c.centrality >= meanC && c.density >= meanD) {
          c.quadrant = 'Q1';
          c.quadrantLabel = '核心成熟引擎 (Motor)';
        } else if (c.centrality < meanC && c.density >= meanD) {
          c.quadrant = 'Q2';
          c.quadrantLabel = '孤立专深主题 (Niche)';
        } else if (c.centrality < meanC && c.density < meanD) {
          c.quadrant = 'Q3';
          c.quadrantLabel = c.avgYear >= maxYearGlobal - 1 ? '新兴萌芽主题 (Emerging)' : '早期转向主题 (Declining)';
        } else {
          c.quadrant = 'Q4';
          c.quadrantLabel = '基础横向主题 (Basic)';
        }
      });

      // 共现网络边与节点
      const cowordNodes = allKwNodes.map(k => {
        const yrs = kwYears.get(k) || [];
        const cid = kwToCluster.has(k) ? kwToCluster.get(k) : 0;
        return {
          id: k,
          label: labelOf.get(k),
          freq: kwFreq.get(k),
          clusterId: cid,
          color: PALETTE[cid % PALETTE.length],
          firstYear: yrs.length ? Math.min(...yrs) : maxYearGlobal,
          avgYear: yrs.length ? yrs.reduce((a, b) => a + b, 0) / yrs.length : maxYearGlobal,
          years: yrs
        };
      }).sort((a, b) => b.freq - a.freq || a.id.localeCompare(b.id));

      const cowordEdges = [];
      cooc.forEach((w, ek) => {
        const sep = ek.indexOf('\u0000');
        cowordEdges.push({ source: ek.slice(0, sep), target: ek.slice(sep + 1), weight: w });
      });

      return {
        lang: lang,
        docKws: docKws,
        kwFreq: kwFreq,
        labelOf: labelOf,
        clusters: clusters,
        meanC: meanC,
        meanD: meanD,
        nodes: cowordNodes,
        edges: cowordEdges,
        kwToCluster: kwToCluster
      };
    }

    // 始终构建中文主模型（用于战略坐标、桑基主题列、双语对比与热力图统一锚点）+ 英文模型（供共现图切换）
    const kwModelZh = buildKeywordModel('zh', opts.useSynonyms);
    const kwModelEn = buildKeywordModel('en', opts.useSynonyms);
    const activeKwModel = opts.kwLang === 'en' ? kwModelEn : kwModelZh;

    // 给每篇论文分配其主归属主题簇（基于中文主模型）
    const majorClusters = kwModelZh.clusters.filter(c => c.nPub >= 2);
    const pubPrimaryTheme = new Map();
    kwModelZh.docKws.forEach(d => {
      const kset = new Set(d.kws);
      let bestCluster = null;
      let bestOverlap = -1;
      kwModelZh.clusters.forEach(c => {
        let ov = 0;
        kset.forEach(k => { if (c.memSet.has(k)) ov++; });
        if (ov > bestOverlap || (ov === bestOverlap && bestCluster && c.nPub > bestCluster.nPub)) {
          bestOverlap = ov;
          bestCluster = c;
        }
      });
      const isMajor = bestCluster && bestCluster.nPub >= 2;
      const themeName = isMajor ? bestCluster.label : '探索与早期专题(单篇汇总)';
      const themeIdx = isMajor ? majorClusters.findIndex(m => m.id === bestCluster.id) : majorClusters.length;
      pubPrimaryTheme.set(d.pub.slug, {
        cluster: bestCluster,
        name: themeName,
        shortName: isMajor ? bestCluster.shortLabel : '探索与早期专题',
        color: PALETTE[themeIdx % PALETTE.length],
        isMajor: isMajor
      });
    });

    // ---------- 4.4 时区演进数据（Timezone Evolution） ----------
    const tzYears = Array.from(new Set(filteredPubs.map(p => p.year).filter(Boolean))).sort((a, b) => a - b);
    const tzLanes = (majorClusters.length ? majorClusters : kwModelZh.clusters.slice(0, 4)).slice(0, 5).map((c, idx) => {
      // 选簇内按年份与频次最具代表性的关键词（最多 6 个）
      const memNodes = kwModelZh.nodes
        .filter(nd => c.memSet.has(nd.id))
        .sort((a, b) => b.freq - a.freq || a.firstYear - b.firstYear)
        .slice(0, 6)
        .map(nd => {
          // 突现检测：近两年内出现且频次 >= 2，或单年集中出现 >= 2 次
          const yrCount = new Map();
          nd.years.forEach(y => yrCount.set(y, (yrCount.get(y) || 0) + 1));
          let maxSingleYr = 0;
          let peakYear = nd.firstYear;
          yrCount.forEach((cnt, yr) => {
            if (cnt > maxSingleYr || (cnt === maxSingleYr && yr > peakYear)) {
              maxSingleYr = cnt;
              peakYear = yr;
            }
          });
          const isBurst = maxSingleYr >= 2 && peakYear >= maxYearGlobal - 1;
          return {
            id: nd.id,
            label: nd.label,
            freq: nd.freq,
            firstYear: nd.firstYear,
            peakYear: peakYear,
            isBurst: isBurst
          };
        })
        .sort((a, b) => a.firstYear - b.firstYear || b.freq - a.freq);

      const yearCounts = tzYears.map(y => ({
        year: y,
        count: c.papers.filter(p => p.year === y).length
      }));
      return {
        id: c.id,
        label: c.shortLabel,
        fullLabel: c.label,
        color: PALETTE[idx % PALETTE.length],
        softColor: PALETTE_SOFT[idx % PALETTE_SOFT.length],
        nPub: c.nPub,
        keywords: memNodes,
        yearCounts: yearCounts
      };
    });

    // 补充单篇探索/早期泳道（若存在）
    const minorClusters = kwModelZh.clusters.filter(c => c.nPub < 2);
    if (minorClusters.length) {
      const minorPapers = [];
      const minorKws = [];
      minorClusters.forEach(mc => {
        mc.papers.forEach(p => { if (!minorPapers.includes(p)) minorPapers.push(p); });
        if (mc.topKws[0]) {
          minorKws.push({
            id: mc.topKws[0].key,
            label: mc.topKws[0].label,
            freq: mc.topKws[0].freq,
            firstYear: mc.minYear || maxYearGlobal,
            peakYear: mc.maxYear || maxYearGlobal,
            isBurst: (mc.maxYear || 0) >= maxYearGlobal
          });
        }
      });
      tzLanes.push({
        id: 99,
        label: '跨界探索与早期主题',
        fullLabel: '跨界探索与早期主题（单篇专题）',
        color: PALETTE[4],
        softColor: PALETTE_SOFT[4],
        nPub: minorPapers.length,
        keywords: minorKws.sort((a, b) => a.firstYear - b.firstYear).slice(0, 5),
        yearCounts: tzYears.map(y => ({ year: y, count: minorPapers.filter(p => p.year === y).length }))
      });
    }

    // ---------- 4.5 双语发表主题对照（Bilingual Butterfly） ----------
    const zhPubs = filteredPubs.filter(p => p.lang === 'zh');
    const enPubs = filteredPubs.filter(p => p.lang === 'en');
    const avgYearOf = list => {
      const ys = list.map(p => p.year).filter(Boolean);
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
    };
    const avgAuthOf = list => list.length ? list.reduce((s, p) => s + Math.max(1, p.authors.length), 0) / list.length : 0;

    // 聚合高频核心概念词（在中文/英文论文中出现总计 >= 2 次，按总频降序取 Top 10）
    const kwBiMap = new Map();
    kwModelZh.docKws.forEach(d => {
      d.kws.forEach(k => {
        if (!kwBiMap.has(k)) kwBiMap.set(k, { key: k, label: k, zh: 0, en: 0, total: 0 });
        const r = kwBiMap.get(k);
        if (d.pub.lang === 'zh') r.zh++;
        else r.en++;
        r.total++;
      });
    });
    const butterflyKeywords = Array.from(kwBiMap.values())
      .filter(r => r.total >= 2)
      .sort((a, b) => b.total - a.total || Math.abs(b.en - b.zh) - Math.abs(a.en - a.zh))
      .slice(0, 10);

    // 按主题簇汇总双语分布
    const themeBiMap = new Map();
    filteredPubs.forEach(p => {
      const info = pubPrimaryTheme.get(p.slug);
      const name = info ? info.shortName : '其他';
      if (!themeBiMap.has(name)) themeBiMap.set(name, { label: name, fullLabel: info ? info.name : name, zh: 0, en: 0, total: 0, color: info ? info.color : PALETTE[0] });
      const rec = themeBiMap.get(name);
      if (p.lang === 'zh') rec.zh++;
      else rec.en++;
      rec.total++;
    });
    const butterflyThemes = Array.from(themeBiMap.values()).sort((a, b) => b.total - a.total);

    const butterfly = {
      zhCount: zhPubs.length,
      enCount: enPubs.length,
      zhAvgYear: avgYearOf(zhPubs),
      enAvgYear: avgYearOf(enPubs),
      zhAvgAuthors: avgAuthOf(zhPubs),
      enAvgAuthors: avgAuthOf(enPubs),
      zhLeadRate: credit.zhLeadRate,
      enLeadRate: credit.enLeadRate,
      themes: butterflyThemes,
      keywords: butterflyKeywords
    };

    // ---------- 4.6 三元桑基图（基金大类 -> 研究主题 -> 收录层级） ----------
    const l1Counts = new Map();
    const l2Counts = new Map();
    const l3Counts = new Map();
    const link12 = new Map();
    const link23 = new Map();

    filteredPubs.forEach(p => {
      const themeInfo = pubPrimaryTheme.get(p.slug);
      const tName = themeInfo ? themeInfo.shortName : '探索与早期专题';
      const tier = p.tier;
      const uniqFundGroups = Array.from(new Set(p.funds.map(f => f.group)));

      uniqFundGroups.forEach(fg => {
        l1Counts.set(fg, (l1Counts.get(fg) || 0) + 1);
        const k12 = `${fg}\u0000${tName}`;
        if (!link12.has(k12)) link12.set(k12, { source: fg, target: tName, value: 0, pubs: [] });
        link12.get(k12).value += 1;
        link12.get(k12).pubs.push(p.titleZh);
      });

      l2Counts.set(tName, (l2Counts.get(tName) || 0) + 1);
      l3Counts.set(tier, (l3Counts.get(tier) || 0) + 1);
      const k23 = `${tName}\u0000${tier}`;
      if (!link23.has(k23)) link23.set(k23, { source: tName, target: tier, value: 0, pubs: [] });
      link23.get(k23).value += 1;
      link23.get(k23).pubs.push(p.titleZh);
    });

    const sankeyCol1 = Array.from(l1Counts.entries())
      .sort((a, b) => (a[0] === '无基金标注' ? 1 : b[0] === '无基金标注' ? -1 : b[1] - a[1]))
      .map(([name, val], i) => ({ id: `f:${name}`, name: name, value: val, col: 0, color: name === '无基金标注' ? COLORS.neutral : PALETTE[i % PALETTE.length] }));
    const sankeyCol2 = Array.from(l2Counts.entries())
      .sort((a, b) => (a[0].includes('探索') ? 1 : b[0].includes('探索') ? -1 : b[1] - a[1]))
      .map(([name, val], i) => ({ id: `t:${name}`, name: name, value: val, col: 1, color: PALETTE[i % PALETTE.length] }));
    const sankeyCol3 = Array.from(l3Counts.entries())
      .sort((a, b) => TIER_ORDER.indexOf(a[0]) - TIER_ORDER.indexOf(b[0]))
      .map(([name, val]) => ({ id: `i:${name}`, name: name, value: val, col: 2, color: TIER_COLOR[name] || COLORS.neutral }));

    const sankey = {
      col1: sankeyCol1,
      col2: sankeyCol2,
      col3: sankeyCol3,
      links12: Array.from(link12.values()).map(l => ({ sourceId: `f:${l.source}`, targetId: `t:${l.target}`, source: l.source, target: l.target, value: l.value, pubs: l.pubs })),
      links23: Array.from(link23.values()).map(l => ({ sourceId: `t:${l.source}`, targetId: `i:${l.target}`, source: l.source, target: l.target, value: l.value, pubs: l.pubs })),
      fundedRate: N > 0 ? filteredPubs.filter(p => !(p.funds.length === 1 && p.funds[0].group === '无基金标注')).length / N : 0
    };

    // ---------- 4.7 主题 × 收录层级二模热力图 + 阵地多元化 + 会议转期刊 ----------
    const journalMap = new Map();
    const allVenueMap = new Map();
    const conversions = [];
    filteredPubs.forEach(p => {
      const vc = p.venueInfo.clean;
      allVenueMap.set(vc, (allVenueMap.get(vc) || 0) + 1);
      if (p.pubType === 'journal-article') {
        journalMap.set(vc, (journalMap.get(vc) || 0) + 1);
      }
      if (p.venueInfo.isConversion) {
        conversions.push({
          slug: p.slug,
          title: p.titleZh,
          conf: p.venueInfo.confPart,
          journal: p.venueInfo.journalPart,
          confDate: p.raw.date || '',
          pubDate: p.raw.published_date || '',
          tier: p.tier
        });
      }
    });

    function computeDiversity(countMap) {
      const vals = Array.from(countMap.values()).sort((a, b) => a - b);
      const total = vals.reduce((a, b) => a + b, 0);
      const K = vals.length;
      if (total === 0 || K === 0) return { N: 0, K: 0, H: 0, J: 0, HHI: 0, gini: 0 };
      let H = 0;
      let HHI = 0;
      vals.forEach(v => {
        const pr = v / total;
        H -= pr * Math.log(pr);
        HHI += pr * pr;
      });
      const J = K > 1 ? H / Math.log(K) : 0;
      let area = 0;
      vals.forEach((v, i) => { area += (2 * (i + 1) - K - 1) * v; });
      const gini = (K * total) > 0 ? area / (K * total) : 0;
      return { N: total, K: K, H: H, J: J, HHI: HHI, gini: gini };
    }

    const journalDiv = computeDiversity(journalMap);
    const allVenueDiv = computeDiversity(allVenueMap);

    const hmRows = sankeyCol2.map(c => c.name);
    const hmCols = TIER_ORDER.filter(t => l3Counts.has(t));
    const hmCells = [];
    hmRows.forEach((rowName, ri) => {
      hmCols.forEach((colName, ci) => {
        const matched = filteredPubs.filter(p => {
          const ti = pubPrimaryTheme.get(p.slug);
          return (ti ? ti.shortName : '探索与早期专题') === rowName && p.tier === colName;
        });
        if (!matched.length) return;
        const leadCnt = matched.filter(p => p.selfInfo.rank === 1 || p.selfInfo.isCorr).length;
        const venues = Array.from(new Set(matched.map(p => p.venueInfo.clean)));
        hmCells.push({
          rowIndex: ri,
          colIndex: ci,
          row: rowName,
          col: colName,
          count: matched.length,
          leadRatio: leadCnt / matched.length,
          venues: venues,
          titles: matched.map(p => p.titleZh)
        });
      });
    });

    const heatmap = {
      rows: hmRows,
      cols: hmCols,
      cells: hmCells,
      journalDiversity: journalDiv,
      allVenueDiversity: allVenueDiv,
      conversions: conversions
    };

    // ---------- 4.8 多维学术节奏耦合（论文 × 奖项 × 报告 × 参会 × 助教） ----------
    const synYearSet = new Set();
    filteredPubs.forEach(p => { if (p.year) synYearSet.add(p.year); });
    rawAwards.forEach(a => {
      const y = extractYear(a.date);
      if (y && (opts.yearStart == null || y >= opts.yearStart) && (opts.yearEnd == null || y <= opts.yearEnd)) synYearSet.add(y);
    });
    rawTalks.forEach(t => {
      const y = extractYear(t.date);
      if (y && (opts.yearStart == null || y >= opts.yearStart) && (opts.yearEnd == null || y <= opts.yearEnd)) synYearSet.add(y);
    });
    const synYears = Array.from(synYearSet).sort((a, b) => a - b);
    const synSeries = synYears.map(yr => {
      const yPubs = filteredPubs.filter(p => p.year === yr);
      const yAwards = rawAwards.filter(a => extractYear(a.date) === yr);
      const yTalks = rawTalks.filter(t => extractYear(t.date) === yr && t.category === 'talk');
      const yConfs = rawTalks.filter(t => extractYear(t.date) === yr && t.category === 'conference');
      const yTeach = rawTalks.filter(t => extractYear(t.date) === yr && t.category === 'teaching');
      return {
        year: yr,
        pubsTotal: yPubs.length,
        pubsSsci: yPubs.filter(p => p.tier === 'SSCI/SCIE').length,
        pubsCssci: yPubs.filter(p => p.tier === 'CSSCI' || p.tier === 'CSSCI扩展版').length,
        pubsOther: yPubs.filter(p => p.tier !== 'SSCI/SCIE' && p.tier !== 'CSSCI' && p.tier !== 'CSSCI扩展版').length,
        awardsTotal: yAwards.length,
        awardsNational: yAwards.filter(a => String(a.level || '').includes('国家')).length,
        awardsIntl: yAwards.filter(a => String(a.level || '').includes('国际') || String(a.level || '').includes('学会')).length,
        awardsSchool: yAwards.filter(a => String(a.level || '').includes('校')).length,
        talksTotal: yTalks.length,
        confsTotal: yConfs.length,
        teachingTotal: yTeach.length,
        pubList: yPubs.map(p => ({ slug: p.slug, title: p.titleZh, tier: p.tier })),
        awardList: yAwards.map(a => ({ slug: a.slug, title: a.title_zh || a.title_en, level: a.level })),
        talkList: yTalks.map(t => ({ id: t.id, title: t.title_zh || t.title_en, event: t.event_zh }))
      };
    });

    const synergy = {
      years: synYears,
      series: synSeries,
      totals: {
        pubs: filteredPubs.length,
        awards: synSeries.reduce((s, r) => s + r.awardsTotal, 0),
        talks: synSeries.reduce((s, r) => s + r.talksTotal, 0),
        confs: synSeries.reduce((s, r) => s + r.confsTotal, 0),
        teaching: synSeries.reduce((s, r) => s + r.teachingTotal, 0)
      }
    };

    // ---------- 4.9 顶部 6 枚核心科学计量指标 ----------
    const metrics = {
      leadRate: {
        key: 'leadRate',
        label: '主导产出率',
        value: leadRate * 100,
        formatted: `${fmtNum(leadRate * 100, 1)}%`,
        sub: `${leadCount}/${N} 篇为独著/一作/通讯 · 英文 ${fmtNum(credit.enLeadRate * 100, 1)}%`,
        accentIndex: 0
      },
      harmonicCredit: {
        key: 'harmonicCredit',
        label: '调和净贡献 C_H',
        value: harmSum,
        formatted: fmtNum(harmSum, 2),
        sub: `全计数 ${N} 篇 · 分数 ${fmtNum(fracSum, 2)} · 几何 ${fmtNum(geomSum, 2)}`,
        accentIndex: 1
      },
      rankPremium: {
        key: 'rankPremium',
        label: '位次主导溢价',
        value: rankPremium,
        formatted: `${fmtNum(rankPremium, 2)}×`,
        sub: rankPremium >= 1 ? 'C_H / 分数 > 1，合著位次显著靠前' : 'C_H / 分数 < 1，以协同参与为主',
        accentIndex: 2
      },
      collabCoeff: {
        key: 'collabCoeff',
        label: '合作系数 CC',
        value: collabCoeff,
        formatted: fmtNum(collabCoeff, 3),
        sub: `Ajiferuke 指标 · 合著度 ${fmtNum(degreeCollab * 100, 1)}% · 篇均 ${fmtNum(collabIndex, 2)} 人`,
        accentIndex: 4
      },
      egoEfficiency: {
        key: 'egoEfficiency',
        label: '合作网络效率',
        value: egoEfficiency,
        formatted: fmtNum(egoEfficiency, 3),
        sub: `Burt 有效规模 ${fmtNum(effectiveSize, 1)} / ${nAlt} 人 · ${communities.length} 个子社群`,
        accentIndex: 3
      },
      venueEvenness: {
        key: 'venueEvenness',
        label: '期刊阵地均衡度 J',
        value: journalDiv.J,
        formatted: fmtNum(journalDiv.J, 3),
        sub: `${journalDiv.N} 篇期刊跨 ${journalDiv.K} 刊 · 熵 H=${fmtNum(journalDiv.H, 2)} · HHI=${fmtNum(journalDiv.HHI, 3)}`,
        accentIndex: 5
      }
    };

    return {
      options: opts,
      availableYears: availableYears,
      filteredPubs: filteredPubs,
      metrics: metrics,
      metricsList: [
        metrics.leadRate,
        metrics.harmonicCredit,
        metrics.rankPremium,
        metrics.collabCoeff,
        metrics.egoEfficiency,
        metrics.venueEvenness
      ],
      callon: {
        clusters: kwModelZh.clusters,
        meanC: kwModelZh.meanC,
        meanD: kwModelZh.meanD,
        minYear: availableYears.length ? availableYears[0] : 2021,
        maxYear: maxYearGlobal
      },
      coword: {
        zh: kwModelZh,
        en: kwModelEn,
        active: activeKwModel
      },
      timezone: {
        years: tzYears,
        lanes: tzLanes
      },
      butterfly: butterfly,
      coauthor: coauthor,
      trajectory: {
        items: coauthorRanking,
        minYear: coauthorRanking.length ? Math.min(...coauthorRanking.map(c => c.firstYear)) : 2021,
        maxYear: maxYearGlobal,
        maxCount: coauthorRanking.length ? Math.max(...coauthorRanking.map(c => c.count)) : 1
      },
      credit: credit,
      sankey: sankey,
      heatmap: heatmap,
      synergy: synergy
    };
  }

  // ==================== 5. 10 个纯原生高清 SVG 渲染函数 ====================

  // 辅助：按年份插值颜色（冷蓝灰 2021 -> 清岚青 2024 -> 暖杏琥珀 2026）
  function yearColor(yr, minY, maxY) {
    const t = maxY > minY ? Math.max(0, Math.min(1, (yr - minY) / (maxY - minY))) : 1;
    const stops = [
      [148, 163, 184], // #94A3B8 早期冷灰蓝
      [72, 169, 197],  // #48A9C5 中期清岚青
      [59, 124, 184],  // #3B7CB8 主力晴湖蓝
      [217, 138, 60]   // #D98A3C 前沿暖琥珀
    ];
    const scaled = t * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.floor(scaled));
    const local = scaled - idx;
    const c1 = stops[idx];
    const c2 = stops[idx + 1];
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * local);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * local);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * local);
    return `rgb(${r},${g},${b})`;
  }

  // 图 1：微尺度校准 Callon 战略坐标图
  function renderCallonStrategic(container, analysis) {
    const W = 760, H = 460;
    const callon = analysis && analysis.callon;
    if (!callon || !callon.clusters.length) {
      return renderEmptySvg(container, W, H, '当前筛选下暂无足够主题簇生成战略坐标图');
    }

    const padL = 72, padR = 44, padT = 44, padB = 78;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const clusters = callon.clusters;

    const maxC = Math.max(5, ...clusters.map(c => c.centrality)) * 1.15;
    const maxD = Math.max(20, ...clusters.map(c => c.density)) * 1.18;
    const minC = -maxC * 0.08;
    const minD = 0;

    const sx = v => padL + ((v - minC) / (maxC - minC)) * plotW;
    const sy = v => padT + plotH - ((v - minD) / (maxD - minD)) * plotH;

    const ox = sx(callon.meanC);
    const oy = sy(callon.meanD);

    // 气泡与防碰撞微调
    const bubbles = clusters.map((c, idx) => {
      const r = Math.max(11, Math.min(34, 9 + Math.sqrt(c.nPub) * 8.5));
      let bx = sx(c.centrality);
      let by = sy(c.density);
      // 同一坐标（如多个 C=0 的早期单篇簇）做轻微横向散开
      if (c.centrality === 0) {
        bx += ((idx % 3) - 1) * 10;
      }
      return { c: c, x: bx, y: by, r: r, fill: yearColor(c.avgYear, callon.minYear, callon.maxYear) };
    });

    // 简单气泡排斥避免文字完全重叠
    for (let pass = 0; pass < 16; pass++) {
      for (let i = 0; i < bubbles.length; i++) {
        for (let j = i + 1; j < bubbles.length; j++) {
          const a = bubbles[i], b = bubbles[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          const minD2 = a.r + b.r + 8;
          if (dist < minD2 && dist > 0.01) {
            const push = (minD2 - dist) * 0.35;
            const nx = dx / dist, ny = dy / dist;
            a.x = Math.max(padL + a.r + 4, Math.min(W - padR - a.r - 4, a.x + nx * push));
            a.y = Math.max(padT + a.r + 4, Math.min(padT + plotH - a.r - 4, a.y + ny * push));
            b.x = Math.max(padL + b.r + 4, Math.min(W - padR - b.r - 4, b.x - nx * push));
            b.y = Math.max(padT + b.r + 4, Math.min(padT + plotH - b.r - 4, b.y - ny * push));
          }
        }
      }
    }

    // 象限柔底
    const quads = `
      <rect x="${ox}" y="${padT}" width="${padL + plotW - ox}" height="${oy - padT}" fill="#EAF7F4" opacity="0.55"/>
      <rect x="${padL}" y="${padT}" width="${ox - padL}" height="${oy - padT}" fill="#EBF3FA" opacity="0.50"/>
      <rect x="${padL}" y="${oy}" width="${ox - padL}" height="${padT + plotH - oy}" fill="#F6F8FB" opacity="0.75"/>
      <rect x="${ox}" y="${oy}" width="${padL + plotW - ox}" height="${padT + plotH - oy}" fill="#FDF4EA" opacity="0.45"/>
    `;

    // 刻度线
    const xTicks = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const val = Math.max(0, maxC * f);
      const tx = sx(val);
      return `<line x1="${tx}" y1="${padT}" x2="${tx}" y2="${padT + plotH}" stroke="${COLORS.grid}" stroke-width="1" opacity="0.55"/>
              <text x="${tx}" y="${padT + plotH + 20}" text-anchor="middle" fill="${COLORS.muted}" font-size="12">${fmtNum(val, 1)}</text>`;
    }).join('');

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const val = maxD * f;
      const ty = sy(val);
      return `<line x1="${padL}" y1="${ty}" x2="${padL + plotW}" y2="${ty}" stroke="${COLORS.grid}" stroke-width="1" opacity="0.55"/>
              <text x="${padL - 10}" y="${ty + 4}" text-anchor="end" fill="${COLORS.muted}" font-size="12">${fmtNum(val, 0)}</text>`;
    }).join('');

    // 象限角标
    const quadLabels = `
      <text x="${padL + plotW - 10}" y="${padT + 20}" text-anchor="end" fill="#1D6F61" font-size="12.5" font-weight="600">Q1 核心成熟引擎 (Motor)</text>
      <text x="${padL + 10}" y="${padT + 20}" text-anchor="start" fill="#2E6DA4" font-size="12.5" font-weight="600">Q2 孤立专深主题 (Niche)</text>
      <text x="${padL + 10}" y="${padT + plotH - 10}" text-anchor="start" fill="${COLORS.muted}" font-size="12.5" font-weight="600">Q3 新兴萌芽 / 早期转向</text>
      <text x="${padL + plotW - 10}" y="${padT + plotH - 10}" text-anchor="end" fill="#B56A20" font-size="12.5" font-weight="600">Q4 基础横向底座 (Basic)</text>
    `;

    // 气泡与标签
    const usedLabelBoxes = [];
    const bubbleSvg = bubbles.map(b => {
      const c = b.c;
      const tipLines = [
        `象限归属：${c.quadrantLabel}`,
        `支撑论文：${c.nPub} 篇 · 聚类词数：${c.nKw} 个`,
        `向心度 C = ${fmtNum(c.centrality, 2)} · 校准密度 D = ${fmtNum(c.density, 1)}`,
        `平均发表年份：${fmtNum(c.avgYear, 1)}（${c.minYear || ''}–${c.maxYear || ''}）`,
        `核心词：${c.topKws.map(k => `${k.label}(${k.freq})`).join('、')}`
      ];
      const drillKw = c.topKws[0] ? c.topKws[0].label : '';
      const lblText = truncate(c.shortLabel, 13);
      const estW = lblText.length * 10.5 + 10;
      let lx = b.x;
      let ly = b.y - b.r - 8;
      if (ly < padT + 26) ly = b.y + b.r + 16;
      lx = Math.max(padL + estW / 2 + 4, Math.min(padL + plotW - estW / 2 - 4, lx));

      // 防标签碰撞微调
      for (let t = 0; t < 6; t++) {
        const clash = usedLabelBoxes.some(box => Math.abs(box.x - lx) < (box.w + estW) * 0.45 && Math.abs(box.y - ly) < 16);
        if (!clash) break;
        ly = ly < b.y ? ly - 15 : ly + 15;
        ly = Math.max(padT + 26, Math.min(padT + plotH - 18, ly));
      }
      usedLabelBoxes.push({ x: lx, y: ly, w: estW });

      return `<g class="bib-node" style="cursor:pointer;" ${encodeTipAttrs(c.label, tipLines, 'search', drillKw)}>
        <circle cx="${fmtNum(b.x, 1)}" cy="${fmtNum(b.y, 1)}" r="${fmtNum(b.r, 1)}" fill="${b.fill}" fill-opacity="0.78" stroke="#FFFFFF" stroke-width="2"/>
        <text x="${fmtNum(b.x, 1)}" y="${fmtNum(b.y + 4, 1)}" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="700">${c.nPub}</text>
        <text x="${fmtNum(lx, 1)}" y="${fmtNum(ly, 1)}" text-anchor="middle" fill="${COLORS.fg}" font-size="12.5" font-weight="600" paint-order="stroke" stroke="#FFFFFF" stroke-width="3.5" stroke-linejoin="round">${escXml(lblText)}</text>
      </g>`;
    }).join('');

    // 底部图例：年份色温渐变 + 气泡大小含义
    const legendY = H - 22;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      <defs>
        <linearGradient id="bibCallonGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#94A3B8"/>
          <stop offset="40%" stop-color="#48A9C5"/>
          <stop offset="72%" stop-color="#3B7CB8"/>
          <stop offset="100%" stop-color="#D98A3C"/>
        </linearGradient>
      </defs>
      ${quads}
      ${xTicks}
      ${yTicks}
      <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${COLORS.border}" stroke-width="1.2"/>
      <line x1="${fmtNum(ox, 1)}" y1="${padT}" x2="${fmtNum(ox, 1)}" y2="${padT + plotH}" stroke="${COLORS.primary}" stroke-width="1.4" stroke-dasharray="5 4" opacity="0.75"/>
      <line x1="${padL}" y1="${fmtNum(oy, 1)}" x2="${padL + plotW}" y2="${fmtNum(oy, 1)}" stroke="${COLORS.primary}" stroke-width="1.4" stroke-dasharray="5 4" opacity="0.75"/>
      ${quadLabels}
      ${bubbleSvg}
      <text x="${padL + plotW / 2}" y="${padT + plotH + 42}" text-anchor="middle" fill="${COLORS.fgSecondary}" font-size="13" font-weight="600">Callon 向心度 Centrality（跨主题耦合度 · 均值 ${fmtNum(callon.meanC, 2)}）</text>
      <text x="20" y="${padT + plotH / 2}" text-anchor="middle" fill="${COLORS.fgSecondary}" font-size="13" font-weight="600" transform="rotate(-90 20 ${padT + plotH / 2})">微尺度校准密度 Density（均值 ${fmtNum(callon.meanD, 1)}）</text>
      <g transform="translate(${padL}, ${legendY - 10})">
        <text x="0" y="10" fill="${COLORS.muted}" font-size="12">平均年份色温：${callon.minYear}</text>
        <rect x="128" y="0" width="110" height="10" rx="5" fill="url(#bibCallonGrad)"/>
        <text x="246" y="10" fill="${COLORS.muted}" font-size="12">${callon.maxYear}（气泡大小与数字 = 支撑论文篇数）</text>
      </g>
    </svg>`;

    if (container) container.innerHTML = svg;
    return svg;
  }

  // 图 2：关键词共现网络图谱（带悬停邻接高亮）
  function renderCowordNetwork(container, analysis, opts) {
    const W = 760, H = 460;
    const cfg = opts || {};
    const lang = cfg.lang || (analysis && analysis.options && analysis.options.kwLang) || 'zh';
    const minFreq = cfg.minFreq != null ? Number(cfg.minFreq) : ((analysis && analysis.options && analysis.options.minKwFreq) || 1);
    const model = analysis && analysis.coword && (lang === 'en' ? analysis.coword.en : analysis.coword.zh);
    if (!model || !model.nodes.length) {
      return renderEmptySvg(container, W, H, '当前筛选下暂无关键词共现数据');
    }

    // 过滤节点：若 minFreq <= 1，默认展示 Top 32 核心骨干防止糊成一团
    let selNodes = model.nodes.filter(n => n.freq >= minFreq);
    if (selNodes.length > 34) {
      selNodes = selNodes.slice(0, 34);
    }
    if (!selNodes.length) {
      return renderEmptySvg(container, W, H, `暂无出现频次 ≥ ${minFreq} 的关键词，请调低最小词频阈值`);
    }

    const nodeSet = new Set(selNodes.map(n => n.id));
    const selEdges = model.edges.filter(e => nodeSet.has(e.source) && nodeSet.has(e.target));

    const maxF = Math.max(1, ...selNodes.map(n => n.freq));
    const layoutNodes = selNodes.map(n => ({
      id: n.id,
      group: n.clusterId,
      r: 9 + (n.freq / maxF) * 16,
      raw: n
    }));

    // 社群中心轻度分团
    const groupIds = Array.from(new Set(layoutNodes.map(n => n.group))).sort((a, b) => a - b);
    const groupCenters = new Map();
    groupIds.forEach((gid, i) => {
      const ang = (2 * Math.PI * i) / Math.max(1, groupIds.length) - Math.PI / 3;
      groupCenters.set(gid, {
        x: W / 2 + Math.cos(ang) * (groupIds.length > 1 ? 150 : 0),
        y: H / 2 - 8 + Math.sin(ang) * (groupIds.length > 1 ? 100 : 0)
      });
    });

    const pos = computeForceLayout(layoutNodes, selEdges, W, H - 36, 74, 42, groupCenters);

    const edgesSvg = selEdges.map((e, i) => {
      const pu = pos.get(e.source);
      const pv = pos.get(e.target);
      if (!pu || !pv) return '';
      const mx = (pu.x + pv.x) / 2;
      const my = (pu.y + pv.y) / 2;
      const dx = pv.x - pu.x, dy = pv.y - pu.y;
      const cx = mx - dy * 0.08;
      const cy = my + dx * 0.08;
      const sw = Math.min(5, 1.1 + e.weight * 0.85);
      return `<path class="bib-edge" data-u="${escXml(e.source)}" data-v="${escXml(e.target)}" data-eid="${i}" d="M${fmtNum(pu.x, 1)},${fmtNum(pu.y, 1)} Q${fmtNum(cx, 1)},${fmtNum(cy, 1)} ${fmtNum(pv.x, 1)},${fmtNum(pv.y, 1)}" fill="none" stroke="${COLORS.neutral}" stroke-opacity="0.45" stroke-width="${fmtNum(sw, 1)}"/>`;
    }).join('');

    const nodesSvg = layoutNodes.map(nd => {
      const p = pos.get(nd.id);
      const raw = nd.raw;
      const deg = selEdges.filter(e => e.source === nd.id || e.target === nd.id).length;
      const cl = model.clusters[raw.clusterId];
      const tipLines = [
        `出现频次：${raw.freq} 篇 · 共现邻居：${deg} 个`,
        `归属主题簇：${cl ? cl.label : '核心主题'}`,
        `首次出现：${raw.firstYear} 年 · 平均年份：${fmtNum(raw.avgYear, 1)}`
      ];
      const lbl = truncate(raw.label, lang === 'en' ? 18 : 10);
      const fontSize = raw.freq >= 4 ? '13' : '12';
      return `<g class="bib-net-node" data-nid="${escXml(nd.id)}" style="cursor:pointer;transition:opacity .15s ease;" ${encodeTipAttrs(raw.label, tipLines, 'search', raw.label)}>
        <circle cx="${fmtNum(p.x, 1)}" cy="${fmtNum(p.y, 1)}" r="${fmtNum(nd.r, 1)}" fill="${raw.color}" fill-opacity="0.88" stroke="#FFFFFF" stroke-width="2.2"/>
        <text x="${fmtNum(p.x, 1)}" y="${fmtNum(p.y + nd.r + 15, 1)}" text-anchor="middle" fill="${COLORS.fg}" font-size="${fontSize}" font-weight="${raw.freq >= 3 ? '600' : '500'}" paint-order="stroke" stroke="#FFFFFF" stroke-width="3.5" stroke-linejoin="round">${escXml(lbl)}</text>
      </g>`;
    }).join('');

    // 底部社群图例
    const topClusters = model.clusters.slice(0, 4);
    const legendItems = topClusters.map((c, i) => {
      const lx = 24 + i * 182;
      return `<g transform="translate(${lx}, ${H - 22})">
        <circle cx="6" cy="5" r="5" fill="${c.color}"/>
        <text x="16" y="9" fill="${COLORS.fgSecondary}" font-size="12">${escXml(truncate(c.shortLabel, 11))} (${c.nPub})</text>
      </g>`;
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      <rect x="0" y="0" width="${W}" height="${H - 36}" rx="10" fill="${COLORS.bgSoft}" opacity="0.55"/>
      <g class="bib-edges-layer">${edgesSvg}</g>
      <g class="bib-nodes-layer">${nodesSvg}</g>
      <g class="bib-legend-layer">${legendItems}</g>
    </svg>`;

    if (container) {
      container.innerHTML = svg;
      bindNetworkHover(container);
    }
    return svg;
  }

  function bindNetworkHover(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return;
    const nodes = Array.from(container.querySelectorAll('.bib-net-node'));
    const edges = Array.from(container.querySelectorAll('.bib-edge'));
    if (!nodes.length) return;

    const reset = () => {
      nodes.forEach(n => { n.style.opacity = '1'; });
      edges.forEach(e => {
        e.setAttribute('stroke', COLORS.neutral);
        e.setAttribute('stroke-opacity', '0.45');
      });
    };

    nodes.forEach(nodeEl => {
      const nid = nodeEl.getAttribute('data-nid');
      nodeEl.addEventListener('mouseenter', () => {
        const neighbors = new Set([nid]);
        edges.forEach(edgeEl => {
          const u = edgeEl.getAttribute('data-u');
          const v = edgeEl.getAttribute('data-v');
          if (u === nid || v === nid) {
            neighbors.add(u);
            neighbors.add(v);
            edgeEl.setAttribute('stroke', COLORS.primary);
            edgeEl.setAttribute('stroke-opacity', '0.92');
          } else {
            edgeEl.setAttribute('stroke-opacity', '0.08');
          }
        });
        nodes.forEach(n => {
          n.style.opacity = neighbors.has(n.getAttribute('data-nid')) ? '1' : '0.18';
        });
      });
      nodeEl.addEventListener('mouseleave', reset);
    });
  }

  // 图 3：研究主题演进时区图
  function renderThematicTimezone(container, analysis) {
    const tz = analysis && analysis.timezone;
    const W = 780;
    const lanes = (tz && tz.lanes) || [];
    const years = (tz && tz.years) || [];
    if (!lanes.length || !years.length) {
      return renderEmptySvg(container, W, 340, '当前筛选下暂无足够年份数据绘制演进时区图');
    }

    const laneH = 74;
    const padL = 166, padR = 46, padT = 46, padB = 34;
    const H = padT + lanes.length * laneH + padB;
    const plotW = W - padL - padR;

    const xOfYear = yr => {
      if (years.length === 1) return padL + plotW / 2;
      const idx = years.indexOf(yr);
      const frac = idx >= 0 ? idx / (years.length - 1) : 0.5;
      return padL + frac * plotW;
    };

    // 年份垂直网格线与顶部年份轴
    const yearAxisSvg = years.map(yr => {
      const x = xOfYear(yr);
      return `<line x1="${fmtNum(x, 1)}" y1="${padT - 8}" x2="${fmtNum(x, 1)}" y2="${H - padB}" stroke="${COLORS.grid}" stroke-width="1" stroke-dasharray="4 4"/>
              <text x="${fmtNum(x, 1)}" y="${padT - 18}" text-anchor="middle" fill="${COLORS.fg}" font-size="13" font-weight="600">${yr}</text>`;
    }).join('');

    const lanesSvg = lanes.map((lane, li) => {
      const yTop = padT + li * laneH;
      const yMid = yTop + laneH / 2 + 2;

      // 泳道软底与左侧主题标牌
      const laneBg = `<rect x="12" y="${yTop + 4}" width="${W - 24}" height="${laneH - 8}" rx="10" fill="${lane.softColor}" opacity="0.55"/>
        <rect x="12" y="${yTop + 4}" width="4" height="${laneH - 8}" rx="2" fill="${lane.color}"/>
        <text x="26" y="${yMid - 5}" fill="${COLORS.fg}" font-size="13" font-weight="600">${escXml(truncate(lane.label, 10))}</text>
        <text x="26" y="${yMid + 14}" fill="${COLORS.muted}" font-size="12">累计 ${lane.nPub} 篇论文</text>`;

      // 年度活跃水平主线
      const activeYrs = lane.yearCounts.filter(yc => yc.count > 0);
      let spine = '';
      if (activeYrs.length >= 2) {
        const x1 = xOfYear(activeYrs[0].year);
        const x2 = xOfYear(activeYrs[activeYrs.length - 1].year);
        spine = `<line x1="${fmtNum(x1, 1)}" y1="${yMid}" x2="${fmtNum(x2, 1)}" y2="${yMid}" stroke="${lane.color}" stroke-width="2.5" stroke-opacity="0.45"/>`;
      }

      // 按首次出现年份定位关键词节点（同一年份错落排布上下）
      const yearBucket = new Map();
      const kwSvg = lane.keywords.map(kw => {
        const slot = yearBucket.get(kw.firstYear) || 0;
        yearBucket.set(kw.firstYear, slot + 1);
        const bx = xOfYear(kw.firstYear) + (slot % 2 === 0 ? -4 : 8);
        const by = yMid + (slot === 0 ? 0 : slot === 1 ? -16 : 16);
        const r = Math.max(5.5, Math.min(11, 4.5 + kw.freq * 1.1));
        const lblY = slot === 1 ? by - r - 5 : by + r + 14;
        const tipLines = [
          `归属主题：${lane.fullLabel}`,
          `首次出现年份：${kw.firstYear} 年 · 活跃峰值：${kw.peakYear} 年`,
          `出现频次：${kw.freq} 篇${kw.isBurst ? ' · 近期突现热词' : ''}`
        ];
        const burstRing = kw.isBurst
          ? `<circle cx="${fmtNum(bx, 1)}" cy="${fmtNum(by, 1)}" r="${fmtNum(r + 4, 1)}" fill="none" stroke="${PALETTE[3]}" stroke-width="1.6" stroke-dasharray="3 2"/>`
          : '';
        return `<g style="cursor:pointer;" ${encodeTipAttrs(kw.label, tipLines, 'search', kw.label)}>
          ${burstRing}
          <circle cx="${fmtNum(bx, 1)}" cy="${fmtNum(by, 1)}" r="${fmtNum(r, 1)}" fill="${lane.color}" stroke="#FFFFFF" stroke-width="1.8"/>
          <text x="${fmtNum(bx, 1)}" y="${fmtNum(lblY, 1)}" text-anchor="middle" fill="${COLORS.fg}" font-size="12" font-weight="${kw.isBurst ? '600' : '500'}" paint-order="stroke" stroke="#FFFFFF" stroke-width="3">${escXml(truncate(kw.label, 8))}</text>
        </g>`;
      }).join('');

      return laneBg + spine + kwSvg;
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      ${yearAxisSvg}
      ${lanesSvg}
      <g transform="translate(${padL}, ${H - 12})">
        <circle cx="6" cy="-4" r="5" fill="${PALETTE[0]}"/>
        <text x="16" y="0" fill="${COLORS.muted}" font-size="12">节点按首次出现年份定位（半径 = 出现频次）</text>
        <circle cx="292" cy="-4" r="6" fill="none" stroke="${PALETTE[3]}" stroke-width="1.6" stroke-dasharray="3 2"/>
        <text x="304" y="0" fill="${COLORS.muted}" font-size="12">橙色虚环 = 近期突现热词</text>
      </g>
    </svg>`;

    if (container) container.innerHTML = svg;
    return svg;
  }

  // 图 4：双语发表主题对照蝴蝶图
  function renderBilingualButterfly(container, analysis) {
    const bf = analysis && analysis.butterfly;
    const W = 760;
    const rows = (bf && bf.keywords && bf.keywords.length >= 4) ? bf.keywords : (bf && bf.themes) || [];
    if (!bf || !rows.length) {
      return renderEmptySvg(container, W, 340, '当前筛选下暂无双语对比主题数据');
    }

    const rowH = 34;
    const padT = 82, padB = 38;
    const H = padT + rows.length * rowH + padB;
    const midW = 166;
    const sidePad = 48;
    const leftEdge = W / 2 - midW / 2;
    const rightEdge = W / 2 + midW / 2;
    const maxBarW = leftEdge - sidePad;
    const maxVal = Math.max(1, ...rows.map(r => Math.max(r.zh, r.en)));

    // 顶部双语战略对比抬头条
    const header = `
      <rect x="20" y="10" width="${W / 2 - 30}" height="46" rx="10" fill="${PALETTE_SOFT[0]}"/>
      <text x="${leftEdge - 10}" y="30" text-anchor="end" fill="${PALETTE[0]}" font-size="13.5" font-weight="700">中文发表（${bf.zhCount} 篇）</text>
      <text x="${leftEdge - 10}" y="48" text-anchor="end" fill="${COLORS.fgSecondary}" font-size="12">均年 ${fmtNum(bf.zhAvgYear, 1)} · 主导率 ${fmtNum(bf.zhLeadRate * 100, 1)}% · 篇均 ${fmtNum(bf.zhAvgAuthors, 1)} 人</text>

      <rect x="${W / 2 + 10}" y="10" width="${W / 2 - 30}" height="46" rx="10" fill="${PALETTE_SOFT[1]}"/>
      <text x="${rightEdge + 10}" y="30" text-anchor="start" fill="#2A7F9B" font-size="13.5" font-weight="700">英文发表（${bf.enCount} 篇）</text>
      <text x="${rightEdge + 10}" y="48" text-anchor="start" fill="${COLORS.fgSecondary}" font-size="12">均年 ${fmtNum(bf.enAvgYear, 1)} · 主导率 ${fmtNum(bf.enLeadRate * 100, 1)}% · 篇均 ${fmtNum(bf.enAvgAuthors, 1)} 人</text>
    `;

    const rowsSvg = rows.map((r, i) => {
      const y = padT + i * rowH;
      const bwZh = (r.zh / maxVal) * maxBarW;
      const bwEn = (r.en / maxVal) * maxBarW;
      const bias = r.en > r.zh ? '偏向英文国际发表' : r.zh > r.en ? '偏向中文国内发表' : '中英文均衡布局';
      const tipLines = [
        `中文论文：${r.zh} 篇 · 英文论文：${r.en} 篇（合计 ${r.total} 篇）`,
        `双语倾向：${bias}`
      ];
      return `<g style="cursor:pointer;" ${encodeTipAttrs(r.label, tipLines, 'search', r.label)}>
        <rect x="20" y="${y - 4}" width="${W - 40}" height="${rowH - 4}" rx="6" fill="${i % 2 === 0 ? COLORS.bgSoft : 'transparent'}"/>
        <rect x="${fmtNum(leftEdge - bwZh, 1)}" y="${y + 2}" width="${fmtNum(bwZh, 1)}" height="18" rx="4" fill="${PALETTE[0]}" fill-opacity="0.86"/>
        ${r.zh > 0 ? `<text x="${fmtNum(leftEdge - bwZh - 8, 1)}" y="${y + 15}" text-anchor="end" fill="${COLORS.fg}" font-size="12.5" font-weight="600">${r.zh}</text>` : ''}
        <text x="${W / 2}" y="${y + 15}" text-anchor="middle" fill="${COLORS.fg}" font-size="13" font-weight="600">${escXml(truncate(r.label, 10))}</text>
        <rect x="${fmtNum(rightEdge, 1)}" y="${y + 2}" width="${fmtNum(bwEn, 1)}" height="18" rx="4" fill="${PALETTE[1]}" fill-opacity="0.88"/>
        ${r.en > 0 ? `<text x="${fmtNum(rightEdge + bwEn + 8, 1)}" y="${y + 15}" text-anchor="start" fill="${COLORS.fg}" font-size="12.5" font-weight="600">${r.en}</text>` : ''}
      </g>`;
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      ${header}
      <line x1="${leftEdge}" y1="${padT - 8}" x2="${leftEdge}" y2="${H - padB + 4}" stroke="${COLORS.grid}" stroke-width="1"/>
      <line x1="${rightEdge}" y1="${padT - 8}" x2="${rightEdge}" y2="${H - padB + 4}" stroke="${COLORS.grid}" stroke-width="1"/>
      ${rowsSvg}
      <text x="${W / 2}" y="${H - 12}" text-anchor="middle" fill="${COLORS.muted}" font-size="12">按中文规范主题词统计中英文论文覆盖篇数 · 点击任意词直达论文库检索</text>
    </svg>`;

    if (container) container.innerHTML = svg;
    return svg;
  }

  // 图 5：自我中心合作网络图谱（支持含本人全景 ⇄ 去自我结构洞双视图 + 右侧中心性榜单）
  function renderCoauthorNetwork(container, analysis, opts) {
    const W = 880, H = 480;
    const co = analysis && analysis.coauthor;
    if (!co || !co.totalCoauthors) {
      return renderEmptySvg(container, W, H, '当前筛选下暂无合著合作数据');
    }

    const egoMode = (opts && opts.egoMode) === 'alter_only' ? 'alter_only' : 'with_ego';
    const netW = 600;
    const panelX = 616;
    const panelW = W - panelX - 14;

    const maxCnt = Math.max(1, ...co.ranking.map(c => c.count));
    let nodes = [];
    let edges = [];

    if (egoMode === 'with_ego') {
      nodes.push({ id: co.selfName, group: -1, r: 22, isSelf: true, count: analysis.filteredPubs.length, color: COLORS.primary });
      co.ranking.forEach(c => {
        nodes.push({
          id: c.id,
          group: c.communityId,
          r: 8 + Math.sqrt(c.count / maxCnt) * 14,
          isSelf: false,
          raw: c,
          color: c.color
        });
      });
      edges = co.fullEdges;
    } else {
      co.ranking.forEach(c => {
        nodes.push({
          id: c.id,
          group: c.communityId,
          r: 9 + Math.sqrt(c.count / maxCnt) * 14,
          isSelf: false,
          raw: c,
          color: c.color
        });
      });
      edges = co.alterEdges;
    }

    // 社群中心分团排布（使 5 个连通分量清晰分离不粘连）
    const groupCenters = new Map();
    if (egoMode === 'with_ego') {
      groupCenters.set(-1, { x: netW / 2, y: H / 2 - 12 });
    }
    co.communities.forEach((cm, i) => {
      if (i === 0) {
        groupCenters.set(cm.id, { x: netW * 0.44, y: H * 0.46 });
      } else {
        const angles = [-0.55, 0.55, 2.55, -2.55, 1.55];
        const ang = angles[(i - 1) % angles.length];
        groupCenters.set(cm.id, {
          x: netW * 0.50 + Math.cos(ang) * 210,
          y: H * 0.48 + Math.sin(ang) * 155
        });
      }
    });

    const pos = computeForceLayout(nodes, edges, netW, H - 36, 52, 42, groupCenters);

    const edgesSvg = edges.map(e => {
      const pu = pos.get(e.source);
      const pv = pos.get(e.target);
      if (!pu || !pv) return '';
      const sw = Math.min(5, 1.1 + Math.log2(e.weight + 1) * 1.1);
      return `<line class="bib-edge" data-u="${escXml(e.source)}" data-v="${escXml(e.target)}" x1="${fmtNum(pu.x, 1)}" y1="${fmtNum(pu.y, 1)}" x2="${fmtNum(pv.x, 1)}" y2="${fmtNum(pv.y, 1)}" stroke="${COLORS.neutral}" stroke-opacity="0.45" stroke-width="${fmtNum(sw, 1)}"/>`;
    }).join('');

    const nodesSvg = nodes.map(nd => {
      const p = pos.get(nd.id);
      if (nd.isSelf) {
        const tipLines = [
          `中心学者 · 合作网络规模：${co.totalCoauthors} 位合作者`,
          `Burt 有效规模：${fmtNum(co.effectiveSize, 2)} · 网络效率：${fmtNum(co.egoEfficiency, 3)}`,
          `Alter-Alter 密度：${fmtNum(co.alterDensity, 3)} · 子社群数：${co.communities.length} 个`
        ];
        return `<g class="bib-net-node" data-nid="${escXml(nd.id)}" style="cursor:pointer;" ${encodeTipAttrs(`${nd.id}（中心节点）`, tipLines)}>
          <circle cx="${fmtNum(p.x, 1)}" cy="${fmtNum(p.y, 1)}" r="${nd.r + 4}" fill="${PALETTE_SOFT[0]}" stroke="${COLORS.primary}" stroke-width="1.5" stroke-dasharray="3 2"/>
          <circle cx="${fmtNum(p.x, 1)}" cy="${fmtNum(p.y, 1)}" r="${nd.r}" fill="${COLORS.primary}" stroke="#FFFFFF" stroke-width="2.5"/>
          <text x="${fmtNum(p.x, 1)}" y="${fmtNum(p.y + 4.5, 1)}" text-anchor="middle" fill="#FFFFFF" font-size="13" font-weight="700">${escXml(nd.id)}</text>
        </g>`;
      }
      const c = nd.raw;
      const tipLines = [
        `合作频次：${c.count} 篇（${c.firstYear}–${c.lastYear}，跨 ${c.span} 年）`,
        `归属：${c.circleType} · 子社群 ${c.communityId + 1}`,
        `去自我节点中心性：Deg=${c.alterDeg} · Bet=${fmtNum(c.alterBet, 1)} · HClo=${fmtNum(c.alterClo, 3)}`,
        c.isBridge ? '角色诊断：关键跨团队结构桥接者' : '点击可直达论文库筛选全部合作论文'
      ];
      const showLabel = c.count >= 2 || c.isBridge || co.ranking.length <= 24 || /Robin|Zhang|边欣怡|李睿/.test(c.name);
      const bridgeRing = (egoMode === 'alter_only' && c.isBridge)
        ? `<circle cx="${fmtNum(p.x, 1)}" cy="${fmtNum(p.y, 1)}" r="${fmtNum(nd.r + 4.5, 1)}" fill="none" stroke="${PALETTE[3]}" stroke-width="2" stroke-dasharray="3 2"/>`
        : '';
      return `<g class="bib-net-node" data-nid="${escXml(nd.id)}" style="cursor:pointer;transition:opacity .15s ease;" ${encodeTipAttrs(c.name, tipLines, 'search', c.name)}>
        ${bridgeRing}
        <circle cx="${fmtNum(p.x, 1)}" cy="${fmtNum(p.y, 1)}" r="${fmtNum(nd.r, 1)}" fill="${c.color}" fill-opacity="0.88" stroke="#FFFFFF" stroke-width="2"/>
        ${showLabel ? `<text x="${fmtNum(p.x, 1)}" y="${fmtNum(p.y + nd.r + 14, 1)}" text-anchor="middle" fill="${COLORS.fg}" font-size="12" font-weight="${c.count >= 3 || c.isBridge ? '600' : '500'}" paint-order="stroke" stroke="#FFFFFF" stroke-width="3.5" stroke-linejoin="round">${escXml(truncate(c.name, 12))}</text>` : ''}
      </g>`;
    }).join('');

    // 右侧结构洞指标与中心性榜单（内嵌于 SVG 中，导出时完整保留）
    const topRank = (egoMode === 'alter_only'
      ? co.ranking.slice().sort((a, b) => b.alterBet - a.alterBet || b.count - a.count)
      : co.ranking.slice()
    ).slice(0, 8);

    const rankRows = topRank.map((c, idx) => {
      const ry = 148 + idx * 36;
      const tipLines = [
        `合作 ${c.count} 篇（${c.firstYear}–${c.lastYear}）`,
        `去自节点中介中心性 Bet = ${fmtNum(c.alterBet, 1)}`,
        `去自节点度 Deg = ${c.alterDeg} · 接近中心性 HClo = ${fmtNum(c.alterClo, 3)}`
      ];
      return `<g style="cursor:pointer;" ${encodeTipAttrs(c.name, tipLines, 'search', c.name)}>
        <rect x="${panelX + 10}" y="${ry}" width="${panelW - 20}" height="30" rx="6" fill="${idx % 2 === 0 ? COLORS.bgSoft : '#FFFFFF'}"/>
        <circle cx="${panelX + 22}" cy="${ry + 15}" r="4.5" fill="${c.color}"/>
        <text x="${panelX + 33}" y="${ry + 19}" fill="${COLORS.fg}" font-size="12.5" font-weight="600">${escXml(truncate(c.name, 8))}</text>
        <text x="${panelX + panelW - 92}" y="${ry + 19}" text-anchor="end" fill="${COLORS.fgSecondary}" font-size="12">${c.count}篇</text>
        <text x="${panelX + panelW - 18}" y="${ry + 19}" text-anchor="end" fill="${c.isBridge ? '#B56A20' : COLORS.muted}" font-size="12" font-weight="${c.isBridge ? '700' : '500'}">Bet ${fmtNum(c.alterBet, 1)}</text>
      </g>`;
    }).join('');

    const rightPanel = `
      <rect x="${panelX}" y="12" width="${panelW}" height="${H - 48}" rx="12" fill="#FFFFFF" stroke="${COLORS.border}" stroke-width="1.2"/>
      <text x="${panelX + 14}" y="36" fill="${COLORS.fg}" font-size="13.5" font-weight="700">结构洞与中心性诊断</text>
      <text x="${panelX + 14}" y="58" fill="${COLORS.fgSecondary}" font-size="12">有效规模：${fmtNum(co.effectiveSize, 1)} / ${co.totalCoauthors} 人</text>
      <text x="${panelX + 14}" y="77" fill="${COLORS.fgSecondary}" font-size="12">网络效率：${fmtNum(co.egoEfficiency, 3)} · 密度 ${fmtNum(co.alterDensity, 3)}</text>
      <text x="${panelX + 14}" y="96" fill="${COLORS.fgSecondary}" font-size="12">去自节点子社群：${co.communities.length} 个</text>
      <line x1="${panelX + 12}" y1="112" x2="${panelX + panelW - 12}" y2="112" stroke="${COLORS.border}"/>
      <text x="${panelX + 14}" y="134" fill="${COLORS.muted}" font-size="12" font-weight="600">${egoMode === 'alter_only' ? '桥接者中介中心性 Top 8' : '高频合作者与 Bet Top 8'}</text>
      ${rankRows}
    `;

    const modeHint = egoMode === 'alter_only'
      ? '当前：去自我节点（Alter-Alter 结构洞视图）· 橙色虚环 = 跨团队关键桥接者'
      : '当前：含本人全景共著网络 · 悬停任意节点高亮直接合作关系';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      <rect x="0" y="12" width="${netW}" height="${H - 48}" rx="12" fill="${COLORS.bgSoft}" opacity="0.6"/>
      <g class="bib-edges-layer">${edgesSvg}</g>
      <g class="bib-nodes-layer">${nodesSvg}</g>
      ${rightPanel}
      <text x="14" y="${H - 12}" fill="${COLORS.muted}" font-size="12">${escXml(modeHint)}</text>
    </svg>`;

    if (container) {
      container.innerHTML = svg;
      bindNetworkHover(container);
    }
    return svg;
  }

  // 图 6：合作者演进与稳定性气泡散点图（非线性平方根 Y 轴防底部挤压）
  function renderCollaboratorTrajectory(container, analysis) {
    const W = 760, H = 410;
    const tr = analysis && analysis.trajectory;
    if (!tr || !tr.items.length) {
      return renderEmptySvg(container, W, H, '当前筛选下暂无合作者演进数据');
    }

    const padL = 64, padR = 40, padT = 36, padB = 64;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const minY = Math.min(tr.minYear, tr.maxYear - 1);
    const maxY = tr.maxYear;
    const maxCnt = Math.max(4, tr.maxCount);

    // 平方根刻度让 1-4 篇与 19 篇同样层次清晰
    const syVal = v => padT + plotH - (Math.sqrt(v) / Math.sqrt(maxCnt * 1.08)) * plotH;
    const sxYear = yr => padL + ((yr - minY + 0.35) / Math.max(1, maxY - minY + 0.7)) * plotW;

    // 网格与刻度
    const yTickVals = [1, 2, 4, 8, 12, 16, 20].filter(v => v <= Math.ceil(maxCnt * 1.1));
    if (!yTickVals.includes(maxCnt) && maxCnt > 4 && maxCnt < 20) yTickVals.push(maxCnt);
    const yGrid = yTickVals.map(v => {
      const y = syVal(v);
      return `<line x1="${padL}" y1="${fmtNum(y, 1)}" x2="${padL + plotW}" y2="${fmtNum(y, 1)}" stroke="${COLORS.grid}" stroke-width="1" stroke-dasharray="3 3"/>
              <text x="${padL - 10}" y="${fmtNum(y + 4, 1)}" text-anchor="end" fill="${COLORS.muted}" font-size="12">${v}</text>`;
    }).join('');

    const yearList = [];
    for (let y = minY; y <= maxY; y++) yearList.push(y);
    const xGrid = yearList.map(yr => {
      const x = sxYear(yr);
      return `<line x1="${fmtNum(x, 1)}" y1="${padT}" x2="${fmtNum(x, 1)}" y2="${padT + plotH}" stroke="${COLORS.grid}" stroke-width="1" opacity="0.5"/>
              <text x="${fmtNum(x, 1)}" y="${padT + plotH + 22}" text-anchor="middle" fill="${COLORS.fg}" font-size="12.5" font-weight="600">${yr}</text>`;
    }).join('');

    // 按 (firstYear, count) 分桶防重合微抖动
    const buckets = new Map();
    const pts = tr.items.map(item => {
      const bk = `${item.firstYear}-${item.count}`;
      const idx = buckets.get(bk) || 0;
      buckets.set(bk, idx + 1);
      const jitterX = ((idx % 4) - 1.5) * (idx === 0 ? 0 : 12);
      const jitterY = Math.floor(idx / 4) * -10;
      const x = Math.max(padL + 16, Math.min(padL + plotW - 16, sxYear(item.firstYear) + jitterX));
      const y = Math.max(padT + 16, Math.min(padT + plotH - 14, syVal(item.count) + jitterY));
      const r = 7 + item.span * 3.2;
      return { item: item, x: x, y: y, r: r };
    });

    const bubblesSvg = pts.map(pt => {
      const c = pt.item;
      const tipLines = [
        `首次合作：${c.firstYear} 年 · 最近合作：${c.lastYear} 年（持续跨度 ${c.span} 年）`,
        `累计合作：${c.count} 篇 · 合作圈层：${c.circleType}`,
        `归属子社群：社群 ${c.communityId + 1} · 主力层级：${c.topTier || '综合'}`
      ];
      const showLbl = c.count >= 2 || /Robin|边欣怡|李睿|Zhang/.test(c.name);
      return `<g style="cursor:pointer;" ${encodeTipAttrs(c.name, tipLines, 'search', c.name)}>
        <circle cx="${fmtNum(pt.x, 1)}" cy="${fmtNum(pt.y, 1)}" r="${fmtNum(pt.r, 1)}" fill="${c.color}" fill-opacity="0.78" stroke="#FFFFFF" stroke-width="2"/>
        ${showLbl ? `<text x="${fmtNum(pt.x, 1)}" y="${fmtNum(pt.y - pt.r - 5, 1)}" text-anchor="middle" fill="${COLORS.fg}" font-size="12" font-weight="${c.count >= 3 ? '600' : '500'}" paint-order="stroke" stroke="#FFFFFF" stroke-width="3">${escXml(truncate(c.name, 10))}</text>` : ''}
      </g>`;
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${COLORS.bgSoft}" opacity="0.45" stroke="${COLORS.border}"/>
      ${yGrid}
      ${xGrid}
      ${bubblesSvg}
      <text x="${padL + plotW / 2}" y="${H - 14}" text-anchor="middle" fill="${COLORS.fgSecondary}" font-size="12.5" font-weight="600">首次合作年份（气泡面积 = 合作跨度年数 · 颜色 = 子社群）</text>
      <text x="20" y="${padT + plotH / 2}" text-anchor="middle" fill="${COLORS.fgSecondary}" font-size="12.5" font-weight="600" transform="rotate(-90 20 ${padT + plotH / 2})">累计合作篇数（平方根刻度）</text>
    </svg>`;

    if (container) container.innerHTML = svg;
    return svg;
  }

  // 图 7：作者贡献度四模型对比 + 作者位次 + 年度净贡献双轨曲线
  function renderCreditAllocation(container, analysis) {
    const W = 820, H = 470;
    const cr = analysis && analysis.credit;
    if (!cr || !cr.yearly.length) {
      return renderEmptySvg(container, W, H, '当前筛选下暂无贡献度计量数据');
    }

    // 上半区（Y: 16..185）：左 四模型对比条 + 右 作者位次堆叠分布
    const models = [
      { label: '全计数 Full', val: cr.totals.full, color: PALETTE[0], desc: '每篇计 1.0（含全部合著）' },
      { label: '几何计数 Geometric', val: cr.totals.geom, color: PALETTE[4], desc: '按 2^(k-r)/(2^k-1) 强倾斜前位' },
      { label: '调和计数 Harmonic', val: cr.totals.harm, color: PALETTE[1], desc: 'Hagen(2008) (1/r)/H_k 经典模型' },
      { label: '分数计数 Fractional', val: cr.totals.frac, color: PALETTE[2], desc: '按 1/k 等权均摊' }
    ];
    const maxM = Math.max(1, cr.totals.full);

    const modelBarsSvg = models.map((m, i) => {
      const y = 44 + i * 32;
      const bw = (m.val / maxM) * 210;
      const tipLines = [`模型口径：${m.desc}`, `累计净贡献：${fmtNum(m.val, 2)} 篇`];
      return `<g style="cursor:pointer;" ${encodeTipAttrs(m.label, tipLines)}>
        <text x="150" y="${y + 15}" text-anchor="end" fill="${COLORS.fg}" font-size="12.5" font-weight="500">${escXml(m.label)}</text>
        <rect x="160" y="${y + 2}" width="210" height="18" rx="4" fill="${COLORS.neutralSoft}"/>
        <rect x="160" y="${y + 2}" width="${fmtNum(bw, 1)}" height="18" rx="4" fill="${m.color}" fill-opacity="0.88"/>
        <text x="${fmtNum(168 + bw, 1)}" y="${y + 15}" fill="${COLORS.fg}" font-size="12.5" font-weight="700">${fmtNum(m.val, 2)}</text>
      </g>`;
    }).join('');

    // 右上：位次堆叠条 + 图例
    const totalP = Math.max(1, cr.totals.full);
    const barX = 452, barW = 344, barY = 56;
    let curX = barX;
    const roleSegs = cr.roleBreakdown.filter(r => r.count > 0).map(r => {
      const sw = (r.count / totalP) * barW;
      const tipLines = [`作者位次：${r.label}`, `篇数：${r.count} 篇（占比 ${fmtNum((r.count / totalP) * 100, 1)}%）`];
      const seg = `<g style="cursor:pointer;" ${encodeTipAttrs(r.label, tipLines, 'role', r.drillVal)}>
        <rect x="${fmtNum(curX, 1)}" y="${barY}" width="${fmtNum(Math.max(2, sw - 1.5), 1)}" height="26" rx="4" fill="${r.color}" fill-opacity="0.88"/>
        ${sw >= 26 ? `<text x="${fmtNum(curX + sw / 2, 1)}" y="${barY + 17}" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="700">${r.count}</text>` : ''}
      </g>`;
      curX += sw;
      return seg;
    }).join('');

    const roleLegend = cr.roleBreakdown.map((r, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const lx = barX + col * 116;
      const ly = barY + 46 + row * 24;
      return `<g transform="translate(${lx}, ${ly})" style="cursor:pointer;" ${encodeTipAttrs(r.label, [`篇数：${r.count} 篇`], 'role', r.drillVal)}>
        <rect x="0" y="0" width="10" height="10" rx="2.5" fill="${r.color}"/>
        <text x="15" y="10" fill="${COLORS.fgSecondary}" font-size="12">${escXml(r.label)} ${r.count}</text>
      </g>`;
    }).join('');

    // 下半区（Y: 215..445）：年度总产出柱 + 调和/分数净贡献双轨曲线
    const padL = 62, padR = 32, padT = 232, padB = 56;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const ys = cr.yearly;
    const maxYVal = Math.max(2, ...ys.map(d => d.full)) * 1.15;

    const slotW = plotW / Math.max(1, ys.length);
    const barWidth = Math.min(44, slotW * 0.44);
    const xCenter = i => padL + slotW * (i + 0.5);
    const yPos = v => padT + plotH - (v / maxYVal) * plotH;

    const yGrid = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const val = maxYVal * f;
      const y = yPos(val);
      return `<line x1="${padL}" y1="${fmtNum(y, 1)}" x2="${padL + plotW}" y2="${fmtNum(y, 1)}" stroke="${COLORS.grid}" stroke-width="1" stroke-dasharray="3 3"/>
              <text x="${padL - 10}" y="${fmtNum(y + 4, 1)}" text-anchor="end" fill="${COLORS.muted}" font-size="12">${fmtNum(val, 0)}</text>`;
    }).join('');

    const barsSvg = ys.map((d, i) => {
      const cx = xCenter(i);
      const topY = yPos(d.full);
      const bh = padT + plotH - topY;
      const tipLines = [
        `年度总产出 (Full)：${d.full} 篇（主导 ${d.lead} 篇）`,
        `调和净贡献 (Harmonic)：${fmtNum(d.harm, 2)} 篇`,
        `分数净贡献 (Fractional)：${fmtNum(d.frac, 2)} 篇`,
        `几何净贡献 (Geometric)：${fmtNum(d.geom, 2)} 篇`
      ];
      return `<g style="cursor:pointer;" ${encodeTipAttrs(`${d.year} 年产出与净贡献`, tipLines, 'year', String(d.year))}>
        <rect x="${fmtNum(cx - barWidth / 2, 1)}" y="${fmtNum(topY, 1)}" width="${fmtNum(barWidth, 1)}" height="${fmtNum(bh, 1)}" rx="6" fill="${PALETTE[0]}" fill-opacity="0.24" stroke="${PALETTE[0]}" stroke-opacity="0.45"/>
        <text x="${fmtNum(cx, 1)}" y="${fmtNum(topY - 7, 1)}" text-anchor="middle" fill="${COLORS.muted}" font-size="12" font-weight="600">${d.full}</text>
        <text x="${fmtNum(cx, 1)}" y="${padT + plotH + 22}" text-anchor="middle" fill="${COLORS.fg}" font-size="12.5" font-weight="600">${d.year}</text>
      </g>`;
    }).join('');

    const harmPath = ys.map((d, i) => `${i === 0 ? 'M' : 'L'}${fmtNum(xCenter(i), 1)},${fmtNum(yPos(d.harm), 1)}`).join(' ');
    const fracPath = ys.map((d, i) => `${i === 0 ? 'M' : 'L'}${fmtNum(xCenter(i), 1)},${fmtNum(yPos(d.frac), 1)}`).join(' ');

    const dotsSvg = ys.map((d, i) => {
      const cx = xCenter(i);
      const hy = yPos(d.harm);
      const fy = yPos(d.frac);
      return `<circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(hy, 1)}" r="4.5" fill="${PALETTE[0]}" stroke="#FFFFFF" stroke-width="1.8"/>
              <text x="${fmtNum(cx + 8, 1)}" y="${fmtNum(hy - 6, 1)}" fill="${PALETTE[0]}" font-size="12" font-weight="700">${fmtNum(d.harm, 2)}</text>
              <circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(fy, 1)}" r="3.8" fill="${PALETTE[2]}" stroke="#FFFFFF" stroke-width="1.6"/>`;
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      <text x="16" y="26" fill="${COLORS.fg}" font-size="13.5" font-weight="700">四模型累计贡献度对比（位次溢价 ${fmtNum(cr.rankPremium, 2)}×）</text>
      ${modelBarsSvg}
      <text x="${barX}" y="26" fill="${COLORS.fg}" font-size="13.5" font-weight="700">作者位次结构（第一/通讯主导 ${fmtNum(cr.leadRate * 100, 1)}%）</text>
      ${roleSegs}
      ${roleLegend}
      <line x1="16" y1="194" x2="${W - 16}" y2="194" stroke="${COLORS.border}"/>
      <text x="16" y="218" fill="${COLORS.fg}" font-size="13.5" font-weight="700">年度合作总产出 vs 个人净贡献演化曲线</text>
      ${yGrid}
      ${barsSvg}
      <path d="${fracPath}" fill="none" stroke="${PALETTE[2]}" stroke-width="2.2" stroke-dasharray="5 4"/>
      <path d="${harmPath}" fill="none" stroke="${PALETTE[0]}" stroke-width="2.8"/>
      ${dotsSvg}
      <g transform="translate(${padL}, ${H - 12})">
        <rect x="0" y="-10" width="14" height="10" rx="2" fill="${PALETTE[0]}" fill-opacity="0.28" stroke="${PALETTE[0]}"/>
        <text x="20" y="0" fill="${COLORS.muted}" font-size="12">年度合作总产出 (Full)</text>
        <line x1="170" y1="-5" x2="194" y2="-5" stroke="${PALETTE[0]}" stroke-width="2.8"/>
        <text x="200" y="0" fill="${COLORS.muted}" font-size="12">调和净贡献 (Harmonic)</text>
        <line x1="360" y1="-5" x2="384" y2="-5" stroke="${PALETTE[2]}" stroke-width="2.2" stroke-dasharray="5 4"/>
        <text x="390" y="0" fill="${COLORS.muted}" font-size="12">分数净贡献 (Fractional)</text>
      </g>
    </svg>`;

    if (container) container.innerHTML = svg;
    return svg;
  }

  // 图 8：三元桑基图（基金大类 -> 研究主题 -> 收录层级，支持全链路悬停高亮）
  function renderThreeFieldSankey(container, analysis) {
    const W = 880, H = 470;
    const sk = analysis && analysis.sankey;
    if (!sk || !sk.col1.length || !sk.col2.length || !sk.col3.length) {
      return renderEmptySvg(container, W, H, '当前筛选下暂无足够数据绘制三元桑基图');
    }

    const padT = 46, padB = 26;
    const availH = H - padT - padB;
    const nodeW = 16;
    const x1 = 178, x2 = 432, x3 = 698;

    function layoutColumn(nodes, xPos) {
      const gap = 12;
      const totalVal = Math.max(1, nodes.reduce((s, n) => s + n.value, 0));
      const usableH = Math.max(100, availH - gap * Math.max(0, nodes.length - 1));
      let curY = padT;
      const map = new Map();
      nodes.forEach(n => {
        const h = Math.max(16, (n.value / totalVal) * usableH);
        map.set(n.id, Object.assign({}, n, { x: xPos, y: curY, h: h, outOff: 0, inOff: 0 }));
        curY += h + gap;
      });
      // 如果总高度溢出则等比压缩
      const overflow = curY - gap - (padT + availH);
      if (overflow > 0) {
        const scale = availH / (curY - gap - padT);
        let y2 = padT;
        nodes.forEach(n => {
          const item = map.get(n.id);
          item.y = y2;
          item.h = Math.max(12, item.h * scale);
          y2 += item.h + gap * scale;
        });
      }
      return map;
    }

    const m1 = layoutColumn(sk.col1, x1);
    const m2 = layoutColumn(sk.col2, x2);
    const m3 = layoutColumn(sk.col3, x3);

    // 计算按节点高度比例分配的流向带宽度，确保源/目标总流高与节点对齐
    function buildLinks(links, srcMap, tgtMap, stage) {
      const srcTot = new Map();
      const tgtTot = new Map();
      links.forEach(l => {
        srcTot.set(l.sourceId, (srcTot.get(l.sourceId) || 0) + l.value);
        tgtTot.set(l.targetId, (tgtTot.get(l.targetId) || 0) + l.value);
      });
      const sorted = links.slice().sort((a, b) => {
        const sa = srcMap.get(a.sourceId), sb = srcMap.get(b.sourceId);
        const ta = tgtMap.get(a.targetId), tb = tgtMap.get(b.targetId);
        return (sa.y - sb.y) || (ta.y - tb.y);
      });
      return sorted.map((l, idx) => {
        const s = srcMap.get(l.sourceId);
        const t = tgtMap.get(l.targetId);
        if (!s || !t) return '';
        const sh = (l.value / Math.max(1, srcTot.get(l.sourceId))) * s.h;
        const th = (l.value / Math.max(1, tgtTot.get(l.targetId))) * t.h;
        const sy0 = s.y + s.outOff;
        const sy1 = sy0 + sh;
        s.outOff += sh;
        const ty0 = t.y + t.inOff;
        const ty1 = ty0 + th;
        t.inOff += th;

        const sx = s.x + nodeW;
        const tx = t.x;
        const cpx = (sx + tx) / 2;
        const pathD = `M${fmtNum(sx, 1)},${fmtNum(sy0, 1)} C${fmtNum(cpx, 1)},${fmtNum(sy0, 1)} ${fmtNum(cpx, 1)},${fmtNum(ty0, 1)} ${fmtNum(tx, 1)},${fmtNum(ty0, 1)} L${fmtNum(tx, 1)},${fmtNum(ty1, 1)} C${fmtNum(cpx, 1)},${fmtNum(ty1, 1)} ${fmtNum(cpx, 1)},${fmtNum(sy1, 1)} ${fmtNum(sx, 1)},${fmtNum(sy1, 1)} Z`;
        const tipLines = [
          `流向规模：${l.value} 篇次`,
          `代表论文：${l.pubs.slice(0, 2).map(p => truncate(p, 22)).join('；')}${l.pubs.length > 2 ? ' 等' : ''}`
        ];
        return `<path class="bib-sk-link" data-stage="${stage}" data-src="${escXml(l.sourceId)}" data-tgt="${escXml(l.targetId)}" d="${pathD}" fill="${s.color}" fill-opacity="0.28" stroke="${s.color}" stroke-opacity="0.16" stroke-width="0.6" style="cursor:pointer;transition:fill-opacity .15s ease;" ${encodeTipAttrs(`${l.source} → ${l.target}`, tipLines)}/>`;
      }).join('');
    }

    const linksSvg = buildLinks(sk.links12, m1, m2, '12') + buildLinks(sk.links23, m2, m3, '23');

    function renderColNodes(map, align) {
      return Array.from(map.values()).map(n => {
        const lblX = align === 'left' ? n.x - 10 : align === 'right' ? n.x + nodeW + 10 : n.x + nodeW / 2;
        const anchor = align === 'left' ? 'end' : align === 'right' ? 'start' : 'middle';
        const lblY = align === 'center' ? n.y + n.h / 2 + 4 : n.y + n.h / 2 + 4.5;
        const drillType = n.col === 2 ? 'indexing' : (n.col === 0 && n.name !== '无基金标注' ? 'search' : 'search');
        const drillVal = n.col === 2 ? (n.name === 'SSCI/SCIE' ? 'SSCI' : n.name) : (n.name === '无基金标注' ? '' : n.name.replace(/[（(].*/, ''));
        const tipLines = [`关联规模：${n.value} 篇次`, '悬停高亮全链路 · 点击筛选相关论文'];
        const lblText = align === 'center' ? truncate(n.name, 9) : truncate(n.name, 13);
        const halo = align === 'center' ? `paint-order="stroke" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round"` : '';
        return `<g class="bib-sk-node" data-nid="${escXml(n.id)}" data-col="${n.col}" style="cursor:pointer;transition:opacity .15s ease;" ${encodeTipAttrs(n.name, tipLines, drillVal ? drillType : '', drillVal)}>
          <rect x="${fmtNum(n.x, 1)}" y="${fmtNum(n.y, 1)}" width="${nodeW}" height="${fmtNum(n.h, 1)}" rx="4" fill="${n.color}" stroke="#FFFFFF" stroke-width="1.2"/>
          <text x="${fmtNum(lblX, 1)}" y="${fmtNum(lblY, 1)}" text-anchor="${anchor}" fill="${COLORS.fg}" font-size="12.5" font-weight="600" ${halo}>${escXml(lblText)} (${n.value})</text>
        </g>`;
      }).join('');
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      <text x="${x1 + nodeW / 2}" y="24" text-anchor="middle" fill="${COLORS.fg}" font-size="13.5" font-weight="700">基金资助大类</text>
      <text x="${x2 + nodeW / 2}" y="24" text-anchor="middle" fill="${COLORS.fg}" font-size="13.5" font-weight="700">核心研究主题簇</text>
      <text x="${x3 + nodeW / 2}" y="24" text-anchor="middle" fill="${COLORS.fg}" font-size="13.5" font-weight="700">发表收录层级</text>
      <g class="bib-sk-links">${linksSvg}</g>
      <g class="bib-sk-nodes">
        ${renderColNodes(m1, 'left')}
        ${renderColNodes(m2, 'center')}
        ${renderColNodes(m3, 'right')}
      </g>
      <text x="${W / 2}" y="${H - 6}" text-anchor="middle" fill="${COLORS.muted}" font-size="12">基金覆盖率 ${fmtNum(sk.fundedRate * 100, 1)}% · 悬停任一节点或连线自动追踪左→中→右完整成果链路</text>
    </svg>`;

    if (container) {
      container.innerHTML = svg;
      bindSankeyHover(container);
    }
    return svg;
  }

  function bindSankeyHover(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return;
    const nodes = Array.from(container.querySelectorAll('.bib-sk-node'));
    const links = Array.from(container.querySelectorAll('.bib-sk-link'));
    if (!nodes.length) return;

    const reset = () => {
      nodes.forEach(n => { n.style.opacity = '1'; });
      links.forEach(l => { l.setAttribute('fill-opacity', '0.28'); });
    };

    nodes.forEach(nEl => {
      const nid = nEl.getAttribute('data-nid');
      nEl.addEventListener('mouseenter', () => {
        // 找一跳关联节点与二跳全链路关联
        const activeNodes = new Set([nid]);
        const activeLinks = new Set();
        links.forEach((l, idx) => {
          const s = l.getAttribute('data-src');
          const t = l.getAttribute('data-tgt');
          if (s === nid || t === nid) {
            activeLinks.add(idx);
            activeNodes.add(s);
            activeNodes.add(t);
          }
        });
        // 扩展到另一半通路（左->中->右 或 右->中->左）
        const midIds = Array.from(activeNodes).filter(id => id.startsWith('t:'));
        if (!nid.startsWith('t:')) {
          links.forEach((l, idx) => {
            const s = l.getAttribute('data-src');
            const t = l.getAttribute('data-tgt');
            if (midIds.includes(s) || midIds.includes(t)) {
              activeLinks.add(idx);
              activeNodes.add(s);
              activeNodes.add(t);
            }
          });
        }
        links.forEach((l, idx) => {
          l.setAttribute('fill-opacity', activeLinks.has(idx) ? '0.68' : '0.05');
        });
        nodes.forEach(n => {
          n.style.opacity = activeNodes.has(n.getAttribute('data-nid')) ? '1' : '0.24';
        });
      });
      nEl.addEventListener('mouseleave', reset);
    });

    links.forEach((lEl, idx) => {
      lEl.addEventListener('mouseenter', () => {
        const s = lEl.getAttribute('data-src');
        const t = lEl.getAttribute('data-tgt');
        links.forEach((l, i) => l.setAttribute('fill-opacity', i === idx ? '0.75' : '0.06'));
        nodes.forEach(n => {
          const id = n.getAttribute('data-nid');
          n.style.opacity = (id === s || id === t) ? '1' : '0.28';
        });
      });
      lEl.addEventListener('mouseleave', reset);
    });
  }

  // 图 9：主题 × 收录层级二模气泡热力图 + 阵地多元化诊断与会议转期刊追踪
  function renderTopicTierHeatmap(container, analysis) {
    const W = 880, H = 410;
    const hm = analysis && analysis.heatmap;
    if (!hm || !hm.rows.length || !hm.cols.length) {
      return renderEmptySvg(container, W, H, '当前筛选下暂无主题与收录层级矩阵数据');
    }

    const leftW = 590;
    const padL = 152, padT = 56, padR = 20, padB = 42;
    const gridW = leftW - padL - padR;
    const gridH = H - padT - padB;
    const cellW = gridW / hm.cols.length;
    const cellH = gridH / hm.rows.length;
    const maxCnt = Math.max(1, ...hm.cells.map(c => c.count));

    const colHeaders = hm.cols.map((col, ci) => {
      const cx = padL + cellW * (ci + 0.5);
      return `<text x="${fmtNum(cx, 1)}" y="${padT - 14}" text-anchor="middle" fill="${COLORS.fg}" font-size="12.5" font-weight="600">${escXml(truncate(col, 7))}</text>`;
    }).join('');

    const rowHeaders = hm.rows.map((row, ri) => {
      const cy = padT + cellH * (ri + 0.5);
      return `<rect x="${padL}" y="${fmtNum(padT + ri * cellH, 1)}" width="${gridW}" height="${fmtNum(cellH, 1)}" fill="${ri % 2 === 0 ? COLORS.bgSoft : '#FFFFFF'}" opacity="0.65"/>
              <text x="${padL - 12}" y="${fmtNum(cy + 4.5, 1)}" text-anchor="end" fill="${COLORS.fg}" font-size="12.5" font-weight="600">${escXml(truncate(row, 10))}</text>`;
    }).join('');

    const gridLines = hm.cols.map((_, ci) => {
      const x = padL + ci * cellW;
      return `<line x1="${fmtNum(x, 1)}" y1="${padT}" x2="${fmtNum(x, 1)}" y2="${padT + gridH}" stroke="${COLORS.border}" stroke-width="1"/>`;
    }).join('') + hm.rows.map((_, ri) => {
      const y = padT + ri * cellH;
      return `<line x1="${padL}" y1="${fmtNum(y, 1)}" x2="${padL + gridW}" y2="${fmtNum(y, 1)}" stroke="${COLORS.border}" stroke-width="1"/>`;
    }).join('');

    const bubblesSvg = hm.cells.map(cell => {
      const cx = padL + cellW * (cell.colIndex + 0.5);
      const cy = padT + cellH * (cell.rowIndex + 0.5);
      const maxR = Math.min(cellW, cellH) * 0.38;
      const r = Math.max(11, Math.min(maxR, 9 + Math.sqrt(cell.count / maxCnt) * (maxR - 8)));
      // 主导率越高颜色越饱满
      const op = 0.42 + cell.leadRatio * 0.52;
      const colColor = TIER_COLOR[cell.col] || PALETTE[0];
      const tipLines = [
        `论文篇数：${cell.count} 篇 · 第一/通讯主导率：${fmtNum(cell.leadRatio * 100, 0)}%`,
        `覆盖载体：${cell.venues.slice(0, 4).join('、')}${cell.venues.length > 4 ? ' 等' : ''}`,
        `代表篇目：${truncate(cell.titles[0] || '', 26)}`
      ];
      return `<g style="cursor:pointer;" ${encodeTipAttrs(`${cell.row} × ${cell.col}`, tipLines, 'indexing', cell.col === 'SSCI/SCIE' ? 'SSCI' : cell.col)}>
        <circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(cy, 1)}" r="${fmtNum(r, 1)}" fill="${colColor}" fill-opacity="${fmtNum(op, 2)}" stroke="#FFFFFF" stroke-width="2"/>
        <text x="${fmtNum(cx, 1)}" y="${fmtNum(cy + 4.5, 1)}" text-anchor="middle" fill="#FFFFFF" font-size="12.5" font-weight="700">${cell.count}</text>
      </g>`;
    }).join('');

    // 右侧：发表阵地多元化诊断 + 会议→期刊转化追踪
    const px = 608, pw = W - px - 14;
    const jd = hm.journalDiversity;
    const convItems = hm.conversions.slice(0, 3).map((cv, i) => {
      const cy = 236 + i * 50;
      const tipLines = [
        `论文：${cv.title}`,
        `会议起点：${cv.conf}（${cv.confDate}）`,
        `期刊正刊：${cv.journal}（${cv.pubDate} · ${cv.tier}）`
      ];
      return `<g style="cursor:pointer;" ${encodeTipAttrs('会议 → 期刊成果转化', tipLines, 'pub_slug', cv.slug)}>
        <rect x="${px + 12}" y="${cy}" width="${pw - 24}" height="42" rx="8" fill="${COLORS.bgSoft}"/>
        <text x="${px + 22}" y="${cy + 17}" fill="${COLORS.fg}" font-size="12" font-weight="600">${escXml(truncate(cv.conf, 14))}</text>
        <text x="${px + 22}" y="${cy + 34}" fill="${COLORS.primary}" font-size="12" font-weight="600">→ 《${escXml(truncate(cv.journal, 11))}》 (${escXml(cv.tier)})</text>
      </g>`;
    }).join('');

    const rightPanel = `
      <rect x="${px}" y="14" width="${pw}" height="${H - 28}" rx="12" fill="#FFFFFF" stroke="${COLORS.border}" stroke-width="1.2"/>
      <text x="${px + 14}" y="38" fill="${COLORS.fg}" font-size="13.5" font-weight="700">发表阵地多元化诊断</text>
      <text x="${px + 14}" y="60" fill="${COLORS.fgSecondary}" font-size="12.5">期刊篇数：${jd.N} 篇 横跨 ${jd.K} 种期刊</text>
      <text x="${px + 14}" y="82" fill="${COLORS.fgSecondary}" font-size="12.5">香农均衡度 J = <tspan fill="${PALETTE[2]}" font-weight="700">${fmtNum(jd.J, 3)}</tspan></text>
      <text x="${px + 14}" y="104" fill="${COLORS.fgSecondary}" font-size="12.5">香农熵 H = ${fmtNum(jd.H, 2)} · HHI = ${fmtNum(jd.HHI, 3)}</text>
      <text x="${px + 14}" y="126" fill="${COLORS.fgSecondary}" font-size="12.5">基尼系数 G = ${fmtNum(jd.gini, 3)}（高广度零灌水）</text>
      <rect x="${px + 14}" y="138" width="${pw - 28}" height="38" rx="8" fill="${PALETTE_SOFT[2]}"/>
      <text x="${px + 22}" y="154" fill="#1D6F61" font-size="12" font-weight="600">广谱多元化发表策略：</text>
      <text x="${px + 22}" y="170" fill="#1D6F61" font-size="12">不依赖单一期刊，跨顶刊阵营均衡突破</text>
      <line x1="${px + 12}" y1="190" x2="${px + pw - 12}" y2="190" stroke="${COLORS.border}"/>
      <text x="${px + 14}" y="214" fill="${COLORS.fg}" font-size="13" font-weight="700">会议 → 期刊转化追踪（${hm.conversions.length} 篇）</text>
      ${convItems || `<text x="${px + 14}" y="246" fill="${COLORS.muted}" font-size="12">当前筛选范围无复合会议转化样本</text>`}
    `;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      ${colHeaders}
      ${rowHeaders}
      ${gridLines}
      <rect x="${padL}" y="${padT}" width="${gridW}" height="${gridH}" fill="none" stroke="${COLORS.border}" stroke-width="1.2"/>
      ${bubblesSvg}
      ${rightPanel}
      <text x="${padL + gridW / 2}" y="${H - 12}" text-anchor="middle" fill="${COLORS.muted}" font-size="12">气泡大小与数字 = 论文篇数 · 气泡色深 = 第一/通讯主导占比</text>
    </svg>`;

    if (container) container.innerHTML = svg;
    return svg;
  }

  // 图 10：多维科研活跃度协同时间轴（论文 × 奖项 × 报告 × 参会 × 助教）
  function renderAcademicSynergy(container, analysis) {
    const W = 860, H = 470;
    const syn = analysis && analysis.synergy;
    if (!syn || !syn.series.length) {
      return renderEmptySvg(container, W, H, '当前筛选下暂无多维学术节奏数据');
    }

    const series = syn.series;
    const padL = 112, padR = 34, padT = 36, padB = 46;
    const plotW = W - padL - padR;
    const slotW = plotW / series.length;
    const cxOf = i => padL + slotW * (i + 0.5);

    // 4 条对齐分面轨道
    const t1Y = padT, t1H = 122;       // 轨1：论文产出（SSCI/CSSCI/其他堆叠柱）
    const t2Y = t1Y + t1H + 18, t2H = 74;  // 轨2：获奖荣誉（国家级/国际学会/校级）
    const t3Y = t2Y + t2H + 18, t3H = 98;  // 轨3：学术报告（柱）与参会（折线）
    const t4Y = t3Y + t3H + 16, t4H = 44;  // 轨4：助教教学轨

    const maxPub = Math.max(1, ...series.map(s => s.pubsTotal));
    const maxAwd = Math.max(1, ...series.map(s => s.awardsTotal));
    const maxAct = Math.max(1, ...series.map(s => Math.max(s.talksTotal, s.confsTotal)));

    // 轨道背景与标题
    const trackBgs = `
      <rect x="${padL}" y="${t1Y}" width="${plotW}" height="${t1H}" rx="8" fill="${COLORS.bgSoft}" opacity="0.6"/>
      <text x="${padL - 14}" y="${t1Y + 28}" text-anchor="end" fill="${COLORS.fg}" font-size="13" font-weight="700">论文产出</text>
      <text x="${padL - 14}" y="${t1Y + 46}" text-anchor="end" fill="${COLORS.muted}" font-size="12">合计 ${syn.totals.pubs} 篇</text>

      <rect x="${padL}" y="${t2Y}" width="${plotW}" height="${t2H}" rx="8" fill="${PALETTE_SOFT[3]}" opacity="0.45"/>
      <text x="${padL - 14}" y="${t2Y + 30}" text-anchor="end" fill="${COLORS.fg}" font-size="13" font-weight="700">奖项荣誉</text>
      <text x="${padL - 14}" y="${t2Y + 48}" text-anchor="end" fill="${COLORS.muted}" font-size="12">合计 ${syn.totals.awards} 项</text>

      <rect x="${padL}" y="${t3Y}" width="${plotW}" height="${t3H}" rx="8" fill="${PALETTE_SOFT[1]}" opacity="0.45"/>
      <text x="${padL - 14}" y="${t3Y + 34}" text-anchor="end" fill="${COLORS.fg}" font-size="13" font-weight="700">报告与参会</text>
      <text x="${padL - 14}" y="${t3Y + 52}" text-anchor="end" fill="${COLORS.muted}" font-size="12">${syn.totals.talks} 报告 / ${syn.totals.confs} 参会</text>

      <rect x="${padL}" y="${t4Y}" width="${plotW}" height="${t4H}" rx="8" fill="${PALETTE_SOFT[4]}" opacity="0.42"/>
      <text x="${padL - 14}" y="${t4Y + 26}" text-anchor="end" fill="${COLORS.fg}" font-size="13" font-weight="700">课程助教</text>
    `;

    // 年度纵列网格与 X 轴标签
    const colGuides = series.map((d, i) => {
      const cx = cxOf(i);
      return `<line x1="${fmtNum(cx, 1)}" y1="${t1Y}" x2="${fmtNum(cx, 1)}" y2="${t4Y + t4H}" stroke="${COLORS.grid}" stroke-width="1" stroke-dasharray="3 3" opacity="0.65"/>
              <text x="${fmtNum(cx, 1)}" y="${t4Y + t4H + 22}" text-anchor="middle" fill="${COLORS.fg}" font-size="13" font-weight="700">${d.year}</text>`;
    }).join('');

    const bw = Math.min(34, slotW * 0.36);

    // 轨1：论文堆叠柱
    const t1Bars = series.map((d, i) => {
      const cx = cxOf(i);
      const base = t1Y + t1H - 10;
      const scale = (t1H - 30) / maxPub;
      const hO = d.pubsOther * scale;
      const hC = d.pubsCssci * scale;
      const hS = d.pubsSsci * scale;
      const tipLines = [
        `论文合计：${d.pubsTotal} 篇`,
        `SSCI/SCIE：${d.pubsSsci} 篇 · CSSCI(含扩)：${d.pubsCssci} 篇 · 会议/其他：${d.pubsOther} 篇`,
        d.pubList[0] ? `代表篇目：${truncate(d.pubList[0].title, 24)}` : '当年无发表论文'
      ];
      return `<g style="cursor:pointer;" ${encodeTipAttrs(`${d.year} 年论文产出`, tipLines, 'year', String(d.year))}>
        ${hO > 0 ? `<rect x="${fmtNum(cx - bw / 2, 1)}" y="${fmtNum(base - hO, 1)}" width="${bw}" height="${fmtNum(hO, 1)}" rx="3" fill="${COLORS.neutral}"/>` : ''}
        ${hC > 0 ? `<rect x="${fmtNum(cx - bw / 2, 1)}" y="${fmtNum(base - hO - hC, 1)}" width="${bw}" height="${fmtNum(hC, 1)}" rx="3" fill="${PALETTE[1]}"/>` : ''}
        ${hS > 0 ? `<rect x="${fmtNum(cx - bw / 2, 1)}" y="${fmtNum(base - hO - hC - hS, 1)}" width="${bw}" height="${fmtNum(hS, 1)}" rx="3" fill="${PALETTE[0]}"/>` : ''}
        ${d.pubsTotal > 0 ? `<text x="${fmtNum(cx, 1)}" y="${fmtNum(base - hO - hC - hS - 5, 1)}" text-anchor="middle" fill="${COLORS.fg}" font-size="12" font-weight="700">${d.pubsTotal}</text>` : ''}
      </g>`;
    }).join('');

    // 轨2：奖项气泡（菱形/圆标，面积映射项数）
    const t2Marks = series.map((d, i) => {
      if (!d.awardsTotal) return '';
      const cx = cxOf(i);
      const cy = t2Y + t2H / 2;
      const r = 10 + (d.awardsTotal / maxAwd) * 12;
      const tipLines = [
        `当年获奖：${d.awardsTotal} 项（国家级 ${d.awardsNational} · 国际/学会 ${d.awardsIntl} · 校级 ${d.awardsSchool}）`,
        ...d.awardList.slice(0, 3).map(a => `• ${truncate(a.title, 26)}`)
      ];
      const firstAwardSlug = d.awardList[0] ? d.awardList[0].slug : '';
      return `<g style="cursor:pointer;" ${encodeTipAttrs(`${d.year} 年奖项荣誉`, tipLines, firstAwardSlug ? 'award_slug' : '', firstAwardSlug)}>
        <circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(cy, 1)}" r="${fmtNum(r, 1)}" fill="${PALETTE[3]}" fill-opacity="0.86" stroke="#FFFFFF" stroke-width="2"/>
        <text x="${fmtNum(cx, 1)}" y="${fmtNum(cy + 4.5, 1)}" text-anchor="middle" fill="#FFFFFF" font-size="12.5" font-weight="700">${d.awardsTotal}</text>
      </g>`;
    }).join('');

    // 轨3：学术报告柱 + 参会频次折线
    const t3Base = t3Y + t3H - 10;
    const t3Scale = (t3H - 26) / maxAct;
    const confPts = series.map((d, i) => ({ x: cxOf(i), y: t3Base - d.confsTotal * t3Scale, d: d }));
    const confLine = confPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${fmtNum(p.x, 1)},${fmtNum(p.y, 1)}`).join(' ');

    const t3Bars = series.map((d, i) => {
      const cx = cxOf(i);
      const hT = d.talksTotal * t3Scale;
      const tipLines = [
        `受邀/会议报告：${d.talksTotal} 次 · 学术参会：${d.confsTotal} 次`,
        ...(d.talkList.slice(0, 2).map(t => `报告：${truncate(t.title, 24)}`))
      ];
      const firstTalkId = d.talkList[0] ? d.talkList[0].id : '';
      return `<g style="cursor:pointer;" ${encodeTipAttrs(`${d.year} 年学术报告与参会`, tipLines, firstTalkId ? 'talk_id' : '', firstTalkId)}>
        ${hT > 0 ? `<rect x="${fmtNum(cx - bw * 0.42, 1)}" y="${fmtNum(t3Base - hT, 1)}" width="${fmtNum(bw * 0.84, 1)}" height="${fmtNum(hT, 1)}" rx="3" fill="${PALETTE[2]}" fill-opacity="0.72"/>` : ''}
        <circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(confPts[i].y, 1)}" r="4.5" fill="${PALETTE[1]}" stroke="#FFFFFF" stroke-width="1.6"/>
        ${(d.confsTotal > 0 || d.talksTotal > 0) ? `<text x="${fmtNum(cx + 12, 1)}" y="${fmtNum(Math.min(confPts[i].y, t3Base - hT) - 2, 1)}" fill="${COLORS.fgSecondary}" font-size="12">${d.talksTotal}/${d.confsTotal}</text>` : ''}
      </g>`;
    }).join('');

    // 轨4：助教胶囊
    const t4Pills = series.map((d, i) => {
      if (!d.teachingTotal) return '';
      const cx = cxOf(i);
      const cy = t4Y + t4H / 2;
      return `<g ${encodeTipAttrs(`${d.year} 年课程助教`, [`担任本科/研究生课程助教：${d.teachingTotal} 门次`])}>
        <rect x="${fmtNum(cx - 26, 1)}" y="${fmtNum(cy - 12, 1)}" width="52" height="24" rx="12" fill="${PALETTE[4]}" fill-opacity="0.85"/>
        <text x="${fmtNum(cx, 1)}" y="${fmtNum(cy + 4.5, 1)}" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="600">${d.teachingTotal} 门</text>
      </g>`;
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      ${trackBgs}
      ${colGuides}
      ${t1Bars}
      ${t2Marks}
      <path d="${confLine}" fill="none" stroke="${PALETTE[1]}" stroke-width="2.2"/>
      ${t3Bars}
      ${t4Pills}
      <g transform="translate(${padL}, 18)">
        <rect x="0" y="-9" width="11" height="10" rx="2" fill="${PALETTE[0]}"/>
        <text x="16" y="0" fill="${COLORS.muted}" font-size="12">SSCI/SCIE</text>
        <rect x="92" y="-9" width="11" height="10" rx="2" fill="${PALETTE[1]}"/>
        <text x="108" y="0" fill="${COLORS.muted}" font-size="12">CSSCI(含扩)</text>
        <rect x="196" y="-9" width="11" height="10" rx="2" fill="${COLORS.neutral}"/>
        <text x="212" y="0" fill="${COLORS.muted}" font-size="12">会议/其他</text>
        <circle cx="294" cy="-4" r="5" fill="${PALETTE[3]}"/>
        <text x="304" y="0" fill="${COLORS.muted}" font-size="12">获奖项数</text>
        <rect x="374" y="-9" width="11" height="10" rx="2" fill="${PALETTE[2]}" fill-opacity="0.75"/>
        <text x="390" y="0" fill="${COLORS.muted}" font-size="12">报告(柱) / 参会(折线)</text>
      </g>
    </svg>`;

    if (container) container.innerHTML = svg;
    return svg;
  }

  // ==================== 6. 高清独立 SVG 导出工具 ====================
  function serializeSvgForExport(containerOrSvg) {
    if (!containerOrSvg) return '';
    // 支持直接传入字符串（便于 Node 测试）或 DOM 元素
    if (typeof containerOrSvg === 'string') {
      const s = containerOrSvg.trim();
      if (!s.startsWith('<svg')) return '';
      let out = s.includes('xmlns=') ? s : s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      const vb = out.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
      if (vb && !out.includes('data-export-bg="1"')) {
        const bgRect = `<rect data-export-bg="1" x="0" y="0" width="${vb[1]}" height="${vb[2]}" fill="#FFFFFF"/>`;
        out = out.replace(/(<svg[^>]*>)/, `$1${bgRect}`);
      }
      return out;
    }

    const svgEl = containerOrSvg.tagName && containerOrSvg.tagName.toLowerCase() === 'svg'
      ? containerOrSvg
      : (typeof containerOrSvg.querySelector === 'function' ? containerOrSvg.querySelector('svg') : null);
    if (!svgEl) return '';

    const clone = svgEl.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    const vb = String(clone.getAttribute('viewBox') || '').trim().split(/\s+/);
    const w = vb.length === 4 ? vb[2] : '800';
    const h = vb.length === 4 ? vb[3] : '460';
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);
    clone.style.fontFamily = FONT_FAMILY;

    // 插入纯白底块，脱离暗色/灰底网页独立打开仍保持极佳可读性
    const doc = clone.ownerDocument;
    if (doc && typeof doc.createElementNS === 'function') {
      const bg = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg.setAttribute('data-export-bg', '1');
      bg.setAttribute('x', '0');
      bg.setAttribute('y', '0');
      bg.setAttribute('width', w);
      bg.setAttribute('height', h);
      bg.setAttribute('fill', '#FFFFFF');
      clone.insertBefore(bg, clone.firstChild);
    }

    if (typeof XMLSerializer !== 'undefined') {
      return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + (clone.outerHTML || '');
  }

  function exportSvg(containerOrSvg, filename) {
    const svgStr = serializeSvgForExport(containerOrSvg);
    if (!svgStr) return '';
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (filename || 'scholar-bibliometrics').replace(/\.svg$/i, '') + '.svg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return svgStr;
  }

  return {
    PALETTE: PALETTE,
    PALETTE_SOFT: PALETTE_SOFT,
    COLORS: COLORS,
    BIBLIO_SYNONYMS: BIBLIO_SYNONYMS,
    analyze: analyze,
    renderCallonStrategic: renderCallonStrategic,
    renderCowordNetwork: renderCowordNetwork,
    renderThematicTimezone: renderThematicTimezone,
    renderBilingualButterfly: renderBilingualButterfly,
    renderCoauthorNetwork: renderCoauthorNetwork,
    renderCollaboratorTrajectory: renderCollaboratorTrajectory,
    renderCreditAllocation: renderCreditAllocation,
    renderThreeFieldSankey: renderThreeFieldSankey,
    renderTopicTierHeatmap: renderTopicTierHeatmap,
    renderAcademicSynergy: renderAcademicSynergy,
    serializeSvgForExport: serializeSvgForExport,
    exportSvg: exportSvg
  };
});
