/* Scholar Studio · 投稿追踪私密分析与数据处理引擎（纯前端零外部依赖）
 * 严格遵循双库隔离规范：本模块仅提供通用数据结构、统计、SVG 渲染与序列化逻辑，
 * 不包含任何硬编码个人投稿数据。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.ScholarSubmissions = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ==================== 1. 常量与护眼配色 ====================
  const STATUS_OPTIONS = ['审稿中', '返修中', '录用', '退稿', '撤稿'];
  const TIER_PRESETS = [
    '1区', '2区', 'C+', 'C',
    '1类会议', '2类会议', '3类会议', '会议', '普通会议',
    '普', 'Correspondence'
  ];
  const STAGE_PRESETS = [
    '审稿中', '复审返修', '修改录用', '直接录用',
    '初审退稿', '外审退稿', '复审退稿', '外审修改后退稿', '撤稿'
  ];

  const STATUS_COLORS = {
    '审稿中': '#2E6DA4',
    '返修中': '#C88A2E',
    '录用': '#2F8578',
    '退稿': '#C65D4F',
    '撤稿': '#64748B'
  };
  const STATUS_SOFT = {
    '审稿中': '#EDF5FB',
    '返修中': '#FDF5E7',
    '录用': '#EAF6F3',
    '退稿': '#FCEFEE',
    '撤稿': '#F1F5F9'
  };
  const COLORS = {
    fg: '#273240',
    fgSecondary: '#3C4B5E',
    muted: '#4A5A6E',
    neutral: '#64748B',
    axis: '#CBD5E1',
    grid: '#E2E8F0',
    border: '#E6ECF2',
    bgSoft: '#F6F8FB',
    surface: '#FFFFFF',
    primary: '#2E6DA4'
  };
  const FONT_FAMILY = "'Inter', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";

  // ==================== 2. 日期与文本归一化工具 ====================
  function getLocalTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function normalizeDateStr(val) {
    if (val == null || val === '') return '';
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      const y = val.getUTCFullYear();
      const m = String(val.getUTCMonth() + 1).padStart(2, '0');
      const d = String(val.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const s = String(val).trim();
    if (!s) return '';
    // 支持 YYYY-MM-DD / YYYY/M/D / YYYY.M.D / YYYY年M月D日
    const m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
    if (m) {
      const y = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10);
      const da = parseInt(m[3], 10);
      if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
        const dt = new Date(Date.UTC(y, mo - 1, da));
        if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === da) {
          return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
        }
      }
    }
    return '';
  }

  function parseUtcDayMs(dateStr) {
    const norm = normalizeDateStr(dateStr);
    if (!norm) return null;
    const parts = norm.split('-');
    const ms = Date.UTC(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    return Number.isFinite(ms) ? ms : null;
  }

  function isActiveStatus(status) {
    return status === '审稿中' || status === '返修中';
  }

  function calcDurationDays(item, todayStr) {
    if (!item || typeof item !== 'object') return null;
    const startMs = parseUtcDayMs(item.submitted_at);
    if (startMs == null) return null;

    const decidedMs = parseUtcDayMs(item.decided_at);
    if (decidedMs != null) {
      return Math.max(0, Math.round((decidedMs - startMs) / 86400000));
    }

    if (isActiveStatus(item.status)) {
      const endMs = parseUtcDayMs(todayStr || getLocalTodayStr());
      if (endMs == null) return null;
      return Math.max(0, Math.round((endMs - startMs) / 86400000));
    }

    return null;
  }

  function normalizeTitleKey(title) {
    if (title == null) return '';
    let s = String(title).trim();
    if (!s) return '';
    // 全角 ASCII 转半角
    s = s.replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
    s = s.replace(/\u3000/g, ' ');
    // 统一中英文标点与引号、破折号、书名号
    s = s
      .replace(/[：]/g, ':')
      .replace(/[，、]/g, ',')
      .replace(/[；]/g, ';')
      .replace(/[？]/g, '?')
      .replace(/[！]/g, '!')
      .replace(/[（]/g, '(')
      .replace(/[）]/g, ')')
      .replace(/[“”‘’'"`]/g, '"')
      .replace(/[《》<>]/g, '')
      .replace(/[—–―−]+/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/\s*([:,;?!()-])\s*/g, '$1')
      .replace(/^[\s"'.,;:?!-]+|[\s"'.,;:?!-]+$/g, '')
      .toLowerCase();
    return s;
  }

  function inferStatusFromStage(stage, statusRaw) {
    const st = String(statusRaw || '').trim();
    if (STATUS_OPTIONS.includes(st)) return st;
    if (/录用|接受|accept/i.test(st)) return '录用';
    if (/退稿|拒稿|reject/i.test(st)) return '退稿';
    if (/撤稿|withdraw/i.test(st)) return '撤稿';
    if (/返修|修改|revis/i.test(st)) return '返修中';
    if (/审稿|在审|外审|review|submit/i.test(st)) return '审稿中';

    const sg = String(stage || '').trim();
    if (/录用|接受|accept/i.test(sg)) return '录用';
    if (/退稿|拒稿|reject/i.test(sg)) return '退稿';
    if (/撤稿|withdraw/i.test(sg)) return '撤稿';
    if (/返修|大修|小修|revis/i.test(sg)) return '返修中';
    return '审稿中';
  }

  function generateSubmissionId(submittedAt, existingList) {
    const datePart = normalizeDateStr(submittedAt) || getLocalTodayStr();
    const prefix = `sub-${datePart}-`;
    const used = new Set();
    if (Array.isArray(existingList)) {
      existingList.forEach(item => {
        if (item && item.id) used.add(String(item.id));
      });
    }
    let seq = 1;
    while (used.has(`${prefix}${String(seq).padStart(3, '0')}`)) {
      seq++;
    }
    return `${prefix}${String(seq).padStart(3, '0')}`;
  }

  function normalizeRecord(raw, idx) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const title = String(src.title || '').trim();
    const submittedAt = normalizeDateStr(src.submitted_at);
    const venue = String(src.venue || '').trim();
    const tier = String(src.tier || '').trim();
    const stage = String(src.stage || '').trim();
    const status = inferStatusFromStage(stage, src.status);
    const finalStage = stage || (status === '返修中' ? '复审返修' : status);
    const decidedAt = isActiveStatus(status) ? normalizeDateStr(src.decided_at) : normalizeDateStr(src.decided_at);

    let authorCount = '';
    if (src.author_count !== '' && src.author_count != null) {
      const parsed = parseInt(String(src.author_count).trim(), 10);
      if (Number.isFinite(parsed) && parsed > 0) authorCount = parsed;
    }

    const notes = String(src.notes == null ? '' : src.notes).trim();
    const updatedAt = normalizeDateStr(src.updated_at) || getLocalTodayStr();
    let id = String(src.id || '').trim();
    if (!id) {
      const datePart = submittedAt || getLocalTodayStr();
      const seq = Number.isFinite(idx) ? idx + 1 : 1;
      id = `sub-${datePart}-${String(seq).padStart(3, '0')}`;
    }

    return {
      id: id,
      title: title,
      submitted_at: submittedAt,
      venue: venue,
      tier: tier,
      stage: finalStage,
      status: status,
      decided_at: decidedAt,
      author_count: authorCount,
      notes: notes,
      updated_at: updatedAt
    };
  }

  // ==================== 3. 计量统计、稿件串联与期刊情报 ====================
  function calcMean(nums) {
    if (!nums.length) return null;
    const sum = nums.reduce((a, b) => a + b, 0);
    return Math.round((sum / nums.length) * 10) / 10;
  }

  function calcMedian(nums) {
    if (!nums.length) return null;
    const sorted = nums.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const val = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    return Math.round(val * 10) / 10;
  }

  function groupByManuscript(list, todayStr) {
    const safeList = Array.isArray(list) ? list : [];
    const refToday = normalizeDateStr(todayStr) || getLocalTodayStr();
    const map = new Map();

    safeList.forEach((rawItem, idx) => {
      const item = normalizeRecord(rawItem, idx);
      const key = normalizeTitleKey(item.title) || `__id:${item.id}`;
      if (!map.has(key)) {
        map.set(key, { key: key, title: item.title || '(未命名稿件)', attempts: [] });
      }
      const grp = map.get(key);
      if (item.title && (!grp.title || item.title.length >= grp.title.length)) {
        grp.title = item.title;
      }
      grp.attempts.push(Object.assign({}, item, {
        durationDays: calcDurationDays(item, refToday)
      }));
    });

    const groups = Array.from(map.values()).map(g => {
      // 按投稿时间升序串联投递历程
      g.attempts.sort((a, b) => {
        const da = a.submitted_at || '9999-99-99';
        const db = b.submitted_at || '9999-99-99';
        if (da !== db) return da.localeCompare(db);
        return String(a.id).localeCompare(String(b.id));
      });

      const first = g.attempts[0];
      const latest = g.attempts[g.attempts.length - 1];
      const hasActive = g.attempts.some(a => isActiveStatus(a.status));
      const acceptedAttempt = g.attempts.find(a => a.status === '录用') || null;
      const isAccepted = Boolean(acceptedAttempt);

      // 计算从首次投稿到最终结果（或今天）的总历时
      const firstMs = parseUtcDayMs(first.submitted_at);
      let endMs = null;
      if (acceptedAttempt && parseUtcDayMs(acceptedAttempt.decided_at) != null) {
        endMs = parseUtcDayMs(acceptedAttempt.decided_at);
      } else if (hasActive) {
        endMs = parseUtcDayMs(refToday);
      } else {
        const decidedList = g.attempts.map(a => parseUtcDayMs(a.decided_at)).filter(v => v != null);
        if (decidedList.length) endMs = Math.max(...decidedList);
      }
      const totalSpanDays = (firstMs != null && endMs != null)
        ? Math.max(0, Math.round((endMs - firstMs) / 86400000))
        : null;

      return {
        key: g.key,
        title: g.title,
        attempts: g.attempts,
        totalAttempts: g.attempts.length,
        latestStatus: latest.status,
        latestStage: latest.stage,
        latestVenue: latest.venue,
        latestTier: latest.tier,
        latestSubmittedAt: latest.submitted_at,
        firstSubmittedAt: first.submitted_at,
        hasActive: hasActive,
        isAccepted: isAccepted,
        acceptedVenue: acceptedAttempt ? acceptedAttempt.venue : '',
        totalSpanDays: totalSpanDays
      };
    });

    // 在审/返修置顶，其次按最近投稿日期降序
    groups.sort((a, b) => {
      if (a.hasActive !== b.hasActive) return a.hasActive ? -1 : 1;
      const da = a.latestSubmittedAt || '';
      const db = b.latestSubmittedAt || '';
      if (da !== db) return db.localeCompare(da);
      return a.title.localeCompare(b.title);
    });

    return groups;
  }

  function computeMetrics(list, todayStr) {
    const safeList = Array.isArray(list) ? list : [];
    const refToday = normalizeDateStr(todayStr) || getLocalTodayStr();
    const normList = safeList.map((r, i) => normalizeRecord(r, i));

    let inReviewCount = 0;
    let revisionCount = 0;
    let acceptedCount = 0;
    let rejectedCount = 0;
    let withdrawnCount = 0;
    const acceptDays = [];
    const rejectDays = [];
    const activeDays = [];

    normList.forEach(item => {
      const dur = calcDurationDays(item, refToday);
      if (item.status === '审稿中') {
        inReviewCount++;
        if (dur != null) activeDays.push(dur);
      } else if (item.status === '返修中') {
        revisionCount++;
        if (dur != null) activeDays.push(dur);
      } else if (item.status === '录用') {
        acceptedCount++;
        if (dur != null) acceptDays.push(dur);
      } else if (item.status === '退稿') {
        rejectedCount++;
        if (dur != null) rejectDays.push(dur);
      } else if (item.status === '撤稿') {
        withdrawnCount++;
      }
    });

    const total = normList.length;
    const activeCount = inReviewCount + revisionCount;
    const decidedCount = acceptedCount + rejectedCount;
    const acceptanceRate = decidedCount > 0 ? acceptedCount / decidedCount : 0;

    const groups = groupByManuscript(normList, refToday);
    const manuscriptCount = groups.length;
    const manuscriptAcceptCount = groups.filter(g => g.isAccepted).length;
    // 已终结（已录用，或非在审且有录用/退稿记录）独立稿件数，避免刚投出的在审稿件拉低最终录用率
    const decidedManuscriptCount = groups.filter(g =>
      g.isAccepted || (!g.hasActive && g.attempts.some(a => a.status === '退稿'))
    ).length;
    const manuscriptAcceptRate = decidedManuscriptCount > 0 ? manuscriptAcceptCount / decidedManuscriptCount : 0;

    return {
      total: total,
      manuscriptCount: manuscriptCount,
      activeCount: activeCount,
      inReviewCount: inReviewCount,
      revisionCount: revisionCount,
      acceptedCount: acceptedCount,
      rejectedCount: rejectedCount,
      withdrawnCount: withdrawnCount,
      decidedCount: decidedCount,
      acceptanceRate: acceptanceRate,
      manuscriptAcceptCount: manuscriptAcceptCount,
      decidedManuscriptCount: decidedManuscriptCount,
      manuscriptAcceptRate: manuscriptAcceptRate,
      avgAcceptDays: calcMean(acceptDays),
      medianAcceptDays: calcMedian(acceptDays),
      avgRejectDays: calcMean(rejectDays),
      medianRejectDays: calcMedian(rejectDays),
      longestActiveDays: activeDays.length ? Math.max(...activeDays) : null
    };
  }

  function buildVenueIntelligence(list, todayStr) {
    const safeList = Array.isArray(list) ? list : [];
    const refToday = normalizeDateStr(todayStr) || getLocalTodayStr();
    const map = new Map();

    safeList.forEach((rawItem, idx) => {
      const item = normalizeRecord(rawItem, idx);
      const venue = item.venue || '(未填期刊/会议)';
      if (!map.has(venue)) {
        map.set(venue, {
          venue: venue,
          tierVotes: new Map(),
          total: 0,
          accepted: 0,
          rejected: 0,
          active: 0,
          withdrawn: 0,
          acceptDays: [],
          rejectDays: [],
          decidedDays: [],
          stageCounts: {},
          notesSet: new Set(),
          notesList: [],
          lastSubmittedAt: ''
        });
      }
      const v = map.get(venue);
      v.total++;
      if (item.tier) v.tierVotes.set(item.tier, (v.tierVotes.get(item.tier) || 0) + 1);
      if (item.submitted_at && item.submitted_at > v.lastSubmittedAt) {
        v.lastSubmittedAt = item.submitted_at;
      }

      const dur = calcDurationDays(item, refToday);
      if (item.status === '录用') {
        v.accepted++;
        if (dur != null) { v.acceptDays.push(dur); v.decidedDays.push(dur); }
      } else if (item.status === '退稿') {
        v.rejected++;
        if (dur != null) { v.rejectDays.push(dur); v.decidedDays.push(dur); }
      } else if (isActiveStatus(item.status)) {
        v.active++;
      } else if (item.status === '撤稿') {
        v.withdrawn++;
      }

      if (item.stage) {
        v.stageCounts[item.stage] = (v.stageCounts[item.stage] || 0) + 1;
      }
      if (item.notes && !v.notesSet.has(item.notes)) {
        v.notesSet.add(item.notes);
        v.notesList.push(item.notes);
      }
    });

    return Array.from(map.values()).map(v => {
      const topTier = Array.from(v.tierVotes.entries()).sort((a, b) => b[1] - a[1])[0];
      const decidedCount = v.accepted + v.rejected;
      return {
        venue: v.venue,
        tier: topTier ? topTier[0] : '',
        total: v.total,
        accepted: v.accepted,
        rejected: v.rejected,
        active: v.active,
        withdrawn: v.withdrawn,
        decidedCount: decidedCount,
        acceptRate: decidedCount > 0 ? v.accepted / decidedCount : null,
        avgAcceptDays: calcMean(v.acceptDays),
        avgRejectDays: calcMean(v.rejectDays),
        avgDecidedDays: calcMean(v.decidedDays),
        stageCounts: v.stageCounts,
        notesList: v.notesList,
        lastSubmittedAt: v.lastSubmittedAt
      };
    }).sort((a, b) => b.total - a.total || (b.lastSubmittedAt || '').localeCompare(a.lastSubmittedAt || '') || a.venue.localeCompare(b.venue));
  }

  // ==================== 4. 轻量护眼高清 SVG 概览图（全站统一标准图 920×440，字号 13–15px） ====================
  function escXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmt1(v) {
    return Number.isFinite(v) ? Number(v).toFixed(1) : '0';
  }

  function truncateStr(str, maxLen) {
    const s = String(str == null ? '' : str);
    if (s.length <= maxLen) return s;
    return s.slice(0, Math.max(1, maxLen - 1)) + '…';
  }

  function buildSubmissionsSummary(list, todayStr) {
    const safeList = Array.isArray(list) ? list : [];
    const refToday = normalizeDateStr(todayStr) || getLocalTodayStr();
    if (!safeList.length) {
      return {
        headline: '尚未载入个人投稿记录',
        summary: '当前私密投稿库为空。导入已有 YAML/CSV 或新增第一条投稿后，这里会自动总结在审进度、录用命中率与审稿周期画像。',
        highlights: ['支持 YAML / CSV 导入', '双库物理隔离']
      };
    }

    const normList = safeList.map((r, i) => normalizeRecord(r, i));
    const m = computeMetrics(normList, refToday);
    const venues = buildVenueIntelligence(normList, refToday);

    // 找等待最久的在审/返修稿件
    const activeItems = normList
      .filter(r => isActiveStatus(r.status))
      .map(r => Object.assign({}, r, { dur: calcDurationDays(r, refToday) }))
      .sort((a, b) => (b.dur == null ? -1 : b.dur) - (a.dur == null ? -1 : a.dur));
    const longest = activeItems[0] || null;

    let activeText = '当前暂无在审或返修稿件。';
    if (m.activeCount > 0) {
      const waitDetail = longest
        ? `，其中等待最久的是《${truncateStr(longest.title || '未命名稿件', 18)}》（投向${longest.venue || '待定刊物'}，已等待 ${longest.dur != null ? longest.dur : 0} 天）`
        : '';
      activeText = `当前共有 ${m.activeCount} 篇推进中（${m.inReviewCount} 篇审稿中、${m.revisionCount} 篇返修中）${waitDetail}。`;
    }

    const rateText = m.decidedCount > 0
      ? `单次投递录用率为 ${Math.round(m.acceptanceRate * 100)}%（${m.acceptedCount}/${m.decidedCount}），已结案独立稿件最终命中率达 ${Math.round(m.manuscriptAcceptRate * 100)}%（${m.manuscriptAcceptCount}/${m.decidedManuscriptCount}）。`
      : '目前尚无已结案的录用/退稿样本，待结果回填后自动核算录用率。';

    const cycleParts = [];
    if (m.avgAcceptDays != null) cycleParts.push(`录用平均耗时 ${Math.round(m.avgAcceptDays)} 天（中位 ${Math.round(m.medianAcceptDays)} 天）`);
    if (m.avgRejectDays != null) cycleParts.push(`退稿平均耗时 ${Math.round(m.avgRejectDays)} 天`);
    const cycleText = cycleParts.length ? cycleParts.join('，') + '。' : '';

    const topVenue = venues[0];
    const bestHitVenue = venues
      .filter(v => v.decidedCount >= 2 && v.accepted > 0)
      .sort((a, b) => (b.acceptRate - a.acceptRate) || (b.accepted - a.accepted))[0];
    let venueText = '';
    if (topVenue) {
      venueText = `个人投递最多的是「${topVenue.venue}」（${topVenue.total} 次）`;
      if (bestHitVenue && bestHitVenue.venue !== topVenue.venue) {
        venueText += `，命中表现最佳的是「${bestHitVenue.venue}」（录用 ${bestHitVenue.accepted}/${bestHitVenue.decidedCount} 次）`;
      }
      venueText += '。';
    }

    return {
      headline: `私密投稿库总览（共 ${m.total} 次投递 · ${m.manuscriptCount} 篇独立稿件）`,
      summary: `${activeText}${rateText}${cycleText}${venueText}`,
      highlights: [
        `推进中 ${m.activeCount} 篇`,
        m.decidedManuscriptCount > 0 ? `稿件命中率 ${Math.round(m.manuscriptAcceptRate * 100)}%` : `独立稿件 ${m.manuscriptCount} 篇`,
        m.avgAcceptDays != null ? `录用均时 ${Math.round(m.avgAcceptDays)} 天` : `累计投递 ${m.total} 次`
      ]
    };
  }

  function renderSubmissionOverviewSvg(list, todayStr) {
    const W = 920, H = 440;
    const safeList = Array.isArray(list) ? list : [];
    const refToday = normalizeDateStr(todayStr) || getLocalTodayStr();
    if (!safeList.length) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
        <rect x="0" y="0" width="${W}" height="${H}" rx="12" fill="${COLORS.bgSoft}"/>
        <text x="${W / 2}" y="${H / 2}" text-anchor="middle" dominant-baseline="middle" fill="${COLORS.muted}" font-size="14.5">暂无投稿记录，导入或新增第一条投稿后自动生成周期与转化统计图</text>
      </svg>`;
    }

    const normList = safeList.map((r, i) => normalizeRecord(r, i));
    const m = computeMetrics(normList, refToday);
    const topH = 250;

    // 左上卡（0..448）：投稿结果分布
    const rows = [
      { label: '录用', count: m.acceptedCount, color: STATUS_COLORS['录用'] },
      { label: '审稿中', count: m.inReviewCount, color: STATUS_COLORS['审稿中'] },
      { label: '返修中', count: m.revisionCount, color: STATUS_COLORS['返修中'] },
      { label: '退稿', count: m.rejectedCount, color: STATUS_COLORS['退稿'] },
      { label: '撤稿', count: m.withdrawnCount, color: STATUS_COLORS['撤稿'] }
    ];
    const maxCnt = Math.max(1, ...rows.map(r => r.count));
    const leftBars = rows.map((r, i) => {
      const y = 62 + i * 35;
      const bw = (r.count / maxCnt) * 234;
      const pct = m.total > 0 ? Math.round((r.count / m.total) * 100) : 0;
      return `<g data-tip-title="${escXml(r.label)}" data-tip-lines="${escXml(`投递次数：${r.count} 次（占全部 ${pct}%）`)}">
        <text x="74" y="${y + 15}" text-anchor="end" fill="${COLORS.fg}" font-size="13.5" font-weight="600">${escXml(r.label)}</text>
        <rect x="86" y="${y + 1}" width="234" height="20" rx="5" fill="${COLORS.bgSoft}"/>
        ${bw > 0 ? `<rect x="86" y="${y + 1}" width="${fmt1(Math.max(5, bw))}" height="20" rx="5" fill="${r.color}" fill-opacity="0.88"/>` : ''}
        <text x="330" y="${y + 15.5}" fill="${COLORS.fgSecondary}" font-size="13" font-weight="600">${r.count} 次 (${pct}%)</text>
      </g>`;
    }).join('');

    // 右上卡（464..920）：录用 vs 退稿审稿周期箱线图
    const acceptDurs = normList.filter(r => r.status === '录用').map(r => calcDurationDays(r, refToday)).filter(v => v != null).sort((a, b) => a - b);
    const rejectDurs = normList.filter(r => r.status === '退稿').map(r => calcDurationDays(r, refToday)).filter(v => v != null).sort((a, b) => a - b);
    const activeDurs = normList.filter(r => isActiveStatus(r.status)).map(r => calcDurationDays(r, refToday)).filter(v => v != null).sort((a, b) => a - b);

    const allDurs = acceptDurs.concat(rejectDurs, activeDurs);
    const maxDay = Math.max(30, ...(allDurs.length ? allDurs : [60]));
    const axisMax = Math.ceil(maxDay / 30) * 30;
    const rx0 = 544, rx1 = 892, rPlotW = rx1 - rx0;
    const sx = d => rx0 + (Math.min(axisMax, Math.max(0, d)) / axisMax) * rPlotW;

    const tickCount = 4;
    const xTicks = [];
    for (let i = 0; i <= tickCount; i++) {
      const val = Math.round((axisMax * i) / tickCount);
      const tx = sx(val);
      xTicks.push(`<line x1="${fmt1(tx)}" y1="60" x2="${fmt1(tx)}" y2="206" stroke="${COLORS.grid}" stroke-width="1" stroke-dasharray="4 4"/>
        <text x="${fmt1(tx)}" y="228" text-anchor="middle" fill="${COLORS.muted}" font-size="13">${val}天</text>`);
    }

    function quantile(sorted, q) {
      if (!sorted.length) return null;
      const pos = (sorted.length - 1) * q;
      const lo = Math.floor(pos), hi = Math.ceil(pos);
      return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
    }

    const boxRows = [
      { label: '录用', durs: acceptDurs, color: STATUS_COLORS['录用'], soft: STATUS_SOFT['录用'], y: 98 },
      { label: '退稿', durs: rejectDurs, color: STATUS_COLORS['退稿'], soft: STATUS_SOFT['退稿'], y: 164 }
    ];

    const boxSvg = boxRows.map(br => {
      if (!br.durs.length) {
        return `<text x="${rx0 - 12}" y="${br.y + 4.5}" text-anchor="end" fill="${COLORS.fg}" font-size="13.5" font-weight="600">${br.label}</text>
          <text x="${(rx0 + rx1) / 2}" y="${br.y + 4.5}" text-anchor="middle" fill="${COLORS.muted}" font-size="13">暂无带完整日期的${br.label}样本</text>`;
      }
      const mn = br.durs[0];
      const mx = br.durs[br.durs.length - 1];
      const q1 = quantile(br.durs, 0.25);
      const med = quantile(br.durs, 0.5);
      const q3 = quantile(br.durs, 0.75);
      const mean = calcMean(br.durs);
      const tipLines = [
        `样本数：${br.durs.length} 条`,
        `均值：${fmt1(mean)} 天 · 中位：${fmt1(med)} 天`,
        `区间：最短 ${mn} 天 ～ 最长 ${mx} 天（IQR ${Math.round(q1)}–${Math.round(q3)} 天）`
      ];
      const xMin = sx(mn), xMax = sx(mx), xQ1 = sx(q1), xQ3 = sx(q3), xMed = sx(med), xMean = sx(mean);
      const lblX = Math.max(rx0 + 70, Math.min(rx1 - 70, xMean));
      return `<g data-tip-title="${escXml(`${br.label}审稿周期分布`)}" data-tip-lines="${escXml(tipLines.join('|'))}">
        <text x="${rx0 - 12}" y="${br.y + 4.5}" text-anchor="end" fill="${COLORS.fg}" font-size="13.5" font-weight="600">${br.label}</text>
        <line x1="${fmt1(xMin)}" y1="${br.y}" x2="${fmt1(xMax)}" y2="${br.y}" stroke="${br.color}" stroke-width="2" stroke-opacity="0.65"/>
        <line x1="${fmt1(xMin)}" y1="${br.y - 8}" x2="${fmt1(xMin)}" y2="${br.y + 8}" stroke="${br.color}" stroke-width="2"/>
        <line x1="${fmt1(xMax)}" y1="${br.y - 8}" x2="${fmt1(xMax)}" y2="${br.y + 8}" stroke="${br.color}" stroke-width="2"/>
        <rect x="${fmt1(xQ1)}" y="${br.y - 12}" width="${fmt1(Math.max(4, xQ3 - xQ1))}" height="24" rx="4" fill="${br.soft}" stroke="${br.color}" stroke-width="1.8"/>
        <line x1="${fmt1(xMed)}" y1="${br.y - 13}" x2="${fmt1(xMed)}" y2="${br.y + 13}" stroke="${br.color}" stroke-width="2.6"/>
        <circle cx="${fmt1(xMean)}" cy="${br.y}" r="5" fill="${br.color}" stroke="#FFFFFF" stroke-width="1.8"/>
        <text x="${fmt1(lblX)}" y="${br.y - 18}" text-anchor="middle" fill="${COLORS.fgSecondary}" font-size="13" font-weight="600">均 ${Math.round(mean)}天 / 中位 ${Math.round(med)}天</text>
      </g>`;
    }).join('');

    const activeLine = m.longestActiveDays != null
      ? `<g data-tip-title="当前最长在审耗时" data-tip-lines="${escXml(`当前最长在审/返修已等待 ${m.longestActiveDays} 天`)}">
          <line x1="${fmt1(sx(m.longestActiveDays))}" y1="60" x2="${fmt1(sx(m.longestActiveDays))}" y2="206" stroke="${STATUS_COLORS['审稿中']}" stroke-width="1.8" stroke-dasharray="5 3"/>
          <text x="${fmt1(Math.min(rx1 - 4, sx(m.longestActiveDays) + 6))}" y="74" text-anchor="${sx(m.longestActiveDays) > rx1 - 115 ? 'end' : 'start'}" fill="${STATUS_COLORS['审稿中']}" font-size="13" font-weight="600">最长在审 ${m.longestActiveDays}天</text>
        </g>`
      : '';

    // 下半区（Y: 266..440）：高频投递期刊/会议命中概览（Top 6 两列排布）
    const topVenues = buildVenueIntelligence(normList, refToday).slice(0, 6);
    const maxV = Math.max(1, ...topVenues.map(v => v.total));
    const venueRowsSvg = topVenues.map((v, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const baseX = col === 0 ? 18 : 472;
      const y = 314 + row * 38;
      const barStart = baseX + 166;
      const barMaxW = 194;
      const wAcc = (v.accepted / maxV) * barMaxW;
      const wAct = (v.active / maxV) * barMaxW;
      const wRej = (v.rejected / maxV) * barMaxW;
      const wWth = (v.withdrawn / maxV) * barMaxW;
      const tipLines = [
        `累计投递：${v.total} 次（录用 ${v.accepted} · 退稿 ${v.rejected} · 在审 ${v.active}${v.withdrawn ? ` · 撤稿 ${v.withdrawn}` : ''}）`,
        v.acceptRate != null ? `录用率：${Math.round(v.acceptRate * 100)}%` : '暂无已决样本'
      ];
      return `<g data-tip-title="${escXml(v.venue)}" data-tip-lines="${escXml(tipLines.join('|'))}">
        <text x="${barStart - 10}" y="${y + 15}" text-anchor="end" fill="${COLORS.fg}" font-size="13" font-weight="500">${escXml(truncateStr(v.venue, 11))}</text>
        <rect x="${barStart}" y="${y + 2}" width="${barMaxW}" height="18" rx="4" fill="${COLORS.bgSoft}"/>
        ${wAcc > 0 ? `<rect x="${barStart}" y="${y + 2}" width="${fmt1(wAcc)}" height="18" rx="3" fill="${STATUS_COLORS['录用']}" fill-opacity="0.88"/>` : ''}
        ${wAct > 0 ? `<rect x="${fmt1(barStart + wAcc)}" y="${y + 2}" width="${fmt1(wAct)}" height="18" rx="3" fill="${STATUS_COLORS['审稿中']}" fill-opacity="0.88"/>` : ''}
        ${wRej > 0 ? `<rect x="${fmt1(barStart + wAcc + wAct)}" y="${y + 2}" width="${fmt1(wRej)}" height="18" rx="3" fill="${STATUS_COLORS['退稿']}" fill-opacity="0.84"/>` : ''}
        ${wWth > 0 ? `<rect x="${fmt1(barStart + wAcc + wAct + wRej)}" y="${y + 2}" width="${fmt1(wWth)}" height="18" rx="3" fill="${STATUS_COLORS['撤稿']}" fill-opacity="0.8"/>` : ''}
        <text x="${barStart + barMaxW + 10}" y="${y + 15}" fill="${COLORS.muted}" font-size="13" font-weight="600">${v.accepted}/${v.total}</text>
      </g>`;
    }).join('');

    const acceptPctTxt = m.decidedCount > 0 ? `${Math.round(m.acceptanceRate * 100)}%` : '—';
    const msPctTxt = m.decidedManuscriptCount > 0 ? `${Math.round(m.manuscriptAcceptRate * 100)}%` : '—';

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;font-family:${FONT_FAMILY};">
      <rect x="0" y="0" width="448" height="${topH}" rx="12" fill="#FFFFFF" stroke="${COLORS.border}" stroke-width="1"/>
      <text x="18" y="30" fill="${COLORS.fg}" font-size="15" font-weight="600">投稿结果分布与转化概览</text>
      <text x="430" y="30" text-anchor="end" fill="${COLORS.muted}" font-size="13">投递录用 ${acceptPctTxt} · 稿件命中 ${msPctTxt}</text>
      ${leftBars}

      <rect x="464" y="0" width="456" height="${topH}" rx="12" fill="#FFFFFF" stroke="${COLORS.border}" stroke-width="1"/>
      <text x="482" y="30" fill="${COLORS.fg}" font-size="15" font-weight="600">录用 vs 退稿审稿周期对比</text>
      <text x="902" y="30" text-anchor="end" fill="${COLORS.muted}" font-size="13">箱体=四分位 · 圆点=均值</text>
      ${xTicks.join('')}
      <line x1="${rx0}" y1="206" x2="${rx1}" y2="206" stroke="${COLORS.axis}" stroke-width="1.2"/>
      ${boxSvg}
      ${activeLine}

      <rect x="0" y="266" width="${W}" height="174" rx="12" fill="#FFFFFF" stroke="${COLORS.border}" stroke-width="1"/>
      <text x="18" y="294" fill="${COLORS.fg}" font-size="15" font-weight="600">高频投递期刊 / 会议命中概览（Top 6）</text>
      <g transform="translate(560, 290)">
        <rect x="0" y="-10" width="11" height="11" rx="2" fill="${STATUS_COLORS['录用']}"/>
        <text x="16" y="0" fill="${COLORS.muted}" font-size="13">录用</text>
        <rect x="64" y="-10" width="11" height="11" rx="2" fill="${STATUS_COLORS['审稿中']}"/>
        <text x="80" y="0" fill="${COLORS.muted}" font-size="13">在审/返修</text>
        <rect x="162" y="-10" width="11" height="11" rx="2" fill="${STATUS_COLORS['退稿']}"/>
        <text x="178" y="0" fill="${COLORS.muted}" font-size="13">退稿</text>
        <text x="228" y="0" fill="${COLORS.muted}" font-size="13">（右标：录用/总投）</text>
      </g>
      ${venueRowsSvg}
    </svg>`;
  }

  // ==================== 5. CSV / YAML 解析、合并与序列化 ====================
  function parseCsvRows(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const len = text.length;

    for (let i = 0; i < len; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < len && text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field);
          field = '';
        } else if (ch === '\r') {
          if (i + 1 < len && text[i + 1] === '\n') i++;
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
        } else if (ch === '\n') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(r => r.some(cell => String(cell || '').trim() !== ''));
  }

  function mapCsvHeader(rawHeader) {
    const h = String(rawHeader || '').trim().toLowerCase().replace(/\s+/g, '');
    if (['id', '编号', '记录id'].includes(h)) return 'id';
    if (['title', '题名', '题目', '论文题目', '论文标题', '稿件名称', '稿件题名', '文章标题', '名称'].includes(h)) return 'title';
    if (['submitted_at', '投稿时间', '投稿日期', '投递日期', '提交日期', '初投日期', 'date'].includes(h)) return 'submitted_at';
    if (['venue', '期刊', '会议', '期刊/会议', '投稿期刊', '目标期刊', '刊物', '期刊名称', '目标刊物'].includes(h)) return 'venue';
    if (['tier', '等级', '级别', '分区', '期刊等级', '收录级别', '期刊级别'].includes(h)) return 'tier';
    if (['stage', '审稿阶段', '阶段', '进展', '当前阶段', '结果明细', '细分状态', '审稿进展'].includes(h)) return 'stage';
    if (['status', '状态', '结果', '结果状态', '投稿状态', '审稿结果'].includes(h)) return 'status';
    if (['decided_at', '结果日期', '反馈日期', '决定日期', '录用/退稿日期', '结束日期', '审稿结束日期', '结果时间'].includes(h)) return 'decided_at';
    if (['author_count', '作者数', '作者人数', '总作者数', '作者'].includes(h)) return 'author_count';
    if (['notes', '备注', '审稿意见', '说明', '记录', '经验备注'].includes(h)) return 'notes';
    if (['updated_at', '更新时间', '更新日期'].includes(h)) return 'updated_at';
    return '';
  }

  // 轻量 YAML 列表回退解析（当调用方未传 js-yaml 时仍能稳健解析标准 submissions.yml）
  function fallbackParseYamlList(text) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const items = [];
    let current = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || /^\s*#/.test(line)) continue;
      const itemStart = line.match(/^\s*-\s+([A-Za-z0-9_]+)\s*:\s*(.*)$/);
      if (itemStart) {
        if (current) items.push(current);
        current = {};
        current[itemStart[1]] = unquoteYamlVal(itemStart[2]);
        continue;
      }
      if (/^\s*-\s*$/.test(line)) {
        if (current) items.push(current);
        current = {};
        continue;
      }
      const kv = line.match(/^\s+([A-Za-z0-9_]+)\s*:\s*(.*)$/);
      if (kv && current) {
        current[kv[1]] = unquoteYamlVal(kv[2]);
      }
    }
    if (current) items.push(current);
    return items;
  }

  function unquoteYamlVal(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s || s === 'null' || s === '~') return '';
    if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
      try { return JSON.parse(s); } catch (_) { return s.slice(1, -1); }
    }
    if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
      return s.slice(1, -1).replace(/''/g, "'");
    }
    return s;
  }

  function parseImportedText(text, filename, yamlLib) {
    if (text == null) return [];
    const clean = String(text).replace(/^\uFEFF/, '').trim();
    if (!clean) return [];

    const fname = String(filename || '').toLowerCase();
    const isYaml = /\.ya?ml$/.test(fname) || (!/\.csv$/.test(fname) && /^\s*-\s+[a-z_]+\s*:/m.test(clean));

    let rawItems = [];
    if (isYaml) {
      const lib = yamlLib || (typeof globalThis !== 'undefined' && globalThis.jsyaml) || null;
      if (lib && typeof lib.load === 'function') {
        const parsed = lib.load(clean);
        if (Array.isArray(parsed)) rawItems = parsed;
        else if (parsed && Array.isArray(parsed.submissions)) rawItems = parsed.submissions;
      } else {
        rawItems = fallbackParseYamlList(clean);
      }
    } else {
      const rows = parseCsvRows(clean);
      if (rows.length < 2) return [];
      const headers = rows[0].map(mapCsvHeader);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const obj = {};
        headers.forEach((key, ci) => {
          if (key && r[ci] != null) obj[key] = String(r[ci]).trim();
        });
        if (obj.title || obj.venue || obj.submitted_at) {
          rawItems.push(obj);
        }
      }
    }

    const out = [];
    rawItems.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object') return;
      const rec = normalizeRecord(raw, idx);
      if (!rec.title && !rec.venue && !rec.submitted_at) return;
      if (!raw.id || out.some(x => x.id === rec.id)) {
        rec.id = generateSubmissionId(rec.submitted_at, out);
      }
      out.push(rec);
    });
    return out;
  }

  function buildDedupeKey(rec) {
    const tk = normalizeTitleKey(rec.title);
    const dt = normalizeDateStr(rec.submitted_at);
    const vn = String(rec.venue || '').trim().toLowerCase();
    return `${tk}|${dt}|${vn}`;
  }

  function mergeRecords(existing, incoming) {
    const base = (Array.isArray(existing) ? existing : []).map((r, i) => normalizeRecord(r, i));
    const inc = (Array.isArray(incoming) ? incoming : []).map((r, i) => normalizeRecord(r, i));

    const merged = base.map(r => Object.assign({}, r));
    const byId = new Map();
    const byKey = new Map();
    merged.forEach((r, idx) => {
      byId.set(r.id, idx);
      const dk = buildDedupeKey(r);
      if (r.title || r.venue) byKey.set(dk, idx);
    });

    let added = 0;
    let updated = 0;

    inc.forEach(item => {
      const dk = buildDedupeKey(item);
      let hitIdx = byId.has(item.id) ? byId.get(item.id) : (byKey.has(dk) ? byKey.get(dk) : -1);
      if (hitIdx >= 0) {
        const prev = merged[hitIdx];
        const next = Object.assign({}, prev, {
          title: item.title || prev.title,
          submitted_at: item.submitted_at || prev.submitted_at,
          venue: item.venue || prev.venue,
          tier: item.tier || prev.tier,
          stage: item.stage || prev.stage,
          status: item.status || prev.status,
          decided_at: item.decided_at !== '' ? item.decided_at : prev.decided_at,
          author_count: item.author_count !== '' ? item.author_count : prev.author_count,
          notes: item.notes || prev.notes,
          updated_at: item.updated_at || getLocalTodayStr()
        });
        merged[hitIdx] = next;
        updated++;
      } else {
        const rec = Object.assign({}, item);
        if (!rec.id || byId.has(rec.id)) {
          rec.id = generateSubmissionId(rec.submitted_at, merged);
        }
        const newIdx = merged.length;
        merged.push(rec);
        byId.set(rec.id, newIdx);
        byKey.set(dk, newIdx);
        added++;
      }
    });

    return { merged: merged, added: added, updated: updated };
  }

  function quoteYamlStr(val) {
    return JSON.stringify(String(val == null ? '' : val));
  }

  function serializeYaml(list, yamlLib) {
    const cleanList = (Array.isArray(list) ? list : []).map((r, i) => normalizeRecord(r, i));
    const lib = yamlLib || (typeof globalThis !== 'undefined' && globalThis.jsyaml) || null;
    if (lib && typeof lib.dump === 'function') {
      return lib.dump(cleanList, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false });
    }
    if (!cleanList.length) return '[]\n';
    return cleanList.map(r => {
      const lines = [
        `- id: ${quoteYamlStr(r.id)}`,
        `  title: ${quoteYamlStr(r.title)}`,
        `  submitted_at: ${quoteYamlStr(r.submitted_at)}`,
        `  venue: ${quoteYamlStr(r.venue)}`,
        `  tier: ${quoteYamlStr(r.tier)}`,
        `  stage: ${quoteYamlStr(r.stage)}`,
        `  status: ${quoteYamlStr(r.status)}`,
        `  decided_at: ${quoteYamlStr(r.decided_at)}`,
        `  author_count: ${r.author_count === '' ? '""' : r.author_count}`,
        `  notes: ${quoteYamlStr(r.notes)}`,
        `  updated_at: ${quoteYamlStr(r.updated_at)}`
      ];
      return lines.join('\n');
    }).join('\n') + '\n';
  }

  function csvEscapeCell(val) {
    const s = String(val == null ? '' : val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function exportCsv(list, todayStr) {
    const safeList = Array.isArray(list) ? list : [];
    const refToday = normalizeDateStr(todayStr) || getLocalTodayStr();
    const header = ['ID', '题名', '投稿日期', '期刊/会议', '等级', '审稿阶段', '结果状态', '结果日期', '耗时(天)', '作者数', '备注', '更新时间'];
    const lines = [header.map(csvEscapeCell).join(',')];
    safeList.forEach((raw, idx) => {
      const r = normalizeRecord(raw, idx);
      const dur = calcDurationDays(r, refToday);
      const row = [
        r.id, r.title, r.submitted_at, r.venue, r.tier,
        r.stage, r.status, r.decided_at, dur == null ? '' : String(dur),
        r.author_count === '' ? '' : String(r.author_count),
        r.notes, r.updated_at
      ];
      lines.push(row.map(csvEscapeCell).join(','));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  // ==================== 6. 录用稿件一键转入公开论文库草稿 ====================
  function hasChineseChars(str) {
    return /[\u4e00-\u9fff]/.test(String(str || ''));
  }

  function buildPubDraftFromSubmission(item) {
    const r = normalizeRecord(item, 0);
    const isZhTitle = hasChineseChars(r.title);
    const isZhVenue = hasChineseChars(r.venue);
    const paperLang = isZhTitle ? 'zh' : 'en';

    const tierLow = String(r.tier || '').trim().toLowerCase();
    const isConf = /会议|forum|conference|symposium|asist|asis&t|jcdl|sti|iconference|论坛/i.test(`${r.tier} ${r.venue}`);
    const pubType = isConf ? 'paper-conference' : 'journal-article';

    const indexing = [];
    if (/^1区$|^q1$/i.test(tierLow)) indexing.push('SSCI Q1');
    else if (/^2区$|^q2$/i.test(tierLow)) indexing.push('SSCI Q2');
    else if (/^c\+?$|^cssci$/i.test(tierLow)) indexing.push('CSSCI');
    else if (/c扩|cssci扩展/i.test(tierLow)) indexing.push('CSSCI扩展版');
    else if (/会议/.test(r.tier) || isConf) indexing.push(paperLang === 'en' && !isZhVenue ? '国际会议' : '国内会议');
    else if (/^普$|^普通期刊$/i.test(tierLow)) indexing.push('普通期刊');

    const dateStr = r.decided_at || r.submitted_at || getLocalTodayStr();
    const year = dateStr ? dateStr.slice(0, 4) : '';
    const pubMonth = r.decided_at ? r.decided_at.slice(0, 7) : year;

    return {
      slug: dateStr,
      date: dateStr,
      year: year,
      published_date: pubMonth,
      pub_type: pubType,
      type: pubType,
      paper_lang: paperLang,
      status: r.status === '录用' ? 'accepted' : 'published',
      title_zh: r.title,
      title_en: isZhTitle ? '' : r.title,
      venue_zh: r.venue,
      venue_en: isZhVenue ? '' : r.venue,
      indexing: indexing,
      funding: [],
      authors: [
        {
          name_zh: '朱禹',
          name_en: 'Yu Zhu',
          is_self: true,
          corresponding: false,
          orcid: '0000-0002-2548-828X'
        }
      ],
      keywords_zh: [],
      keywords_en: [],
      tldr_zh: '',
      tldr_en: '',
      note_zh: '',
      note_en: ''
    };
  }

  return {
    STATUS_OPTIONS: STATUS_OPTIONS,
    TIER_PRESETS: TIER_PRESETS,
    STAGE_PRESETS: STAGE_PRESETS,
    STATUS_COLORS: STATUS_COLORS,
    STATUS_SOFT: STATUS_SOFT,
    isActiveStatus: isActiveStatus,
    calcDurationDays: calcDurationDays,
    normalizeTitleKey: normalizeTitleKey,
    generateSubmissionId: generateSubmissionId,
    normalizeRecord: normalizeRecord,
    computeMetrics: computeMetrics,
    groupByManuscript: groupByManuscript,
    buildVenueIntelligence: buildVenueIntelligence,
    buildSubmissionsSummary: buildSubmissionsSummary,
    renderSubmissionOverviewSvg: renderSubmissionOverviewSvg,
    parseImportedText: parseImportedText,
    mergeRecords: mergeRecords,
    serializeYaml: serializeYaml,
    exportCsv: exportCsv,
    buildPubDraftFromSubmission: buildPubDraftFromSubmission
  };
});
